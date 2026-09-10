# Work Plan — Pujo Yatra

Progress log and forward-looking notes. Read [CLAUDE.md](./CLAUDE.md) first
for architecture/gotchas; this file is "what's done, what's uncommitted,
what's next."

_Last updated: 2026-09-10 (later same day: added "route via metro stations")._

## Status at a glance

- App is feature-complete for everything requested so far, including the
  two most recent features (real shortest-path routing + live location, and
  optional routing via nearby metro stations) on the Route Planner. **All of
  it is implemented and was verified live** (Playwright, not just a build
  check) before being considered done.
- **3 tracked files modified + 1 new file, none committed yet** — see
  "Uncommitted work" below. This is finished, working code, just not yet
  checked in; nothing is mid-edit or broken.
- No open bugs are known. Nothing was left half-working from a prior turn.

## Completed, in order

1. **Visual redesign** — full design-token system (colors, shape, motion),
   dark mode with smooth cross-fade transitions, frosted-glass surfaces.
2. **Search fix** — highlights matches instead of hiding non-matches; shows
   a message on no results; pandal details on hover, not click.
3. **Theme/UI polish** — theme-reactive icon colors, search bar + theme
   toggle grouped at top-right, new search icon, themed scrollbars/dropdowns.
4. **Suggest-a-missing-pandal flow** — place a marker, fill a form, get a
   copyable summary. No backend — this is intentionally a "prepare text for
   the user to send us" flow, not a submission pipeline.
5. **Marker redesign** — settled on the badge artwork itself as a circular
   marker for pandals (no pin/teardrop shape), after an earlier pin-based
   design was explicitly reverted.
6. **Metro/station POI layer** — via Overpass API, alongside the existing
   restaurants/pharmacies layers.
