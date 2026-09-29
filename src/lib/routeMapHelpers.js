import { PANDALS } from './pandals.js';
import { buildGoogleMapsUrl } from './googleMaps.js';
import { pandalGuidePath } from './pandalGuide.js';

// Pure map/popup/layer helpers extracted from RoutePlanner.jsx — none close
// over component state. Kept separate from lib/mapPopups.js (PujoMap's
// equivalents) since the two pages' popups have a genuinely different shape
// (a route stop's popup shows Remove/Edit actions and a stop number; the
// explore map's shows Add to Route) even though the visual language matches.

export const ROUTE_SRC = 'route-line-src';
export const ROUTE_CASING = 'route-line-casing';
export const ROUTE_LAYER = 'route-line-layer';

// Custom stops carry a visitor-typed name/note straight into a
// Popup#setHTML() call below — unlike everything else that goes through
// innerHTML on this page (pandal names, station names), that text isn't
// from our own trusted dataset, so it has to be escaped before it can be
// treated as markup.
export function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Popup content for a numbered route pin — same visual language as the
// pandal popup on the main map (pp-name/pp-addr/pp-badges/pp-actions), so
// clicking a stop already on the route feels like the same "learn more
// about this pandal" moment, not a different UI. Pandal stops show the
// full dataset record (address + marquee/bonedi/area badges); custom stops
// show the note the visitor entered, plus an Edit action the plain popup
// on the main map doesn't need.
export function routeStopPopupHtml(stop, loc) {
  const isCustom = stop.type === 'custom';
  let addr = '';
  let badges = '';
  if (isCustom) {
    addr = stop.note || 'Custom stop';
  } else {
    const p = PANDALS[stop.pandalIndex];
    if (p) {
      addr = p.a;
      if (p.m) badges += `<span class="badge marquee">Marquee</span>`;
      if (p.b) badges += `<span class="badge bonedi">Bonedi</span>`;
      if (!p.m && !p.b) badges += `<span class="badge">Sarbojanin</span>`;
      badges += `<span class="badge">${escapeHtml(p.ar)}</span>`;
    }
  }
  const gmapsUrl = buildGoogleMapsUrl([{ lat: loc.lat, lng: loc.lng }]);
  const guidePath = isCustom ? null : pandalGuidePath(stop.pandalIndex);
  return `<div class="pp-name">${escapeHtml(loc.name)}</div>
          <div class="pp-addr">${escapeHtml(addr)}</div>
          ${badges ? `<div class="pp-badges">${badges}</div>` : ''}
          <div class="pp-actions">
            ${isCustom ? '<button type="button" class="pp-edit-route">Edit stop</button>' : ''}
            <button type="button" class="pp-remove-route">✕ Remove from route</button>
            ${guidePath ? `<a class="pp-guide" href="${guidePath}">Open guide</a>` : ''}
            <a class="pp-gmaps" href="${gmapsUrl}" target="_blank" rel="noopener noreferrer">View in Google Maps ↗</a>
          </div>`;
}

// Two layers: a soft dark casing (only visible for a real routed path — it's
// what makes the gold line read as "highlighted" rather than just colored),
// and the line itself. Both start in the plain "straight line" look;
// paintRouteLine() switches them to the highlighted style once OSRM actually
// returns a road route, and back if it ever falls back.
export function addRouteLineLayer(map) {
  map.addSource(ROUTE_SRC, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({
    id: ROUTE_CASING,
    type: 'line',
    source: ROUTE_SRC,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#1c1712', 'line-width': 8, 'line-opacity': 0 },
  });
  map.addLayer({
    id: ROUTE_LAYER,
    type: 'line',
    source: ROUTE_SRC,
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': '#1c1712',
      'line-width': 3,
      'line-dasharray': [0.01, 1.6], // a fine dotted line — reads as "as the crow flies", not a real road route
    },
  });
}

// Applies the "this is a real, highlighted shortest path" look once OSRM
// actually returns one, or reverts to the plain dotted placeholder look
// when we only have a straight-line fallback.
export function paintRouteLine(map, isReal) {
  map.setPaintProperty(ROUTE_CASING, 'line-opacity', isReal ? 0.22 : 0);
  map.setPaintProperty(ROUTE_LAYER, 'line-color', isReal ? '#e2a121' : '#1c1712');
  map.setPaintProperty(ROUTE_LAYER, 'line-width', isReal ? 5 : 3);
  map.setPaintProperty(ROUTE_LAYER, 'line-dasharray', isReal ? undefined : [0.01, 1.6]);
}
