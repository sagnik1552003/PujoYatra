// Encodes/decodes a route's stops into a URL-shareable string. This app has
// no backend (see CLAUDE.md) — there's nowhere to hand a route a short id
// and look it up later, so "sharing a route" means the *whole* route rides
// in the link itself, as a `?share=` query param on the route planner URL.
//
// Stops travel in a compact shape, not their full app-internal shape:
//   pandal stop  -> { t: 'p', i: <pandalIndex> }
//   custom stop  -> { t: 'c', n: <name>, o: <note>, y: <lat>, x: <lng> }
// No `id` — decodeShareStops mints fresh ones (see genId in RouteContext),
// since the id is only ever meaningful to the browser that owns it.
import PANDALS from '../data/pandals.json';
import { genId } from '../context/RouteContext.jsx';

const MAX_SHARED_STOPS = 60; // generous; a real pandal-hop route is a handful of stops

export function encodeShareStops(stops) {
  if (!Array.isArray(stops) || stops.length === 0) return null;
  const compact = stops
    .slice(0, MAX_SHARED_STOPS)
    .map((s) => {
      if (s.type === 'pandal') return { t: 'p', i: s.pandalIndex };
      if (s.type === 'custom') return { t: 'c', n: s.name, o: s.note || '', y: s.lat, x: s.lng };
      return null;
    })
    .filter(Boolean);
  if (compact.length === 0) return null;
  return encodeURIComponent(JSON.stringify(compact));
}

// Returns a fresh, ready-to-use stops array, or null if `raw` is missing,
// malformed, or decodes to nothing valid (a hand-edited or corrupted link) —
// callers treat null as "there's nothing to import", not an error to surface.
export function decodeShareStops(raw) {
  if (!raw) return null;
  let compact;
  try {
    compact = JSON.parse(decodeURIComponent(raw));
  } catch {
    return null;
  }
  if (!Array.isArray(compact)) return null;

  const stops = compact
    .slice(0, MAX_SHARED_STOPS)
    .map((c) => {
      if (!c || typeof c !== 'object') return null;
      if (c.t === 'p' && Number.isInteger(c.i) && PANDALS[c.i]) {
        return { id: genId(), type: 'pandal', pandalIndex: c.i };
      }
      if (c.t === 'c' && typeof c.n === 'string' && c.n.trim() && Number.isFinite(c.y) && Number.isFinite(c.x)) {
        return {
          id: genId(),
          type: 'custom',
          name: c.n.trim().slice(0, 120),
          note: typeof c.o === 'string' ? c.o.trim().slice(0, 200) : '',
          lat: c.y,
          lng: c.x,
        };
      }
      return null; // one bad entry doesn't sink the rest of the route
    })
    .filter(Boolean);

  return stops.length > 0 ? stops : null;
}

// Builds the full, ready-to-paste URL for the current stops, or null when
// there's nothing worth sharing.
export function buildShareUrl(stops) {
  const encoded = encodeShareStops(stops);
  if (!encoded) return null;
  return `${window.location.origin}${window.location.pathname}#/route?share=${encoded}`;
}
