// The chat service: one question in → one grounded answer out.
//
//   question
//      │ 1. retriever.retrieve()       embed question, cosine search, top K   (1 embedding call)
//      ▼
//   relevant chunks (+ scores)
//      │ 2. formatContext()            chunks → numbered, labelled text
//      ▼
//   context text
//      │ 3. chatPrompt.formatMessages() system rules + data + question → messages
//      ▼
//   messages
//      │ 4. chatModel.invoke()         the LLM writes the answer          (1 LLM call)
//      ▼
//   answer + which chunks it was given + token usage + timings
//
// That's the whole RAG loop: exactly one embedding call and one LLM call per
// question (the cost target from the brief).
//
// Why explicit steps instead of a one-line LangChain chain: LangChain can
// express the same thing as
//   RunnableSequence.from([{ context: retriever.pipe(formatContext), question: passthrough }, chatPrompt, chatModel])
// and that's exactly what this is — but written out, every intermediate
// value is in hand: the retrieved documents (needed for source cards in
// Phase 6), per-stage timings and token usage (Phase 12 observability).
// Each step still uses the LangChain component.
import { createRetriever } from '../retrieval/retriever.js';
import { createChatModel, classifyLlmError } from '../llm/provider.js';
import { LLM_FALLBACK_MODEL } from '../config.js';
import { chatPrompt, formatContext } from '../llm/prompts.js';

// Built once per process (a warm serverless instance reuses them).
let shared = null;
async function getComponents() {
  if (!shared) {
    shared = createRetriever()
      .then((retriever) => ({
        retriever,
        chatModel: createChatModel(),
        fallbackModel: LLM_FALLBACK_MODEL ? createChatModel({ model: LLM_FALLBACK_MODEL }) : null,
      }))
      .catch((err) => {
        shared = null;
        throw err;
      });
  }
  return shared;
}

// Gemini (and other providers) may return content as a string or as an
// array of parts; the answer is the concatenated text parts.
function messageText(message) {
  if (typeof message.content === 'string') return message.content;
  return message.content
    .filter((part) => part.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text)
    .join('');
}

export async function answerQuestion(question, components) {
  const { retriever, chatModel, fallbackModel } = components || (await getComponents());
  const t0 = performance.now();

  // 1. Retrieve
  const { documents, timings: retrievalTimings } = await retriever.retrieve(question);
  const tRetrieved = performance.now();

  // 2–3. Context + prompt
  const context = formatContext(documents);
  const messages = await chatPrompt.formatMessages({ context, question });

  // 4. Generate — with a fallback model ONLY if the primary is overloaded
  // or rate-limited (both seen regularly on the free tier). Any other error
  // (bad key, blocked content) is not retried: a second model wouldn't fix it.
  // LangChain can express this as chatModel.withFallbacks([fallbackModel]);
  // it's written out here to record which model actually answered.
  let answeredBy = chatModel;
  let fallbackReason = null;
  let aiMessage;
  try {
    aiMessage = await chatModel.invoke(messages);
  } catch (err) {
    const kind = classifyLlmError(err);
    if (!fallbackModel || (kind !== 'unavailable' && kind !== 'rate_limited')) throw err;
    answeredBy = fallbackModel;
    fallbackReason = kind;
    aiMessage = await fallbackModel.invoke(messages);
  }
  const tDone = performance.now();

  return {
    answer: messageText(aiMessage).trim(),
    // What the LLM was shown. Phase 6 turns this into source cards.
    retrieved: documents.map((d) => ({
      pujaId: d.metadata.pujaId,
      pandalIndex: d.metadata.pandalIndex,
      name: d.metadata.name,
      area: d.metadata.area,
      contentTier: d.metadata.contentTier,
      score: d.metadata.retrieval.vectorScore,
    })),
    model: answeredBy.pujoDescription,
    usedFallback: answeredBy !== chatModel,
    fallbackReason, // 'unavailable' | 'rate_limited' | null — why the primary was skipped
    usage: aiMessage.usage_metadata || null, // { input_tokens, output_tokens, total_tokens }
    timings: {
      retrievalMs: Math.round(tRetrieved - t0),
      ...retrievalTimings,
      llmMs: Math.round(tDone - tRetrieved),
      totalMs: Math.round(tDone - t0),
    },
  };
}
