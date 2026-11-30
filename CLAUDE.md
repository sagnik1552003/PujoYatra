# CLAUDE.md

Technical reference for working on Pujo Yatra. Read this before making
changes — it captures hard-won gotchas (mostly MapLibre + CSS interactions)
that are easy to reintroduce if you don't know they exist. For "what's done,
what's next," see [WORKPLAN.md](./WORKPLAN.md).

## What this is

A React + Vite pandal-finder map for Kolkata Durga Puja, originally a
single-file HTML page, ported to React. It has two pages:

- **`/`** — the main map: browse/filter/search 464 pandals, nearby
  restaurants/pharmacies/metro-stations, a "suggest a missing pandal" flow.
- **`/route`** — the Route Planner: build a multi-stop route (pandals +
  custom points), see a real road-network shortest path drawn on its own
  map, optionally starting from your live location, and save/load/delete
  multiple named routes.

No real backend — no database, no auth, no business logic server-side.
Persistence is `localStorage`; routing/POI data comes from free public APIs
(OSRM demo router, Overpass). There is a small `api/` directory of Vercel
serverless functions, but each one is a thin, stateless pass-through: `/api/overpass`
proxies Overpass requests server-side (the browser can't call
`overpass-api.de` directly in production — flaky/missing CORS headers on
that public instance), and `/api/pandals` serves `src/data/pandals.json`
over HTTP instead of it being bundled into client JS (see that file's
section below). Neither one is a "backend" in the sense of owning data or
state — both are still just reading/forwarding the same static, checked-in
files this app always had.

## Stack

- React 18 (function components + hooks only, no class components)
- Vite 5 (`npm run dev` / `npm run build` / `npm run preview`)
- Plain JavaScript/JSX — **no TypeScript**
- `maplibre-gl` ^5.12.0 — imperative map API, wrapped in React via refs + `useEffect`
- `react-router-dom` ^6 with `HashRouter` (not `BrowserRouter` — there's no
  server rewrite config for a static host, so hash routing avoids 404s on
  deep-link/refresh of `/route`)
- No state library beyond React Context (`RouteContext.jsx`) — this was an
  explicit constraint from the feature spec that added the Route Planner;
  don't introduce Redux/Zustand/etc.

**There is no lint or typecheck script.** `package.json` only has `dev`,
`build`, `preview`. `npm run build` is the only automated check available —
run it after any change and treat a clean build as the bar, but it will not
catch everything (see Testing below).

## File map

```
api/
├── pandals.js                 GET /api/pandals — serves data/pandals.json server-side
├── overpass.js                 POST /api/overpass — proxies an Overpass query server-side
└── _overpassCore.js            Shared proxy logic (validation, mirror fallback, cache)
src/
├── main.jsx                  React root
├── App.jsx                   Gates on loadPandals(), then RouteProvider + HashRouter + Routes
├── styles.css                All styles — design tokens, both pages, all themes
├── data/
│   └── pandals.json           464-pandal dataset (single source of truth for pandal data) —
│                               server-side only; nothing under src/ imports this file
│                               directly, see lib/pandals.js below
├── lib/
│   ├── pandals.js               loadPandals() + the live PANDALS binding — see "Loading
│   │                             pandals" below
│   ├── overpass.js               queryOverpass() — POSTs to /api/overpass (same-origin)
│   ├── theme.js                MAP_STYLES + getInitialTheme(), shared by both map pages
│   ├── routeGeometry.js        getRouteGeometry(points) — isolated routing abstraction
│   └── stations.js             fetchStations() + insertNearbyStations() — "route via metro stations"
├── context/
│   └── RouteContext.jsx       Route state: working stops + saved routes, localStorage-backed
└── components/
    ├── PujoMap.jsx             Main map page (filters, search, POIs, suggest-a-pandal)
    └── RoutePlanner.jsx        Route Planner page (its own map, stop list, saved routes)
```

`public/fonts/AnandaNeptouch2.ttf` — licensed display font, self-hosted via
`@font-face`, with Tiro Bangla / Hind Siliguri / JetBrains Mono fallbacks —
same stack used everywhere, don't introduce a second font family.

