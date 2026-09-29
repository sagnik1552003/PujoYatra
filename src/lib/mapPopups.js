import maplibregl from 'maplibre-gl';
import { buildGoogleMapsUrl } from './googleMaps.js';
import { pandalGuidePath } from './pandalGuide.js';

// Pure map/popup-building helpers extracted from PujoMap.jsx — none of these
// close over component state, they just build HTML strings, GeoJSON, and
// MapLibre layer configs from whatever's passed in. Kept together since
// they're all "the pandal popup + nearby-POI layer" concern for the main
// explore map specifically (RoutePlanner.jsx has its own, different popup
// shape — see lib/routeMapHelpers.js).

export function popupHtml(p, inRoute, pandalIndex) {
  let badges = '';
  if (p.m) badges += `<span class="badge marquee">Marquee</span>`;
  if (p.b) badges += `<span class="badge bonedi">Bonedi</span>`;
  if (!p.m && !p.b) badges += `<span class="badge">Sarbojanin</span>`;
  badges += `<span class="badge">${p.ar}</span>`;
  const routeAction = inRoute
    ? `<span class="pp-in-route">✓ In your route</span>`
    : `<button type="button" class="pp-add-route">+ Add to Route</button>`;
  const gmapsUrl = buildGoogleMapsUrl([{ lat: p.lat, lng: p.lng }]);
  const guidePath = pandalGuidePath(pandalIndex);
  return `<div class="pp-name">${p.n}</div>
          <div class="pp-addr">${p.a}</div>
          <div class="pp-badges">${badges}</div>
          <div class="pp-actions">
            ${routeAction}
            ${guidePath ? `<a class="pp-guide" href="${guidePath}">Open guide</a>` : ''}
            <a class="pp-gmaps" href="${gmapsUrl}" target="_blank" rel="noopener noreferrer">View in Google Maps ↗</a>
          </div>`;
}

const POI_LABELS = { restaurant: 'Restaurant', pharmacy: 'Pharmacy', station: 'Station / Metro' };
const POI_BADGE_CLASS = { restaurant: 'marquee', pharmacy: 'bonedi', station: 'station' };

export function poiPopupHtml(name, kind) {
  const label = name || POI_LABELS[kind];
  return `<div class="pp-name" style="font-size:14px;">${label}</div>
          <div class="pp-badges"><span class="badge ${POI_BADGE_CLASS[kind]}">${POI_LABELS[kind]}</span></div>`;
}

export function emptyFC() {
  return { type: 'FeatureCollection', features: [] };
}

// Bounding box of the pandal dataset, excluding the one far-flung outlier
// (Phulia, tagged "Rest of Bengal"), padded a bit — this is the region
// we preload restaurants & pharmacies for, up front, once.
export function computeBBox(pandals) {
  const cityPandals = pandals.filter((p) => p.ar !== 'Rest of Bengal');
  const PAD = 0.035;
  return {
    south: Math.min(...cityPandals.map((p) => p.lat)) - PAD,
    north: Math.max(...cityPandals.map((p) => p.lat)) + PAD,
    west: Math.min(...cityPandals.map((p) => p.lng)) - PAD,
    east: Math.max(...cityPandals.map((p) => p.lng)) + PAD,
  };
}

export function toFeature(el) {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [el.lon, el.lat] },
    properties: {
      name: (el.tags && el.tags.name) || null,
    },
  };
}

// (Re-)adds the restaurant/pharmacy/station sources & layers. Called on the
// initial load and again after every theme swap, since setStyle() wipes them.
export function addPOILayers(
  map,
  { restaurantData, pharmacyData, stationData, restaurantsVisible, pharmaciesVisible, stationsVisible }
) {
  map.addSource('restaurants-src', { type: 'geojson', data: restaurantData });
  map.addSource('pharmacies-src', { type: 'geojson', data: pharmacyData });
  map.addSource('stations-src', { type: 'geojson', data: stationData });

  map.addLayer({
    id: 'restaurants-layer',
    type: 'circle',
    source: 'restaurants-src',
    layout: { visibility: restaurantsVisible ? 'visible' : 'none' },
    paint: {
      'circle-radius': 5,
      'circle-color': '#f0b429',
      'circle-stroke-width': 1.5,
      'circle-stroke-color': '#111111',
    },
  });
  map.addLayer({
    id: 'pharmacies-layer',
    type: 'circle',
    source: 'pharmacies-src',
    layout: { visibility: pharmaciesVisible ? 'visible' : 'none' },
    paint: {
      'circle-radius': 5,
      'circle-color': '#111111',
      'circle-stroke-width': 1.5,
      'circle-stroke-color': '#ffffff',
    },
  });
  map.addLayer({
    id: 'stations-layer',
    type: 'circle',
    source: 'stations-src',
    layout: { visibility: stationsVisible ? 'visible' : 'none' },
    paint: {
      'circle-radius': 5.5,
      'circle-color': '#2f6f9e',
      'circle-stroke-width': 1.5,
      'circle-stroke-color': '#ffffff',
    },
  });
}

const POI_LAYER_KIND = {
  'restaurants-layer': 'restaurant',
  'pharmacies-layer': 'pharmacy',
  'stations-layer': 'station',
};

// Delegated layer events survive setStyle() as long as a layer with the same
// id exists again, so these only need to be bound once, ever.
export function bindPOIEvents(map) {
  Object.keys(POI_LAYER_KIND).forEach((id) => {
    map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', id, () => (map.getCanvas().style.cursor = ''));
    map.on('click', id, (e) => {
      const f = e.features[0];
      new maplibregl.Popup({ offset: 10, maxWidth: '200px' })
        .setLngLat(f.geometry.coordinates)
        .setHTML(poiPopupHtml(f.properties.name, POI_LAYER_KIND[id]))
        .addTo(map);
    });
  });
}

export class LocateControl {
  constructor(onClick) {
    this.onClick = onClick;
  }
  onAdd(mapRef) {
    this._map = mapRef;
    const container = document.createElement('div');
    container.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.title = 'Show my location';
    btn.style.display = 'flex';
    btn.style.alignItems = 'center';
    btn.style.justifyContent = 'center';
    // `currentColor` + `color: var(--ink)` (rather than a hardcoded stroke)
    // so the icon actually flips with the theme instead of going invisible
    // on a dark button.
    btn.style.color = 'var(--ink)';
    btn.style.transition = 'color var(--dur-base) var(--ease-out)';
    btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <circle cx="12" cy="12" r="3"/>
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>
    </svg>`;
    btn.onclick = this.onClick;
    container.appendChild(btn);
    this._container = container;
    return container;
  }
  onRemove() {
    this._container.parentNode.removeChild(this._container);
    this._map = undefined;
  }
}
