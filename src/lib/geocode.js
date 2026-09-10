// Free, no-key forward geocoding for the Route Planner's "enter an address"
// custom-stop flow — via OpenStreetMap's Nominatim. Same "free public APIs,
// no paid service" rule this app already follows for routing (OSRM,
// routeGeometry.js) and POIs (Overpass, stations.js): Nominatim is the OSM
// ecosystem's own geocoder, not a second paid provider like Google's.
// Deliberately its own module — same spirit as stations.js — so this stays
// independently safe to change.
import PANDALS from '../data/pandals.json';

// Nominatim's `viewbox` *biases* results toward this box rather than
// restricting to it (no `bounded=1`) — someone might genuinely mean an
// address outside it, and the dataset itself has a "Rest of Bengal" area.
function computeViewbox() {
  const cityPandals = PANDALS.filter((p) => p.ar !== 'Rest of Bengal');
  const PAD = 0.5;
  const south = Math.min(...cityPandals.map((p) => p.lat)) - PAD;
  const north = Math.max(...cityPandals.map((p) => p.lat)) + PAD;
  const west = Math.min(...cityPandals.map((p) => p.lng)) - PAD;
  const east = Math.max(...cityPandals.map((p) => p.lng)) + PAD;
  return `${west},${north},${east},${south}`; // Nominatim order: left,top,right,bottom
}

// The same address searched twice in a session (e.g. re-opening the
// popover to fix a typo in the name) shouldn't cost a second round trip.
const cache = new Map();

function shortenLabel(displayName) {
  // Nominatim's display_name is the full address chain (house number through
  // country) — the first 3 segments are plenty to tell results apart and to
  // suggest as a stop name; the full string is kept too, for a title/tooltip.
  return displayName.split(',').slice(0, 3).join(',').trim();
}

// Returns [{ label, shortLabel, lat, lng }, ...], closest/most-relevant
// match first, or [] on no matches *or* any failure (network, rate-limited)
// — callers treat an empty array as "nothing found," never an error to
// surface loudly, matching how routeGeometry.js/stations.js fail soft.
export async function geocodeAddress(query) {
  const q = query.trim();
  if (!q) return [];
  if (cache.has(q)) return cache.get(q);

  const params = new URLSearchParams({
    format: 'jsonv2',
    q,
    limit: '5',
    viewbox: computeViewbox(),
  });

  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error('bad response ' + res.status);
    const json = await res.json();
    const results = json
      .map((r) => ({
        label: r.display_name,
        shortLabel: shortenLabel(r.display_name),
        lat: parseFloat(r.lat),
        lng: parseFloat(r.lon),
      }))
      .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng));
    cache.set(q, results);
    return results;
  } catch {
    return [];
  }
}