`public/images/durga-face.png` / `durga-face(black).png` — the badge
artwork used directly as the circular pandal marker (no pin/teardrop shape
for regular pandals — that was a deliberate simplification from an earlier
pin-based design), and as the site favicon (`index.html`).

## State & persistence

Three `localStorage` keys, all read defensively (try/catch, fall back to
empty/default on corrupt or unavailable storage — private-browsing tabs
etc. must not crash the app):

| Key | Shape | Owner |
|---|---|---|
| `pujo-theme` | `"light" \| "dark"` | `lib/theme.js`, written by both `PujoMap.jsx` and `RoutePlanner.jsx` |
| `pujo-route-stops` | `Stop[]` — the *working* (in-progress) route | `RouteContext.jsx` |
| `pujo-saved-routes` | `{id, name, stops, createdAt, updatedAt}[]` | `RouteContext.jsx` |

A route **stop** is one of:
```js
{ id, type: 'pandal', pandalIndex }             // references PANDALS[pandalIndex] — no data duplication
{ id, type: 'custom', name, note, lat, lng }    // a fully custom point
```
`resolveStop(stop)` in `RouteContext.jsx` normalizes either shape into
`{name, subtitle, lat, lng}` — every consumer (stop list, map pins, the
route line) should go through this rather than branching on `stop.type`
itself.

`RouteContext` also tracks `activeRouteId` (which saved route, if any, the
working stops came from) and derives `isDirty` (JSON-diff between the
active saved route's stops and the current working stops) — used to show
the "unsaved changes" dot in the sidebar header.

**Loading vs. forking a saved route** — two different context actions with
different intent: `loadRoute(id)` copies a saved route's stops into the
working `stops` *and* sets `activeRouteId`, so subsequent saves update that
same entry ("editing this route"). `forkRoute(id)` copies the stops but
leaves `activeRouteId` null, so it reads as a brand-new unsaved route that
merely started as a copy — a subsequent save can only create a new entry,
never silently overwrite the one it was forked from. `RoutePlanner.jsx`
exposes both: "Open" on a saved-route row calls `loadRoute`; the small
duplicate-icon button next to it calls `forkRoute` (`handleForkRoute`).
Forking and then wanting to overwrite instead is the *other* direction —
already covered by "Save as new" below.

**Saving does not clear the workspace.** `saveRoute()` never touches
`stops` itself, and `RoutePlanner.jsx`'s save handlers (`handleSaveSubmit`,
`handleSaveAsNew`) deliberately don't call `clearRoute()` after it — the
working stops stay exactly as they were, now checkpointed under a name
(shown as `activeRoute` in the sidebar). Starting a fresh, empty route is
a separate, explicit action: the "+ New" button (`handleNewRoute`). Note
this was flipped from an earlier design (save-then-auto-clear) after user
feedback — if you're tempted to reintroduce an auto-clear-on-save, don't;
it was explicitly reversed.

**"Save as new" while updating a loaded route**: when `activeRouteId` is
set, the save modal (`saveModal` state, opened by `.route-save-btn`) shows
both "Update" (overwrite the loaded route) and "Save as new" (`saveRoute(name,
{ asNew: true })`, forks a separate entry, leaves the original untouched)
— this is the in-context alternative to explicitly forking first.

## Loading pandals — `lib/pandals.js` + the App.jsx gate

`src/data/pandals.json` is no longer imported directly by anything under
`src/` — that would put all 464 records verbatim into the static JS bundle,
readable straight out of page source with no scraping effort at all. It's
fetched once from `/api/pandals` (`api/pandals.js`, which reads that same
file server-side) via `lib/pandals.js`'s `loadPandals()`. Be clear about
what this does and doesn't buy you: it stops the data sitting in the JS
bundle, but `/api/pandals` still hands back the identical full dataset to
anyone (or any script) that calls it directly — this is not a real
anti-scraping measure, just a smaller exposure surface.

