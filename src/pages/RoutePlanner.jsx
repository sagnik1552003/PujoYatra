import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { PANDALS } from '../lib/pandals.js';
import { MAP_STYLES, getInitialTheme } from '../lib/theme.js';
import { getRouteGeometry } from '../lib/routeGeometry.js';
import { getOptimizedOrder } from '../lib/routeOptimize.js';
import { fetchStations, insertNearbyStations } from '../lib/stations.js';
import { buildShareUrl } from '../lib/shareRoute.js';
import { buildGoogleMapsUrl } from '../lib/googleMaps.js';
import { pandalGuidePath } from '../lib/pandalGuide.js';
import { isMobileViewport } from '../lib/viewport.js';
import { ROUTE_SRC, addRouteLineLayer, paintRouteLine, routeStopPopupHtml } from '../lib/routeMapHelpers.js';
import { useRoute, resolveStop } from '../context/RouteContext.jsx';
import { useMyLocation } from '../hooks/useMyLocation.js';
import { useSharedRouteLink } from '../hooks/useSharedRouteLink.js';
import { RouteStopList } from '../components/route/RouteStopList.jsx';
import { RouteAddStop } from '../components/route/RouteAddStop.jsx';
import { RouteOptimizePanel } from '../components/route/RouteOptimizePanel.jsx';
import { SaveRouteModal } from '../components/route/SaveRouteModal.jsx';
import { SavedRoutesList } from '../components/route/SavedRoutesList.jsx';
import ChatLauncherButton from '../components/chat/ChatLauncherButton.jsx';
import { CustomStopPopover } from '../components/route/CustomStopPopover.jsx';

