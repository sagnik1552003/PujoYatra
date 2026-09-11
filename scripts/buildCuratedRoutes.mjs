// Regenerates src/data/curatedRoutes.js.
//
// ANCHORS below is the actual hand-picked source of truth — each route's
// identity, name, blurb, and start/end landmarks. Run this whenever
// pandals.json changes materially (new pandals added/removed/moved) so the
// infill stops stay accurate to the current dataset:
//
//   node scripts/buildCuratedRoutes.mjs
//
// What it does: for each route, walks the straight-line path through the
// anchor pandals in order, then pulls in every *other* pandal within
// INFILL_RADIUS_M of that path and re-sorts the whole list by projected
// position along it. This is deliberately a simple planar-projection
// nearest-to-segment check, not real street-network distance — good enough
// for "don't skip a pandal two doors down from a road this route already
// walks," not meant to be a precise itinerary (the actual road route is
// computed for real by OSRM once someone opens the route on the map).
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import PANDALS from '../src/data/pandals.json' with { type: 'json' };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.join(__dirname, '../src/data/curatedRoutes.js');
const INFILL_RADIUS_M = 180;

const ANCHORS = [
  {
    id: 'north-shobhabazar-bagbazar',
    region: 'North Kolkata',
    name: 'Shobhabazar to Bagbazar',
    blurb: "The old city's heritage crowd, a walk apart — Sovabazar Rajbari to the ghat.",
    pandalNames: [
      'Sovabazar Rajbari',
      'Jagat Mukherjee Park',
      'Kumartuli Park Sarbojanin Durgotsab',
      'Bagbazar Sarbojanin Durgotsav',
      'Hatibagan Sarbojonin',
    ],
  },
  {
    id: 'central-college-street-sealdah',
    region: 'Central Kolkata',
    name: 'College Street to Sealdah',
    blurb: 'Student-para classics around College Square, down to Santosh Mitra Square.',
    pandalNames: [
      'Muhammad Ali Park',
      'College Square Sarbojanin Durgotsab',
      'Simla Byayam Samity',
      'Chorebagan Sarbojonin',
      'Santosh Mitra Square',
    ],
  },
  {
    id: 'south-gariahat-kalighat',
    region: 'South Kolkata',
    name: 'Gariahat to Kalighat',
    blurb: "South Kolkata's biggest names, from Gariahat's clubs down toward Kalighat.",
    pandalNames: [
      'Hindustan Park',
      'Gariahat Hindusthan Club',
      'Singhi Park Sarbojanin',
      'Ekdalia Evergreen Club',
      'Maddox Square',
      'Badamtala Ashar Sangha',
    ],
  },
  {
    id: 'southwest-behala',
    region: 'South-West Kolkata',
    name: 'Behala’s Sonar Durga',
    blurb: 'A Behala cluster built around the famous gold-idol puja.',
    pandalNames: [
      'Beha Jagatram Mukherjee Durga Puja (Sonar Durga)',
      'Amarendra Bhavan Durga Puja (Roy House Puja)',
      'Behala Nutan Dal',
    ],
  },
  {
    id: 'northeast-laketown-dumdum',
    region: 'North-East Kolkata',
    name: 'Lake Town to Dum Dum',
    blurb: "Sree Bhumi's big-theme pandal and the Dum Dum Park clubs nearby.",
    pandalNames: [
      'Sree Bhumi Sporting Club',
      'Dum Dum Park Tarun Sangha',
      'Dum Dum Park Bharat Chakra',
      'Dakshinpara Durgotsab Committee',
    ],
  },
];

function project(lat, lng, lat0) {
  // Small-area equirectangular projection — accurate enough across
  // Kolkata's extent (a few km), not meant for anything larger.
  const x = lng * Math.cos((lat0 * Math.PI) / 180) * 111320;
  const y = lat * 110540;
  return [x, y];
}

function distPointToSegment(p, a, b) {
  const [px, py] = p, [ax, ay] = a, [bx, by] = b;
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx, cy = ay + t * dy;
  const ddx = px - cx, ddy = py - cy;
  return { dist: Math.hypot(ddx, ddy), t };
}

const byName = new Map(PANDALS.map((p) => [p.n, p]));