`lib/pandals.js` exports `PANDALS` as `export let` (not a default export of
a value) specifically so every `import { PANDALS } from './lib/pandals.js'`
is a live ES-module binding: once `loadPandals()` resolves and reassigns
`PANDALS`, every importer sees the populated array without re-importing
anything. That only works safely because **every consumer — `Landing.jsx`,
`PujoMap.jsx`, `RoutePlanner.jsx`, `RouteContext.jsx`'s `resolveStop`,
`lib/stations.js`, `lib/geocode.js`, `lib/shareRoute.js` — assumes `PANDALS`
is already populated the moment it runs**, same as when it was a
synchronous JSON import; none of them re-render when it changes later.
`App.jsx` is what makes that assumption safe: it calls `loadPandals()` once
and doesn't mount `<RouteProvider>`/`<Routes>` (so nothing above ever
renders) until it resolves, showing a plain `.app-boot-screen` in the
meantime. If you add a new top-level consumer of `PANDALS`, it inherits
this guarantee for free as long as it only mounts through the normal route
tree — but a `useMemo(() => ..., [])` (or any other "compute once at mount"
pattern) reading `PANDALS` **outside** that tree (e.g. something rendered
directly in `App.jsx` above the gate) would freeze on the empty array,
exactly like the fix for the analogous bug this pattern was designed to
avoid.

`vite-pandals-dev-plugin.js` mirrors `api/pandals.js` for `npm run dev`
(same reasoning as `vite-overpass-dev-plugin.js`) — local dev doesn't need
`vercel dev` for this either.

## AI assistant (RAG chatbot) — in progress, `rag/`

Being built in phases on the `feature/rag-chatbot` branch. Start with
[docs/rag-architecture.md](./docs/rag-architecture.md) (phase status, layout)
and [decisions.md](./decisions.md) (why each choice was made). `rag/` is
**server-only**: nothing under `src/` may import from it, so it never ends up
in the browser bundle (and API keys used there never reach the client).
`rag/generated/documents.json` is built by `npm run rag:ingest` from
`pandals.json` + `scripts/pandalContent.mjs` + `src/data/curatedRoutes.js`.
Re-run it (then `npm run rag:embed`) after changing any of those three.

Since Phase 5 there's a live endpoint and UI:
- `POST /api/chat` (`api/chat.js`, logic in `api/_chatCore.js`, mirrored for
  `npm run dev` by `vite-chat-dev-plugin.js`).
- The "Ask Pujo Yatra" panel: `src/components/chat/`, state in
  `src/context/ChatContext.jsx` (mounted above `<Routes>` in `App.jsx`),
  styles in `src/styles.chat.css`. The launcher sits in both map pages'
  header rows.
- Needs `GEMINI_API_KEY` in `.env.local` (dev) or in the Vercel project's
  environment variables (prod). See `.env.example` for every setting.
- **Dev-server gotcha:** the chat middleware imports `rag/` lazily, and Node
  caches it for the life of the Vite process. Editing files under `rag/`
  does **not** take effect until the dev server is restarted (HMR only
  covers `src/`). This produced a confusing test result once.
- **Free-tier quota:** Gemini chat models allow 20 requests/day/model on
  the free tier (decisions.md ADR-010), so live UI tests use it up fast.
  Prefer mocking `/api/chat` with `page.route()` for UI-only checks.

## The routing abstraction — `lib/routeGeometry.js`

`getRouteGeometry(points)` takes `[{lat, lng}, ...]` in visit order and
returns `{geometry, distanceMeters, durationSeconds, source}`. This is the
**only** place that knows which routing backend is in use — everything else
(the route line layer, the distance/duration pill) just reads this shape.

Currently backed by OSRM's public demo router
(`router.project-osrm.org/route/v1/driving`) — free, no API key, satisfies
an explicit constraint from the feature spec to not add Google Directions or
another paid routing service. **Driving profile only** — the OSRM public
demo does not offer a free walking profile, which is a real limitation for
a pandal-hopping app where people mostly walk. Swapping backends (self-hosted
OSRM with a foot profile, OpenRouteService, a real backend) means changing
only the body of the `try` block in this file.

On any failure (network error, rate-limited demo instance, no route found)
it falls back to a straight-line connector with `source: 'straight-line'`
and **`distanceMeters`/`durationSeconds` explicitly `null`** — never
fabricate a number for the fallback case. `RoutePlanner.jsx` renders this
as an honest "route unavailable, showing straight-line" pill, not a fake
estimate.

