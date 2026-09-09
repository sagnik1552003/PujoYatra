// Route geometry is deliberately isolated behind this one function. Today
// it just connects the stops with a straight line — no road routing, no
// invented distance/duration, because we don't have a routing backend wired
// up yet. When we do (OSRM / OpenRouteService / our own backend), only this
// file needs to change: swap the body for a `fetch()` to that service and
// keep returning the same shape. Every caller already awaits this and only
// reads `.geometry` / `.distanceMeters` / `.durationSeconds`, so nothing
// downstream (the map layer, the summary panel) needs to know which one it's
// getting.
//
// points: [{ lat, lng }, ...] in stop order.
export async function getRouteGeometry(points) {
  const valid = points.filter((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng));

  if (valid.length < 2) {
    return { geometry: null, distanceMeters: null, durationSeconds: null, source: 'straight-line' };
  }

  return {
    geometry: {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: valid.map((p) => [p.lng, p.lat]),
      },
    },
    // Unknown until a real routing backend is plugged in — never fabricated.
    distanceMeters: null,
    durationSeconds: null,
    source: 'straight-line',
  };
}