function buildRoute(route) {
  const anchors = route.pandalNames.map((n) => {
    const p = byName.get(n);
    if (!p) throw new Error(`${route.id}: anchor "${n}" not found in pandals.json`);
    return p;
  });
  const lat0 = anchors.reduce((s, p) => s + p.lat, 0) / anchors.length;
  const projAnchors = anchors.map((p) => project(p.lat, p.lng, lat0));
  const cum = [0];
  for (let i = 1; i < projAnchors.length; i++) {
    const [ax, ay] = projAnchors[i - 1], [bx, by] = projAnchors[i];
    cum.push(cum[i - 1] + Math.hypot(bx - ax, by - ay));
  }

  const anchorSet = new Set(route.pandalNames);
  const entries = route.pandalNames.map((n, i) => ({ name: n, arc: cum[i] }));

  for (const p of PANDALS) {
    if (anchorSet.has(p.n)) continue;
    const [px, py] = project(p.lat, p.lng, lat0);
    let best = Infinity, bestArc = 0;
    for (let i = 1; i < projAnchors.length; i++) {
      const { dist, t } = distPointToSegment([px, py], projAnchors[i - 1], projAnchors[i]);
      if (dist < best) {
        best = dist;
        const [ax, ay] = projAnchors[i - 1], [bx, by] = projAnchors[i];
        bestArc = cum[i - 1] + t * Math.hypot(bx - ax, by - ay);
      }
    }
    if (best <= INFILL_RADIUS_M) entries.push({ name: p.n, arc: bestArc });
  }

  entries.sort((a, b) => a.arc - b.arc);
  return { ...route, pandalNames: entries.map((e) => e.name) };
}

const built = ANCHORS.map(buildRoute);

const header = `// Geographically sensible routes through real, well-known pandals — every
// name below is verbatim from data/pandals.json (nothing invented; see
// Landing.jsx's own SHOWCASE_NAMES for the same discipline). Shown on the
// landing page grouped by region. Each route resolves to a ?share= link at
// render time via lib/shareRoute.js's buildShareUrl — the exact same
// mechanism a visitor's own shared routes use, so "View route" gets the
// established "don't silently clobber an in-progress route" confirmation
// behaviour for free, with no separate loading path to maintain.
//
// GENERATED FILE — do not hand-edit. Source of truth is ANCHORS in
// scripts/buildCuratedRoutes.mjs (each route's identity, name, blurb, and
// start/end landmarks); this file is produced by folding in every other
// pandal within ${INFILL_RADIUS_M}m of the straight-line path between
// consecutive anchors and re-sorting by projected position along that path
// — otherwise a route would silently walk right past a pandal a couple of
// doors down from the road it's already on. Anchors keep their original
// start/end position (the route still reads as "X to Y"); the infill just
// fills the gaps. Regenerate with:
//
//   node scripts/buildCuratedRoutes.mjs
//
// pandalNames are in suggested visiting order, not database order.
export const CURATED_ROUTES = `;

// Serialize a JS string as source, preferring single quotes (matching the
// rest of the codebase's style) but falling back to double quotes when the
// string itself contains a single quote and no double quote (e.g. "Behala
// Friends' Club") — naive quote-swapping on JSON.stringify output would
// silently produce a syntactically broken string literal in that case.
function quoteString(s) {
  if (s.includes("'") && !s.includes('"')) return JSON.stringify(s);
  return `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

function serialize(value, indent) {
  const pad = '  '.repeat(indent);
  const padIn = '  '.repeat(indent + 1);
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const items = value.map((v) => `${padIn}${serialize(v, indent + 1)},`).join('\n');
    return `[\n${items}\n${pad}]`;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value)
      .map(([k, v]) => `${padIn}${k}: ${serialize(v, indent + 1)},`)
      .join('\n');
    return `{\n${entries}\n${pad}}`;
  }
  if (typeof value === 'string') return quoteString(value);
  return JSON.stringify(value);
}

const body = serialize(built, 0);

await writeFile(OUT_FILE, `${header}${body};\n`, 'utf8');
console.log(`Wrote ${OUT_FILE}`);
for (const r of built) {
  console.log(`  ${r.id}: ${r.pandalNames.length} stops`);
}