Callers must race-guard requests (see `routeRequestIdRef` in
`RoutePlanner.jsx`) since stops/location can change again before a fetch
resolves.

## "Route via metro stations" — `lib/stations.js`

An opt-in toggle on the Route Planner (off by default). `fetchStations()`
queries Overpass (same city bbox and station tags as the main map's own POI
layer, but a separate call — kept independent on purpose, see the file's
header comment) and caches the result for the page's lifetime.
`insertNearbyStations(points, stations)` is a **plain geometric heuristic**:
for each leg longer than ~900m, it finds the station (if any) whose
detour cost — `dist(a,station) + dist(station,b) - dist(a,b)` — is smallest
and under ~1800m, and inserts it as a waypoint on that leg. It does **not**
attempt real multi-modal transit routing (no transfer times, no line data,
no "faster by metro" claim) — it just nudges the road router through a
station that's a reasonable detour, which `RoutePlanner.jsx` renders as a
small `.route-station-pin` marker and an honest "· via <name>" clause
appended to the OSRM result line (never shown for the straight-line
fallback's numbers, since there aren't any). Toggling it on lazily fetches
station data once; toggling off just stops passing it into `renderRoute()`.
If you extend this, keep the same discipline as `routeGeometry.js`: never
let it imply a computed transit itinerary it didn't actually run.

## Design system (`styles.css`)

CSS custom properties, typed via `@property` for animatable colors, so
light↔dark theme switching cross-fades smoothly with a single `transition`
list on `:root` rather than per-element transition rules. Dark theme is
`:root[data-theme="dark"]`; `color-scheme` is set per theme so native
browser chrome (scrollbars, `<select>` popups) matches too.

Key tokens: `--bg --panel --panel-solid --ink --ink-dim --line --line-strong
--ctrl-hover --glass-light --glass-edge` (structure/surfaces), `--gold
--gold-soft --gold-ink` (marquee pandals), `--sepia --sepia-soft` (heritage/
bonedi pandals), `--vermilion --vermilion-soft` (accent / user-generated
content — also used for custom route stops), `--transit` (metro/station
POIs), plus shape (`--r-sm/md/lg`) and motion (`--ease-out/--ease-in-out/
--ease-drawer`, `--dur-fast/base/slow`) tokens.

Two frosted-glass weights: `--panel` (heavy, structural surfaces like the
sidebar) and `--glass-light` (light, interactive chips) — both use
`backdrop-filter: blur() saturate()`.

Every new class must get coverage in the existing mobile / reduced-motion /
reduced-transparency / prefers-contrast media queries — this project treats
those as non-optional, not an afterthought.

## MapLibre + CSS gotchas (read before touching markers/popups)

These bit us in earlier sessions. All are already fixed in the current code
— this list exists so you don't reintroduce them.

1. **Don't set `position` on a marker element's class.** MapLibre applies
   `.maplibregl-marker{position:absolute}` directly to the element you pass
   as `new Marker({element})` — not a wrapper. If your own CSS class on that
   same element also declares `position` (e.g. `position:relative`), source
   order can make yours win, and the marker falls into normal document flow
   instead of being positioned on the map. (This exact bug once turned 458
   markers into a 16488px-tall scrolling list.) Keep marker root elements
   free of a `position` declaration.

2. **Don't put `transform` on the marker root either.** MapLibre sets an
   inline `transform` on the marker element every animation frame to
   position it on the map — any CSS `transform` you declare on that same
   element (hover scale, marquee pulse, search-hit highlight) is silently
   overridden. Put scale/hover transforms on a **child** element instead
   (`.pin-body`, `.route-pin-body`, etc.), never the element MapLibre owns.

3. **`animation` with `fill-mode: both` locks in the `to` keyframe
   permanently** — if a keyframe animates `transform` but its `to` state
   omits a static positioning transform the element needs (e.g.
   `translateX(-50%)` for centering), the animation strips that transform
   for good once it finishes. Always write the *full* static transform into
   both the `from` and `to` states of any keyframe touching a positioned/
   centered element. (`banner-in`, `popover-in` follow this; `route-banner`
   and `route-popover` each got their own dedicated keyframe rather than
   reusing an unrelated one, since the correct static transform differs.)

