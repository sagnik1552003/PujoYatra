import { useEffect, useRef, useState, useMemo } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import PANDALS from '../data/pandals.json';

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

function popupHtml(p) {
  let badges = '';
  if (p.m) badges += `<span class="badge marquee">Marquee</span>`;
  if (p.b) badges += `<span class="badge bonedi">Bonedi</span>`;
  if (!p.m && !p.b) badges += `<span class="badge">Sarbojanin</span>`;
  badges += `<span class="badge">${p.ar}</span>`;
  return `<div class="pp-name">${p.n}</div>
          <div class="pp-addr">${p.a}</div>
          <div class="pp-badges">${badges}</div>`;
}

function poiPopupHtml(name, isRestaurant) {
  const label = name || (isRestaurant ? 'Restaurant' : 'Pharmacy');
  return `<div class="pp-name" style="font-size:14px;">${label}</div>
          <div class="pp-badges"><span class="badge ${isRestaurant ? 'marquee' : 'bonedi'}">${isRestaurant ? 'Restaurant' : 'Pharmacy'}</span></div>`;
}

function emptyFC() {
  return { type: 'FeatureCollection', features: [] };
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
    btn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="2">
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

  const areas = useMemo(() => [...new Set(PANDALS.map((p) => p.ar))].sort(), []);

  const [area, setArea] = useState('');
  const [marquee, setMarquee] = useState(false);
  const [bonedi, setBonedi] = useState(false);
  const [query, setQuery] = useState('');
  const [restaurants, setRestaurants] = useState(false);
  const [pharmacies, setPharmacies] = useState(false);
  const [shownCount, setShownCount] = useState(PANDALS.length);
  const [poiHint, setPoiHint] = useState('Loading restaurants & pharmacies for the whole city…');
  const [poiHintErr, setPoiHintErr] = useState(false);
  const [poiReady, setPoiReady] = useState(false);
  const [poiStatus, setPoiStatus] = useState('');

  const searchTimerRef = useRef(null);

  // ---------- apply filters to markers ----------
  const applyFilters = (filterState) => {
    const q = filterState.q.trim().toLowerCase();
    let shown = 0;
    markerObjsRef.current.forEach((m) => {
      const p = m._pandal;
      let ok = true;
      if (filterState.area && p.ar !== filterState.area) ok = false;
      if (filterState.marquee && !p.m) ok = false;
      if (filterState.bonedi && !p.b) ok = false;
      if (q && !(p.n.toLowerCase().includes(q) || p.a.toLowerCase().includes(q))) ok = false;
      m._el.classList.toggle('hidden', !ok);
      if (ok) shown++;
    });
    setShownCount(shown);
  };

  // ---------- init map (once) ----------
  useEffect(() => {
    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: 'https://tiles.openfreemap.org/styles/positron',
      center: [88.365, 22.565],
      zoom: 12,
      minZoom: 10,
      maxZoom: 19,
      attributionControl: { compact: true },
    });
    mapRef.current = map;

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    map.addControl(new LocateControl(() => locateUser()), 'bottom-right');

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
      PANDALS.forEach((p) => {
        const el = document.createElement('div');
        let cls = 'pandal-marker';
        if (p.m) cls += ' marquee';
        if (p.b) cls += ' bonedi';
        el.className = cls;

        const popup = new maplibregl.Popup({ offset: 14, maxWidth: '240px' }).setHTML(popupHtml(p));

        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([p.lng, p.lat])
          .setPopup(popup)
          .addTo(map);

        marker._pandal = p;
        marker._el = el;
        markerObjsRef.current.push(marker);
      });
    }

    function initPOILayers() {
      map.addSource('restaurants-src', { type: 'geojson', data: emptyFC() });
      map.addSource('pharmacies-src', { type: 'geojson', data: emptyFC() });

      map.addLayer({
        id: 'restaurants-layer',
        type: 'circle',
        source: 'restaurants-src',
        layout: { visibility: 'none' },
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
        layout: { visibility: 'none' },
        paint: {
          'circle-radius': 5,
          'circle-color': '#111111',
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#ffffff',
        },
      });

      ['restaurants-layer', 'pharmacies-layer'].forEach((id) => {
        map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'));
        map.on('mouseleave', id, () => (map.getCanvas().style.cursor = ''));
        map.on('click', id, (e) => {
          const f = e.features[0];
          const isRestaurant = id === 'restaurants-layer';
          new maplibregl.Popup({ offset: 10, maxWidth: '200px' })
            .setLngLat(f.geometry.coordinates)
            .setHTML(poiPopupHtml(f.properties.name, isRestaurant))
            .addTo(map);
        });
      });
    }

    async function preloadPOIs() {
      const bbox = computeBBox(PANDALS);
      const bboxStr = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`;
      const query = `[out:json][timeout:50];(node["amenity"="restaurant"](${bboxStr});node["amenity"="pharmacy"](${bboxStr}););out body;`;

      try {
        const res = await fetch('https://overpass-api.de/api/interpreter', {
          method: 'POST',
          body: 'data=' + encodeURIComponent(query),
        });
        if (!res.ok) throw new Error('bad response ' + res.status);
        const json = await res.json();

        const restaurantFC = emptyFC();
        const pharmacyFC = emptyFC();
        json.elements.forEach((el) => {
          if (typeof el.lat !== 'number' || typeof el.lon !== 'number') return;
          const f = toFeature(el);
          if (el.tags && el.tags.amenity === 'restaurant') restaurantFC.features.push(f);
          else if (el.tags && el.tags.amenity === 'pharmacy') pharmacyFC.features.push(f);
        });

        map.getSource('restaurants-src').setData(restaurantFC);
        map.getSource('pharmacies-src').setData(pharmacyFC);

        setPoiHint(
          `${restaurantFC.features.length} restaurants · ${pharmacyFC.features.length} pharmacies loaded for the city — toggle to show.`
        );
        setPoiHintErr(false);
        setPoiReady(true);
      } catch (err) {
        setPoiHint('Could not load restaurants & pharmacies from OpenStreetMap right now.');
        setPoiHintErr(true);
      }
    }

    map.on('load', () => {
      buildMarkers();
      applyFilters({ area: '', marquee: false, bonedi: false, q: '' });
      initPOILayers();
      preloadPOIs();
    });

    return () => {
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
    const map = mapRef.current;
    if (map && map.getLayer('restaurants-layer')) {
      map.setLayoutProperty('restaurants-layer', 'visibility', restaurants ? 'visible' : 'none');
    }
  }, [restaurants]);

  useEffect(() => {
    const map = mapRef.current;
    if (map && map.getLayer('pharmacies-layer')) {
      map.setLayoutProperty('pharmacies-layer', 'visibility', pharmacies ? 'visible' : 'none');
    }
  }, [pharmacies]);

  const handleSearchChange = (e) => {
    const val = e.target.value;
    clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      setQuery(val);
    }, 120);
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
  };

  return (
    <div className="app">
      <div id="map" ref={mapContainerRef}></div>

      <header>
        <div className="header-inner">
          <div className="brand">
            <span className="bn">পূজো</span>
            <h1>Pujo Yatra</h1>
            <span className="count" id="headerCount">{PANDALS.length} pandals</span>
            <span className="badge-engine">MapLibre · OpenFreeMap</span>
          </div>
          <div className="search-wrap">
            <input
              id="search"
              type="text"
              placeholder="Search a pandal or a para…"
              autoComplete="off"
              onChange={handleSearchChange}
            />
          </div>
        </div>
        <div className="alpona alpona-header"></div>
      </header>

      <div className="panel">
        <h2>Pandals</h2>
        <select id="areaFilter" value={area} onChange={(e) => setArea(e.target.value)}>
          <option value="">All areas</option>
          {areas.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>

        <div className="toggle-row">
          <span>Marquee only</span>
          <div
            className={`switch${marquee ? ' on' : ''}`}
            id="marqueeToggle"
            onClick={() => setMarquee((v) => !v)}
          ></div>
        </div>
        <div className="toggle-row">
          <span>Bonedi only</span>
          <div
            className={`switch${bonedi ? ' on' : ''}`}
            id="bonediToggle"
            onClick={() => setBonedi((v) => !v)}
          ></div>
        </div>

        <h2>Nearby</h2>
        <div className={`toggle-row${poiReady ? '' : ' disabled'}`} id="restaurantRow">
          <span>Restaurants</span>
          <div
            className={`switch${restaurants ? ' on' : ''}`}
            id="restaurantToggle"
            onClick={() => setRestaurants((v) => !v)}
          ></div>
        </div>
        <div className={`toggle-row${poiReady ? '' : ' disabled'}`} id="pharmacyRow">
          <span>Pharmacies</span>
          <div
            className={`switch${pharmacies ? ' on' : ''}`}
            id="pharmacyToggle"
            onClick={() => setPharmacies((v) => !v)}
          ></div>
        </div>
        <div className={`poi-hint${poiHintErr ? ' err' : ''}`} id="poiHint">
          {poiHint}
        </div>

        <div className="legend">
          <div className="legend-row"><span className="swatch reg"></span> Sarbojanin pandal</div>
          <div className="legend-row"><span className="swatch mar"></span> Marquee / big-ticket</div>
          <div className="legend-row"><span className="swatch bon"></span> Bonedi (family) puja</div>
          <div className="legend-row"><span className="swatch res"></span> Restaurant</div>
          <div className="legend-row"><span className="swatch pha"></span> Pharmacy</div>
          <div className="legend-row"><span className="swatch loc"></span> Your location</div>
        </div>

        <button className="reset-btn" id="resetBtn" onClick={handleReset}>
          Reset filters
        </button>
      </div>

      <div className="stats" id="statsBar">
        Showing <b id="shownCount">{shownCount}</b> of {PANDALS.length} pandals{' '}
        <span className="status" id="poiStatus">{poiStatus}</span>
      </div>
    </div>
  );
}
