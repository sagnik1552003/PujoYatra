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

The production build is emitted to `dist/`, but this app is no longer a
purely static bundle: the pandal dataset and the nearby-POI/metro-station
features both depend on the `api/` serverless functions (see below) being
served alongside it — the app is currently deployed to Vercel, which picks
both up automatically with no config beyond the environment variable
described below. A plain static host with no serverless runtime won't work
without reintroducing a way to serve those two endpoints.

## Project structure

```
pujo-yatra/
├── index.html              # Vite entry HTML (loads fonts + src/main.jsx)
├── package.json
├── vite.config.js
├── vercel.json              # Vercel function config (api/overpass.js timeout)
├── vite-overpass-dev-plugin.js  # Dev-server middleware, see "Overpass proxy" below
├── vite-pandals-dev-plugin.js   # Dev-server middleware, see "Pandal data endpoint" below
├── api/
│   ├── overpass.js          # Vercel serverless function: same-origin Overpass proxy
│   ├── _overpassCore.js     # Shared proxy logic (validation, mirror fallback, cache)
│   └── pandals.js           # Vercel serverless function: serves data/pandals.json
└── src/
    ├── main.jsx             # React root
    ├── App.jsx              # Gates rendering on the pandal dataset loading, then app shell
    ├── styles.css           # Global styles ported from the original file
    ├── data/
    │   └── pandals.json     # The 464-pandal dataset (server-side only, see below)
    ├── lib/
    │   └── pandals.js       # Client-side loadPandals(), fetches /api/pandals once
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

## Pandal data endpoint

`src/data/pandals.json` (464 records) is no longer imported directly by
anything under `src/` — that would bundle the whole dataset verbatim into
the client JS, visible to anyone reading page source with zero effort. It's
served instead from `/api/pandals` (`api/pandals.js`, mirrored for
`npm run dev` by `vite-pandals-dev-plugin.js`), fetched once via
`src/lib/pandals.js`'s `loadPandals()`. To be upfront about what this does
and doesn't buy you: it stops the data sitting in the JS bundle, but the
endpoint still hands back the exact same full dataset to anything that
calls it directly — it's a smaller exposure surface, not real scrape
prevention. See CLAUDE.md's "Loading pandals" section for how the app gates
rendering on this fetch resolving before anything that reads pandal data
mounts.

## Notes on the port

- All 464 pandal records from the original `PANDALS` array were extracted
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
