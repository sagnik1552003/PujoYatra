// Shared core for POST /api/chat — used by both the Vercel function
// (api/chat.js) and the Vite dev middleware (vite-chat-dev-plugin.js), the
// same split as api/_overpassCore.js, so local dev and production behave
// identically. Framework-agnostic: parsed body in → { status, json } out.
//
// This layer is the trust boundary between the browser and the RAG code:
//   - it validates the input (type, length) before anything costs money,
//   - it never returns internal error details (stack traces, provider
//     messages that might echo config) to the client — just a requestId
//     that matches the server log line,
//   - the API key stays on this side (rag/ reads it from the environment).
//
// The RAG modules are imported lazily, inside the handler: under Vite dev,
// environment variables from .env.local are copied into process.env when
// vite.config.js runs, and rag/config.js reads them at import time — a
// lazy import guarantees they're already there.
import { randomUUID } from 'node:crypto';

const MAX_QUESTION_CHARS = 500; // mirrors rag/config.js; checked here before any RAG import

const USER_MESSAGES = {
  rate_limited: 'The assistant is getting a lot of questions right now. Please try again in a minute.',
  unavailable: 'The AI service is busy right now. Please try again in a moment.',
  auth: 'The assistant is not configured correctly. Please try again later.',
  blocked: "Sorry, I can't help with that question.",
  unknown: 'Something went wrong while answering. Please try again.',
};

export async function handleChatRequest(body) {
  const requestId = randomUUID();
  const message = body && typeof body.message === 'string' ? body.message.trim() : '';

  if (!message) return { status: 400, json: { requestId, error: 'Please type a question.' } };
  if (message.length > MAX_QUESTION_CHARS) {
    return { status: 400, json: { requestId, error: `Please keep questions under ${MAX_QUESTION_CHARS} characters.` } };
  }

  try {
    const { answerQuestion } = await import('../rag/chat/answer.js');
    const result = await answerQuestion(message);
    // Server-side log for latency/cost visibility. Deliberately omits the
    // question text and the answer (user content); Phase 12 formalizes this.
    console.log(JSON.stringify({
      event: 'chat',
      requestId,
      model: result.model.model,
      usedFallback: result.usedFallback,
      fallbackReason: result.fallbackReason,
      retrieved: result.retrieved.map((d) => [d.pujaId, d.score]),
      tokens: result.usage,
      timings: result.timings,
    }));
    return {
      status: 200,
      json: { requestId, answer: result.answer, retrieved: result.retrieved },
    };
  } catch (err) {
    const { classifyLlmError } = await import('../rag/llm/provider.js');
    const kind = classifyLlmError(err);
    console.error(JSON.stringify({ event: 'chat_error', requestId, kind, error: String((err && err.message) || err).slice(0, 500) }));
    return { status: kind === 'rate_limited' ? 429 : kind === 'unavailable' ? 503 : 500, json: { requestId, error: USER_MESSAGES[kind] } };
  }
}