7. **Mobile support** — burger menu, bottom-sheet panel pattern (later
   reused for the Route Planner's mobile sidebar).
8. **Route Planner v1** (commit `6f2bd83`) — the big one:
   - `/route` page, own map instance, split-pane desktop / bottom-sheet mobile.
   - Add stops three ways, per the original spec: clicking pandal markers
     (with an "Add to Route" popup action, mirrored onto the main map's
     popups too), a searchable add-stop list, or placing a custom marker
     with a name/note form.
   - Numbered pin markers (black/white/gold aesthetic) distinct from the
     circular pandal markers, drag-reorder + up/down buttons, remove/edit.
   - Route line rendered through the isolated `getRouteGeometry()`
     abstraction — at this stage, a straight-line connector only (no real
     routing yet), by explicit design ("don't fake distance/time").
   - `RouteContext.jsx` for state, `localStorage`-persisted.
9. **Multiple named saved routes** — save/list/load/delete, `savedRoutes`
   array in `RouteContext`, `activeRouteId` tracking which one is loaded.
10. **Save-flow UX pass** — added a discoverable "+ New" route action,
    general intuitiveness pass on labels/layout/empty states. (This turn
    briefly included "saving clears the workspace by default" — see item
    13, that was reversed the same day.)
11. **Real shortest-path routing + live location** (most recent feature,
    **uncommitted** — see below):
    - `routeGeometry.js` rewritten to call OSRM's public demo router
      (`router.project-osrm.org`, driving profile) for a real road-network
      route with real distance/duration, falling back to a straight line
      with `distanceMeters`/`durationSeconds` left `null` (never faked) if
      OSRM is unreachable.
    - `RoutePlanner.jsx`: "start from my location" toggle using
      `navigator.geolocation`, a user-location marker on the route map, a
      `routeResult` state driving a distance/duration pill with three
      states (loading / real result / honest fallback notice), and a
      request-id race guard so out-of-order responses can't clobber a newer
      one.
    - Verified live via Playwright: real OSRM routing returns correct
      distance/duration with a road-following gold line; simulated OSRM
      failure (via request interception) correctly shows the dotted
      straight-line fallback with the "unavailable" message and no invented
      numbers.
12. **"Route via metro stations" (opt-in, off by default)** — new
    `lib/stations.js`: `fetchStations()` (its own Overpass call, isolated
    from the main map's) plus `insertNearbyStations()`, a geometric
    detour-cost heuristic that inserts a nearby station into a leg when it's
    a reasonable detour (~900m+ leg, ≤~1800m extra distance, station not
    within ~200m of either endpoint). `RoutePlanner.jsx` gained a second
    toggle next to "Start from my location"; when on, inserted stations
    render as small distinct `.route-station-pin` markers and the OSRM
    result line honestly appends "· via <station name>" — the straight-line
    fallback never claims a station detour since it has no real numbers to
    back it. Deliberately **not** real transit routing (no transfer times,
    no line data, no "faster by metro" claim) — just a nudge to the road
    router, framed honestly as a suggestion. Verified live via Playwright
    with mocked Overpass/OSRM responses: toggle fetches stations, the
    detour heuristic selects the mocked station, the info pill reads
    "5.2 km · about 16 min by road · via Test Metro", exactly one station
    marker renders, zero console errors.
13. **Reverted "clear workspace on save"** — explicit user feedback
    ("actually dont clear the route on saving") reversed part of item 10.
    `handleSaveSubmit`/`handleSaveAsNew` in `RoutePlanner.jsx` no longer
    call `clearRoute()`; the working stops stay in the sidebar after saving,
    now shown as the active saved route by name. The sidebar hint text was
    updated to match ("Saving keeps your stops here — start a new route
    with '+ New'."). Starting fresh is still available, just as an explicit
    action via "+ New" rather than an automatic side effect of saving.
    Verified live via Playwright: after adding a stop and saving it under a
    name, the stop list still shows 1 stop, the sidebar shows it as the
    active route, and the saved-routes list gained the new entry.
14. **Fixed a real bug: typing a note on a custom stop was effectively
    broken.** The popover's auto-focus `useEffect` was keyed on the whole
    `popover` state object, which gets a new reference on every keystroke
    in *either* field — so every character typed into the Note field
    yanked focus straight back to the Name field. Fixed with a
    `popoverJustOpenedRef` flag so the auto-focus only fires once, right
    when the popover opens (see CLAUDE.md gotcha #8 for the general
    pattern). Also defensively guarded `editStop.note` possibly being
    `undefined` when opening the popover to edit an older stop.
15. **Added route forking**, per explicit request: a duplicate-icon button
    next to each saved route (`handleForkRoute` → `RouteContext`'s new
    `forkRoute(id)`) copies that route's stops into the working route
    *without* attaching `activeRouteId` — so it's treated as a brand-new,
    unsaved route from the start. Editing it and clicking "Save route"
    (not "Update", since nothing is attached) always creates a separate
    entry; the original is never at risk of being overwritten by a fork.
16. **Confirmed "Save as new" while updating a loaded route already
    existed and works** — the save modal shows both "Update" and "Save as
    new" whenever a saved route is currently loaded (`activeRouteId` set);
    "Save as new" forks a separate entry and leaves the original untouched.
    This was already implemented from an earlier turn; this session just
    verified it live rather than changing it.

    Items 14–16 verified together live via Playwright: typing a full
    sentence into the note field keeps focus there and the text sticks
    (previously it didn't); forking a saved route detaches it (no active
    route name shown), carries over its stops, and a subsequent save
    creates a new, separate entry while the original is untouched; loading
    a route, editing it, and choosing "Save as new" during the update flow
    also creates a separate entry while leaving the original's stops
    unchanged.

## Uncommitted work (as of this writing)

```
 M src/components/RoutePlanner.jsx
 M src/context/RouteContext.jsx
 M src/lib/routeGeometry.js
 M src/styles.css
?? src/lib/stations.js
?? CLAUDE.md
?? WORKPLAN.md
```

These now carry items 11–16 above (real routing + live location,
route-via-stations, the save-clears-workspace reversal, the note-field
focus bug fix, and route forking) — all finished and verified, just not
yet committed. **Next session: review the diff and commit it in logical
pieces** (real routing + live location; route-via-stations; the save/fork
UX changes together, since they touch the same handlers) rather than one
giant commit, so history stays legible.

## Known limitations / deferred items

- **OSRM demo router is driving-only.** There's no free walking-directions
  equivalent on the public demo instance, which is a real mismatch for an
  app about walking between pandals. Options if this needs fixing later:
  self-host OSRM with a `foot` profile, or switch to OpenRouteService
  (has a free tier with a walking profile). Either change is isolated to
  `lib/routeGeometry.js` by design.
- **OSRM's public demo instance is rate-limited** and explicitly not meant
  for production traffic — fine for development/demo use, but if this app
  gets real usage, self-hosting or a paid-but-cheap alternative should be
  revisited.
- **`README.md` is stale.** It still describes the pre-Route-Planner project
  structure (only mentions `PujoMap.jsx`, doesn't mention `RoutePlanner.jsx`,
  `RouteContext.jsx`, `lib/theme.js`, `lib/routeGeometry.js`, or
  `react-router-dom`). Should be updated to match `CLAUDE.md`'s file map
  next time someone touches project docs — not urgent, but noticeable to
  a new contributor reading it first.
- **No automated test suite / no lint or typecheck script.** Verification
  has relied entirely on manual Playwright-driven checks per feature (see
  CLAUDE.md's Testing section). Adding at least a lint config would catch
  obvious mistakes for free; hasn't been requested yet.

## Possible next features (not requested yet — just visible from context)

Nothing here is committed to; the user has driven this feature-by-feature
and each of these should wait for an explicit ask rather than being started
speculatively:
- Sharing a saved route (export/import, or a shareable link) — not asked
  for, but a natural next step given multiple named routes now exist.
- Editing a pandal stop's position in the drag list via keyboard shortcuts
  beyond the existing up/down buttons.