export default function RoutePlanner() {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const pandalMarkersRef = useRef([]); // index-aligned with PANDALS
  const routeMarkersRef = useRef([]);
  const placementMarkerRef = useRef(null);
  const moveHandlerRef = useRef(null);
  const stationMarkersRef = useRef([]);
  const routeRequestIdRef = useRef(0);

  const {
    stops,
    isPandalInRoute,
    addPandalStop,
    addCustomStop,
    updateCustomStop,
    removeStop,
    reorderStops,
    reorderAllStops,
    clearRoute,
    savedRoutes,
    activeRouteId,
    activeRoute,
    isDirty,
    saveRoute,
    loadRoute,
    forkRoute,
    importStops,
    deleteRoute,
  } = useRoute();

  const [searchParams, setSearchParams] = useSearchParams();

  const [theme, setTheme] = useState(getInitialTheme);
  const [sheetOpen, setSheetOpen] = useState(() => !isMobileViewport());
  const [mapReady, setMapReady] = useState(false);
  // Toggles the always-on "browse & click to add" pandal layer (built once
  // in buildPandalMarkers, index-aligned in pandalMarkersRef) separately from
  // the numbered route-stop pins renderRoute() draws — those never go away,
  // this just declutters the other 460-odd markers once a route is underway.
  const [showAllPandals, setShowAllPandals] = useState(true);

  const [placementMode, setPlacementMode] = useState('idle'); // idle | custom
  const [popover, setPopover] = useState(null); // { screen:{x,y}, lat, lng, editId, name, note }

  const [toast, setToast] = useState('');

  // ---------- "start from my current location" — see hooks/useMyLocation.js ----------
  const showToast = (msg) => {
    setToast(msg);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 2600);
  };
  const myLoc = useMyLocation(mapRef, showToast);

  // { status: 'idle' | 'loading' | 'ok', distanceMeters, durationSeconds, source }
  const [routeResult, setRouteResult] = useState({ status: 'idle' });

  // ---------- "route via metro stations" (optional, off by default) ----------
  const [viaStations, setViaStations] = useState(false);
  const [stationList, setStationList] = useState(null); // null = not fetched yet, [] = fetched but empty/unavailable
  const [stationsLoading, setStationsLoading] = useState(false);
  const [routeStations, setRouteStations] = useState([]); // stations actually inserted into the current route

  // ---------- "optimize route" (shortest visiting order via OSRM's Trip
  // service — see lib/routeOptimize.js). Panel UI/fix-start/fix-end state
  // lives in components/route/RouteOptimizePanel.jsx now; `optimizing` stays
  // here since handleOptimizeRoute needs it and triggers the map re-render. ----------
  const [optimizing, setOptimizing] = useState(false);
  const optimizeRequestIdRef = useRef(0); // same race-guard pattern as routeRequestIdRef below

  const toastTimerRef = useRef(null);
  const nameInputRef = useRef(null);

  // buildPandalMarkers() below wires its click handler exactly once, at map
  // load — closing over whatever `stops` looked like at that instant. Reading
  // through a ref (always current) instead of the `isPandalInRoute` closure
  // keeps the "already added" check correct as the route changes later.
  const stopsRef = useRef(stops);
  useEffect(() => {
    stopsRef.current = stops;
  }, [stops]);

  // ---------- opening a shared-route link — see hooks/useSharedRouteLink.js ----------
  // A share link opened as the very first thing on a fresh page load runs
  // before the map-init effect further down has even created `mapRef.current`
  // (React fires effects in declaration order, and that one is declared
  // later in this file) — so fitBounds/flyTo has nothing to act on yet.
  // Queues the fit instead of dropping it; the mapReady effect right below
  // applies it as soon as the map actually exists and has finished loading.
  const pendingFitRef = useRef(null);
  const flyToFitLocsWhenReady = (locs) => {
    const map = mapRef.current;
    if (!map) {
      pendingFitRef.current = locs;
      return;
    }
    if (map.loaded()) {
      flyToFitLocs(locs);
    } else {
      map.once('load', () => flyToFitLocs(locs));
    }
  };
  useEffect(() => {
    if (mapReady && pendingFitRef.current) {
      flyToFitLocs(pendingFitRef.current);
      pendingFitRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady]);

  const { pendingShare, handleAcceptSharedRoute, handleDismissSharedRoute } = useSharedRouteLink({
    stopsRef,
    importStops,
    flyToFitLocsWhenReady,
  });

  // ---------- arriving from a pandal blog page's "Plan a walking route" ----------
  // scripts/buildPandalPages.mjs's generated pages link here as
  // /#/route?addPandal=<pandalIndex> — same ?pandal=<idx> convention
  // PujoMap's featured-pandal links already use. Unlike ?share= above, this
  // never needs a confirm-before-overwrite step: adding one pandal is
  // already non-destructive (addPandalStop no-ops if it's already in the
  // route, same as the main map's "+ Add to Route" popup button), so it
  // just happens immediately regardless of what's already in the workspace.
  const addPandalParam = searchParams.get('addPandal');
  const clearAddPandalParam = () =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('addPandal');
        return next;
      },
      { replace: true }
    );
  useEffect(() => {
    if (addPandalParam === null) return;
    const idx = parseInt(addPandalParam, 10);
    const p = Number.isInteger(idx) ? PANDALS[idx] : undefined;
    clearAddPandalParam(); // strip immediately so this can't re-fire for the same link
    if (!p) return; // bad/stale index (dataset changed under an old link) — fail soft
    const already = isPandalInRoute(idx);
    addPandalStop(idx);
    flyToFitLocsWhenReady([{ name: p.n, subtitle: p.ar, lat: p.lat, lng: p.lng }]);
    showToast(already ? `${p.n} is already in your route.` : `Added ${p.n} to your route.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addPandalParam]);

  // ---------- sharing the current route ----------
  const [shareUrl, setShareUrl] = useState(null); // non-null while the "here's your link" box is open
  const [shareCopied, setShareCopied] = useState(false);
  const handleShareClick = async () => {
    const url = buildShareUrl(stops);
    if (!url) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'My Pujo Yatra route', text: 'A Pujo route I planned — open it to load the same stops.', url });
        return; // handled by the native share sheet — no need for the copy box below
      } catch {
        // cancelled, or the platform's share sheet failed for this input —
        // fall through to the plain copy box rather than failing silently
      }
    }
    setShareUrl(url);
    setShareCopied(false);
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
    } catch {
      // clipboard blocked (permissions, insecure context) — the box below
      // still shows the link, selected, for a manual copy
    }
  };
  const handleCopyShareLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
    } catch {
      /* ignore — user can still select-and-copy the visible input */
    }
  };

  // ---------- map init (once) ----------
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

    map.on('load', () => {
      addRouteLineLayer(map);
      buildPandalMarkers(map);
      setMapReady(true);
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
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function buildPandalMarkers(map) {
    PANDALS.forEach((p, idx) => {
      const el = document.createElement('div');
      el.className = 'pandal-pin route-page-pandal';
      if (p.m) el.classList.add('marquee');
      if (p.b) el.classList.add('bonedi');
      el.innerHTML = '<div class="pin-body"><span class="pin-photo"></span></div>';

      const guidePath = pandalGuidePath(idx);
      const popup = new maplibregl.Popup({ offset: 14, maxWidth: '220px', closeButton: false }).setHTML(
        `<div class="pp-name" style="font-size:14px;">${p.n}</div>
         <div class="pp-addr">${p.a}</div>
         ${guidePath ? `<div class="pp-actions"><a class="pp-guide" href="${guidePath}">Open guide</a></div>` : ''}`
      );

      const marker = new maplibregl.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(map);

      // The popup now holds a real link (the guide CTA above), so the mouse
      // has to travel from the marker into the popup to click it — a bare
      // mouseleave-closes-immediately would close the popup mid-journey,
      // before the click ever lands (see CLAUDE.md's MapLibre gotcha #4).
      // Same 350ms grace-period + cancel-on-popup-hover pattern PujoMap.jsx
      // already uses for its own popup, wired exactly once per popup.
      let hoverTimer;
      let closeTimer;
      let popupHoverWired = false;
      const scheduleClose = () => {
        clearTimeout(hoverTimer);
        clearTimeout(closeTimer);
        closeTimer = setTimeout(() => popup.remove(), 350);
      };
      popup.on('open', () => {
        if (popupHoverWired) return;
        popupHoverWired = true;
        const popupEl = popup.getElement();
        if (popupEl) popupEl.addEventListener('mouseenter', () => clearTimeout(closeTimer));
        if (popupEl) popupEl.addEventListener('mouseleave', scheduleClose);
      });

      el.addEventListener('mouseenter', () => {
        clearTimeout(hoverTimer);
        clearTimeout(closeTimer);
        hoverTimer = setTimeout(() => popup.setLngLat([p.lng, p.lat]).addTo(map), 90);
      });
      el.addEventListener('mouseleave', scheduleClose);
      el.addEventListener('click', () => {
        const already = stopsRef.current.some((s) => s.type === 'pandal' && s.pandalIndex === idx);
        if (already) {
          showToast(`${p.n} is already in your route.`);
          return;
        }
        addPandalStop(idx);
        showToast(`Added ${p.n} to your route.`);
      });

      pandalMarkersRef.current[idx] = marker;
    });
  }

  // ---------- theme: persist + re-skin (no POI layers to worry about here) ----------
  const isFirstThemeRunRef = useRef(true);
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
      isFirstThemeRunRef.current = false;
      return;
    }
    const mapEl = mapContainerRef.current;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (mapEl && !reduceMotion) {
      mapEl.style.transition = 'opacity 220ms ease';
      mapEl.style.opacity = '0.35';
    }
    map.setStyle(MAP_STYLES[theme]);
    map.once('style.load', () => {
      addRouteLineLayer(map);
      renderRoute(); // sources got wiped by setStyle — rebuild the line
    });
    map.once('idle', () => {
      if (mapEl) mapEl.style.opacity = '1';
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);

  // ---------- keep the "already in route" ring on pandal markers in sync ----------
  useEffect(() => {
    pandalMarkersRef.current.forEach((marker, idx) => {
      if (!marker) return;
      marker.getElement().classList.toggle('in-route', isPandalInRoute(idx));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stops, mapReady]);

  // ---------- "show all pandals" toggle: hide/show the browse-and-add layer ----------
  // A pin already in the route stays hidden either way (the
  // .route-page-pandal.in-route{display:none} rule), since the numbered
  // route pin covers that spot instead — this only affects the rest.
  useEffect(() => {
    pandalMarkersRef.current.forEach((marker) => {
      if (!marker) return;
      marker.getElement().classList.toggle('hidden', !showAllPandals);
    });
  }, [showAllPandals, mapReady]);

  // ---------- rebuild numbered route pins + the connecting line whenever stops change ----------
  const resolvedStops = useMemo(() => stops.map((s) => ({ stop: s, loc: resolveStop(s) })).filter((r) => r.loc), [stops]);

  // Same point order as renderRoute()'s own `points` (optional live-location
  // origin, then stops) but *without* the metro-station detour insertions —
  // those are a heuristic nudge for our own OSRM call, not something to force
  // onto Google's own routing.
  const googleMapsUrl = useMemo(() => {
    if (resolvedStops.length === 0) return null;
    const points = [...(myLoc.startFromLocation && myLoc.myLocation ? [myLoc.myLocation] : []), ...resolvedStops.map((r) => r.loc)];
    return buildGoogleMapsUrl(points);
  }, [resolvedStops, myLoc.startFromLocation, myLoc.myLocation]);

  // ---------- "optimize route" ----------
  // Reorders the working stops to the shortest visiting order (optionally
  // pinning the current first/last stop) and lets it go — everything else
  // (numbered pins, the drawn route line, distance/duration) already
  // re-renders on any `stops` change, same as a manual drag-reorder.
  // Deliberately doesn't touch the "start from my location" origin: that's
  // a separate, live concept (where the visitor physically is right now),
  // not a stop to reorder. Returns true/false so RouteOptimizePanel knows
  // whether to close itself (see that component's own comment).
  const handleOptimizeRoute = async (fixStart, fixEnd) => {
    if (resolvedStops.length < 3) return false;
    const requestId = ++optimizeRequestIdRef.current;
    setOptimizing(true);
    const points = resolvedStops.map((r) => r.loc);
    const order = await getOptimizedOrder(points, { fixStart, fixEnd });
    if (requestId !== optimizeRequestIdRef.current) return false; // a newer request superseded this one
    setOptimizing(false);
    if (!order) {
      showToast('Could not optimize the route right now — try again in a moment.');
      return false;
    }
    const orderedIds = order.map((i) => resolvedStops[i].stop.id);
    const unchanged = orderedIds.every((id, i) => id === resolvedStops[i].stop.id);
    reorderAllStops(orderedIds);
    showToast(unchanged ? 'This was already the shortest order.' : 'Route optimized to the shortest order.');
    return true;
  };

  async function renderRoute() {
    const map = mapRef.current;
    // No isStyleLoaded() gate here on purpose — placing a Marker doesn't
    // need the style to be fully settled, and that check can transiently
    // read false right after addRouteLineLayer() adds a new source (a style
    // mutation briefly marks sources dirty again). The line update below is
    // the only part that needs the source to actually exist.
    if (!map) return;

    routeMarkersRef.current.forEach((m) => m.remove());
    routeMarkersRef.current = [];
    stationMarkersRef.current.forEach((m) => m.remove());
    stationMarkersRef.current = [];

    resolvedStops.forEach(({ stop, loc }, i) => {
      const el = document.createElement('div');
      el.className = `route-pin${stop.type === 'custom' ? ' custom' : ''}`;
      el.innerHTML = `
        <div class="route-pin-body">
          <span class="route-pin-tail"></span>
          <span class="route-pin-badge"><span class="route-pin-number">${i + 1}</span></span>
        </div>`;

      // setPopup() (rather than our own click listener + popup.addTo) gets
      // toggle-open-on-click and auto-close-on-second-click for free from
      // MapLibre, and — the part that matters here — marker.remove() below
      // (every renderRoute() call tears down and rebuilds all route pins)
      // also removes any popup bound this way, so a stop's popup can never
      // survive as an orphan after a reorder/add/remove rebuilds the pins.
      const popup = new maplibregl.Popup({ offset: 36, maxWidth: '230px', closeButton: false }).setHTML(
        routeStopPopupHtml(stop, loc)
      );
      popup.on('open', () => {
        const popupEl = popup.getElement();
        if (!popupEl) return;
        const removeBtn = popupEl.querySelector('.pp-remove-route');
        if (removeBtn) removeBtn.onclick = () => { popup.remove(); removeStop(stop.id); };
        const editBtn = popupEl.querySelector('.pp-edit-route');
        if (editBtn) editBtn.onclick = () => { popup.remove(); openCustomPopover({ lat: stop.lat, lng: stop.lng }, stop); };
      });

      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([loc.lng, loc.lat])
        .setPopup(popup)
        .addTo(map);
      routeMarkersRef.current.push(marker);
    });

    const src = map.getSource(ROUTE_SRC);
    if (!src) return;

    let points = [...(myLoc.startFromLocation && myLoc.myLocation ? [myLoc.myLocation] : []), ...resolvedStops.map((r) => r.loc)];

    if (points.length < 2) {
      src.setData({ type: 'FeatureCollection', features: [] });
      setRouteResult({ status: 'idle' });
      setRouteStations([]);
      return;
    }

    // Optional: insert a nearby station onto any leg where it's a
    // reasonable detour. Purely geometric (see insertNearbyStations) — it
    // never claims a faster time, just suggests where the metro might slot
    // into a road route someone is going to walk/drive anyway.
    let insertedStations = [];
    if (viaStations && stationList && stationList.length > 0) {
      const expanded = insertNearbyStations(points, stationList);
      points = expanded.points;
      insertedStations = expanded.insertions;
    }
    setRouteStations(insertedStations);
    insertedStations.forEach((st) => {
      const el = document.createElement('div');
      el.className = 'route-station-pin';
      el.innerHTML = '<span class="route-station-badge">\u{1F687}</span>';
      el.title = st.name;
      stationMarkersRef.current.push(
        new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([st.lng, st.lat]).addTo(map)
      );
    });

    // Stops can change again (drag, add, remove) before this resolves —
    // only the most recently issued request is allowed to apply its result,
    // so a slow response can't clobber a newer, faster one.
    const requestId = ++routeRequestIdRef.current;
    setRouteResult({ status: 'loading' });
    const result = await getRouteGeometry(points);
    if (requestId !== routeRequestIdRef.current || !mapRef.current) return;

    src.setData({ type: 'FeatureCollection', features: result.geometry ? [result.geometry] : [] });
    paintRouteLine(map, result.source === 'osrm');
    setRouteResult({
      status: 'ok',
      distanceMeters: result.distanceMeters,
      durationSeconds: result.durationSeconds,
      source: result.source,
    });
  }

  // Debounced — a fast drag-reorder or a burst of add/remove clicks would
  // otherwise fire one OSRM request per intermediate state; the free public
  // demo instance shouldn't have to answer all of them.
  useEffect(() => {
    if (!mapReady) return;
    const t = setTimeout(() => {
      renderRoute();
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedStops, mapReady, myLoc.startFromLocation, myLoc.myLocation, viaStations, stationList]);

  // ---------- "place custom stop" mode ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || placementMode !== 'custom') return;
    map.getCanvas().style.cursor = 'crosshair';
    const onClick = (e) => {
      if (e.originalEvent && e.originalEvent.target.closest('.pandal-pin, .route-pin, .user-location')) return;
      openCustomPopover(e.lngLat, null);
      setPlacementMode('idle');
    };
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
      map.getCanvas().style.cursor = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placementMode]);

  useEffect(() => {
    if (placementMode === 'idle') return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setPlacementMode('idle');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [placementMode]);

  // ---------- the small "name / note" popover, for both placing and editing ----------
  // Set right before opening the popover, cleared once the auto-focus effect
  // below has actually run — see the note on that effect for why this exists.
  const popoverJustOpenedRef = useRef(false);

  // `presetName` seeds the Name field for a fresh (non-edit) popover — used
  // by the "enter an address" flow to suggest the matched address as the
  // stop's name, still fully editable before saving.
  function openCustomPopover(lngLat, editStop, presetName = '') {
    const map = mapRef.current;
    if (!map) return;

    if (placementMarkerRef.current) placementMarkerRef.current.remove();
    const el = document.createElement('div');
    el.className = 'suggest-marker'; // reuse the existing "draft point" marker design
    el.innerHTML = '<span class="ring"></span><span class="dot"></span>';
    placementMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat(lngLat).addTo(map);

    const updatePos = () => {
      const point = map.project(lngLat);
      setPopover((prev) => (prev ? { ...prev, screen: { x: point.x, y: point.y } } : prev));
    };
    if (moveHandlerRef.current) map.off('move', moveHandlerRef.current);
    moveHandlerRef.current = updatePos;
    map.on('move', updatePos);

    const point = map.project(lngLat);
    popoverJustOpenedRef.current = true;
    setPopover({
      screen: { x: point.x, y: point.y },
      lat: lngLat.lat,
      lng: lngLat.lng,
      editId: editStop ? editStop.id : null,
      name: editStop ? editStop.name : presetName,
      note: editStop ? editStop.note || '' : '',
    });
  }

  // Bug fix: this used to run on every `popover` change, not just when the
  // popover first opened — and since typing in *either* field replaces the
  // whole `popover` object (new reference), every keystroke re-triggered it.
  // That was harmless while typing the name (already focused there) but
  // yanked focus back to the name field on every single keystroke typed
  // into the note field, making it effectively impossible to type a note.
  // `popoverJustOpenedRef` makes this fire only once, right after the
  // popover actually opens.
  useEffect(() => {
    if (popover && popoverJustOpenedRef.current) {
      popoverJustOpenedRef.current = false;
      setTimeout(() => {
        nameInputRef.current?.focus();
        nameInputRef.current?.select(); // pre-filled (address flow) or not, a no-op-safe touch either way
      }, 0);
    }
  }, [popover]);

  const closePopover = () => {
    if (placementMarkerRef.current) {
      placementMarkerRef.current.remove();
      placementMarkerRef.current = null;
    }
    const map = mapRef.current;
    if (map && moveHandlerRef.current) {
      map.off('move', moveHandlerRef.current);
      moveHandlerRef.current = null;
    }
    setPopover(null);
  };

  const savePopover = (e) => {
    e.preventDefault();
    if (!popover || !popover.name.trim()) return;
    if (popover.editId) {
      updateCustomStop(popover.editId, { name: popover.name.trim(), note: popover.note.trim() });
      showToast('Stop updated.');
    } else {
      addCustomStop({ name: popover.name, note: popover.note, lat: popover.lat, lng: popover.lng });
      showToast('Custom stop added.');
    }
    closePopover();
  };

  const handlePickAddressResult = (result) => {
    const map = mapRef.current;
    if (!map) return;
    if (placementMode !== 'idle') setPlacementMode('idle'); // this replaces click-to-place, not alongside it
    map.flyTo({ center: [result.lng, result.lat], zoom: Math.max(map.getZoom(), 14), essential: true });
    openCustomPopover({ lat: result.lat, lng: result.lng }, null, result.shortLabel);
  };

  const flyToStop = (loc) => {
    const map = mapRef.current;
    if (!map || !loc) return;
    map.flyTo({ center: [loc.lng, loc.lat], zoom: Math.max(map.getZoom(), 15), speed: 0.9 });
  };

  const flyToFitLocs = (locs) => {
    const map = mapRef.current;
    if (!map || locs.length === 0) return;
    if (locs.length === 1) {
      flyToStop(locs[0]);
      return;
    }
    const bounds = locs.reduce(
      (b, loc) => b.extend([loc.lng, loc.lat]),
      new maplibregl.LngLatBounds([locs[0].lng, locs[0].lat], [locs[0].lng, locs[0].lat])
    );
    map.fitBounds(bounds, { padding: 80, maxZoom: 15, duration: 700 });
  };

  // ---------- "route via metro stations" ----------
  const toggleViaStations = async () => {
    const next = !viaStations;
    setViaStations(next);
    if (next && stationList === null && !stationsLoading) {
      setStationsLoading(true);
      const list = await fetchStations();
      setStationList(list);
      setStationsLoading(false);
      if (list.length === 0) showToast('Could not load metro/station data right now.');
    }
  };

  // ---------- saved routes: save / load / delete ----------
  const handleSaveRoute = (name) => {
    saveRoute(name);
    // Workspace is left as-is on purpose — saving just checkpoints the
    // current route under a name; use "+ New" to start a fresh one.
    showToast(`Saved “${name}”.`);
  };

  const handleSaveRouteAsNew = (name) => {
    saveRoute(name, { asNew: true });
    showToast(`Saved “${name}” as a new route.`);
  };

  const handleNewRoute = () => {
    if (placementMode !== 'idle') setPlacementMode('idle');
    if (popover) closePopover();
    clearRoute();
    showToast('Started a new route.');
  };

  const handleLoadRoute = (id) => {
    const route = savedRoutes.find((r) => r.id === id);
    if (!route) return;
    loadRoute(id);
    const locs = route.stops.map((s) => resolveStop(s)).filter(Boolean);
    flyToFitLocs(locs);
    showToast(`Loaded “${route.name}”.`);
    if (isMobileViewport()) setSheetOpen(true); // they'll want to see what just loaded
  };

  // Forking loads a saved route's stops as a fresh, unsaved working route —
  // deliberately detached (no activeRouteId), so the eventual "Save route"
  // can only create a new entry, never silently overwrite the original.
  const handleForkRoute = (id) => {
    const route = savedRoutes.find((r) => r.id === id);
    if (!route) return;
    const name = forkRoute(id);
    const locs = route.stops.map((s) => resolveStop(s)).filter(Boolean);
    flyToFitLocs(locs);
    showToast(`Forked “${name}” — make your changes, then save it under a new name.`);
    if (isMobileViewport()) setSheetOpen(true);
  };

  const handleDeleteRoute = (id, name) => {
    if (!window.confirm(`Delete the saved route “${name}”? This can't be undone.`)) return;
    deleteRoute(id);
    showToast('Route deleted.');
  };

  const handleAddPandalFromSearch = (idx) => {
    addPandalStop(idx);
    const p = PANDALS[idx];
    flyToStop({ lat: p.lat, lng: p.lng });
    if (isMobileViewport()) setSheetOpen(false);
  };

  return (
    <div className="route-page">
      {/* a plain div, not <header> — the existing global stylesheet has an
          unscoped `header{ position:absolute; ... }` rule written for the
          main map page's overlay header, and an element-type selector like
          that applies to any <header> on any page, not just that one. */}
      <div className="route-topbar">
        <Link to="/" className="route-back" aria-label="Back to home">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Pujo Yatra</span>
        </Link>
        <h1>Route Planner</h1>
        <ChatLauncherButton />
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

      <div className="route-body">
        <button
          type="button"
          className={`route-sheet-toggle${sheetOpen ? ' open' : ''}`}
          aria-label={sheetOpen ? 'Hide route list' : 'Show route list'}
          aria-expanded={sheetOpen}
          onClick={() => setSheetOpen((v) => !v)}
        >
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
            <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>{stops.length ? `${stops.length} stop${stops.length === 1 ? '' : 's'}` : 'Your route'}</span>
        </button>

        <aside className={`route-sidebar${sheetOpen ? ' open' : ''}`}>
          <div className="route-sidebar-head">
            <div className="route-sidebar-title">
              <h2>
                Your Route
                {stops.length > 0 && <span className="route-count">{stops.length}</span>}
              </h2>
              {activeRoute && (
                <p className="route-active-name">
                  {activeRoute.name}
                  {isDirty && <span className="route-dirty-dot" title="Unsaved changes">●</span>}
                </p>
              )}
            </div>
            <button
              type="button"
              className="route-new-btn"
              onClick={handleNewRoute}
              disabled={stops.length === 0 && !activeRouteId}
              title="Start a new, empty route"
            >
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                <path d="M12 5v14M5 12h14" strokeLinecap="round" />
              </svg>
              New
            </button>
          </div>

          <div
            className="toggle-row route-location-toggle"
            role="switch"
            aria-checked={myLoc.startFromLocation}
            aria-label="Start the route from my current location"
            tabIndex={0}
            onClick={myLoc.toggle}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), myLoc.toggle())}
          >
            <span>{myLoc.locating ? 'Locating…' : 'Start from my location'}</span>
            <div className={`switch${myLoc.startFromLocation ? ' on' : ''}`} aria-hidden="true"></div>
          </div>

          <div
            className="toggle-row route-location-toggle"
            role="switch"
            aria-checked={viaStations}
            aria-label="Route via nearby metro stations, where practical"
            tabIndex={0}
            onClick={toggleViaStations}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), toggleViaStations())}
          >
            <span>{stationsLoading ? 'Loading stations…' : 'Route via metro stations'}</span>
            <div className={`switch${viaStations ? ' on' : ''}`} aria-hidden="true"></div>
          </div>
          {viaStations && stationList && stationList.length === 0 && (
            <p className="route-save-hint">No metro/station data available right now.</p>
          )}

          <div
            className="toggle-row route-location-toggle"
            role="switch"
            aria-checked={showAllPandals}
            aria-label="Show all pandals on the map, not just your route stops"
            tabIndex={0}
            onClick={() => setShowAllPandals((v) => !v)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setShowAllPandals((v) => !v))}
          >
            <span>{showAllPandals ? 'Showing all pandals' : 'Showing route stops only'}</span>
            <div className={`switch${showAllPandals ? ' on' : ''}`} aria-hidden="true"></div>
          </div>

          {routeResult.status !== 'idle' && (
            <p className={`route-info route-info-${routeResult.status === 'loading' ? 'loading' : routeResult.source}`}>
              {/* trailing ellipsis is animated by .route-info-loading::after in CSS */}
              {routeResult.status === 'loading' && 'Calculating the shortest path'}
              {routeResult.status === 'ok' &&
                routeResult.source === 'osrm' &&
                `${(routeResult.distanceMeters / 1000).toFixed(1)} km · about ${Math.max(
                  1,
                  Math.round(routeResult.durationSeconds / 60)
                )} min by road${routeStations.length > 0 ? ` · via ${routeStations.map((s) => s.name).join(', ')}` : ''}`}
              {routeResult.status === 'ok' &&
                routeResult.source === 'straight-line' &&
                'Road routing is unavailable right now — showing a straight-line path instead.'}
            </p>
          )}

          {stops.length > 0 && (
            <div className="route-action-row">
              {googleMapsUrl && (
                <a
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="route-gmaps-btn"
                  title="Opens this route in Google Maps for real walking directions"
                >
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M12 21s7-6.5 7-11.5A7 7 0 0 0 5 9.5C5 14.5 12 21 12 21z" strokeLinejoin="round" />
                    <circle cx="12" cy="9.5" r="2.3" />
                  </svg>
                  Google Maps
                </a>
              )}
              {stops.length > 0 && (
                <button
                  type="button"
                  className="route-share-btn"
                  onClick={handleShareClick}
                  title="Copy a link that opens this exact route for anyone"
                >
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <circle cx="18" cy="5" r="2.6" /><circle cx="6" cy="12" r="2.6" /><circle cx="18" cy="19" r="2.6" />
                    <path d="M8.3 10.7l7.4-4.4M8.3 13.3l7.4 4.4" strokeLinecap="round" />
                  </svg>
                  Share route
                </button>
              )}
            </div>
          )}

          {shareUrl && (
            <div className="route-share-box">
              <input
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.target.select()}
                aria-label="Shareable route link"
              />
              <div className="route-share-box-actions">
                <button type="button" onClick={handleCopyShareLink}>
                  {shareCopied ? 'Copied ✓' : 'Copy link'}
                </button>
                <button type="button" className="route-share-box-close" onClick={() => setShareUrl(null)} aria-label="Close">
                  ×
                </button>
              </div>
            </div>
          )}

          <RouteOptimizePanel resolvedStops={resolvedStops} optimizing={optimizing} onOptimize={handleOptimizeRoute} />

          <RouteStopList
            resolvedStops={resolvedStops}
            reorderStops={reorderStops}
            removeStop={removeStop}
            flyToStop={flyToStop}
            openCustomPopover={openCustomPopover}
          />

          <RouteAddStop
            isPandalInRoute={isPandalInRoute}
            onAddPandal={handleAddPandalFromSearch}
            onTogglePlacement={() => setPlacementMode((m) => (m === 'custom' ? 'idle' : 'custom'))}
            onPickAddress={handlePickAddressResult}
          />

          <SaveRouteModal
            activeRoute={activeRoute}
            activeRouteId={activeRouteId}
            stopsCount={stops.length}
            onSave={handleSaveRoute}
            onSaveAsNew={handleSaveRouteAsNew}
          />

          <SavedRoutesList
            savedRoutes={savedRoutes}
            activeRouteId={activeRouteId}
            onLoad={handleLoadRoute}
            onFork={handleForkRoute}
            onDelete={handleDeleteRoute}
          />
        </aside>

        <div className="route-map-wrap">
          <div id="routeMap" ref={mapContainerRef}></div>

          {placementMode === 'custom' && (
            <div className="route-banner" role="status">
              <span>Click anywhere on the map to place a stop</span>
              <button type="button" onClick={() => setPlacementMode('idle')}>
                Cancel
              </button>
            </div>
          )}

          {pendingShare && (
            <div className="route-banner" role="status">
              <span>
                Open shared route with {pendingShare.length} stop{pendingShare.length === 1 ? '' : 's'}? This
                replaces your current route.
              </span>
              <button type="button" onClick={handleAcceptSharedRoute}>
                Load it
              </button>
              <button type="button" className="route-banner-btn-ghost" onClick={handleDismissSharedRoute}>
                Dismiss
              </button>
            </div>
          )}

          <CustomStopPopover popover={popover} setPopover={setPopover} nameInputRef={nameInputRef} onSubmit={savePopover} onClose={closePopover} />
        </div>
      </div>

      <div className={`toast${toast ? ' show' : ''}`} role="status" aria-live="polite">
        {toast}
      </div>
    </div>
  );
}
