// Retrieval evaluation:  npm run rag:eval:retrieval
//
// Measures the retriever on rag/evaluation/retrievalDataset.js — no LLM.
// Writes rag/evaluation/reports/retrieval.md and prints a summary.
//
// Sections of the report, and the decision each one informs:
//   1. Mode comparison (vector vs lexical vs hybrid), pure ranking quality
//      → is hybrid search worth it? (decisions.md ADR-008)
//   2. Profile-crowding experiment: vector search over all 464 docs vs only
//      the 12 with write-ups, on write-up questions → ADR-004
//   3. Threshold sweep: how many real answers survive vs. how many
//      no-answer questions get correctly rejected → SIMILARITY_THRESHOLD
//   4. The configured retriever end to end (mode/K/threshold from config),
//      per category, with latency and every failure listed
//
// Metrics (per question, then averaged):
//   Hit@K      at least one relevant pandal in the top K (0/1)
//   Recall@K   share of relevant pandals in the top K, out of min(K, #relevant)
//              — so a 29-pandal "near X" set isn't scored against an
//              impossible 29/10. For 'any'-match questions it equals Hit@K.
//   MRR        mean of 1/rank of the first relevant result (0 if none in top 10)
//   Completeness  for set questions bigger than K: found / ALL relevant —
//              shows what top-K retrieval structurally can't do
//   No-answer  for unanswerable questions: share where retrieval returned
//              NOTHING (anything returned would be fed to the LLM as "context")
//
// Query embeddings are cached in rag/evaluation/.cache/ (gitignored) per
// embedding fingerprint, so re-running costs no API quota unless questions
// or the embedding model change.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Embeddings } from '@langchain/core/embeddings';
import { createRetriever } from '../retrieval/retriever.js';
import { loadVectorStore } from '../vectorstore/loadVectorStore.js';
import { createEmbeddingSetup } from '../embeddings/provider.js';
import { loadRetrievalEval } from './retrievalDataset.js';
import { TOP_K, SIMILARITY_THRESHOLD, RETRIEVAL_MODE } from '../config.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CACHE_FILE = path.join(HERE, '.cache/query-embeddings.json');
const REPORT_FILE = path.join(HERE, 'reports/retrieval.md');

// ---------------------------------------------------------------------------
// Query-embedding cache (eval only — production embeds every question).
class CachingEmbeddings extends Embeddings {
  constructor(inner, fingerprint) {
    super({});
    this.inner = inner;
    this.key = JSON.stringify(fingerprint);
    const saved = existsSync(CACHE_FILE) ? JSON.parse(readFileSync(CACHE_FILE, 'utf8')) : null;
    this.cache = saved && saved.key === this.key ? saved.vectors : {};
    this.apiLatencies = [];
  }
  async embedQuery(text) {
    if (!this.cache[text]) {
      const t = performance.now();
      this.cache[text] = await this.inner.embedQuery(text);
      this.apiLatencies.push(performance.now() - t);
      mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
      writeFileSync(CACHE_FILE, JSON.stringify({ key: this.key, vectors: this.cache }));
    }
    return this.cache[text];
  }
  embedDocuments(texts) {
    return this.inner.embedDocuments(texts);
  }
}

// ---------------------------------------------------------------------------
// Scoring
const uniqueIds = (docs) => [...new Set(docs.map((d) => d.metadata.pujaId))];

