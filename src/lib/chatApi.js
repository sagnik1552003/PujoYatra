// Browser side of POST /api/chat. The only thing the browser ever sends is
// the question text; the API key, the model and the retrieval all live on
// the server (api/chat.js → rag/).
const TIMEOUT_MS = 35000; // a little over the function's 30s maxDuration (vercel.json)

export async function postChat(message) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
      signal: controller.signal,
    });
  } catch (err) {
    throw new Error(
      err && err.name === 'AbortError'
        ? 'The assistant took too long to answer. Please try again.'
        : "Couldn't reach the assistant. Check your connection and try again."
    );
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON error page (e.g. a proxy error) — handled below */
  }
  if (!res.ok || !data || typeof data.answer !== 'string') {
    throw new Error((data && data.error) || 'Something went wrong while answering. Please try again.');
  }
  return data; // { requestId, answer, retrieved }
}
