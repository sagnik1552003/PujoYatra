// Ingestion CLI:  npm run rag:ingest
//
//   pandals.json + pandalContent.mjs + curatedRoutes.js
//        │  sources.js        load + join + validate
//        ▼
//   one record per pandal
//        │  documentBuilder.js  record → LangChain Document (text + metadata)
//        ▼
//   464 Documents
//        │  chunker.js        split only if too big
//        ▼
//   chunks  →  rag/generated/documents.json
//
// No API calls and no API key needed — this stage is pure data
// transformation, so it's cheap to re-run and easy to inspect. Embedding
// the chunks is the next stage (Phase 3) and reads the file written here.
//
// The output is deterministic (no timestamps): re-running on unchanged data
// produces an identical file, so a git diff of documents.json shows exactly
// what text the chatbot will see differently after a data change.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadPandalRecords, checkSlugsMatchGuidePages } from './sources.js';
import { buildDocuments } from './documentBuilder.js';
import { chunkDocuments, estimateTokens } from './chunker.js';
import { MAX_CHUNK_TOKENS } from '../config.js';

const OUT_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../generated/documents.json');

// A hash of the exact text that gets embedded. Phase 3 uses it to skip
// re-embedding chunks whose text hasn't changed (saves API calls/cost).
function contentHash(text) {
  return createHash('sha256').update(text).digest('hex').slice(0, 16);
}

function summarize(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const pick = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return `min ${sorted[0]}, median ${pick(0.5)}, p95 ${pick(0.95)}, max ${sorted[sorted.length - 1]}`;
}

async function main() {
  const records = loadPandalRecords();

  const missingPages = checkSlugsMatchGuidePages(records);
  if (missingPages.length) {
    console.warn(
      `⚠ ${missingPages.length} slug(s) have no public/pandal/<slug>/ page (slug rule drifted, or run ` +
        `npm run build:pandal-pages): ${missingPages.slice(0, 5).join(', ')}${missingPages.length > 5 ? ', …' : ''}`
    );
  }

  const documents = buildDocuments(records);
  const { chunks, splitCount } = await chunkDocuments(documents);

  const output = {
    // Bump when the document/metadata format changes, so a stale
    // embeddings file built from an older format can be detected.
    schemaVersion: 1,
    chunking: { strategy: 'one-pandal-per-chunk, split by section above limit', maxChunkTokens: MAX_CHUNK_TOKENS },
    chunks: chunks.map((c) => ({
      id: c.id,
      contentHash: contentHash(c.pageContent),
      pageContent: c.pageContent,
      metadata: c.metadata,
    })),
  };

  mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  writeFileSync(OUT_FILE, JSON.stringify(output, null, 2) + '\n');

  // ---- report ----
  const full = chunks.filter((c) => c.metadata.contentTier === 'full');
  const profile = chunks.filter((c) => c.metadata.contentTier === 'profile');
  console.log(`Pandals:            ${records.length}`);
  console.log(`Documents:          ${documents.length}`);
  console.log(`Documents split:    ${splitCount} (limit ${MAX_CHUNK_TOKENS} est. tokens)`);
  console.log(`Chunks written:     ${chunks.length}  →  ${path.relative(process.cwd(), OUT_FILE)}`);
  console.log(`  with write-up:    ${full.length}  (est. tokens: ${summarize(full.map((c) => estimateTokens(c.pageContent)))})`);
  console.log(`  profile only:     ${profile.length}  (est. tokens: ${summarize(profile.map((c) => estimateTokens(c.pageContent)))})`);
  console.log(`Total est. tokens:  ${chunks.reduce((n, c) => n + estimateTokens(c.pageContent), 0)}  (≈ one-time embedding cost)`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