function scoreQuestion(q, rankedIds) {
  const rel = new Set(q.relevant);
  const firstRank = rankedIds.findIndex((id) => rel.has(id)) + 1; // 0 = none
  const recallAt = (k) => {
    if (q.match === 'any') return firstRank > 0 && firstRank <= k ? 1 : 0;
    const found = rankedIds.slice(0, k).filter((id) => rel.has(id)).length;
    return found / Math.min(k, rel.size);
  };
  return {
    hit1: firstRank === 1 ? 1 : 0,
    hit5: firstRank > 0 && firstRank <= 5 ? 1 : 0,
    recall5: recallAt(5),
    recall10: recallAt(10),
    rr: firstRank > 0 && firstRank <= 10 ? 1 / firstRank : 0,
  };
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const pct = (x) => (Number.isNaN(x) ? '—' : `${Math.round(x * 100)}%`);
const f2 = (x) => (Number.isNaN(x) ? '—' : x.toFixed(2));
const median = (xs) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

function aggregate(rows) {
  return {
    n: rows.length,
    hit1: mean(rows.map((r) => r.hit1)),
    hit5: mean(rows.map((r) => r.hit5)),
    recall10: mean(rows.map((r) => r.recall10)),
    mrr: mean(rows.map((r) => r.rr)),
  };
}

function table(headers, rows) {
  return [`| ${headers.join(' | ')} |`, `|${headers.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
}

// ---------------------------------------------------------------------------
async function main() {
  const questions = loadRetrievalEval();
  const skipped = questions.filter((q) => q.skipUntilPhase);
  const active = questions.filter((q) => !q.skipUntilPhase);
  const answerable = active.filter((q) => q.answerable);
  const unanswerable = active.filter((q) => !q.answerable);
  const categories = [...new Set(answerable.map((q) => q.category))];

  const store = await loadVectorStore();
  const setup = createEmbeddingSetup();
  const caching = new CachingEmbeddings(store.embeddings, setup.fingerprint);
  store.embeddings = caching;

  const out = [];
  const say = (s = '') => {
    out.push(s);
    console.log(s);
  };

  say(`# Retrieval evaluation`);
  say();
  say(`${active.length} questions (${answerable.length} answerable, ${unanswerable.length} no-answer); ${skipped.length} skipped until a later phase. ` +
    `Embedding: ${setup.fingerprint.model} @ ${setup.fingerprint.dimensions}d. Generated by \`npm run rag:eval:retrieval\`.`);

  // ---- 1. Mode comparison (no threshold: pure ranking quality) ----
  const runs = {};
  for (const mode of ['vector', 'lexical', 'hybrid']) {
    const retriever = await createRetriever({ mode, k: 10, threshold: -1 });
    runs[mode] = {};
    for (const q of active) {
      const { documents } = await retriever.retrieve(q.query);
      runs[mode][q.id] = documents;
    }
  }

  say(`\n## 1. Vector vs. keyword vs. hybrid (ranking only, no threshold)\n`);
  say(`Hit@1 / Hit@5 / Recall@10 / MRR per category. Recall@10 is out of min(10, #relevant).\n`);
  const modeRows = [];
  for (const cat of [...categories, 'ALL answerable']) {
    const qs = cat === 'ALL answerable' ? answerable : answerable.filter((q) => q.category === cat);
    const cells = ['vector', 'lexical', 'hybrid'].map((mode) => {
      const a = aggregate(qs.map((q) => scoreQuestion(q, uniqueIds(runs[mode][q.id]))));
      return `${pct(a.hit1)} / ${pct(a.hit5)} / ${pct(a.recall10)} / ${f2(a.mrr)}`;
    });
    modeRows.push([`${cat} (${qs.length})`, ...cells]);
  }
  say(table(['category', 'vector', 'keyword', 'hybrid'], modeRows));

  // ---- 2. Profile crowding experiment ----
  say(`\n## 2. Do the 452 header-only profiles crowd out the 12 write-ups?\n`);
  say(`Vector search on questions whose answer is in a write-up, searching all 464 docs vs. only the 12 'full' docs.\n`);
  const writeUpQs = answerable.filter((q) => q.category === 'semantic' || q.category === 'bengali');
  const fullOnly = await createRetriever({ mode: 'vector', k: 10, threshold: -1, filter: (d) => d.metadata.contentTier === 'full' });
  const allRows = [];
  const fullRows = [];
  for (const q of writeUpQs) {
    allRows.push(scoreQuestion(q, uniqueIds(runs.vector[q.id])));
    fullRows.push(scoreQuestion(q, uniqueIds((await fullOnly.retrieve(q.query)).documents)));
  }
  const A = aggregate(allRows);
  const F = aggregate(fullRows);
  say(table(['index', 'Hit@1', 'Hit@5', 'Recall@10', 'MRR'], [
    ['all 464 docs', pct(A.hit1), pct(A.hit5), pct(A.recall10), f2(A.mrr)],
    ['write-ups only (12)', pct(F.hit1), pct(F.hit5), pct(F.recall10), f2(F.mrr)],
  ]));

  // ---- 3. Threshold sweep ----
  // For each answerable (non set/location) question: the vector score of its
  // best relevant doc. For each no-answer question: the top vector score.
  say(`\n## 3. Similarity threshold sweep (vector scores)\n`);
  const pointQs = answerable.filter((q) => !['set-query', 'location'].includes(q.category));
  const relevantScores = [];
  for (const q of pointQs) {
    const hits = await store.similaritySearchWithScore(q.query, 464);
    const best = hits.find(([d]) => q.relevant.includes(d.metadata.pujaId));
    relevantScores.push(best ? best[1] : 0);
  }
  const noAnswerTop = [];
  for (const q of unanswerable) {
    const [top] = await store.similaritySearchWithScore(q.query, 1);
    noAnswerTop.push({ q, score: top[1] });
  }
  say(`Relevant-doc scores for answerable questions: min ${f2(Math.min(...relevantScores))}, median ${f2(median(relevantScores))}, max ${f2(Math.max(...relevantScores))}.`);
  say(`Top scores for no-answer questions: ${noAnswerTop.map(({ q, score }) => `"${q.query}" ${score.toFixed(3)}`).join('; ')}.\n`);
  const sweepRows = [];
  for (let t = 0.6; t <= 0.851; t += 0.01) {
    const kept = mean(relevantScores.map((s) => (s >= t ? 1 : 0)));
    const rejected = mean(noAnswerTop.map(({ score }) => (score < t ? 1 : 0)));
    sweepRows.push([t.toFixed(2), pct(kept), pct(rejected)]);
  }
  say(table(['threshold', 'answerable: relevant doc kept', 'no-answer: vector side rejected'], sweepRows));

  // ---- 4. Configured retriever, end to end ----
  say(`\n## 4. Configured retriever: mode=${RETRIEVAL_MODE}, K=${TOP_K}, threshold=${SIMILARITY_THRESHOLD}\n`);
  const configured = await createRetriever();
  const finalRows = [];
  const failures = [];
  const searchMs = [];
  const perQuestion = {};
  for (const q of active) {
    const t = performance.now();
    const { documents } = await configured.retrieve(q.query);
    searchMs.push(performance.now() - t); // query embedding is cached here → this is the in-process part
    perQuestion[q.id] = documents;
  }
  for (const cat of [...categories, 'ALL answerable']) {
    const qs = cat === 'ALL answerable' ? answerable : answerable.filter((q) => q.category === cat);
    const scored = qs.map((q) => scoreQuestion(q, uniqueIds(perQuestion[q.id])));
    const a = aggregate(scored);
    finalRows.push([`${cat} (${qs.length})`, pct(a.hit1), pct(a.hit5), pct(mean(scored.map((s) => s.recall5))), f2(a.mrr)]);
  }
  say(table(['category', 'Hit@1', `Hit@${TOP_K}`, `Recall@${TOP_K}`, 'MRR'], finalRows));
  const setQs = answerable.filter((q) => q.match === 'all' && q.relevant.length > TOP_K);
  if (setQs.length) {
    say(`
**Completeness** — for questions whose true answer is a set larger than K, the share of the WHOLE set returned. ` +
      `(Recall@K above is out of min(K, #relevant), so it can read 100% while most of the set is missing.)
`);
    say(table(['id', 'query', '#relevant', `returned in top ${TOP_K}`, 'completeness'], setQs.map((q) => {
      const found = uniqueIds(perQuestion[q.id]).filter((id) => q.relevant.includes(id)).length;
      return [q.id, q.query, q.relevant.length, found, pct(found / q.relevant.length)];
    })));
  }
  const emptyRate = mean(unanswerable.map((q) => (perQuestion[q.id].length === 0 ? 1 : 0)));
  say(`\nNo-answer questions that correctly returned nothing: ${pct(emptyRate)} (${unanswerable.length}).`);
  for (const q of unanswerable) {
    const docs = perQuestion[q.id];
    if (docs.length) say(`- "${q.query}" still returned: ${docs.map((d) => `${d.metadata.name} (vec ${d.metadata.retrieval.vectorScore ?? '—'}, kw ${d.metadata.retrieval.lexicalScore ?? '—'})`).join(', ')}`);
  }

  for (const q of answerable) {
    const s = scoreQuestion(q, uniqueIds(perQuestion[q.id]));
    const failed = q.match === 'any' ? !s.hit5 : s.recall5 < 0.5;
    if (failed) failures.push(q);
  }
  say(`\n### Misses (Hit@${TOP_K} = 0 for single answers, Recall@${TOP_K} < 50% for sets)\n`);
  say(failures.length ? table(['id', 'category', 'query', `got (top ${TOP_K})`], failures.map((q) => [q.id, q.category, q.query, perQuestion[q.id].map((d) => d.metadata.name).join('; ') || '(nothing)'])) : 'None.');

  say(`\n### Latency\n`);
  say(`- Query embedding API call (cache misses this run: ${caching.apiLatencies.length}): median ${caching.apiLatencies.length ? Math.round(median(caching.apiLatencies)) + ' ms' : 'n/a — all cached; see first run'}`);
  say(`- Everything else (cosine over 464 vectors + keyword match + fusion): median ${median(searchMs).toFixed(1)} ms`);
  say(`- Query embedding tokens: ~${Math.round(mean(active.map((q) => q.query.length / 4)))} per question (negligible cost)`);

  say(`\n### Skipped until a later phase\n`);
  for (const q of skipped) say(`- ${q.id} (${q.category}, Phase ${q.skipUntilPhase}): "${q.query}" after ${JSON.stringify(q.history)}`);

  mkdirSync(path.dirname(REPORT_FILE), { recursive: true });
  writeFileSync(REPORT_FILE, out.join('\n') + '\n');
  console.log(`\nWrote ${path.relative(process.cwd(), REPORT_FILE)}`);
}

main().catch((err) => {
  console.error(err.stack || err.message);
  process.exit(1);
});
