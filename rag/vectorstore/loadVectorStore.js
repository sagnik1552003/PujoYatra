// Builds the in-memory vector store from the two generated files:
//   documents.json   the text + metadata of every chunk   (npm run rag:ingest)
//   embeddings.json  one vector per chunk                  (npm run rag:embed)
//
// Nothing is embedded here except, later, the user's question — the
// document vectors were computed once, ahead of time. That's what keeps a
// chat request down to ONE embedding call.
//
// Refuses to load if the files disagree with each other or with the
// current embedding config, because the failure would otherwise be silent:
// searching with a query vector from model B against document vectors from
// model A returns confident-looking, meaningless rankings.
//
// The store is cached per process: a warm serverless instance reuses it
// across requests instead of re-reading and re-parsing ~3 MB each time.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Document } from '@langchain/core/documents';
import { InMemoryVectorStore } from './inMemoryVectorStore.js';
import { createEmbeddingSetup, sameFingerprint } from '../embeddings/provider.js';

const GENERATED = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../generated');

let cached = null;

export function loadVectorStore() {
  if (!cached) {
    cached = buildStore().catch((err) => {
      cached = null; // don't cache a failure — let the next request retry
      throw err;
    });
  }
  return cached;
}

async function buildStore() {
  const documentsFile = path.join(GENERATED, 'documents.json');
  const embeddingsFile = path.join(GENERATED, 'embeddings.json');
  if (!existsSync(documentsFile)) throw new Error('documents.json missing — run `npm run rag:ingest`.');
  if (!existsSync(embeddingsFile)) throw new Error('embeddings.json missing — run `npm run rag:embed`.');

  const { chunks } = JSON.parse(readFileSync(documentsFile, 'utf8'));
  const { fingerprint, vectors } = JSON.parse(readFileSync(embeddingsFile, 'utf8'));

  const setup = createEmbeddingSetup();
  if (!sameFingerprint(fingerprint, setup.fingerprint)) {
    throw new Error(
      `embeddings.json was built with ${JSON.stringify(fingerprint)} but the current config is ` +
        `${JSON.stringify(setup.fingerprint)}. Run \`npm run rag:embed\`.`
    );
  }

  const stale = chunks.filter((c) => !vectors[c.id] || vectors[c.id].contentHash !== c.contentHash).map((c) => c.id);
  if (stale.length) {
    throw new Error(`${stale.length} chunk(s) have no up-to-date vector (e.g. ${stale[0]}). Run \`npm run rag:embed\`.`);
  }

  const store = new InMemoryVectorStore(setup.queryEmbeddings);
  await store.addVectors(
    chunks.map((c) => vectors[c.id].embedding),
    chunks.map((c) => new Document({ id: c.id, pageContent: c.pageContent, metadata: c.metadata }))
  );
  return store;
}
