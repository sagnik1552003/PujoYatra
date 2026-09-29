import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { PANDALS } from '../lib/pandals.js';

// A route stop is one of:
//   { id, type: 'pandal', pandalIndex }             — references PANDALS[pandalIndex]
//   { id, type: 'custom', name, note, lat, lng }     — a fully custom point
//
// Pandal stops deliberately don't duplicate the pandal's own data (name,
// area, coordinates) — they just hold the index into the existing PANDALS
// array, same spirit as everything else in this app that treats pandals.json
// as the single source of truth for that data.
//
// A saved route is { id, name, stops, createdAt, updatedAt } — a named,
// persisted snapshot of a stop list. The *working* stop list (`stops` below)
// is always the one being edited; saving copies it into `savedRoutes` under
// a name, and loading copies a saved one back into the working list.

const STORAGE_KEY = 'pujo-route-stops';
const SAVED_STORAGE_KEY = 'pujo-saved-routes';
const RouteContext = createContext(null);

// Exported so lib/shareRoute.js can mint fresh stop ids when it decodes a
// shared link's stops — those never travel with an id of their own (see
// that file's header comment).
export function genId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `stop-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function loadStoredStops() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return []; // corrupt/unavailable storage — start fresh rather than crash
  }
}

function loadSavedRoutes() {
  try {
    const raw = localStorage.getItem(SAVED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// Normalizes either stop type into the {name, subtitle, lat, lng} shape
// everything else (the stop list, the map markers, the route line) wants —
// so callers never need to branch on `stop.type` themselves.
export function resolveStop(stop) {
  if (stop.type === 'custom') {
    return { name: stop.name, subtitle: stop.note || 'Custom stop', lat: stop.lat, lng: stop.lng };
  }
  const p = PANDALS[stop.pandalIndex];
  if (!p) return null; // dataset changed under us — drop it silently at render time
  return { name: p.n, subtitle: p.ar, lat: p.lat, lng: p.lng };
}

export function RouteProvider({ children }) {
  const [stops, setStops] = useState(loadStoredStops);
  const [savedRoutes, setSavedRoutes] = useState(loadSavedRoutes);
  // Which saved route (if any) the working `stops` currently came from —
  // lets "Save" default to updating that same entry instead of always
  // forking a new one, and lets the UI show what's currently loaded.
  const [activeRouteId, setActiveRouteId] = useState(null);

  // Guards against echoing the just-loaded value straight back to storage on
  // mount. A useEffect fires right after the first render regardless of
  // whether its dependency actually changed — so without this guard, a
  // transient read failure (corrupt JSON, a quota error, storage briefly
  // locked) that made loadStoredStops()/loadSavedRoutes() fall back to []
  // would get permanently and silently written over the real data, before
  // there's ever a chance to notice or recover it. Only persist once a real,
  // subsequent state change has happened.
  //
  // This compares against the pristine value captured at construction time
  // rather than using a "have I run yet" flag — a flag would get flipped by
  // the *first* of the two mount-time invocations StrictMode deliberately
  // makes in development (to catch exactly this class of "assumes it only
  // runs once" effect bug), leaving the guard defeated on the second one.
  // Comparing by reference instead survives any number of invocations, since
  // every real mutator in this file (add/remove/reorder/save/etc.) always
  // returns a new array — it never mutates `stops`/`savedRoutes` in place —
  // so reference equality reliably means "still the untouched initial load."
  const initialStopsRef = useRef(stops);
  const initialSavedRoutesRef = useRef(savedRoutes);

  useEffect(() => {
    if (stops === initialStopsRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stops));
    } catch {
      /* localStorage unavailable — route still works for this session */
    }
  }, [stops]);

  useEffect(() => {
    if (savedRoutes === initialSavedRoutesRef.current) return;
    try {
      localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(savedRoutes));
    } catch {
      /* localStorage unavailable — saved routes still work for this session */
    }
  }, [savedRoutes]);

  const isPandalInRoute = (pandalIndex) => stops.some((s) => s.type === 'pandal' && s.pandalIndex === pandalIndex);

  const addPandalStop = (pandalIndex) => {
    setStops((prev) => (prev.some((s) => s.type === 'pandal' && s.pandalIndex === pandalIndex)
      ? prev // already in the route — no duplicates
      : [...prev, { id: genId(), type: 'pandal', pandalIndex }]));
  };

  const addCustomStop = ({ name, note, lat, lng }) => {
    const id = genId();
    setStops((prev) => [...prev, { id, type: 'custom', name: name.trim(), note: note.trim(), lat, lng }]);
    return id;
  };

  const updateCustomStop = (id, { name, note }) => {
    setStops((prev) => prev.map((s) => (s.id === id && s.type === 'custom' ? { ...s, name, note } : s)));
  };

  const removeStop = (id) => setStops((prev) => prev.filter((s) => s.id !== id));

  const reorderStops = (fromIndex, toIndex) => {
    setStops((prev) => {
      if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= prev.length || toIndex >= prev.length) {
        return prev;
      }
      const next = prev.slice();
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  };

  // Replaces the working stops with the same stops in a new order — used by
  // "Optimize route" (RoutePlanner.jsx / lib/routeOptimize.js), which
  // computes a full visiting-order permutation in one go rather than a
  // single drag-move. `orderedIds` must be a permutation of the current
  // stops' ids; anything else (a stop removed while the optimize request
  // was in flight, a stale id) is rejected and the working stops are left
  // untouched — fail soft rather than silently dropping or duplicating a
  // stop. Identity is by id, not index, for the same reason: indices can
  // shift out from under an in-flight async request, ids can't.
  const reorderAllStops = (orderedIds) => {
    setStops((prev) => {
      if (orderedIds.length !== prev.length) return prev;
      const byId = new Map(prev.map((s) => [s.id, s]));
      const next = orderedIds.map((id) => byId.get(id));
      return next.some((s) => !s) ? prev : next;
    });
  };

  const clearRoute = () => {
    setStops([]);
    setActiveRouteId(null); // an empty route isn't "that saved route" anymore
  };

  // Saves the *current* working stops under `name`. By default, if the
  // working stops came from an already-saved route, this updates that same
  // entry; pass `{ asNew: true }` to fork a separate copy instead. Returns
  // the id of the saved (or updated) route.
  const saveRoute = (name, { asNew = false } = {}) => {
    const trimmed = name.trim();
    if (!trimmed || stops.length === 0) return null;

    const updatingId = !asNew && activeRouteId && savedRoutes.some((r) => r.id === activeRouteId) ? activeRouteId : null;

    if (updatingId) {
      setSavedRoutes((prev) =>
        prev.map((r) => (r.id === updatingId ? { ...r, name: trimmed, stops, updatedAt: Date.now() } : r))
      );
      return updatingId;
    }

    const id = genId();
    setSavedRoutes((prev) => [...prev, { id, name: trimmed, stops, createdAt: Date.now(), updatedAt: Date.now() }]);
    setActiveRouteId(id);
    return id;
  };

  const loadRoute = (id) => {
    const route = savedRoutes.find((r) => r.id === id);
    if (!route) return;
    setStops(route.stops);
    setActiveRouteId(id);
  };

  // Like loadRoute, but deliberately does NOT attach the working stops to
  // that saved route — activeRouteId stays null, so this reads as a brand
  // new, unsaved route that merely started as a copy of `id`. Saving it
  // afterwards can only create a new entry, never overwrite the one it was
  // forked from.
  const forkRoute = (id) => {
    const route = savedRoutes.find((r) => r.id === id);
    if (!route) return null;
    setStops(route.stops);
    setActiveRouteId(null);
    return route.name;
  };

  // Wholesale-replaces the working stops — used when a visitor opens a
  // shared-route link (see lib/shareRoute.js). Same "forked, not attached"
  // semantics as forkRoute above: activeRouteId clears, so an imported route
  // reads as a new, unsaved route rather than silently overwriting whatever
  // saved route happened to be loaded.
  const importStops = (newStops) => {
    setStops(newStops);
    setActiveRouteId(null);
  };

  const deleteRoute = (id) => {
    setSavedRoutes((prev) => prev.filter((r) => r.id !== id));
    setActiveRouteId((current) => (current === id ? null : current));
  };

  const renameRoute = (id, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setSavedRoutes((prev) => prev.map((r) => (r.id === id ? { ...r, name: trimmed, updatedAt: Date.now() } : r)));
  };

  const activeRoute = savedRoutes.find((r) => r.id === activeRouteId) || null;
  // Cheap-enough for the sizes these lists realistically reach.
  const isDirty = !!activeRoute && JSON.stringify(activeRoute.stops) !== JSON.stringify(stops);

  const value = useMemo(
    () => ({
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
      renameRoute,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stops, savedRoutes, activeRouteId]
  );

  return <RouteContext.Provider value={value}>{children}</RouteContext.Provider>;
}

export function useRoute() {
  const ctx = useContext(RouteContext);
  if (!ctx) throw new Error('useRoute() must be used inside <RouteProvider>');
  return ctx;
}
