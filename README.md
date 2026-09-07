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

The production build is emitted to `dist/` and can be deployed to any static
host (Netlify, Vercel, GitHub Pages, S3, nginx, etc.) — no server-side code
is required at runtime.

## Project structure

```
pujo-yatra/
├── index.html              # Vite entry HTML (loads fonts + src/main.jsx)
├── package.json
├── vite.config.js
└── src/
    ├── main.jsx             # React root
    ├── App.jsx              # App shell
    ├── styles.css           # Global styles ported from the original file
    ├── data/
    │   └── pandals.json     # The 458-pandal dataset extracted from the original HTML
    └── components/
        └── PujoMap.jsx      # The map, sidebar filters, search, geolocation, POI layers
```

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
- The nearby restaurants/pharmacies query still calls
  `https://overpass-api.de/api/interpreter` directly from the browser, same
  as the original — no backend proxy was needed since Overpass already
  supports CORS for this kind of request.
