# Pujo Yatra — React + Vite

A React port of the original single-file HTML "Pujo Yatra" pandal map, built
with Vite (Node-based dev server/build tooling) and MapLibre GL JS.

## Requirements

- Node.js 18+ (Vite 5 requirement)

## Setup

```bash
npm install
npm run dev
```

This starts the Vite dev server (default: http://localhost:5173).

## Build for production

```bash
npm run build
npm run preview   # serves the built dist/ folder locally
```

The production build is emitted to `dist/`. Deploying the static frontend
alone works on any static host, but the nearby-POI/metro-station features
also need the `/api/overpass` serverless function in `api/` (see below) to
be served alongside it — the app is currently deployed to Vercel, which
picks up both automatically with no config beyond the environment variable
described below.

## Project structure

```
pujo-yatra/
├── index.html              # Vite entry HTML (loads fonts + src/main.jsx)
├── package.json
├── vite.config.js
├── vercel.json              # Vercel function config (api/overpass.js timeout)
├── vite-overpass-dev-plugin.js  # Dev-server middleware, see "Overpass proxy" below
├── api/
│   ├── overpass.js          # Vercel serverless function: same-origin Overpass proxy
│   └── _overpassCore.js     # Shared proxy logic (validation, mirror fallback, cache)
└── src/
    ├── main.jsx             # React root
    ├── App.jsx              # App shell
    ├── styles.css           # Global styles ported from the original file
    ├── data/
    │   └── pandals.json     # The 458-pandal dataset extracted from the original HTML
    └── components/
        └── PujoMap.jsx      # The map, sidebar filters, search, geolocation, POI layers
```

## Overpass proxy

`src/lib/overpass.js` calls `/api/overpass` (same origin) instead of
Overpass directly — calling `overpass-api.de` straight from the browser
intermittently fails in production with a CORS error even though the exact
same request works from a server, so it's proxied through a small Vercel
serverless function (`api/overpass.js`, logic shared with the dev-only Vite
middleware in `vite-overpass-dev-plugin.js` so `npm run dev` doesn't need
`vercel dev` to exercise this). The proxy's upstream endpoint is
configurable via the `OVERPASS_API_URL` env var (server-side only —
deliberately not `VITE_`-prefixed, so it's never bundled into client code);
it defaults to `https://overpass-api.de/api/interpreter` with the same
public mirrors the old client-side code used as fallback. Set it in Vercel
under Project Settings → Environment Variables if you want to point at a
different Overpass instance, and in a local `.env`/`.env.local` for the same
override in dev.

## Notes on the port

- All 458 pandal records from the original `PANDALS` array were extracted
  verbatim into `src/data/pandals.json`.
- Map initialization, marker creation, popups, the custom "locate me"
  control, and the Overpass API POI preloading/layers are ported almost
  line-for-line into a `useEffect` that runs once on mount, since MapLibre
  is inherently imperative.
- Filter state (area, marquee/bonedi toggles, search query) and POI-layer
  visibility are lifted into React `useState` and drive the UI declaratively;
  a `useEffect` re-applies marker visibility whenever filter state changes.
- The nearby restaurants/pharmacies/metro-station query goes through the
  `/api/overpass` proxy described above rather than calling
  `https://overpass-api.de/api/interpreter` directly from the browser, the
  original design — Overpass's CORS support turned out to be flaky enough in
  production to need a same-origin backend boundary after all.