4. **Hover-popups with interactive content need a close grace-period —
   and it needs real headroom, not just "some" grace period.** A popup that
   floats above/beside its marker requires the cursor to cross empty space
   to reach a button inside it — an instant `mouseleave`-closes handler on
   the marker will close the popup before the click lands. Use a
   `scheduleClose` timer (grace period, currently 350ms — 200ms shipped
   first and turned out to intermittently close mid-journey: the popup's
   "+ Add to Route" button is the *last* row in its content, so when
   MapLibre flips the popup to open *below* the marker instead of above —
   e.g. markers near the top of the viewport, no room above — that button
   ends up furthest from the cursor's starting point, not closest) on marker
   mouseleave, cancel it on mouseenter of the popup element itself, and wire
   this exactly once per popup (a `popupHoverWired`-style flag) — attaching
   it on every open leaks listeners.

5. **Event handlers registered once close over stale state.** Marker
   click/popup handlers built inside a one-time `map.on('load', ...)` effect
   capture whatever React state existed at that instant. To read *live*
   state (e.g. "is this pandal already in the route?") from inside such a
   handler, sync the value into a `useRef` via its own `useEffect` and read
   the ref inside the handler — never read the state variable directly
   there. (`stopsRef` in both `PujoMap.jsx` and `RoutePlanner.jsx`.)

6. **Don't gate marker creation on `map.isStyleLoaded()`** after adding a
   new source/layer dynamically (e.g. the route line source) — it can
   transiently report `false` right after `addSource`/`addLayer` even
   though the map is fully usable, which will silently prevent markers from
   ever rendering. Marker placement doesn't need this guard.

7. **`box-shadow` doesn't render on `clip-path`-shaped elements** — use
   `filter: drop-shadow(...)` instead.

8. **A `useEffect` keyed on a whole state object re-fires on every field
   edit, not just when the object first appears.** `RoutePlanner.jsx`'s
   custom-stop popover used `useEffect(() => { if (popover) focus(name
   input) }, [popover])` to auto-focus the Name field on open — but every
   keystroke in *either* field replaces `popover` with a new object
   (`{...popover, note: ...}`), so the effect re-ran on every keystroke and
   yanked focus back to the Name field while typing in the Note field,
   making the note effectively untypeable. Fix: a ref flag
   (`popoverJustOpenedRef`) set right before `setPopover(...)` at open time
   and cleared the first time the effect actually fires, so the focus only
   happens once per open, not once per edit. Watch for this pattern anywhere
   an effect depends on a frequently-replaced object just to catch a single
   "this just appeared" transition — depend on a stable id/flag instead.

## Testing conventions

There's no test suite. Verification in this project has consistently meant:
**build, then drive the actual UI live with Playwright (headless Chromium)
and assert on real DOM/computed-style/network state**, not just "it built."
Screenshot for visual confirmation before calling anything done.

Useful patterns already established:
- Mock geolocation: `browser.newContext({ geolocation: {...}, permissions: ['geolocation'] })`.
- Test the OSRM-unreachable fallback path by intercepting the request:
  `page.route('**/router.project-osrm.org/**', route => route.abort())`.
- If a test result looks inexplicable (a feature that should work doesn't,
  inconsistent DOM state), **suspect the test environment before the app**:
  leaked headless Chromium processes from earlier runs (`taskkill //F //IM
  chrome.exe //T` on Windows) and stale Vite dev-server HMR state have both
  caused false negatives here. Kill chrome processes and restart the dev
  server on a fresh port before concluding there's an actual bug.

## Constraints carried over from the original feature spec (still binding)

These were explicit requirements when the Route Planner was built and
should still guide any further work on it:

- Don't rewrite `PujoMap.jsx` wholesale or change the existing pandal
  marker's visual design outside the Route Planner page.
- Don't add Google Directions or any other paid routing/geocoding service —
  free/no-key only (OSRM demo, Overpass).
- No new state-management library — `RouteContext` (plain React Context)
  is the established pattern for cross-page state; extend it rather than
  bypassing it.
- The route line must reflect a real routing computation, never a faked
  distance/duration — see the `routeGeometry.js` fallback behavior above.
