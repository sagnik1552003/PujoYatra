// Spelling-tolerant text normalization for the keyword (lexical) retriever.
//
// The problem: Bengali names are romanized inconsistently. The same place
// or pandal shows up as
//   Sovabazar / Shobhabazar        Bagbazar / Baghbazar
//   Sarbojanin / Sarbojonin / Sarbajanin   Durgotsab / Durgotsav
//   Pally / Palli                  Kumartuli / Kumortuli
// A plain substring search misses these, and an embedding model only
// sometimes bridges them. So both the query and the pandal names are
// "folded" to a rough phonetic key before comparing:
//   sh→s, bh→b, gh→g, dh→d, th→t, kh→k, ch→c   (aspirated/variant consonants)
//   v→b, w→b                                    (Bengali has no v/b distinction)
//   y→i, ee→i, oo→u                             (vowel spellings)
//   doubled letters collapsed
// What's left (e.g. kumartuli vs kumortuli — one vowel apart) is handled
// by fuzzy matching on character trigrams in lexicalRetriever.js.

const FOLDS = [
  [/sh/g, 's'], [/bh/g, 'b'], [/gh/g, 'g'], [/dh/g, 'd'], [/th/g, 't'],
  [/kh/g, 'k'], [/ch/g, 'c'], [/ph/g, 'f'], [/jh/g, 'j'],
  [/[vw]/g, 'b'], [/ee/g, 'i'], [/oo/g, 'u'], [/y/g, 'i'],
  [/(.)\1+/g, '$1'],
];

export function foldToken(token) {
  let t = token;
  for (const [pattern, replacement] of FOLDS) t = t.replace(pattern, replacement);
  return t;
}

// Question words and filler that should never count as a name match.
// Domain words ("puja", "sarbojanin", "kolkata") are NOT listed here —
// they're down-weighted automatically by IDF in lexicalRetriever.js
// because they appear in so many pandal names.
const STOPWORDS = new Set([
  'the', 'a', 'an', 'of', 'in', 'on', 'at', 'to', 'for', 'and', 'or', 'is', 'are', 'was', 'me', 'my',
  'tell', 'about', 'show', 'find', 'which', 'what', 'where', 'when', 'who', 'how', 'some', 'any',
  'near', 'nearby', 'around', 'close', 'closest', 'best', 'good', 'famous', 'visit', 'should', 'can',
  'i', 'you', 'it', 'its', 'with', 'that', 'this', 'there', 'do', 'does', 'please', 'known', 'pujas',
]);

// text → array of folded tokens, stopwords and 1–2 letter tokens dropped.
export function tokenize(text) {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t))
    .map(foldToken);
}

function trigrams(token) {
  const padded = `  ${token} `;
  const grams = new Set();
  for (let i = 0; i < padded.length - 2; i++) grams.add(padded.slice(i, i + 3));
  return grams;
}

// Dice coefficient over character trigrams: 1 = identical, 0 = nothing in
// common. "kumartuli" vs "kumortuli" ≈ 0.7; unrelated words ≈ 0–0.2.
export function tokenSimilarity(a, b) {
  if (a === b) return 1;
  const ga = trigrams(a);
  const gb = trigrams(b);
  let shared = 0;
  for (const g of ga) if (gb.has(g)) shared++;
  return (2 * shared) / (ga.size + gb.size);
}
