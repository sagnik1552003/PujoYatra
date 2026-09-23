import { PANDALS } from './pandals.js';

// Every pandal gets a real, static guide page at /pandal/<slug>/ (built by
// scripts/buildPandalPages.mjs — full researched history for the 12 in
// pandalContent.mjs, a lighter but still real page of address/badges/map
// link for the rest). This mirrors that script's own slugify()/slugFor()
// *exactly*, so a link built here always lands on the actual generated
// page rather than a 404.
//
// Collision handling (a repeated name gets a -2, -3, ... suffix) only comes
// out the same as the build script if this walks PANDALS in the same order
// it does — never derive a single slug from one pandal's name in isolation,
// that silently drops the suffix for anything after the first duplicate.
function slugify(name) {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Built once, lazily — the first call is never earlier than App.jsx's
// loadPandals() gate resolving (same assumption every other PANDALS
// consumer already makes; see CLAUDE.md's "Loading pandals" section), so
// PANDALS is guaranteed populated by then.
let slugsByIndex = null;
function buildSlugs() {
  const usedSlugs = new Map();
  return PANDALS.map((p) => {
    const base = slugify(p.n);
    const count = usedSlugs.get(base) || 0;
    usedSlugs.set(base, count + 1);
    return count === 0 ? base : `${base}-${count + 1}`;
  });
}

// Returns the /pandal/<slug>/ path for PANDALS[pandalIndex], or null if the
// index is out of range (dataset changed under an old reference — fail
// soft, same convention as resolveStop() in RouteContext.jsx).
export function pandalGuidePath(pandalIndex) {
  if (!slugsByIndex) slugsByIndex = buildSlugs();
  const slug = slugsByIndex[pandalIndex];
  return slug ? `/pandal/${slug}/` : null;
}
