// A minimal vector store: vectors in an array, exact cosine-similarity
// search by checking every one. See decisions.md ADR-006 for why this, and
// not pgvector/Qdrant/FAISS, is the right size for PujoYatra.
//
// It extends LangChain's VectorStore base class, implementing only the two
// core operations (store vectors, search by vector). In return LangChain
// provides the rest on top of these — similaritySearch(text),
// similaritySearchWithScore(text), and asRetriever() — which embed the
// query text using the store's `embeddings` and then call the methods
// below. So the retrieval pipeline later is plain LangChain, while what
// "search" actually means stays visible in ~40 lines.
//
// (LangChain.js v1 moved its own MemoryVectorStore into @langchain/classic,
// a large legacy package that also pulls in the OpenAI SDK. Writing the
// same thing here avoids that dependency.)
import { VectorStore } from '@langchain/core/vectorstores';

function norm(v) {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i] * v[i];
  return Math.sqrt(s);
}

export class InMemoryVectorStore extends VectorStore {
  // Filters are plain functions: (document) => boolean. Used later for
  // exact metadata filters, e.g. doc => doc.metadata.area === 'North Kolkata',
  // applied BEFORE ranking so filtered-out pandals can't take a top-K slot.
  // (Passed as the `filter` argument to the search methods.)

  constructor(embeddings) {
    super(embeddings, {});
    this.entries = []; // { vector, norm, document }
  }

  _vectorstoreType() {
    return 'pujoyatra-in-memory';
  }

  async addVectors(vectors, documents) {
    vectors.forEach((vector, i) => {
      this.entries.push({ vector, norm: norm(vector), document: documents[i] });
    });
  }

  async addDocuments(documents) {
    const vectors = await this.embeddings.embedDocuments(documents.map((d) => d.pageContent));
    return this.addVectors(vectors, documents);
  }

  // Cosine similarity = how closely two vectors point the same way:
  // 1 = same direction (same meaning), 0 = unrelated. Gemini's vectors are
  // already length-1, where cosine is just the dot product; dividing by the
  // norms anyway keeps this correct for any provider's vectors.
  async similaritySearchVectorWithScore(query, k, filter) {
    const queryNorm = norm(query);
    const scored = [];
    for (const { vector, norm: n, document } of this.entries) {
      if (filter && !filter(document)) continue;
      let dot = 0;
      for (let i = 0; i < query.length; i++) dot += query[i] * vector[i];
      scored.push([document, dot / (queryNorm * n)]);
    }
    scored.sort((a, b) => b[1] - a[1]);
    return scored.slice(0, k);
  }

  get size() {
    return this.entries.length;
  }
}
