// Ask the assistant from the command line (no browser, no API server):
//
//   npm run rag:ask -- "Which is the oldest Durga Puja in Kolkata?"
//   LLM_MODEL=gemini-2.5-flash npm run rag:ask -- "..."
//
// Prints the answer, which chunks the LLM was given, token usage, timings.
import { answerQuestion } from './answer.js';

const question = process.argv.slice(2).join(' ').trim();
if (!question) {
  console.error('Usage: npm run rag:ask -- "your question"');
  process.exit(1);
}

try {
  const r = await answerQuestion(question);
  console.log(`\nQ: ${question}\n`);
  console.log(r.answer);
  console.log(`\n— given to the LLM (${r.retrieved.length}): ${r.retrieved.map((d) => `${d.name} [${d.contentTier}, ${d.score}]`).join('; ') || 'nothing'}`);
  console.log(`— model: ${r.model.provider}/${r.model.model}`);
  console.log(`— tokens: ${r.usage ? `${r.usage.input_tokens} in / ${r.usage.output_tokens} out` : 'n/a'}`);
  console.log(`— time: ${JSON.stringify(r.timings)}`);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
