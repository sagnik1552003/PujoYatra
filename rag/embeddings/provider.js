// The embedding model, behind one small interface.
//
// What an embedding model does: text in → a fixed-length list of numbers
// (a vector) out, such that texts with similar MEANING get vectors that
// point in similar directions. Retrieval then becomes geometry: embed the
// question, find the stored vectors pointing the most similar way.
//
// This file is the only place that knows which embedding provider/model is
// in use. Everything else gets back:
//
//   createEmbeddingSetup() → {
//     fingerprint,      what produced the vectors (provider/model/dims/format).
//                       Vectors from different fingerprints must never be
//                       compared — they live in unrelated spaces.
//     embedChunks(c),   for indexing: chunk documents → validated vectors
//     queryEmbeddings,  a LangChain `Embeddings` the vector store calls to
//                       embed the user's question at search time
//   }
//
// To add a provider (OpenAI, a local model, ...): add an entry to PROVIDERS,
// and an input format below if that model wants one. Nothing else changes.
import { Embeddings } from '@langchain/core/embeddings';
import { GoogleGenerativeAIEmbeddings } from '@langchain/google-genai';
import { EMBEDDING_PROVIDER, EMBEDDING_MODEL, EMBEDDING_DIMENSIONS } from '../config.js';

const PROVIDERS = {
  gemini: ({ model, dimensions }) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error('GEMINI_API_KEY is not set (put it in .env.local — see README).');
    return new GoogleGenerativeAIEmbeddings({ apiKey, model, outputDimensionality: dimensions });
  },
  // openai: ({ model, dimensions }) => new OpenAIEmbeddings({ model, dimensions }),
};

// ---------------------------------------------------------------------------
// Input formats: how text is wrapped BEFORE it's sent to the model.
//
// Retrieval is asymmetric: a question ("oldest puja in kolkata") and the
// passage that answers it look nothing alike. Retrieval-tuned models are
// told which side each text is on, so they place questions near their
// answers rather than near other questions. gemini-embedding-2 does this
// with text prefixes (its predecessor used a `task_type` API field
// instead). The SAME format must be used at indexing and at query time, so
// it's part of the fingerprint.
const INPUT_FORMATS = {
  'gemini-embedding-2-prefix': {
    document: (chunk) => `title: ${chunk.metadata.name} | text: ${chunk.pageContent}`,
    query: (question) => `task: search result | query: ${question}`,
  },
  // For models with no notion of query vs. document.
  plain: {
    document: (chunk) => chunk.pageContent,
    query: (question) => question,
  },
};

function inputFormatIdFor(model) {
  return model.startsWith('gemini-embedding-2') ? 'gemini-embedding-2-prefix' : 'plain';
}

// Wraps the provider's Embeddings so that every QUERY gets the query-side
// format applied automatically — the vector store and retriever just call
// embedQuery(question) as usual. (Documents are formatted by embedChunks
// below, because the format needs each document's title, which LangChain's
// embedDocuments(string[]) interface doesn't carry.)
class QueryFormattingEmbeddings extends Embeddings {
  constructor(base, formatQuery) {
    super({});
    this.base = base;
    this.formatQuery = formatQuery;
  }
  embedQuery(text) {
    return this.base.embedQuery(this.formatQuery(text));
  }
  embedDocuments(texts) {
    return this.base.embedDocuments(texts);
  }
}

// A vector is only usable if it has exactly the expected length and only
// real numbers. This matters: on a failed batch request (rate limit,
// network blip), LangChain's Google embeddings class returns EMPTY arrays
// for that batch instead of throwing. Without this check those would be
// stored as if they were real vectors.
function assertValidVectors(vectors, chunks, dimensions) {
  const bad = chunks
    .filter((_, i) => !Array.isArray(vectors[i]) || vectors[i].length !== dimensions || !vectors[i].every(Number.isFinite))
    .map((c) => c.id);
  if (bad.length) {
    throw new Error(
      `${bad.length} of ${chunks.length} embeddings came back missing or malformed ` +
        `(likely a rate-limited or failed batch request): ${bad.slice(0, 5).join(', ')}${bad.length > 5 ? ', …' : ''}`
    );
  }
}

export function createEmbeddingSetup({
  provider = EMBEDDING_PROVIDER,
  model = EMBEDDING_MODEL,
  dimensions = EMBEDDING_DIMENSIONS,
} = {}) {
  const create = PROVIDERS[provider];
  if (!create) {
    throw new Error(`Unknown EMBEDDING_PROVIDER "${provider}". Known: ${Object.keys(PROVIDERS).join(', ')}`);
  }
  const base = create({ model, dimensions });
  const inputFormat = inputFormatIdFor(model);
  const format = INPUT_FORMATS[inputFormat];

  return {
    fingerprint: { provider, model, dimensions, inputFormat },

    async embedChunks(chunks) {
      const vectors = await base.embedDocuments(chunks.map(format.document));
      assertValidVectors(vectors, chunks, dimensions);
      return vectors;
    },

    queryEmbeddings: new QueryFormattingEmbeddings(base, format.query),
  };
}

export function sameFingerprint(a, b) {
  return !!a && !!b && a.provider === b.provider && a.model === b.model && a.dimensions === b.dimensions && a.inputFormat === b.inputFormat;
}
