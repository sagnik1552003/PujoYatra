// Vercel serverless entry point for the Overpass proxy. This file is only
// the Vercel req/res boundary — method check, pulling `query` out of the
// (auto-parsed by Vercel's Node runtime) JSON body, and writing a clean
// response. The actual proxying/validation/caching/mirror-fallback logic
// lives in ./_overpassCore.js, shared with the Vite dev-server middleware
// (../vite-overpass-dev-plugin.js) so `npm run dev` doesn't require
// `vercel dev` to exercise this too.
//
// POST-only, same-origin with the frontend (no CORS headers needed or
// added here — that's the point). Never forwards a client-supplied
// destination URL; the endpoint list lives only in _overpassCore.js.
import { fetchOverpass, OverpassRequestError } from './_overpassCore.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'method not allowed' });
    return;
  }

  let query;
  if (req.body && typeof req.body === 'object') {
    query = req.body.query;
  } else if (typeof req.body === 'string' && req.body) {
    // Vercel auto-parses JSON when Content-Type: application/json is set,
    // which the frontend always sends — this is just a defensive fallback.
    try {
      query = JSON.parse(req.body).query;
    } catch {
      res.status(400).json({ error: 'invalid JSON body' });
      return;
    }
  }

  try {
    const { body, cache } = await fetchOverpass(query);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('X-Overpass-Cache', cache);
    res.status(200).send(body);
  } catch (err) {
    if (err instanceof OverpassRequestError) {
      res.status(err.status).json({ error: err.message });
    } else {
      // Don't leak internal error details (stack traces, env values, etc.).
      res.status(502).json({ error: 'overpass request failed' });
    }
  }
}
