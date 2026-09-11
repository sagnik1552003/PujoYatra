// Google's web/app "Open in Maps" deep link — no API key, no request from
// this app, just a URL the browser hands off to Google Maps. Distinct from
// the routeGeometry.js constraint against using Google as *our* routing
// backend: this doesn't compute anything here, it just lets the visitor
// leave for real turn-by-turn navigation — including a real walking
// profile, which the free OSRM demo router this app uses can't offer (see
// routeGeometry.js's header comment). Defaults to walking for multi-point
// routes for that reason: pandal-hopping is a walking activity, even
// though our own drawn route line is necessarily a driving-profile
// approximation. Shared by PujoMap.jsx (a single pandal's popup) and
// RoutePlanner.jsx (a whole route) — same URL scheme either way, just a
// different number of points.
//
// `points` is `[{lat,lng}, ...]` in visit order; returns null if empty.
export function buildGoogleMapsUrl(points) {
  if (!points || points.length === 0) return null;
  // The web directions link only reliably carries a bounded number of stops
  // — cap generously rather than ever hand back a broken-looking URL.
  const MAX_POINTS = 25;
  const capped = points.length > MAX_POINTS ? points.slice(0, MAX_POINTS) : points;
  const fmt = (p) => `${p.lat},${p.lng}`;

  if (capped.length === 1) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fmt(capped[0]))}`;
  }
  const params = new URLSearchParams({
    api: '1',
    origin: fmt(capped[0]),
    destination: fmt(capped[capped.length - 1]),
    travelmode: 'walking',
  });
  const waypoints = capped.slice(1, -1).map(fmt).join('|');
  if (waypoints) params.set('waypoints', waypoints);
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
