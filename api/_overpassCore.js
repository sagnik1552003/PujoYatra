// Shared core for the Overpass proxy — validation, mirror fallback, and a
// small best-effort cache. Used by both the Vercel serverless function
// (api/overpass.js) and the Vite dev-server middleware
// (vite-overpass-dev-plugin.js) so local `npm run dev` and production
// behave the same way without requiring `vercel dev` just to exercise this
// feature. Framework-agnostic on purpose — it only knows "query string in,
// Overpass result text out," nothing about either environment's req/res.
//
// This is where the browser's direct-to-Overpass CORS failure gets fixed:
// see src/lib/overpass.js for the full story of why overpass-api.de is
// flaky specifically from a browser. Server-to-server fetches don't enforce
// or care about CORS headers, so routing through here sidesteps that
// failure mode entirely; the mirror fallback below is kept for genuine
// Overpass outages/timeouts, a different problem than the one that
// motivated this proxy.
//
// Never accepts a destination URL from the caller — the endpoint list is
// resolved only from OVERPASS_API_URL (server-side env var, never a
// VITE_-prefixed one, so it's never bundled into the client) plus a fixed
// set of public mirrors.

const DEFAULT_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

function resolveEndpoints() {
  const configured = process.env.OVERPASS_API_URL;
  if (!configured) return DEFAULT_ENDPOINTS;
  // Configured URL is tried first; the defaults remain as fallback mirrors.
  return [configured, ...DEFAULT_ENDPOINTS.filter((url) => url !== configured)];
}

export const MAX_QUERY_LENGTH = 8000;
const PER_ATTEMPT_TIMEOUT_MS = 15000;
const OVERALL_TIMEOUT_MS = 25000; // stays under Vercel's function duration budget

// Best-effort only: lives for the lifetime of one warm serverless instance
// (or the local dev server process) and is never shared across
// instances/regions — a latency/load optimization, not a source of truth.
// Safe here because every query this app sends describes a fixed city bbox
// of mostly-static OSM data (the main map's POI layer, metro stations for
// the Route Planner) — nothing time-sensitive enough for staleness to
// matter over a 10-minute window.
const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map();

function getCached(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.time > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.body;
}

function setCached(key, body) {
  cache.set(key, { body, time: Date.now() });
  if (cache.size > 50) cache.delete(cache.keys().next().value); // keep it small
}

export class OverpassRequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function attempt(url, formBody, signal) {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      // overpass-api.de's Apache does content negotiation and returns 406
      // Not Acceptable for requests with no Accept header at all — which is
      // exactly what Node's fetch sends by default (confirmed directly
      // against the live endpoint while building this proxy: identical
      // request, only difference being this header, is the difference
      // between 406 and 200). A real User-Agent is just good etiquette
      // for a shared free instance, same spirit as the hedging/fallback
      // logic below.
      Accept: '*/*',
      'User-Agent': 'pujo-yatra-overpass-proxy/1.0 (+https://pujo-yatra.vercel.app)',
    },
    body: formBody,
    signal,
  });
  const text = await res.text();
  if (!res.ok) {
    const err = new Error('upstream ' + res.status);
    err.status = res.status;
    throw err;
  }
  return text;
}

// Validates `query`, then returns Overpass's raw JSON response text (from
// cache, or a live fetch trying mirrors in order on failure) as
// `{ body, cache: 'hit' | 'miss' }`. Throws OverpassRequestError with a
// client-safe status/message on any problem — never leaks upstream
// response bodies/headers or internal details to the caller.
export async function fetchOverpass(query) {
  if (typeof query !== 'string' || !query.trim()) {
    throw new OverpassRequestError(400, 'missing "query" string');
  }
  if (query.length > MAX_QUERY_LENGTH) {
    throw new OverpassRequestError(400, 'query too long');
  }

  const cached = getCached(query);
  if (cached) return { body: cached, cache: 'hit' };

  const formBody = 'data=' + encodeURIComponent(query);
  const controller = new AbortController();
  const overallDeadline = setTimeout(() => controller.abort(), OVERALL_TIMEOUT_MS);

  try {
    let lastStatus = null;
    for (const url of resolveEndpoints()) {
      if (controller.signal.aborted) break;
      const attemptController = new AbortController();
      const onOverallAbort = () => attemptController.abort();
      controller.signal.addEventListener('abort', onOverallAbort);
      const attemptTimeout = setTimeout(() => attemptController.abort(), PER_ATTEMPT_TIMEOUT_MS);
      try {
        const text = await attempt(url, formBody, attemptController.signal);
        setCached(query, text);
        return { body: text, cache: 'miss' };
      } catch (err) {
        lastStatus = err && err.status;
        // Try the next mirror.
      } finally {
        clearTimeout(attemptTimeout);
        controller.signal.removeEventListener('abort', onOverallAbort);
      }
    }
    // Every endpoint failed. 4xx from upstream means our request was bad in
    // some way Overpass rejected (502 Bad Gateway reads oddly for that, but
    // we still don't want to blindly mirror upstream's status without
    // knowing what it means); anything else (no response, timeout, 5xx) is
    // a straightforward "upstream unavailable."
    const status = lastStatus && lastStatus < 500 ? 502 : 503;
    throw new OverpassRequestError(status, 'overpass request failed');
  } finally {
    clearTimeout(overallDeadline);
  }
}
