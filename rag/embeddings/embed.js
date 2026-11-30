// Embedding CLI:  npm run rag:embed
//
//   rag/generated/documents.json   (from npm run rag:ingest)
//        │
//        │  for each chunk: is there already a vector for this exact text,
//        │  made by this exact model/dimensions/format? → reuse it
//        │  otherwise → send it to the embedding API (in batches of 100)
//        ▼
//   rag/generated/embeddings.json   { fingerprint, vectors: { chunkId: { contentHash, embedding } } }
//
// Incremental on purpose: editing one pandal's write-up re-embeds one
// chunk, not 464. Changing the model, dimensions or input format
// invalidates everything (the fingerprint no longer matches) and re-embeds
// all of it — vectors from different models can't be mixed.
//
// Progress is saved after every batch, so if the API fails halfway (e.g.
// free-tier rate limit), re-running picks up where it stopped.
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createEmbeddingSetup, sameFingerprint } from './provider.js';
import { estimateTokens } from '../ingestion/chunker.js';

const GENERATED = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../generated');
const DOCUMENTS_FILE = path.join(GENERATED, 'documents.json');
export const EMBEDDINGS_FILE = path.join(GENERATED, 'embeddings.json');

const BATCH_SIZE = 100; // the Gemini batch endpoint's per-request maximum

// Free-tier quota: Gemini counts EVERY TEXT inside a batch request as one
// request, against a limit of 100/minute (per project, per model). So one
// full batch per minute is the ceiling. Override for a paid tier, e.g.
// EMBED_REQUESTS_PER_MINUTE=3000.
const REQUESTS_PER_MINUTE = Number(process.env.EMBED_REQUESTS_PER_MINUTE || 100);
const MAX_ATTEMPTS = 3;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One batch, retried after a full minute if it fails (almost always the
// per-minute quota). provider.js turns LangChain's silent empty vectors
// into a thrown error, which is what makes retrying possible here.
async function embedWithRetry(setup, batch) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await setup.embedChunks(batch);
    } catch (err) {
      if (attempt >= MAX_ATTEMPTS) throw err;
      console.log(`  batch failed (${err.message.slice(0, 80)}…) — waiting 60s, attempt ${attempt + 1}/${MAX_ATTEMPTS}`);
      await sleep(60_000);
    }
  }
}

// 6 decimal places: far below any difference that changes a ranking, and
// it roughly halves the file size versus full float precision.
const round = (x) => Math.round(x * 1e6) / 1e6;

function writeEmbeddings(fingerprint, chunks, vectorsById) {
  // Written in documents.json order, so the file is deterministic and a
  // git diff only shows chunks that actually changed.
  const vectors = {};
  for (const c of chunks) {
    const v = vectorsById.get(c.id);
    if (v) vectors[c.id] = v;
  }
  writeFileSync(EMBEDDINGS_FILE, JSON.stringify({ fingerprint, vectors }) + '\n');
}

async function main() {
  if (!existsSync(DOCUMENTS_FILE)) throw new Error('No documents.json — run `npm run rag:ingest` first.');
  const { chunks } = JSON.parse(readFileSync(DOCUMENTS_FILE, 'utf8'));
  const setup = createEmbeddingSetup();

  const previous = existsSync(EMBEDDINGS_FILE) ? JSON.parse(readFileSync(EMBEDDINGS_FILE, 'utf8')) : null;
  const canReuse = previous && sameFingerprint(previous.fingerprint, setup.fingerprint);
  if (previous && !canReuse) {
    console.log(`Embedding setup changed (${JSON.stringify(previous.fingerprint)} → ${JSON.stringify(setup.fingerprint)}): re-embedding everything.`);
  }

  const vectorsById = new Map();
  const todo = [];
  for (const c of chunks) {
    const old = canReuse ? previous.vectors[c.id] : null;
    if (old && old.contentHash === c.contentHash) vectorsById.set(c.id, old);
    else todo.push(c);
  }
  const reused = vectorsById.size;
  const removed = previous && canReuse ? Object.keys(previous.vectors).filter((id) => !chunks.some((c) => c.id === id)).length : 0;

  console.log(`Model: ${setup.fingerprint.provider}/${setup.fingerprint.model} @ ${setup.fingerprint.dimensions} dims (format: ${setup.fingerprint.inputFormat})`);
  console.log(`Chunks: ${chunks.length} | reused: ${reused} | to embed: ${todo.length} | removed: ${removed}`);

  const t0 = Date.now();
  let windowStart = 0;
  let sentInWindow = 0;
  for (let i = 0; i < todo.length; i += BATCH_SIZE) {
    const batch = todo.slice(i, i + BATCH_SIZE);
    // Stay under the per-minute quota: if this batch would exceed it,
    // wait for the current one-minute window to end first.
    if (sentInWindow + batch.length > REQUESTS_PER_MINUTE && windowStart) {
      const wait = 61_000 - (Date.now() - windowStart);
      if (wait > 0) {
        console.log(`  pacing for free-tier quota: waiting ${Math.ceil(wait / 1000)}s`);
        await sleep(wait);
      }
      sentInWindow = 0;
    }
    if (!sentInWindow) windowStart = Date.now();
    sentInWindow += batch.length;
    const vectors = await embedWithRetry(setup, batch);
    batch.forEach((c, j) => vectorsById.set(c.id, { contentHash: c.contentHash, embedding: vectors[j].map(round) }));
    writeEmbeddings(setup.fingerprint, chunks, vectorsById); // save progress after each batch
    console.log(`  embedded ${Math.min(i + BATCH_SIZE, todo.length)}/${todo.length}`);
  }
  // Also covers the "nothing to embed, but some chunks were removed" case.
  writeEmbeddings(setup.fingerprint, chunks, vectorsById);

  const tokensSent = todo.reduce((n, c) => n + estimateTokens(c.pageContent), 0);
  console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)}s. ~${tokensSent} tokens sent.`);
  console.log(`Wrote ${path.relative(process.cwd(), EMBEDDINGS_FILE)} (${(statSync(EMBEDDINGS_FILE).size / 1e6).toFixed(2)} MB)`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
