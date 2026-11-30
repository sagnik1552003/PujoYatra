// The chat model, behind one small factory — the only file that knows which
// LLM provider is in use. Everything else gets a LangChain chat model
// (BaseChatModel) and calls .invoke(messages) / .stream(messages) on it,
// which is the same for every provider LangChain supports.
//
// Switching provider = add an entry to PROVIDERS (installing that
// provider's LangChain package), then set LLM_PROVIDER / LLM_MODEL. The
// prompt, the retriever and the API don't change.
//
// The API key is read here, on the server, from the environment. It's never
// logged, never returned in a response, and never reaches the browser
// (rag/ is server-only; see CLAUDE.md).
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { LLM_PROVIDER, LLM_MODEL, LLM_TEMPERATURE, LLM_MAX_OUTPUT_TOKENS, LLM_THINKING_BUDGET } from '../config.js';

const PROVIDERS = {
  gemini: ({ model, temperature, maxOutputTokens, thinkingBudget }) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error('GEMINI_API_KEY is not set.');
    return new ChatGoogleGenerativeAI({
      apiKey,
      model,
      temperature,
      maxOutputTokens,
      // Only models with a thinking phase accept this; NaN/undefined = model default.
      ...(Number.isFinite(thinkingBudget) && supportsThinking(model) ? { thinkingConfig: { thinkingBudget } } : {}),
      // One attempt only. LangChain's default retries (with backoff) would
      // turn a quota error into a 30+ second hang for the person waiting on
      // an answer; failing fast lets the UI say "busy, try again".
      maxRetries: 0,
    });
  },
  // Examples of what adding a provider looks like (each needs its package):
  // openai:     ({ model, temperature, maxOutputTokens }) => new ChatOpenAI({ model, temperature, maxTokens: maxOutputTokens }),
  // groq:       ({ model, temperature, maxOutputTokens }) => new ChatGroq({ model, temperature, maxTokens: maxOutputTokens }),
  // openrouter: OpenAI-compatible — ChatOpenAI with configuration.baseURL = 'https://openrouter.ai/api/v1'
  // local:      ({ model }) => new ChatOllama({ model })
};

function supportsThinking(model) {
  return /^gemini-(2\.5|[3-9])/.test(model);
}

export function createChatModel({
  provider = LLM_PROVIDER,
  model = LLM_MODEL,
  temperature = LLM_TEMPERATURE,
  maxOutputTokens = LLM_MAX_OUTPUT_TOKENS,
  thinkingBudget = LLM_THINKING_BUDGET,
} = {}) {
  const create = PROVIDERS[provider];
  if (!create) throw new Error(`Unknown LLM_PROVIDER "${provider}". Known: ${Object.keys(PROVIDERS).join(', ')}`);
  const chatModel = create({ model, temperature, maxOutputTokens, thinkingBudget });
  // Attached for logging/observability: which model actually answered.
  chatModel.pujoDescription = { provider, model };
  return chatModel;
}

// Normalizes provider errors into the few cases the API needs to tell apart.
// Quota/rate-limit errors are expected on the free tier and get a
// friendly "try again shortly"; anything else is a generic failure.
export function classifyLlmError(err) {
  const msg = String((err && err.message) || err);
  if (/429|RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(msg)) return 'rate_limited';
  if (/503|UNAVAILABLE|high demand|overloaded/i.test(msg)) return 'unavailable';
  if (/API key|PERMISSION_DENIED|401|403/i.test(msg)) return 'auth';
  if (/SAFETY|blocked/i.test(msg)) return 'blocked';
  return 'unknown';
}
