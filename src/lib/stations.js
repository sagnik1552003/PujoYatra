// Nearby-metro/rail-station support for the Route Planner's optional
// "route via stations" feature. Deliberately its own module — same spirit
// as routeGeometry.js — rather than reusing PujoMap.jsx's Overpass call for
// the main map's station POI layer, so that feature (and this one) stay
// independently safe to change; see CLAUDE.md's "don't rewrite PujoMap.jsx"
// constraint. It does share lib/overpass.js's queryOverpass() with
// PujoMap.jsx, but that's just the raw HTTP-with-fallback-mirrors
// transport — each file still builds its own query and processes its own
// result independently.
import PANDALS from '../data/pandals.json';
import { queryOverpass } from './overpass.js';

function computeBBox() {
  const cityPandals = PANDALS.filter((p) => p.ar !== 'Rest of Bengal');
  const PAD = 0.035;
  return {
    south: Math.min(...cityPandals.map((p) => p.lat)) - PAD,
    north: Math.max(...cityPandals.map((p) => p.lat)) + PAD,
    west: Math.min(...cityPandals.map((p) => p.lng)) - PAD,
    east: Math.max(...cityPandals.map((p) => p.lng)) + PAD,
  };
}

// One fetch is plenty for the lifetime of the page — stations don't move,
// and there's no reason to hit Overpass again just because the toggle was
// flicked off and on.
let cache = null;

// Returns [{ lat, lng, name }, ...] for railway stations, halts, and subway
// stops within the same city bbox the main map preloads POIs for. Never
// throws — an Overpass failure (rate limit, network) just means the
// route-via-stations feature quietly has nothing to offer, exactly like the
// main map's own POI layer degrades on the same failure.
export async function fetchStations() {
  if (cache) return cache;
  const bbox = computeBBox();
  const bboxStr = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`;
  const query = `[out:json][timeout:50];(
    node["railway"="station"](${bboxStr});
    node["railway"="halt"](${bboxStr});
    node["station"="subway"](${bboxStr});
  );out body;`;

  const json = await queryOverpass(query);
  if (!json) return [];
  cache = json.elements
    .filter((el) => typeof el.lat === 'number' && typeof el.lon === 'number')
    .map((el) => ({ lat: el.lat, lng: el.lon, name: (el.tags && el.tags.name) || 'Station' }));
  return cache;
}

function haversineMeters(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// Legs shorter than this aren't worth detouring through a station for.
const MIN_LEG_METERS = 900;
// How much extra distance (station-in vs. direct) is still "a reasonable
// detour" — past this, inserting the station would make the leg worse, not
// better, so it's skipped for that leg.
const MAX_DETOUR_METERS = 1800;
// A candidate station has to sit meaningfully apart from both leg endpoints
// — otherwise "detour via the station 40m from where you already are" is a
// useless suggestion, not a real waypoint.
const MIN_CLEARANCE_METERS = 200;

// Given the ordered points a route would otherwise connect directly, looks
// at each leg and — where a nearby station makes for a reasonable detour —
// inserts that station as a waypoint on that leg. This is a plain geometric
// heuristic (closest station to the leg that doesn't blow up the distance
// too much); it does NOT attempt real multi-modal transit routing (no
// transfer times, no line info, no "faster by metro" claim) — it just tells
// the road router "pass near this station," which is honest about what it
// is: a suggestion for someone who plans to hop on the metro for part of
// the trip, not a computed transit itinerary.
//
// Returns { points, insertions } — `points` is the expanded list to hand to
// getRouteGeometry(), `insertions` is the list of stations that were
// actually used (for markers + the route-info readout).
export function insertNearbyStations(points, stations) {
  if (!stations || stations.length === 0 || points.length < 2) {
    return { points, insertions: [] };
  }

  const out = [points[0]];
  const insertions = [];

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const legMeters = haversineMeters(a, b);

    if (legMeters >= MIN_LEG_METERS) {
      let best = null;
      let bestDetour = Infinity;
      for (const st of stations) {
        const da = haversineMeters(a, st);
        const db = haversineMeters(st, b);
        if (da < MIN_CLEARANCE_METERS || db < MIN_CLEARANCE_METERS) continue;
        const detour = da + db - legMeters;
        if (detour < bestDetour) {
          bestDetour = detour;
          best = st;
        }
      }
      if (best && bestDetour <= MAX_DETOUR_METERS) {
        out.push(best);
        insertions.push(best);
      }
    }

    out.push(b);
  }

  return { points: out, insertions };
}
