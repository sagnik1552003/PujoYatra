// Encodes/decodes a route's stops into a URL-shareable string. This app has
// no backend (see CLAUDE.md) — there's nowhere to hand a route a short id
// and look it up later, so "sharing a route" means the *whole* route rides
// in the link itself, as a `?share=` query param on the route planner URL.
//
// Stops travel in a compact shape, not their full app-internal shape, and
// the whole thing is base64url-encoded rather than percent-encoded JSON —
// percent-encoding roughly triples the size of JSON's punctuation (`{`,
// `"`, `:`, `,` each become 3 characters), where base64url only costs the
// usual ~33% over raw bytes and needs no further escaping (its alphabet —
// A-Z a-z 0-9 - _ — is already URL-safe). Three pandal stops shrink from
// ~140 characters of `%7B%22t%22...` to about a dozen.
//   pandal stop  -> bare index, e.g. 5           (no wrapping object at all)
//   custom stop  -> { n, o?, y, x } — `o` (note) omitted when empty, and
//                   coordinates rounded to 5 decimal places (~1m — plenty
//                   for a route you're walking, and much shorter than a
//                   raw float's 15+ significant digits)
// No `id` — decodeShareStops mints fresh ones (see genId in RouteContext),
// since the id is only ever meaningful to the browser that owns it.
import PANDALS from '../data/pandals.json';
import { genId } from '../context/RouteContext.jsx';

const MAX_SHARED_STOPS = 60; // generous; a real pandal-hop route is a handful of stops

function round5(n) {
  return Math.round(n * 1e5) / 1e5;
}

// btoa() only accepts a "binary string" (one char = one byte, 0-255) — going
// through TextEncoder first is what makes this safe for custom-stop names
// in Bengali or any other non-Latin1 script, unlike the classic (and now
// discouraged) btoa(unescape(encodeURIComponent(str))) trick.
function toBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64url) {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function encodeShareStops(stops) {
  if (!Array.isArray(stops) || stops.length === 0) return null;
  const compact = stops
    .slice(0, MAX_SHARED_STOPS)
    .map((s) => {
      if (s.type === 'pandal' && Number.isInteger(s.pandalIndex)) return s.pandalIndex;
      if (s.type === 'custom' && Number.isFinite(s.lat) && Number.isFinite(s.lng)) {
        const entry = { n: s.name, y: round5(s.lat), x: round5(s.lng) };
        if (s.note) entry.o = s.note;
        return entry;
      }
      return null;
    })
    .filter((v) => v !== null);
  if (compact.length === 0) return null;
  return toBase64Url(JSON.stringify(compact));
}

// Returns a fresh, ready-to-use stops array, or null if `raw` is missing,
// malformed, or decodes to nothing valid (a hand-edited or corrupted link) —
// callers treat null as "there's nothing to import", not an error to surface.
export function decodeShareStops(raw) {
  if (!raw) return null;
  let compact;
  try {
    compact = JSON.parse(fromBase64Url(raw));
  } catch {
    return null;
  }
  if (!Array.isArray(compact)) return null;

  const stops = compact
    .slice(0, MAX_SHARED_STOPS)
    .map((c) => {
      if (typeof c === 'number' && Number.isInteger(c) && PANDALS[c]) {
        return { id: genId(), type: 'pandal', pandalIndex: c };
      }
      if (c && typeof c === 'object' && typeof c.n === 'string' && c.n.trim() && Number.isFinite(c.y) && Number.isFinite(c.x)) {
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
