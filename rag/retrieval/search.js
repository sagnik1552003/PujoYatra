// Retrieval CLI — query the retriever directly, no LLM involved:
//
//   npm run rag:search -- "which puja has a lion with a horse's face"
//   npm run rag:search -- "Shobhabazar Rajbari" --mode=vector --k=10
//   npm run rag:search -- "heritage pujas" --area="North Kolkata"
//
// Prints each result's scores from both retrievers, so you can see why it
// ranked where it did. One embedding API call per run (vector/hybrid).
import { createRetriever } from './retriever.js';
import { TOP_K, SIMILARITY_THRESHOLD, RETRIEVAL_MODE } from '../config.js';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const query = args.filter((a) => !a.startsWith('--')).join(' ');
if (!query) {
  console.error('Usage: npm run rag:search -- "your question" [--mode=hybrid|vector|lexical] [--k=5] [--threshold=0.7] [--area="North Kolkata"]');
  process.exit(1);
}

const mode = flag('mode', RETRIEVAL_MODE);
const k = Number(flag('k', TOP_K));
const threshold = Number(flag('threshold', SIMILARITY_THRESHOLD));
const area = flag('area', null);
const filter = area ? (doc) => doc.metadata.area === area : undefined;

const retriever = await createRetriever({ mode, k, threshold, filter });
const t = performance.now();
const { documents, timings } = await retriever.retrieve(query);
const totalMs = Math.round(performance.now() - t);

console.log(`\n"${query}"`);
console.log(`mode=${mode} k=${k} threshold=${threshold}${area ? ` area=${area}` : ''} | ${totalMs} ms ${JSON.stringify(timings)}\n`);
if (!documents.length) console.log('  (no results — nothing passed the threshold / matched)');
documents.forEach((d, i) => {
  const r = d.metadata.retrieval;
  const parts = [
    r.vectorScore !== null ? `vec ${r.vectorScore.toFixed(3)} (#${r.vectorRank})` : 'vec —',
    r.lexicalScore !== null ? `kw ${r.lexicalScore.toFixed(2)} (#${r.lexicalRank})` : 'kw —',
  ];
  console.log(`${String(i + 1).padStart(2)}. ${d.metadata.name}  [${d.metadata.area}, ${d.metadata.contentTier}]`);
  console.log(`    ${parts.join('   ')}`);
});
