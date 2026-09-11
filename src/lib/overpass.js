// Small shared helper for querying Overpass. The public overpass-api.de
// instance is occasionally flaky under load: it can serve a response with no
// Access-Control-Allow-Origin header, which the browser reports as a CORS
// failure indistinguishable from a real outage — confirmed live and
// repeatedly against the production deployment (from desktop Chromium and
// from a real phone on WiFi), including cases where a curl to the exact
// same endpoint moments earlier got the header back fine. No code, origin,
// caching, or browser difference involved — that specific public instance
// just has bad moments, sometimes bad enough that more than one of the
// mirrors below are down at once.
//
// Uses a "hedged request" pattern rather than pure sequential fallback:
// the first (usually fastest/healthiest) endpoint gets a head start: if it
// hasn't answered within STAGGER_MS, the next endpoint is *also* fired
// (without cancelling the first), and so on — whichever answers first wins.
// This is more considerate of these free, shared servers than firing all of
// them on every page load (the common case only ever makes one request),
// while still recovering quickly when the leading endpoint is slow or down.
// Used by both PujoMap.jsx's POI preload and lib/stations.js — same
// discipline as routeGeometry.js throughout: never fabricate a result, just
// fail soft (return null) so the caller degrades gracefully.
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

// Real measured round-trips for the actual whole-city query against a
// healthy overpass-api.de land in the 4-7s range — 8s gives it real room to
// finish on its own before a second endpoint also gets fired, so the common
// case stays a single request.
const STAGGER_MS = 8000;
const OVERALL_TIMEOUT_MS = 34000; // hard ceiling across every endpoint combined

async function attempt(url, query, signal) {
  const res = await fetch(url, {
    method: 'POST',
    body: 'data=' + encodeURIComponent(query),
    signal,
  });
  if (!res.ok) throw new Error('bad response ' + res.status);
  return res.json();
}

// Returns the parsed JSON response, or null if every endpoint failed within
// the overall deadline.
export async function queryOverpass(query) {
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), OVERALL_TIMEOUT_MS);

  const races = OVERPASS_ENDPOINTS.map(
    (url, i) =>
      new Promise((resolve, reject) => {
        setTimeout(() => {
          attempt(url, query, controller.signal).then(resolve, reject);
        }, i * STAGGER_MS);
      })
  );

  try {
    return await Promise.any(races);
  } catch {
    return null; // every endpoint failed (or the overall deadline won first)
  } finally {
    clearTimeout(deadline);
  }
}
