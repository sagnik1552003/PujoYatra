// Small shared helper for querying Overpass. The public overpass-api.de
// instance is occasionally flaky under load: it can serve a response with no
// Access-Control-Allow-Origin header, which the browser reports as a CORS
// failure indistinguishable from a real outage — confirmed live against the
// production deployment (a curl to the same endpoint a moment later got the
// header back fine; no code or origin change involved, just that instance
// having a bad moment). So this tries a couple of known-good public mirrors
// in order, each with its own timeout, before giving up. Used by both
// PujoMap.jsx's POI preload and lib/stations.js — same discipline as
// routeGeometry.js: never fabricate a result, just fail soft (return null)
// so the caller degrades gracefully exactly like a single-endpoint failure
// always did.
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
];

// Generous enough not to abandon a legitimately-slow-but-working whole-city
// query, short enough that a hung/unresponsive mirror doesn't stall the
// fallback chain for a full minute.
const PER_ENDPOINT_TIMEOUT_MS = 20000;

// Returns the parsed JSON response, or null if every mirror failed.
export async function queryOverpass(query) {
  for (const url of OVERPASS_ENDPOINTS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PER_ENDPOINT_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: 'POST',
        body: 'data=' + encodeURIComponent(query),
        signal: controller.signal,
      });
      if (!res.ok) continue; // this mirror is unhappy right now — try the next
      return await res.json();
    } catch {
      // network error, CORS-appearing failure, or our own timeout — try the next mirror
    } finally {
      clearTimeout(timer);
    }
  }
  return null; // every mirror failed
}
