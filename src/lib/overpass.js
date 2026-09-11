// Small shared helper for querying Overpass — routed through our own
// same-origin proxy (/api/overpass, a Vercel serverless function backed by
// api/_overpassCore.js) rather than calling Overpass directly from the
// browser.
//
// The public overpass-api.de instance is occasionally flaky under load: it
// can serve a response with no Access-Control-Allow-Origin header, which the
// browser reports as a CORS failure indistinguishable from a real outage —
// confirmed live and repeatedly against the production deployment (from
// desktop Chromium and from a real phone on WiFi), including cases where a
// curl to the exact same endpoint moments earlier got the header back fine.
// No code, origin, caching, or browser difference involved — that specific
// public instance just has bad moments, sometimes bad enough that more than
// one of its mirrors are down at once. Server-to-server fetches don't
// enforce or care about CORS headers at all, so proxying through our own
// backend sidesteps that failure mode entirely rather than working around
// it client-side; the proxy keeps its own mirror fallback (see
// api/_overpassCore.js) for genuine Overpass outages, a different problem
// than the CORS flakiness this rewrite was for.
//
// Used by both PujoMap.jsx's POI preload and lib/stations.js — same
// discipline as routeGeometry.js throughout: never fabricate a result, just
// fail soft (return null) so the caller degrades gracefully.

// A little above the proxy's own internal deadline (25s), so the browser
// isn't the one that gives up first while the proxy is still working
// through its mirror fallback.
const TIMEOUT_MS = 30000;

// Returns the parsed JSON response, or null on any failure (network error,
// bad status, timeout) — the proxy already tried its own mirror fallback
// server-side, so a failure here means Overpass was genuinely unavailable.
export async function queryOverpass(query) {
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch('/api/overpass', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error('bad response ' + res.status);
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(deadline);
  }
}
