// Stage 1 of ingestion: load PujoYatra's raw data and join it into one
// record per pandal. No text is written here — this stage only gathers and
// validates facts. Turning them into prose is documentBuilder.js's job.
//
// Three sources, all already checked into the repo (nothing fetched):
//   src/data/pandals.json        464 pandals: name, locality, coords, area, flags
//   scripts/pandalContent.mjs    researched write-ups for a small set of pandals
//   src/data/curatedRoutes.js    hand-built walking routes (ordered pandal names)
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PANDAL_CONTENT } from '../../scripts/pandalContent.mjs';
import { CURATED_ROUTES } from '../../src/data/curatedRoutes.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// Same slug rule as scripts/buildPandalPages.mjs and src/lib/pandalGuide.js,
// so a RAG document's id is the same string as that pandal's guide page URL
// (/pandal/<slug>/). Collisions get -2, -3, ... in dataset order, exactly
// like those two files. checkSlugsMatchGuidePages() below verifies this
// stays true rather than trusting it.
function slugify(name) {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function assignSlugs(pandals) {
  const used = new Map();
  return pandals.map((p) => {
    const base = slugify(p.n);
    const count = used.get(base) || 0;
    used.set(base, count + 1);
    return count === 0 ? base : `${base}-${count + 1}`;
  });
}

// Returns one joined record per pandal:
// {
//   slug, pandalIndex, name, locality, area, lat, lng, isBonedi, isMarquee,
//   writeUp: { summary, history: [..], sources: [{title,url}] } | null,
//   curatedRoutes: [{ id, name, region, position, length }]
// }
//
// Throws if the sources disagree (a write-up or route naming a pandal that
// doesn't exist) — a silently dropped write-up would be invisible to the
// chatbot, and nothing downstream would tell you why.
export function loadPandalRecords() {
  const pandals = JSON.parse(readFileSync(path.join(ROOT, 'src/data/pandals.json'), 'utf8'));
  const slugs = assignSlugs(pandals);
  const indexByName = new Map(pandals.map((p, i) => [p.n, i]));

  // Two pandals sharing a name is legal (the slug gets a -2 suffix) but
  // usually a data-entry duplicate — and a write-up or curated route keyed
  // by that name can only ever attach to one of them. Warn, don't fail.
  const nameCounts = new Map();
  pandals.forEach((p) => nameCounts.set(p.n, (nameCounts.get(p.n) || 0) + 1));
  for (const [name, count] of nameCounts) {
    if (count > 1) console.warn(`⚠ pandals.json has ${count} entries named "${name}" — likely a duplicate.`);
  }

  const problems = [];

  for (const name of Object.keys(PANDAL_CONTENT)) {
    if (!indexByName.has(name)) problems.push(`pandalContent.mjs has a write-up for unknown pandal "${name}"`);
  }

  // Which curated routes each pandal appears on, and at what position —
  // useful later for "what should I visit after this one?".
  const routesByIndex = new Map();
  for (const route of CURATED_ROUTES) {
    route.pandalNames.forEach((name, position) => {
      const idx = indexByName.get(name);
      if (idx === undefined) {
        problems.push(`curated route "${route.id}" names unknown pandal "${name}"`);
        return;
      }
      if (!routesByIndex.has(idx)) routesByIndex.set(idx, []);
      routesByIndex.get(idx).push({
        id: route.id,
        name: route.name,
        region: route.region,
        position: position + 1,
        length: route.pandalNames.length,
      });
    });
  }

  if (problems.length) {
    throw new Error(`Ingestion sources are inconsistent:\n  - ${problems.join('\n  - ')}`);
  }

  return pandals.map((p, i) => ({
    slug: slugs[i],
    pandalIndex: i,
    name: p.n,
    locality: p.a,
    area: p.ar,
    lat: p.lat,
    lng: p.lng,
    isBonedi: !!p.b,
    isMarquee: !!p.m,
    writeUp: PANDAL_CONTENT[p.n] || null,
    curatedRoutes: routesByIndex.get(i) || [],
  }));
}

// Every slug should have a generated guide page at public/pandal/<slug>/.
// If not, either the slug rule drifted from buildPandalPages.mjs or the
// pages are stale (run `npm run build:pandal-pages`). Returns the list of
// mismatched slugs; the caller decides whether that's fatal.
export function checkSlugsMatchGuidePages(records) {
  return records
    .filter((r) => !existsSync(path.join(ROOT, 'public/pandal', r.slug, 'index.html')))
    .map((r) => r.slug);
}
