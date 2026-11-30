// Keyword (lexical) retrieval over pandal NAMES and LOCALITIES only —
// the exact-entity half of hybrid search.
//
// Why it exists: vector search answers "what is this about?", which is the
// wrong question for "Find Deshapriya Park". The embedding of a short name
// is close to the embeddings of every other short pandal profile, so the
// right pandal can lose to similar-sounding ones. A name lookup should
// behave like a name lookup.
//
// How it scores a pandal against a query:
//   1. Query and names are tokenized and phonetically folded
//      (textNormalize.js), so Shobhabazar ≈ Sovabazar.
//   2. Each query token is matched to the most similar token in the
//      pandal's name (weight 1.0) or locality (weight LOCALITY_WEIGHT),
//      fuzzily (trigram similarity ≥ MIN_TOKEN_SIMILARITY), so one
//      differing vowel still matches.
//   3. Each query word is weighted by IDF ("inverse document frequency"):
//      a word in few names ("deshapriya") is strong evidence, a word in
//      hundreds ("sarbojanin", "puja") is weak.
//   4. Score = matched evidence / total evidence the query carried, so 1.0
//      means "every meaningful word in the question matched this pandal
//      exactly", and a query full of non-name words ("which puja started in
//      1757") scores near 0 everywhere and returns nothing.
//
// Deliberately NOT a full-text search over the write-ups — that's what the
// vector retriever is for. Keeping this narrow keeps it predictable.
import { tokenize, tokenSimilarity } from './textNormalize.js';
import { LEXICAL_MIN_SCORE } from '../config.js';

const LOCALITY_WEIGHT = 0.6; // a locality match is weaker evidence than a name match
const MIN_TOKEN_SIMILARITY = 0.6;

export class LexicalIndex {
  constructor(documents) {
    this.documents = documents;
    const N = documents.length;

    // Per document: its name tokens and locality tokens.
    this.entries = documents.map((doc) => ({
      doc,
      nameTokens: new Set(tokenize(doc.metadata.name)),
      localityTokens: new Set(tokenize(doc.metadata.locality.replace(/,\s*Kolkata$/i, ''))),
    }));

    // Document frequency → IDF for every token that appears anywhere.
    const df = new Map();
    for (const e of this.entries) {
      for (const t of new Set([...e.nameTokens, ...e.localityTokens])) df.set(t, (df.get(t) || 0) + 1);
    }
    this.idf = new Map([...df].map(([t, n]) => [t, Math.log(1 + N / n)]));
    this.maxIdf = Math.log(1 + N); // what a word that appears nowhere is "worth"
    this.vocabulary = [...this.idf.keys()];
  }

  // Returns [[document, score]] best-first, score in (0, 1].
  search(query, k) {
    const queryTokens = tokenize(query);
    if (!queryTokens.length) return [];

    // For each query token: which vocabulary tokens does it fuzzily match?
    const matchesPerQueryToken = queryTokens.map((q) =>
      this.vocabulary
        .map((v) => [v, tokenSimilarity(q, v)])
        .filter(([, sim]) => sim >= MIN_TOKEN_SIMILARITY)
    );

    // How much evidence each query token carries: the IDF of its best
    // vocabulary match, or maxIdf if it matches nothing (a word that's in
    // no pandal name, like "1757" or "biryani", still dilutes the score).
    const tokenWeights = matchesPerQueryToken.map((matches) => {
      if (!matches.length) return this.maxIdf;
      const [best] = matches.reduce((a, b) => (b[1] > a[1] ? b : a));
      return this.idf.get(best);
    });
    const totalWeight = tokenWeights.reduce((a, b) => a + b, 0);

    const results = [];
    for (const e of this.entries) {
      // Each query token contributes its own weight × how well it matched
      // this pandal (0–1). Using the QUERY token's weight on both sides of
      // the division keeps the score in [0, 1] — weighting by the matched
      // vocabulary token's IDF instead let a fuzzy hit on a rarer word
      // (e.g. "behala" ≈ "beha") score above 1.
      let evidence = 0;
      matchesPerQueryToken.forEach((matches, qi) => {
        let best = 0;
        for (const [v, sim] of matches) {
          const fieldWeight = e.nameTokens.has(v) ? 1 : e.localityTokens.has(v) ? LOCALITY_WEIGHT : 0;
          best = Math.max(best, sim * fieldWeight);
        }
        evidence += tokenWeights[qi] * best;
      });
      const score = evidence / totalWeight;
      if (score >= LEXICAL_MIN_SCORE) results.push([e.doc, score]);
    }
    results.sort((a, b) => b[1] - a[1]);
    return results.slice(0, k);
  }
}
