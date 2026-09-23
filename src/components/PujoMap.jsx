import { useEffect, useRef, useState, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { PANDALS } from '../lib/pandals.js';
import { MAP_STYLES, getInitialTheme } from '../lib/theme.js';
import { queryOverpass } from '../lib/overpass.js';
import { buildGoogleMapsUrl } from '../lib/googleMaps.js';
import { pandalGuidePath } from '../lib/pandalGuide.js';
import { useRoute } from '../context/RouteContext.jsx';

// Bounding box of the pandal dataset, excluding the one far-flung outlier
// (Phulia, tagged "Rest of Bengal"), padded a bit — this is the region
// we preload restaurants & pharmacies for, up front, once.
function computeBBox(pandals) {
  const cityPandals = pandals.filter((p) => p.ar !== 'Rest of Bengal');
  const PAD = 0.035;
  return {
    south: Math.min(...cityPandals.map((p) => p.lat)) - PAD,
    north: Math.max(...cityPandals.map((p) => p.lat)) + PAD,
    west: Math.min(...cityPandals.map((p) => p.lng)) - PAD,
    east: Math.max(...cityPandals.map((p) => p.lng)) + PAD,
  };
}

function popupHtml(p, inRoute, pandalIndex) {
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

function poiPopupHtml(name, kind) {
  const label = name || POI_LABELS[kind];
  return `<div class="pp-name" style="font-size:14px;">${label}</div>
          <div class="pp-badges"><span class="badge ${POI_BADGE_CLASS[kind]}">${POI_LABELS[kind]}</span></div>`;
}

function emptyFC() {
  return { type: 'FeatureCollection', features: [] };
}

// Desktop keeps the panel open by default (matching the old always-visible
// layout); mobile keeps starting collapsed, same as before. Read once at
// mount, same convention as getInitialTheme — it doesn't need to track
// resizes, just avoid surprising either breakpoint on first paint.
function getInitialMenuOpen() {
  return typeof window !== 'undefined' && window.matchMedia('(min-width: 641px)').matches;
}

function isMobileViewport() {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches;
}

// (Re-)adds the restaurant/pharmacy/station sources & layers. Called on the
// initial load and again after every theme swap, since setStyle() wipes them.
function addPOILayers(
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
function bindPOIEvents(map) {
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

function toFeature(el) {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [el.lon, el.lat] },
    properties: {
      name: (el.tags && el.tags.name) || null,
    },
  };
}

class LocateControl {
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

export default function PujoMap() {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerObjsRef = useRef([]);
  const userLocationMarkerRef = useRef(null);
  const location = useLocation();

  // Landing page's "Explore" link on a featured pandal (Landing.jsx's
  // showcase section) passes its PANDALS index as ?pandal=<index> so the map
  // can fly to and highlight that exact record on open. Read once at mount
  // (into a ref, not state) — it only matters for the map-init effect's
  // one-time 'load' handler below, by which point markers exist; nothing
  // here needs to react to it changing later.
  const initialPandalIdxRef = useRef((() => {
    const raw = new URLSearchParams(location.search).get('pandal');
    const idx = raw === null ? NaN : parseInt(raw, 10);
    return Number.isInteger(idx) && idx >= 0 && idx < PANDALS.length ? idx : null;
  })());

  const { stops, addPandalStop } = useRoute();
  // Popups are built once (on map load) but can be reopened at any later
  // time, so their "already in route?" check needs to read live state —
  // a ref, not the `stops` array closed over back when the popup was made.
  const stopsRef = useRef(stops);
  useEffect(() => {
    stopsRef.current = stops;
  }, [stops]);

  const areas = useMemo(() => [...new Set(PANDALS.map((p) => p.ar))].sort(), []);

  const [area, setArea] = useState('');
  const [marquee, setMarquee] = useState(false);
  const [bonedi, setBonedi] = useState(false);
  const [query, setQuery] = useState('');
  const [restaurants, setRestaurants] = useState(false);
  const [pharmacies, setPharmacies] = useState(false);
  const [stations, setStations] = useState(false);
  const [shownCount, setShownCount] = useState(PANDALS.length);
  // trailing ellipsis is animated by .poi-hint.loading::after in CSS
  const [poiHint, setPoiHint] = useState('Loading restaurants, pharmacies & stations for the whole city');
  const [poiHintErr, setPoiHintErr] = useState(false);
  const [poiReady, setPoiReady] = useState(false);
  const [poiStatus, setPoiStatus] = useState('');
  const [searchMessage, setSearchMessage] = useState('');
  const [menuOpen, setMenuOpen] = useState(getInitialMenuOpen);
  const [theme, setTheme] = useState(getInitialTheme);

  // ---------- "suggest a missing pandal" flow ----------
  // 'idle' -> 'placing' (waiting for a map tap) -> 'form' (pin dropped,
  // details form open) -> 'success' (summary ready to copy/share)
  const [suggestMode, setSuggestMode] = useState('idle');
  const [suggestLatLng, setSuggestLatLng] = useState(null);
  const [suggestName, setSuggestName] = useState('');
  const [suggestArea, setSuggestArea] = useState('');
  const [suggestAddress, setSuggestAddress] = useState('');
  const [suggestMarquee, setSuggestMarquee] = useState(false);
  const [suggestBonedi, setSuggestBonedi] = useState(false);
  const [suggestNotes, setSuggestNotes] = useState('');
  const [toast, setToast] = useState('');

  const suggestMarkerRef = useRef(null);
  const suggestNameInputRef = useRef(null);
  const toastTimerRef = useRef(null);

  const searchTimerRef = useRef(null);
  const preloadPOIsRef = useRef(null); // set inside the map-init effect, callable from the retry button below
  const activePopupRef = useRef(null);
  const popupHoverTimerRef = useRef(null);
  const lastPopupCloseRef = useRef(0);
  const supportsHoverRef = useRef(false);
  const isFirstThemeRunRef = useRef(true);
  const restaurantDataRef = useRef(emptyFC());
  const pharmacyDataRef = useRef(emptyFC());
  const stationDataRef = useRef(emptyFC());
  const restaurantsRef = useRef(false);
  const pharmaciesRef = useRef(false);
  const stationsRef = useRef(false);

  // ---------- apply filters to markers ----------
  const applyFilters = (filterState) => {
    const q = filterState.q.trim().toLowerCase();
    let shown = 0;
    const hits = [];
    markerObjsRef.current.forEach((m) => {
      const p = m._pandal;
      // Visibility is driven only by the explicit filters — area/marquee/
      // bonedi. Search never hides anything; it only highlights a match.
      let ok = true;
      if (filterState.area && p.ar !== filterState.area) ok = false;
      if (filterState.marquee && !p.m) ok = false;
      if (filterState.bonedi && !p.b) ok = false;
      const matchesQuery = !q || p.n.toLowerCase().includes(q) || p.a.toLowerCase().includes(q);
      m._el.classList.toggle('hidden', !ok);
      m._el.classList.toggle('search-hit', ok && !!q && matchesQuery);
      if (ok) {
        shown++;
        if (q && matchesQuery) hits.push(m);
      }
    });
    setShownCount(shown);

    if (!q) {
      setSearchMessage('');
      return;
    }
    if (hits.length === 0) {
      setSearchMessage(`No pandals found for “${filterState.q.trim()}”.`);
      return;
    }
    setSearchMessage('');

    const map = mapRef.current;
    if (!map) return;
    if (hits.length === 1) {
      map.flyTo({ center: hits[0].getLngLat(), zoom: Math.max(map.getZoom(), 15), speed: 0.9 });
    } else {
      const bounds = hits.reduce(
        (b, m) => b.extend(m.getLngLat()),
        new maplibregl.LngLatBounds(hits[0].getLngLat(), hits[0].getLngLat())
      );
      map.fitBounds(bounds, { padding: 90, maxZoom: 15, duration: 600 });
    }
  };

  // ---------- init map (once) ----------
  useEffect(() => {
    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: MAP_STYLES[theme],
      center: [88.365, 22.565],
      zoom: 12,
      minZoom: 10,
      maxZoom: 19,
      attributionControl: { compact: true },
    });
    mapRef.current = map;

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    map.addControl(new LocateControl(() => locateUser()), 'bottom-right');
    bindPOIEvents(map);

    function locateUser() {
      if (!navigator.geolocation) {
        setPoiStatus('Geolocation not supported by this browser.');
        return;
      }
      setPoiStatus('· locating…');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          if (userLocationMarkerRef.current) userLocationMarkerRef.current.remove();
          const el = document.createElement('div');
          el.className = 'user-location';
          el.innerHTML = '<div class="pulse"></div><div class="dot"></div>';
          userLocationMarkerRef.current = new maplibregl.Marker({ element: el })
            .setLngLat([longitude, latitude])
            .addTo(map);
          map.flyTo({ center: [longitude, latitude], zoom: 15 });
          setPoiStatus('');
        },
        () => {
          setPoiStatus('· could not get your location — check browser permissions');
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    }

    function buildMarkers() {
      // Fine-pointer, hover-capable devices (mouse/trackpad) get details on
      // hover; touch devices — which have no hover — fall back to tap.
      supportsHoverRef.current =
        typeof window !== 'undefined' &&
        window.matchMedia('(hover: hover) and (pointer: fine)').matches;

      PANDALS.forEach((p, idx) => {
        const el = document.createElement('div');
        let cls = 'pandal-pin';
        if (p.m) cls += ' marquee';
        if (p.b) cls += ' bonedi';
        el.className = cls;
        el.innerHTML = '<div class="pin-body"><span class="pin-photo"></span></div>';

        const isInRoute = () => stopsRef.current.some((s) => s.type === 'pandal' && s.pandalIndex === idx);
        let lastInRoute = isInRoute();

        const popup = new maplibregl.Popup({
          offset: 16,
          maxWidth: window.innerWidth < 480 ? '78vw' : '240px',
          closeButton: !supportsHoverRef.current,
        }).setHTML(popupHtml(p, lastInRoute, idx));

        const wireAddButton = () => {
          const btn = popup.getElement()?.querySelector('.pp-add-route');
          if (btn) {
            btn.onclick = () => {
              addPandalStop(idx);
              lastInRoute = true;
              popup.setHTML(popupHtml(p, true, idx));
              wireAddButton(); // content just got swapped — re-attach isn't
              // needed once "in route" (no button left), but keeps this
              // correct if that ever changes.
            };
          }
        };
        wireAddButton();

        // Now that the popup holds a real button, the mouse has to travel
        // from the marker up into the popup to click it — crossing empty
        // space along the way. A bare mouseleave-closes-immediately would
        // close the popup mid-journey, before the click ever lands. Give it
        // a brief grace period, and cancel it if the pointer lands on the
        // popup itself instead of the map. (Only relevant on hover-capable
        // devices — touch uses the marker's own click-to-toggle popup.)
        let closeTimer;
        let popupHoverWired = false;

        // Re-render the popup's content at open time — but only when route
        // membership actually changed since it was built (e.g. added from
        // the route page's search) — otherwise this needlessly swaps out the
        // DOM node under whatever the user is about to click. Also where the
        // popup's own hover-grace listeners get attached, exactly once ever
        // (its container element is reused across opens, so wiring these on
        // every open would pile up duplicate listeners).
        popup.on('open', () => {
          const now = isInRoute();
          if (now !== lastInRoute) {
            lastInRoute = now;
            popup.setHTML(popupHtml(p, now, idx));
          }
          wireAddButton();
          if (supportsHoverRef.current && !popupHoverWired) {
            const popupEl = popup.getElement();
            if (popupEl) {
              popupHoverWired = true;
              popupEl.addEventListener('mouseenter', () => clearTimeout(closeTimer));
              popupEl.addEventListener('mouseleave', scheduleClose);
            }
          }
        });

        const marker = new maplibregl.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(map);

        marker._pandal = p;
        marker._el = el;
        markerObjsRef.current.push(marker);

        function scheduleClose() {
          clearTimeout(popupHoverTimerRef.current);
          clearTimeout(closeTimer);
          // 200ms wasn't consistently enough: the "+ Add to Route" button is
          // the *last* row in the popup (name → address → badges → button),
          // and when MapLibre flips the popup to open below the marker
          // instead of above (no room above it — e.g. markers near the top
          // of the viewport), that button ends up furthest from the cursor's
          // starting point, not closest. The grace period only needs to
          // survive the trip from marker to *any* part of the popup (the
          // popup's own mouseenter cancels this once reached), so widening
          // it doesn't make clicking feel sluggish — it just stops
          // intermittently closing mid-journey on the longer path.
          closeTimer = setTimeout(() => {
            popup.remove();
            if (activePopupRef.current === popup) activePopupRef.current = null;
            lastPopupCloseRef.current = Date.now();
          }, 350);
        }

        if (supportsHoverRef.current) {
          const openPopup = () => {
            clearTimeout(popupHoverTimerRef.current);
            clearTimeout(closeTimer);
            if (activePopupRef.current && activePopupRef.current !== popup) {
              activePopupRef.current.remove();
            }
            // Skip the delay if another popup just closed — feels instant
            // when scanning across nearby markers, per tooltip conventions.
            const delay = Date.now() - lastPopupCloseRef.current < 400 ? 0 : 110;
            popupHoverTimerRef.current = setTimeout(() => {
              popup.setLngLat([p.lng, p.lat]).addTo(map);
              activePopupRef.current = popup;
            }, delay);
          };
          el.addEventListener('mouseenter', openPopup);
          el.addEventListener('mouseleave', scheduleClose);
        } else {
          marker.setPopup(popup);
        }
      });
    }

    async function preloadPOIs() {
      const bbox = computeBBox(PANDALS);
      const bboxStr = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`;
      const query = `[out:json][timeout:50];(
        node["amenity"="restaurant"](${bboxStr});
        node["amenity"="pharmacy"](${bboxStr});
        node["railway"="station"](${bboxStr});
        node["railway"="halt"](${bboxStr});
        node["station"="subway"](${bboxStr});
      );out body;`;

      const json = await queryOverpass(query);
      if (!json) {
        setPoiHint('Could not load restaurants, pharmacies & stations from OpenStreetMap right now.');
        setPoiHintErr(true);
        return;
      }

      const restaurantFC = emptyFC();
      const pharmacyFC = emptyFC();
      const stationFC = emptyFC();
      json.elements.forEach((el) => {
        if (typeof el.lat !== 'number' || typeof el.lon !== 'number') return;
        const tags = el.tags || {};
        const f = toFeature(el);
        if (tags.amenity === 'restaurant') restaurantFC.features.push(f);
        else if (tags.amenity === 'pharmacy') pharmacyFC.features.push(f);
        else if (tags.railway === 'station' || tags.railway === 'halt' || tags.station === 'subway') {
          stationFC.features.push(f);
        }
      });

      // kept so the layers can be rebuilt after a theme swap re-styles the map
      restaurantDataRef.current = restaurantFC;
      pharmacyDataRef.current = pharmacyFC;
      stationDataRef.current = stationFC;
      map.getSource('restaurants-src').setData(restaurantFC);
      map.getSource('pharmacies-src').setData(pharmacyFC);
      map.getSource('stations-src').setData(stationFC);

      setPoiHint(
        `${restaurantFC.features.length} restaurants · ${pharmacyFC.features.length} pharmacies · ${stationFC.features.length} stations/metros loaded for the city — toggle to show.`
      );
      setPoiHintErr(false);
      setPoiReady(true);
    }
    preloadPOIsRef.current = preloadPOIs;

    map.on('load', () => {
      buildMarkers();
      applyFilters({ area: '', marquee: false, bonedi: false, q: '' });
      addPOILayers(map, {
        restaurantData: restaurantDataRef.current,
        pharmacyData: pharmacyDataRef.current,
        stationData: stationDataRef.current,
        restaurantsVisible: restaurantsRef.current,
        pharmaciesVisible: pharmaciesRef.current,
        stationsVisible: stationsRef.current,
      });
      preloadPOIs();

      // Arrived from a featured-pandal "Explore" link — fly to it and give
      // it the same pulsing highlight a single search match gets (see
      // applyFilters' 'search-hit' handling above), rather than dropping the
      // visitor on the default city-wide view they'd then have to search
      // for it from. Done after applyFilters' unfiltered pass above so it
      // doesn't get immediately cleared by it.
      const targetIdx = initialPandalIdxRef.current;
      const targetMarker = targetIdx === null ? null : markerObjsRef.current[targetIdx];
      if (targetMarker) {
        map.flyTo({ center: targetMarker.getLngLat(), zoom: 16, speed: 0.9 });
        targetMarker._el.classList.add('search-hit');
      }
    });

    // Arriving here via client-side navigation (e.g. a landing-page Link,
    // rather than a full page load) can construct the map before its
    // container has settled its final layout width — MapLibre measures
    // itself once at construction and doesn't notice a later resize on its
    // own, so the canvas renders tiles for the wrong viewport (confirmed:
    // it silently self-corrects after several seconds once *something*
    // else happens to trigger a resize, which reads as "the map is broken"
    // to anyone who doesn't wait that out). A ResizeObserver on the
    // container makes it self-heal immediately instead, for this and any
    // future resize (sidebar width changes, window resize, etc).
    const resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(mapContainerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- re-apply filters whenever filter state changes ----------
  useEffect(() => {
    applyFilters({ area, marquee, bonedi, q: query });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area, marquee, bonedi, query]);

  // ---------- toggle POI layers ----------
  useEffect(() => {
    restaurantsRef.current = restaurants;
    const map = mapRef.current;
    if (map && map.getLayer('restaurants-layer')) {
      map.setLayoutProperty('restaurants-layer', 'visibility', restaurants ? 'visible' : 'none');
    }
  }, [restaurants]);

  useEffect(() => {
    pharmaciesRef.current = pharmacies;
    const map = mapRef.current;
    if (map && map.getLayer('pharmacies-layer')) {
      map.setLayoutProperty('pharmacies-layer', 'visibility', pharmacies ? 'visible' : 'none');
    }
  }, [pharmacies]);

  useEffect(() => {
    stationsRef.current = stations;
    const map = mapRef.current;
    if (map && map.getLayer('stations-layer')) {
      map.setLayoutProperty('stations-layer', 'visibility', stations ? 'visible' : 'none');
    }
  }, [stations]);

  // ---------- theme: persist, paint the chrome, and re-skin the basemap ----------
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('pujo-theme', theme);
    } catch {
      /* localStorage unavailable — theme still applies for this session */
    }

    const map = mapRef.current;
    if (!map) return;
    if (isFirstThemeRunRef.current) {
      // the map was already constructed with this theme's style — skip the
      // reload that would otherwise happen on mount.
      isFirstThemeRunRef.current = false;
      return;
    }

    // setStyle() swaps every tile in one hard cut. Dip the map's opacity
    // first and bring it back once the new style has actually rendered, so
    // the swap reads as a soft cross-fade instead of a flash.
    const mapEl = mapContainerRef.current;
    const reduceMotion =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (mapEl && !reduceMotion) {
      mapEl.style.transition = 'opacity 220ms ease';
      mapEl.style.opacity = '0.35';
    }

    map.setStyle(MAP_STYLES[theme]);
    map.once('style.load', () => {
      addPOILayers(map, {
        restaurantData: restaurantDataRef.current,
        pharmacyData: pharmacyDataRef.current,
        stationData: stationDataRef.current,
        restaurantsVisible: restaurantsRef.current,
        pharmaciesVisible: pharmaciesRef.current,
        stationsVisible: stationsRef.current,
      });
    });
    map.once('idle', () => {
      if (mapEl) mapEl.style.opacity = '1';
    });
  }, [theme]);

  // ---------- mobile filter sheet: close on Escape ----------
  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  // ---------- suggest-a-pandal: drop/move the draft marker ----------
  const placeSuggestMarker = (lngLat) => {
    const map = mapRef.current;
    if (!map) return;
    if (suggestMarkerRef.current) {
      suggestMarkerRef.current.setLngLat(lngLat);
      return;
    }
    const el = document.createElement('div');
    el.className = 'suggest-marker';
    el.innerHTML = '<span class="ring"></span><span class="dot"></span>';
    const marker = new maplibregl.Marker({ element: el, draggable: true, anchor: 'center' })
      .setLngLat(lngLat)
      .addTo(map);
    marker.on('dragend', () => {
      const ll = marker.getLngLat();
      setSuggestLatLng({ lat: ll.lat, lng: ll.lng });
    });
    suggestMarkerRef.current = marker;
  };

  // While 'placing', the next map tap drops the draft marker and opens the form.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || suggestMode !== 'placing') return;
    map.getCanvas().style.cursor = 'crosshair';
    const onClick = (e) => {
      // don't hijack a tap on an existing pandal pin
      if (e.originalEvent && e.originalEvent.target.closest('.pandal-pin')) return;
      placeSuggestMarker(e.lngLat);
      setSuggestLatLng({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      setSuggestMode('form');
    };
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
      map.getCanvas().style.cursor = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestMode]);

  // Escape cancels placing/the form entirely, from anywhere.
  useEffect(() => {
    if (suggestMode === 'idle') return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') cancelSuggest();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestMode]);

  // Focus the name field the moment the form appears.
  useEffect(() => {
    if (suggestMode === 'form') suggestNameInputRef.current?.focus();
  }, [suggestMode]);

  const showToast = (msg) => {
    setToast(msg);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 3200);
  };

  const startSuggesting = () => {
    setMenuOpen(false); // reveal the map so there's something to tap
    setSuggestMode('placing');
  };

  const cancelSuggest = () => {
    if (suggestMarkerRef.current) {
      suggestMarkerRef.current.remove();
      suggestMarkerRef.current = null;
    }
    setSuggestMode('idle');
    setSuggestLatLng(null);
    setSuggestName('');
    setSuggestArea('');
    setSuggestAddress('');
    setSuggestMarquee(false);
    setSuggestBonedi(false);
    setSuggestNotes('');
  };

  const handleSuggestSubmit = (e) => {
    e.preventDefault();
    if (!suggestName.trim() || !suggestLatLng) return;
    setSuggestMode('success');
  };

  const buildSuggestSummary = () => {
    const type = [suggestMarquee && 'Marquee', suggestBonedi && 'Bonedi'].filter(Boolean).join(', ') || 'Sarbojanin';
    const lat = suggestLatLng.lat.toFixed(5);
    const lng = suggestLatLng.lng.toFixed(5);
    return [
      `Pandal name: ${suggestName.trim()}`,
      `Area: ${suggestArea.trim() || '—'}`,
      `Address / landmark: ${suggestAddress.trim() || '—'}`,
      `Type: ${type}`,
      `Location: ${lat}, ${lng}`,
      `Map link: https://www.google.com/maps?q=${lat},${lng}`,
      suggestNotes.trim() ? `Notes: ${suggestNotes.trim()}` : null,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleCopySummary = async () => {
    const text = buildSuggestSummary();
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied! Paste it wherever you’d like to send it to us.');
    } catch {
      showToast('Could not copy automatically — select the text below and copy it by hand.');
    }
  };

  const handleSearchChange = (e) => {
    const val = e.target.value;
    clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      setQuery(val);
    }, 120);
  };

  const handleRetryPOIs = () => {
    if (!preloadPOIsRef.current) return;
    setPoiHint('Loading restaurants, pharmacies & stations for the whole city');
    setPoiHintErr(false);
    preloadPOIsRef.current();
  };

  const handleReset = () => {
    setArea('');
    setMarquee(false);
    setBonedi(false);
    setQuery('');
    const searchInput = document.getElementById('search');
    if (searchInput) searchInput.value = '';
    const map = mapRef.current;
    if (map) map.flyTo({ center: [88.365, 22.565], zoom: 12 });
    // Only dismiss the sheet on mobile — on desktop the panel stays open
    // (matching the toggle's own state) since resetting filters isn't a
    // reason to collapse it out from under the user.
    if (isMobileViewport()) setMenuOpen(false);
  };

  return (
    <div className="app">
      <div id="map" ref={mapContainerRef}></div>

      <header>
        <div className="header-inner">
          <div className="brand">
            <Link to="/" className="brand-back" aria-label="Back to home">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <h1>Pujo Yatra</h1>
            </Link>
            <span className="count" id="headerCount">{PANDALS.length} pandals</span>
          </div>
          <button
            type="button"
            className="menu-btn"
            aria-label={menuOpen ? 'Close filters' : 'Open filters'}
            aria-expanded={menuOpen}
            aria-controls="pandalPanel"
            onClick={() => setMenuOpen((v) => !v)}
          >
            <span className={`menu-icon${menuOpen ? ' open' : ''}`}>
              <span></span>
              <span></span>
              <span></span>
            </span>
          </button>
          <div className="search-wrap">
            <svg className="search-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" />
              <path d="M20 20l-4.3-4.3" strokeLinecap="round" />
            </svg>
            <input
              id="search"
              type="text"
              placeholder="Search a pandal or a para…"
              autoComplete="off"
              onChange={handleSearchChange}
              aria-describedby="searchFeedback"
            />
            <div className={`search-feedback${searchMessage ? ' show' : ''}`} id="searchFeedback" role="status">
              {searchMessage}
            </div>
          </div>
          <Link to="/route" className="theme-btn route-nav-btn" aria-label="Open route planner">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="6" cy="19" r="2.3" />
              <circle cx="18" cy="5" r="2.3" />
              <path d="M6 16.7V13a4 4 0 0 1 4-4h4a4 4 0 0 0 4-4" strokeLinecap="round" />
            </svg>
            {stops.length > 0 && <span className="route-nav-badge">{stops.length}</span>}
          </Link>
          <button
            type="button"
            className="theme-btn"
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          >
            <span className="theme-icon" aria-hidden="true">
              <svg className="icon-sun" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
              </svg>
              <svg className="icon-moon" viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" />
              </svg>
            </span>
          </button>
        </div>
        <div className="alpona alpona-header"></div>
      </header>

      <div className={`scrim${menuOpen ? ' open' : ''}`} onClick={() => setMenuOpen(false)} aria-hidden="true"></div>

      <button
        type="button"
        className={`panel-toggle${menuOpen ? ' open' : ''}`}
        aria-label={menuOpen ? 'Close filters' : 'Open filters'}
        aria-expanded={menuOpen}
        aria-controls="pandalPanel"
        onClick={() => setMenuOpen((v) => !v)}
      >
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
          <path d="M9 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      <div className={`panel${menuOpen ? ' open' : ''}`} id="pandalPanel">
        <div className="panel-head">
          <span className="panel-grabber" aria-hidden="true"></span>
          <button type="button" className="panel-close" onClick={() => setMenuOpen(false)} aria-label="Close filters">
            ×
          </button>
        </div>
        <h2>Pandals</h2>
        <select id="areaFilter" value={area} onChange={(e) => setArea(e.target.value)}>
          <option value="">All areas</option>
          {areas.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>

        <div
          className="toggle-row"
          role="switch"
          aria-checked={marquee}
          aria-label="Show marquee pandals only"
          tabIndex={0}
          onClick={() => setMarquee((v) => !v)}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setMarquee((v) => !v))}
        >
          <span>Marquee only</span>
          <div className={`switch${marquee ? ' on' : ''}`} id="marqueeToggle" aria-hidden="true"></div>
        </div>
        <div
          className="toggle-row"
          role="switch"
          aria-checked={bonedi}
          aria-label="Show bonedi pandals only"
          tabIndex={0}
          onClick={() => setBonedi((v) => !v)}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setBonedi((v) => !v))}
        >
          <span>Bonedi only</span>
          <div className={`switch${bonedi ? ' on' : ''}`} id="bonediToggle" aria-hidden="true"></div>
        </div>

        <h2>Nearby</h2>
        <div
          className={`toggle-row${poiReady ? '' : ' disabled'}`}
          id="restaurantRow"
          role="switch"
          aria-checked={restaurants}
          aria-label="Show restaurants"
          tabIndex={poiReady ? 0 : -1}
          onClick={() => setRestaurants((v) => !v)}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setRestaurants((v) => !v))}
        >
          <span>Restaurants</span>
          <div className={`switch${restaurants ? ' on' : ''}`} id="restaurantToggle" aria-hidden="true"></div>
        </div>
        <div
          className={`toggle-row${poiReady ? '' : ' disabled'}`}
          id="pharmacyRow"
          role="switch"
          aria-checked={pharmacies}
          aria-label="Show pharmacies"
          tabIndex={poiReady ? 0 : -1}
          onClick={() => setPharmacies((v) => !v)}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setPharmacies((v) => !v))}
        >
          <span>Pharmacies</span>
          <div className={`switch${pharmacies ? ' on' : ''}`} id="pharmacyToggle" aria-hidden="true"></div>
        </div>
        <div
          className={`toggle-row${poiReady ? '' : ' disabled'}`}
          id="stationRow"
          role="switch"
          aria-checked={stations}
          aria-label="Show stations and metros"
          tabIndex={poiReady ? 0 : -1}
          onClick={() => setStations((v) => !v)}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setStations((v) => !v))}
        >
          <span>Stations / metros</span>
          <div className={`switch${stations ? ' on' : ''}`} id="stationToggle" aria-hidden="true"></div>
        </div>
        <div className={`poi-hint${poiHintErr ? ' err' : !poiReady ? ' loading' : ''}`} id="poiHint">
          {poiHint}
          {poiHintErr && (
            <button type="button" className="poi-hint-retry" onClick={handleRetryPOIs}>
              Retry
            </button>
          )}
        </div>

        <div className="legend">
          <div className="legend-row"><span className="swatch reg"></span> Sarbojanin pandal</div>
          <div className="legend-row"><span className="swatch mar"></span> Marquee / big-ticket</div>
          <div className="legend-row"><span className="swatch bon"></span> Bonedi (family) puja</div>
          <div className="legend-row"><span className="swatch res"></span> Restaurant</div>
          <div className="legend-row"><span className="swatch pha"></span> Pharmacy</div>
          <div className="legend-row"><span className="swatch sta"></span> Station / metro</div>
          <div className="legend-row"><span className="swatch loc"></span> Your location</div>
        </div>

        <button className="reset-btn" id="resetBtn" onClick={handleReset}>
          Reset filters
        </button>

        <div className="suggest-cta">
          <p>Don’t see a pandal here?</p>
          <button type="button" className="suggest-btn" onClick={startSuggesting}>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path d="M12 5v14M5 12h14" strokeLinecap="round" />
            </svg>
            Suggest a pandal
          </button>
        </div>
      </div>

      <div className={`stats${menuOpen ? ' hide-mobile' : ''}`} id="statsBar">
        Showing <b id="shownCount">{shownCount}</b> of {PANDALS.length} pandals{' '}
        <span className="status" id="poiStatus">{poiStatus}</span>
      </div>

      {suggestMode === 'placing' && (
        <div className="suggest-banner" role="status">
          <span>Tap the map to mark the pandal’s spot</span>
          <button type="button" onClick={cancelSuggest}>
            Cancel
          </button>
        </div>
      )}

      <div
        className={`modal-scrim${suggestMode === 'form' || suggestMode === 'success' ? ' open' : ''}`}
        onClick={cancelSuggest}
        aria-hidden="true"
      ></div>

      {(suggestMode === 'form' || suggestMode === 'success') && (
        <div className="suggest-modal" role="dialog" aria-modal="true" aria-labelledby="suggestModalTitle" onClick={(e) => e.stopPropagation()}>
          {suggestMode === 'form' ? (
            <>
              <div className="modal-head">
                <h2 id="suggestModalTitle">Suggest a pandal</h2>
                <button type="button" className="modal-close" onClick={cancelSuggest} aria-label="Close">
                  ×
                </button>
              </div>
              <p className="modal-sub">Drop a pin, tell us a little about it, and we’ll take it from there.</p>

              <div className="suggest-location">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M12 21s7-6.5 7-11.5A7 7 0 0 0 5 9.5C5 14.5 12 21 12 21z" />
                  <circle cx="12" cy="9.5" r="2.3" />
                </svg>
                <span>
                  {suggestLatLng ? `${suggestLatLng.lat.toFixed(5)}, ${suggestLatLng.lng.toFixed(5)}` : 'No location yet'}
                </span>
                <button type="button" onClick={() => setSuggestMode('placing')}>
                  {suggestLatLng ? 'Change location' : 'Place on map'}
                </button>
              </div>

              <form onSubmit={handleSuggestSubmit}>
                <label className="field">
                  <span>Pandal name*</span>
                  <input
                    ref={suggestNameInputRef}
                    type="text"
                    value={suggestName}
                    onChange={(e) => setSuggestName(e.target.value)}
                    placeholder="e.g. Chetla Agrani Sangha"
                    required
                  />
                </label>
                <label className="field">
                  <span>Area / para</span>
                  <input
                    type="text"
                    list="suggestAreaList"
                    value={suggestArea}
                    onChange={(e) => setSuggestArea(e.target.value)}
                    placeholder="e.g. South Kolkata"
                  />
                  <datalist id="suggestAreaList">
                    {areas.map((a) => (
                      <option key={a} value={a} />
                    ))}
                  </datalist>
                </label>
                <label className="field">
                  <span>Address / landmark</span>
                  <input
                    type="text"
                    value={suggestAddress}
                    onChange={(e) => setSuggestAddress(e.target.value)}
                    placeholder="Nearest crossing or landmark"
                  />
                </label>

                <div className="suggest-flags">
                  <label>
                    <input type="checkbox" checked={suggestMarquee} onChange={(e) => setSuggestMarquee(e.target.checked)} />
                    Marquee / big-ticket
                  </label>
                  <label>
                    <input type="checkbox" checked={suggestBonedi} onChange={(e) => setSuggestBonedi(e.target.checked)} />
                    Bonedi (family) puja
                  </label>
                </div>

                <label className="field">
                  <span>Anything else? (optional)</span>
                  <textarea
                    value={suggestNotes}
                    onChange={(e) => setSuggestNotes(e.target.value)}
                    rows={2}
                    placeholder="Theme, timings, whatever's useful"
                  ></textarea>
                </label>

                <div className="modal-actions">
                  <button type="button" className="btn-secondary" onClick={cancelSuggest}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary" disabled={!suggestName.trim() || !suggestLatLng}>
                    Continue
                  </button>
                </div>
              </form>
            </>
          ) : (
            <>
              <div className="modal-head">
                <h2 id="suggestModalTitle">Ready to send</h2>
                <button type="button" className="modal-close" onClick={cancelSuggest} aria-label="Close">
                  ×
                </button>
              </div>
              <p className="modal-sub">
                Pujo Yatra doesn’t have a submission box yet — copy this and send it our way (email, social, however you’d
                reach us) and we’ll get {suggestName.trim()} added.
              </p>
              <pre className="suggest-summary">{buildSuggestSummary()}</pre>
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={handleCopySummary}>
                  Copy details
                </button>
                <button type="button" className="btn-primary" onClick={cancelSuggest}>
                  Done
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <div className={`toast${toast ? ' show' : ''}`} role="status" aria-live="polite">
        {toast}
      </div>
    </div>
  );
}
