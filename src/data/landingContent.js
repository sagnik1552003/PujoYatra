// Copy/config for the landing page's editorial sections — moved out of
// pages/Landing.jsx so that file is about composing the page, not holding
// its prose. Same spirit as data/curatedRoutes.js.

// A handful of real, recognizable flagship ("marquee") pandals spanning
// different neighbourhoods — every field here is taken verbatim from
// pandals.json, nothing invented. Used for the editorial showcase below.
export const SHOWCASE_NAMES = [
  'Santosh Mitra Square',
  'College Square Sarbojanin Durgotsab',
  'Hatibagan Sarbojonin',
  'Sree Bhumi Sporting Club',
  'Jodhpur Park 95 Pally',
];

// A hand-picked handful of the researched pandal-history pages under
// /pandal/<slug>/ (built by scripts/buildPandalPages.mjs) — a teaser, not
// an attempt at full coverage: only 12 of 464 pandals have a page yet (see
// that script's own comment on why — thin pages at scale is a doorway-page
// risk it's deliberately avoiding).
//
// `summary` is copied verbatim from that pandal's entry in
// scripts/pandalContent.mjs (the exact file those pages are generated
// from), not re-written — same "one source of truth for the prose"
// discipline as SHOWCASE_NAMES above. It's copied rather than imported:
// pandalContent.mjs exports one object with all 12 entries' full history +
// sources, and importing it here would pull all of that into the client
// bundle just to read 3 short summaries (confirmed — it added ~20KB
// gzipped of prose for pandals this section never shows). Slugs are
// likewise hardcoded rather than recomputed — once a guide page is
// published, its URL is a stable, external-facing thing, not something to
// re-derive at render time.
export const GUIDE_TEASERS = [
  {
    name: 'Sovabazar Rajbari',
    slug: 'sovabazar-rajbari',
    tag: 'Since 1757',
    summary:
      "Kolkata's oldest recorded Durga Puja, begun in 1757 by Raja Nabakrishna Deb in the aftermath of the Battle of Plassey — still run inside the same rajbari, with rituals unchanged for over two and a half centuries.",
  },
  {
    name: 'Sree Bhumi Sporting Club',
    slug: 'sree-bhumi-sporting-club',
    tag: 'Since 1969',
    summary:
      'A Lake Town puja running since 1969, famous for near-full-scale replicas of global landmarks every single year — from the Vatican to Disneyland to Burj Khalifa.',
  },
  {
    name: 'Deshapriya Park',
    slug: 'deshapriya-park',
    tag: 'Since 1938',
    summary:
      "A South Kolkata sarbojanin puja running since 1938, best known for 2015's 88-foot Durga — once the tallest in the world and still the reason a lot of visitors know the name.",
  },
];

export const HERO_IMAGE_SRC = '/images/pujo-hero.jpg';
// Same scene, painted for night — see lib/heroTimeOfDay.js for the
// local-time day/night split that picks between the two.
export const HERO_IMAGE_NIGHT_SRC = '/images/pujo-hero-night.jpg';

// The hero's headline loops through these continuously (see
// hooks/useHeroHeadlineLoop.js) — real product messaging, not filler, each
// one a genuine facet of what the app does. Every entry is three lines so
// the headline's reserved layout space never shifts as it switches.
export const HERO_HEADLINES = [
  ['Find the', 'pandals worth', 'walking for'],
  ['Build your', 'own Pujo', 'route'],
  ["Walk into", "the city's", 'biggest night'],
];
