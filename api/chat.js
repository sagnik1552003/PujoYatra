// POST /api/chat  { message: string }  →  { requestId, answer, retrieved }
//
// Thin Vercel entry point; all logic is in api/_chatCore.js (shared with
// the Vite dev middleware). Needs GEMINI_API_KEY set in the Vercel project's
// environment variables, and rag/generated/*.json bundled with the function
// (see "includeFiles" in vercel.json — they're read with fs at runtime,
// which Vercel's dependency tracer can't always see on its own).
import { handleChatRequest } from './_chatCore.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'method not allowed' });
    return;
  }

  let body = req.body;
  if (typeof body === 'string') {
    // Vercel parses JSON automatically when Content-Type is application/json
    // (the frontend always sends it); this is a defensive fallback.
    try {
      body = JSON.parse(body);
    } catch {
      res.status(400).json({ error: 'invalid JSON body' });
      return;
    }
  }

  const { status, json } = await handleChatRequest(body);
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(json);
}
