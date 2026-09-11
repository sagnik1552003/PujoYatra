// Dev-only middleware that makes `/api/overpass` work under plain
// `npm run dev` (a bare Vite dev server), without requiring `vercel dev` —
// see CLAUDE.md's constraint that local dev must stay workable. It mirrors
// api/overpass.js's req/res boundary but for Vite's Connect-based dev
// server, which — unlike Vercel's Node runtime — doesn't auto-parse JSON
// request bodies, so this reads the raw body itself. All the actual
// proxying/validation/caching/mirror-fallback logic lives in
// api/_overpassCore.js and is shared, not duplicated, between the two entry
// points, so local dev and production behave identically.
import { fetchOverpass, OverpassRequestError, MAX_QUERY_LENGTH } from './api/_overpassCore.js';

// Headroom over MAX_QUERY_LENGTH for the `{"query":"..."}` JSON envelope.
const MAX_BODY_BYTES = MAX_QUERY_LENGTH + 1024;

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('body too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function createOverpassMiddleware() {
  return async (req, res, next) => {
    if (!req.url || !req.url.startsWith('/api/overpass')) {
      next();
      return;
    }
    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.setHeader('Allow', 'POST');
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'method not allowed' }));
      return;
    }

    try {
      const raw = await readBody(req);
      let query;
      try {
        query = JSON.parse(raw).query;
      } catch {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'invalid JSON body' }));
        return;
      }

      const { body, cache } = await fetchOverpass(query);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('X-Overpass-Cache', cache);
      res.end(body);
    } catch (err) {
      const status = err instanceof OverpassRequestError ? err.status : err && err.status ? err.status : 502;
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: (err && err.message) || 'overpass request failed' }));
    }
  };
}

// A Vite plugin rather than inline server.proxy config because the request
// needs real handling (body read, validation, mirror fallback) — a plain
// proxy can only forward bytes, not transform/validate/cache them the same
// way the production serverless function does.
export function overpassDevPlugin() {
  return {
    name: 'overpass-dev-proxy',
    configureServer(server) {
      server.middlewares.use(createOverpassMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(createOverpassMiddleware());
    },
  };
}
