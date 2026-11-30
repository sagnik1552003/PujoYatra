// Every tunable number in the RAG pipeline lives here, in one place, so none
// of them are buried inside the code that uses them. Later phases add the
// retrieval settings (TOP_K, SIMILARITY_THRESHOLD) and LLM settings here too.
//
// Anything that names a provider or model is read from environment
// variables (with defaults), so switching provider/model never means
// editing code. Secrets (API keys) are read only where they're used, in
// rag/embeddings/provider.js — never logged, never sent to the browser.

// ---------------------------------------------------------------------------
// Embeddings (Phase 3)
//
// Separate from the chat model on purpose: the model that turns text into
// vectors and the model that writes answers are independent choices. See
// decisions.md ADR-007.
export const EMBEDDING_PROVIDER = process.env.EMBEDDING_PROVIDER || 'gemini';
export const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || 'gemini-embedding-2';
// 768 of the model's 3072 dimensions (Matryoshka truncation: the first N
// dimensions are trained to be a usable embedding on their own). 4x smaller
// file and faster math, for a small quality loss that doesn't matter at
// 464 documents. Changing this forces a full re-embed.
export const EMBEDDING_DIMENSIONS = Number(process.env.EMBEDDING_DIMENSIONS || 768);

// ---------------------------------------------------------------------------
// Chat LLM (Phase 5). Independent of the embedding model above.
export const LLM_PROVIDER = process.env.LLM_PROVIDER || 'gemini';
// Chosen by side-by-side comparison (rag/evaluation/reports/model-comparison.md,
// decisions.md ADR-010).
export const LLM_MODEL = process.env.LLM_MODEL || 'gemini-2.5-flash';
// Used ONLY when the primary model is overloaded or rate-limited (the free
// tier returned "503 high demand" on ~1 in 6 calls during testing). Normal
// requests still make exactly one LLM call. Empty string = no fallback.
export const LLM_FALLBACK_MODEL = process.env.LLM_FALLBACK_MODEL ?? 'gemini-3.5-flash';
// Low temperature: answers should stick to the retrieved data, not be
// creative. Not 0, so phrasing doesn't get robotic across similar questions.
export const LLM_TEMPERATURE = Number(process.env.LLM_TEMPERATURE || 0.2);
// Hard cap on answer length (cost + latency guard). A good answer here is a
// few short paragraphs; 800 tokens is ~600 words.
export const LLM_MAX_OUTPUT_TOKENS = Number(process.env.LLM_MAX_OUTPUT_TOKENS || 800);
// "Thinking" (internal reasoning before answering) on models that support
// it. 0 = off: answers here are look-ups over provided text, which doesn't
// need multi-step reasoning, and thinking adds seconds and billed tokens.
// Unset = the model's own default.
export const LLM_THINKING_BUDGET = process.env.LLM_THINKING_BUDGET === undefined ? 0 : Number(process.env.LLM_THINKING_BUDGET);

// Longest question the chat API accepts (characters). Keeps prompts — and
// the bill — bounded; real questions are far shorter.
export const MAX_QUESTION_CHARS = 500;

// ---------------------------------------------------------------------------
// Retrieval (Phase 4). Values chosen from measurements — see
// rag/evaluation/reports/retrieval.md and docs/rag-retrieval.md.

// How many chunks the retriever hands on. Each one becomes prompt context
// (cost + noise), so this is a quality/cost dial, not "more is better".
export const TOP_K = Number(process.env.TOP_K || 5);

// Minimum cosine similarity for a VECTOR hit to count as relevant at all.
// Below it, nothing is passed to the LLM as context. Measured (Phase 4):
// relevant docs scored 0.72–0.85, no-answer questions' best matches
// 0.57–0.73 — the ranges touch, so no threshold separates them perfectly.
// 0.70 keeps every real answer with a small margin and drops 80% of the
// no-answer questions; the rest is the prompt's job ("say it's not in
// the data"). Missing a real answer is the costlier mistake, so the
// margin goes on that side. Only applies to vector scores.
export const SIMILARITY_THRESHOLD = Number(process.env.SIMILARITY_THRESHOLD || 0.7);

// 'vector' | 'lexical' | 'hybrid'. Measured in Phase 4: vector alone
// matched hybrid on every answerable category (incl. misspelled names),
// while the keyword side added false hits to no-answer questions. So
// vector is the default; hybrid stays available for re-testing when the
// data changes. See decisions.md ADR-008.
export const RETRIEVAL_MODE = process.env.RETRIEVAL_MODE || 'vector';

// Reciprocal Rank Fusion constant (hybrid mode only). 60 is the value from the
// original RRF paper; it controls how much a #1 rank outweighs a #5 rank.
export const RRF_K = Number(process.env.RRF_K || 60);

// How many candidates each retriever contributes before fusion.
export const CANDIDATES_PER_RETRIEVER = 20;

// Minimum keyword-match score (0–1, share of the query's meaningful words
// that matched a pandal's name/locality) for a lexical hit to count.
export const LEXICAL_MIN_SCORE = Number(process.env.LEXICAL_MIN_SCORE || 0.35);

// ---------------------------------------------------------------------------
// Ingestion / chunking (Phase 2)
//
// A document is only split when it is bigger than MAX_CHUNK_TOKENS. Today
// none are (the longest is ~510 estimated tokens), so every pandal is
// exactly one chunk. The limit is here so that when longer write-ups get
// added, they're split by section automatically instead of producing one
// huge, blurry vector. See docs/rag-ingestion.md for why ~600.
export const MAX_CHUNK_TOKENS = 600;

// Overlap between consecutive chunks when a split does happen. Zero because
// splits fall on paragraph boundaries and every chunk gets the pandal's
// header line (name / locality / area) re-attached — that header, not
// overlap, is what keeps a chunk from losing track of which pandal it's about.
export const CHUNK_OVERLAP_TOKENS = 0;

// Rough token estimate: ~4 characters per token for English text. Good
// enough for deciding "is this document too big"; it isn't used for
// billing or for anything that has to be exact.
export const CHARS_PER_TOKEN = 4;
