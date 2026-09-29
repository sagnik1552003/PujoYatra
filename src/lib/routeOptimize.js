// Determines the shortest *visiting order* for a set of stops — a
// different question from lib/routeGeometry.js's "what does the route
// between these stops, in this order, actually look like on the road
// network". This calls OSRM's Trip service (the same free public demo
// instance routeGeometry.js already uses for /route — no API key, no
// cost, no new backend), which solves the travelling-salesman ordering
// itself on the real road network rather than a straight-line
// approximation.
//
// This file only answers "what order should these be visited in" — it
// deliberately doesn't return geometry for callers to draw, so
// routeGeometry.js stays the *only* place that computes what's actually
// shown on the map. The caller should reorder its stops with the result,
// then let the existing render pipeline redraw normally (which re-fetches
// a real /route through the new order, same as any other stop-order
// change — drag-reorder, add, remove).
const OSRM_TRIP_ENDPOINT = 'https://router.project-osrm.org/trip/v1/driving';

function toCoordString(points) {
  return points.map((p) => `${p.lng},${p.lat}`).join(';');
}

// One Trip request. `points[0]` is always treated as the fixed start when
// `fixStart` is true (OSRM's `source=first` means literally "the first
// coordinate in this request", not any particular stop's identity — the
// caller is responsible for putting the right point first). Returns
// { order, distanceMeters } — `order` a permutation of `points`' indices
// in visiting order — or null on any failure.
async function requestTrip(points, { fixStart, fixEnd }) {
  try {
    const params = new URLSearchParams({
      roundtrip: 'false', // an open path (start -> ... -> end), not a loop back to the start
      source: fixStart ? 'first' : 'any',
      destination: fixEnd ? 'last' : 'any',
      overview: 'false', // only the visiting order/distance is wanted, not geometry — see header comment
    });
    const res = await fetch(`${OSRM_TRIP_ENDPOINT}/${toCoordString(points)}?${params.toString()}`);
    if (!res.ok) throw new Error(`OSRM trip responded ${res.status}`);
    const data = await res.json();
    const trip = data.trips && data.trips[0];
    if (data.code !== 'Ok' || !trip || !Array.isArray(data.waypoints) || data.waypoints.length !== points.length) {
      throw new Error('OSRM returned no trip');
    }

    // waypoints[i] describes points[i]'s placement in the optimized trip;
    // waypoint_index is its 0-based position in visiting order.
    const order = data.waypoints
      .map((wp, originalIndex) => ({ originalIndex, tripIndex: wp.waypoint_index }))
      .sort((a, b) => a.tripIndex - b.tripIndex)
      .map((w) => w.originalIndex);

    return { order, distanceMeters: trip.distance };
  } catch {
    return null; // network error, rate limit, no route found — fail soft
  }
}

// `points`: [{ lat, lng }, ...] in the CURRENT visiting order.
// `fixStart`/`fixEnd`: pin the first/last point of that order in place —
// the solver only reorders what's between them. Both false asks for the
// overall shortest open path with any start and any end.
//
// Returns a permutation of `points`' indices in optimized visiting order,
// or null on any failure (network error, fewer than 3 points) — callers
// must fail soft and keep the existing order, never guess one.
export async function getOptimizedOrder(points, { fixStart = false, fixEnd = false } = {}) {
  const valid = points.filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng));
  if (valid.length < 3 || valid.length !== points.length) return null;

  if (fixStart || fixEnd) {
    // OSRM supports these three combinations (source/destination each
    // 'first'/'last' or 'any') directly, in one request.
    const result = await requestTrip(valid, { fixStart, fixEnd });
    return result ? result.order : null;
  }

  // Neither fixed: OSRM's public Trip service has no "free start, free
  // end" open-path mode — roundtrip=false with source=any&destination=any
  // is rejected outright ("NotImplemented"), confirmed against the live
  // demo server. The workaround: ask it "what's the best trip if THIS
  // stop is the start" for every stop (source=first, destination=any,
  // with that stop rotated to the front of the request), then keep
  // whichever candidate has the shortest total distance. One request per
  // stop, run in parallel — fine at the stop-list sizes this app deals
  // with (a pandal-hopping route, not a delivery run).
  const candidates = await Promise.all(
    valid.map(async (_, startIndex) => {
      const rotated = [valid[startIndex], ...valid.filter((_, i) => i !== startIndex)];
      const originalIndexOf = [startIndex, ...valid.map((_, i) => i).filter((i) => i !== startIndex)];
      const result = await requestTrip(rotated, { fixStart: true, fixEnd: false });
      if (!result) return null;
      return { distanceMeters: result.distanceMeters, order: result.order.map((i) => originalIndexOf[i]) };
    })
  );
  const best = candidates.filter(Boolean).sort((a, b) => a.distanceMeters - b.distanceMeters)[0];
  return best ? best.order : null;
}
