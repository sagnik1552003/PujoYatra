// The retriever: question in → the most relevant PujoYatra chunks out.
//
//                       question
//              ┌───────────┴────────────┐
//              ▼                        ▼
//     vector search                keyword search
//     (embed question → cosine     (fuzzy match on pandal
//      vs. 464 stored vectors)      names / localities)
//      drop scores < threshold            │
//              │   top 20                 │  top 20
//              └───────────┬──────────────┘
//                          ▼
//             Reciprocal Rank Fusion (hybrid)
//                          ▼
//                    top K chunks
//
// Three modes, so they can be compared on the evaluation set:
//   'vector'  — semantic only
//   'lexical' — names/localities only
//   'hybrid'  — both, fused by rank
//
// It's a LangChain BaseRetriever, so later phases plug it into chains with
// retriever.invoke(question). Each returned Document carries
// metadata.retrieval = { vectorScore, vectorRank, lexicalScore,
// lexicalRank, fusedScore }, so it's always visible WHY a chunk was
// retrieved (logged in Phase 12, useful when debugging bad answers).
import { BaseRetriever } from '@langchain/core/retrievers';
import { Document } from '@langchain/core/documents';
import { loadVectorStore } from '../vectorstore/loadVectorStore.js';
import { LexicalIndex } from './lexicalRetriever.js';
import { TOP_K, SIMILARITY_THRESHOLD, RETRIEVAL_MODE, RRF_K, CANDIDATES_PER_RETRIEVER } from '../config.js';

// Reciprocal Rank Fusion: each list contributes 1 / (RRF_K + rank) for
// each document in it; scores are summed per document.
//
// Why ranks and not the raw scores: cosine similarity (≈0.7–0.85 here) and
// the keyword score (0–1, different meaning) aren't on comparable scales,
// and any weighted sum would need tuning that breaks when either scorer
// changes. Ranks are always comparable. A document near the top of BOTH
// lists beats one that's #1 in only one list.
export function reciprocalRankFusion(lists, rrfK = RRF_K) {
  const fused = new Map(); // id → { doc, score }
  for (const list of lists) {
    list.forEach(([doc], index) => {
      const entry = fused.get(doc.id) || { doc, score: 0 };
      entry.score += 1 / (rrfK + index + 1);
      fused.set(doc.id, entry);
    });
  }
  return [...fused.values()].sort((a, b) => b.score - a.score).map(({ doc, score }) => [doc, score]);
}

export class PujoRetriever extends BaseRetriever {
  lc_namespace = ['pujoyatra', 'retrievers'];

  constructor({ store, lexicalIndex, mode = RETRIEVAL_MODE, k = TOP_K, threshold = SIMILARITY_THRESHOLD, filter } = {}) {
    super({});
    if (!['vector', 'lexical', 'hybrid'].includes(mode)) throw new Error(`Unknown retrieval mode "${mode}"`);
    Object.assign(this, { store, lexicalIndex, mode, k, threshold, filter });
  }

  // The full result with scores and timings. _getRelevantDocuments (the
  // LangChain entry point) just returns .documents from this.
  async retrieve(query, { k = this.k, filter = this.filter } = {}) {
    const timings = {};

    let vectorHits = [];
    if (this.mode !== 'lexical') {
      const t = performance.now();
      const raw = await this.store.similaritySearchWithScore(query, CANDIDATES_PER_RETRIEVER, filter);
      vectorHits = raw.filter(([, score]) => score >= this.threshold);
      timings.vectorMs = Math.round(performance.now() - t); // includes the query-embedding API call
    }

    let lexicalHits = [];
    if (this.mode !== 'vector') {
      const t = performance.now();
      lexicalHits = this.lexicalIndex.search(query, CANDIDATES_PER_RETRIEVER * 2);
      if (filter) lexicalHits = lexicalHits.filter(([doc]) => filter(doc));
      lexicalHits = lexicalHits.slice(0, CANDIDATES_PER_RETRIEVER);
      timings.lexicalMs = Math.round(performance.now() - t);
    }

    const ranked =
      this.mode === 'vector' ? vectorHits : this.mode === 'lexical' ? lexicalHits : reciprocalRankFusion([vectorHits, lexicalHits]);

    const vectorById = new Map(vectorHits.map(([doc, s], i) => [doc.id, { score: s, rank: i + 1 }]));
    const lexicalById = new Map(lexicalHits.map(([doc, s], i) => [doc.id, { score: s, rank: i + 1 }]));

    const documents = ranked.slice(0, k).map(([doc, score]) => {
      const v = vectorById.get(doc.id);
      const l = lexicalById.get(doc.id);
      return new Document({
        id: doc.id,
        pageContent: doc.pageContent,
        metadata: {
          ...doc.metadata,
          retrieval: {
            mode: this.mode,
            vectorScore: v ? round(v.score) : null,
            vectorRank: v ? v.rank : null,
            lexicalScore: l ? round(l.score) : null,
            lexicalRank: l ? l.rank : null,
            fusedScore: this.mode === 'hybrid' ? round(score, 5) : null,
          },
        },
      });
    });

    return { documents, timings };
  }

  async _getRelevantDocuments(query) {
    return (await this.retrieve(query)).documents;
  }
}

const round = (x, places = 3) => Math.round(x * 10 ** places) / 10 ** places;

// Builds the retriever with its two indexes. The vector store is cached per
// process (see loadVectorStore.js); the lexical index is built from the
// same documents, so the two can never disagree about what exists.
let lexicalCache = null;
export async function createRetriever(options = {}) {
  const store = await loadVectorStore();
  if (!lexicalCache) lexicalCache = new LexicalIndex(store.entries.map((e) => e.document));
  return new PujoRetriever({ store, lexicalIndex: lexicalCache, ...options });
}
