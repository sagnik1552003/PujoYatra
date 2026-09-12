// Generates the standalone pandal blog pages under public/pandal/<slug>/,
// plus the hub page, sitemap.xml, robots.txt and the privacy-policy page.
//
// Run with:
//   node scripts/buildPandalPages.mjs
//
// WHY THESE LIVE UNDER public/ AND NOT AS REACT ROUTES:
// vercel.json has no rewrites/catch-all config, so anything placed under
// public/ (which Vite copies verbatim into dist/) is served by Vercel at its
// real, literal path — no interference from the app's client-side
// HashRouter. That's deliberate: these pages need real, crawlable URLs
// (/pandal/some-slug/, not /#/pandal/some-slug) for search engines and ad
// crawlers to index them, and they need to keep working with JavaScript
// disabled. They are intentionally a separate static mini-site that links
// back to the real app (at "/", "/#/explore", "/#/route") rather than a new
// route bolted onto it.
//
// CONTENT MODEL — two tiers, every pandal gets a page:
// PANDAL_CONTENT (./pandalContent.mjs) is hand-authored, research-backed
// editorial content for a growing batch of flagship pandals ("full guide"
// pages — real history, cited sources). Every OTHER pandal in pandals.json
// still gets a page, but an honest "quick profile" one built only from real
// data fields already in pandals.json (name, locality, area, coordinates) —
// no invented history. Each quick profile is still genuinely unique (its own
// address, map, and nearby-pandals list computed from real distances), which
// is what keeps 450+ near-identical-looking pages from being the kind of
// thin "doorway page" pattern that gets AdSense accounts rejected — the
// content is real, just deliberately not padded with prose that isn't
// backed by research yet. Full guides get expanded over time by adding more
// entries to PANDAL_CONTENT; nothing here needs to change when that happens.
//
// IMAGES: this build has no way to fetch real photos of pandals (see
// PHOTO_DIR below) — it only wires up a photo if you've dropped one in
// yourself. It does NOT scrape or embed photos found on other sites: those
// belong to the photographers/publications that took them, and republishing
// them on a site carrying ads is a real infringement risk, not a formality.
//
// SITE_URL feeds the canonical tags, sitemap, and JSON-LD — keep it in sync
// with whatever domain this actually deploys to.
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import PANDALS from '../src/data/pandals.json' with { type: 'json' };
import { PANDAL_CONTENT } from './pandalContent.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
// Drop a real photo you have the rights to at public/images/pandals/<slug>.jpg
// (.jpeg/.png/.webp also work) and it's picked up automatically — no code
// change needed. See public/images/pandals/README.md.
const PHOTO_DIR = path.join(PUBLIC_DIR, 'images', 'pandals');
const PHOTO_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'];
const PANDAL_DIR = path.join(PUBLIC_DIR, 'pandal');

const SITE_URL = 'https://pujoyatra.com';
const SITE_NAME = 'Pujo Yatra';
// TODO: fill in your real AdSense publisher ID once approved (format
// ca-pub-XXXXXXXXXXXXXXXX) and uncomment the loader script in pageShell().
// Do NOT deploy a placeholder ads.txt file — that can break verification.
const ADSENSE_CLIENT_ID = null;

// ---------------------------------------------------------------------------
// Slugging — matches the style of scripts/buildCuratedRoutes.mjs (plain,
// deterministic, no external deps). Collisions get a -2, -3, ... suffix so
// two differently-named pandals never fight over one URL.
function slugify(name) {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const usedSlugs = new Map(); // slug -> count
function slugFor(name) {
  const base = slugify(name);
  const count = usedSlugs.get(base) || 0;
  usedSlugs.set(base, count + 1);
  return count === 0 ? base : `${base}-${count + 1}`;
}

// `idx` is this pandal's position in PANDALS (map() preserves order) — the
// same index RouteContext/RoutePlanner already use to reference a pandal
// stop (`{ type: 'pandal', pandalIndex }`), so the "Plan a walking route"
// CTA below can tell the Route Planner exactly which pandal to add via
// ?addPandal=<idx>, the same convention PujoMap's ?pandal=<idx> already
// established for "fly to and highlight this one".
const withSlugs = PANDALS.map((p, idx) => ({ ...p, slug: slugFor(p.n), idx }));
const bySlug = new Map(withSlugs.map((p) => [p.slug, p]));
// Every pandal gets a page now, so every slug is linkable in "nearby" lists.
const pageSlugs = new Set(withSlugs.map((p) => p.slug));

function findPhoto(slug) {
  for (const ext of PHOTO_EXTENSIONS) {
    const file = path.join(PHOTO_DIR, `${slug}.${ext}`);
    if (existsSync(file)) return `/images/pandals/${slug}.${ext}`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Haversine distance in metres — same formula used during this feature's own
// GPS-matching work, kept simple and dependency-free.
function distanceMeters(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function nearbyPandals(p, limit = 5) {
  return withSlugs
    .filter((o) => o.slug !== p.slug)
    .map((o) => ({ ...o, dist: distanceMeters(p, o) }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, limit);
}

// ---------------------------------------------------------------------------
function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtMeters(m) {
  if (m < 1000) return `${Math.round(m / 10) * 10}m`;
  return `${(m / 1000).toFixed(1)}km`;
}

// Design tokens lifted from src/styles.css so these standalone pages match
// the app's look without importing a stylesheet meant for the React bundle
// (class names there assume the app's actual DOM structure). Only the
// subset these pages use is included.
const SHARED_STYLE = `
:root{
  --bg:#fdfbf6; --panel:#fffcf6; --ink:#1c1712; --ink-dim:#6e6459;
  --line:rgba(28,23,18,0.13); --line-strong:rgba(28,23,18,0.22);
  --gold:#e2a121; --gold-soft:#f6d98a; --gold-ink:#5c3d00;
  --sepia:#8a5a2c; --sepia-soft:#e8d3b8; --vermilion:#b8402c;
  --vermilion-soft:rgba(184,64,44,0.14); --transit:#2f6f9e;
  --r-sm:8px; --r-md:12px; --r-lg:16px;
}
@media (prefers-color-scheme: dark){
  :root{
    --bg:#181210; --panel:#241a15; --ink:#f3ece3; --ink-dim:#b7a89a;
    --line:rgba(255,247,235,0.13); --line-strong:rgba(255,247,235,0.24);
    --gold:#eab63a; --gold-soft:#5c4522; --gold-ink:#ffe6a3;
    --sepia:#cf9d69; --sepia-soft:rgba(138,90,44,0.35);
    --vermilion:#e2694f; --vermilion-soft:rgba(226,105,79,0.22);
    --transit:#7fb8e6;
  }
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{
  margin:0; background:var(--bg); color:var(--ink);
  font-family:'Hind Siliguri',sans-serif; line-height:1.65;
}
a{color:var(--vermilion)}
a:hover{color:var(--gold-ink)}
.wrap{max-width:760px; margin:0 auto; padding:0 20px 64px}
header.site-header{
  border-bottom:1px solid var(--line); padding:18px 20px; margin-bottom:8px;
}
header.site-header .wrap{
  display:flex; align-items:center; justify-content:space-between; padding:0;
  max-width:760px;
}
.wordmark{
  font-family:'Anton','Tiro Bangla',serif; font-size:1.15rem; letter-spacing:.02em;
  color:var(--ink); text-decoration:none;
}
.wordmark:hover{color:var(--vermilion)}
nav.site-nav a{
  font-size:.85rem; color:var(--ink-dim); text-decoration:none; margin-left:16px;
}
nav.site-nav a:hover{color:var(--vermilion)}
.breadcrumb{font-size:.8rem; color:var(--ink-dim); margin:20px 0 6px}
.breadcrumb a{color:var(--ink-dim); text-decoration:none}
.breadcrumb a:hover{color:var(--vermilion)}
h1{
  font-family:'Anton','Tiro Bangla',serif; font-weight:400; font-size:2rem;
  line-height:1.15; margin:6px 0 10px;
}
.badges{display:flex; flex-wrap:wrap; gap:8px; margin-bottom:18px}
.badge{
  display:inline-block; font-size:.72rem; font-weight:600; letter-spacing:.03em;
  text-transform:uppercase; padding:4px 10px; border-radius:999px;
  border:1px solid var(--line-strong); color:var(--ink-dim);
}
.badge.gold{background:var(--gold-soft); color:var(--gold-ink); border-color:transparent}
.badge.sepia{background:var(--sepia-soft); color:var(--sepia); border-color:transparent}
.lead{font-size:1.1rem; color:var(--ink-dim); margin-bottom:28px}
article p{margin:0 0 18px}
.map-embed{
  border-radius:var(--r-lg); overflow:hidden; border:1px solid var(--line);
  margin:28px 0;
}
.map-embed iframe{display:block; width:100%; height:320px; border:0}
.cta-row{display:flex; flex-wrap:wrap; gap:12px; margin:24px 0 36px}
.btn{
  display:inline-block; padding:11px 20px; border-radius:999px; font-weight:600;
  font-size:.9rem; text-decoration:none; border:1px solid var(--line-strong);
}
.btn.primary{background:var(--vermilion); color:#fff8ef; border-color:transparent}
.btn.primary:hover{background:var(--gold-ink); color:#fff8ef}
.btn.ghost{color:var(--ink); background:transparent}
.btn.ghost:hover{border-color:var(--vermilion); color:var(--vermilion)}
section.block{margin:36px 0}
h2{
  font-family:'Tiro Bangla',serif; font-style:italic; font-size:1.3rem;
  color:var(--ink); border-bottom:1px solid var(--line); padding-bottom:8px;
  margin-bottom:16px;
}
ul.nearby{list-style:none; padding:0; margin:0; display:grid; gap:10px}
ul.nearby li{
  display:flex; justify-content:space-between; gap:12px; align-items:baseline;
  padding:10px 14px; background:var(--panel); border:1px solid var(--line);
  border-radius:var(--r-md);
}
ul.nearby li span.dist{font-size:.8rem; color:var(--ink-dim); white-space:nowrap; font-family:'JetBrains Mono',monospace}
ul.nearby li .name{color:var(--ink); text-decoration:none; font-weight:600}
ul.nearby li .name:hover{color:var(--vermilion)}
ul.nearby li .name.plain{font-weight:400; color:var(--ink-dim); pointer-events:none}
.sources{font-size:.85rem; color:var(--ink-dim)}
.sources ol{padding-left:20px; margin:8px 0 0}
.sources li{margin-bottom:6px}
.ad-slot{
  margin:32px 0; padding:18px; text-align:center; border:1px dashed var(--line-strong);
  border-radius:var(--r-md); color:var(--ink-dim); font-size:.8rem;
}
.note-flag{
  background:var(--sepia-soft); color:var(--sepia); border-radius:var(--r-md);
  padding:14px 16px; font-size:.88rem; margin:20px 0;
}
footer.site-footer{
  border-top:1px solid var(--line); margin-top:48px; padding:24px 20px;
  font-size:.8rem; color:var(--ink-dim);
}
footer.site-footer .wrap{max-width:760px; padding:0; display:flex; flex-wrap:wrap; gap:6px 18px}
footer.site-footer a{color:var(--ink-dim)}
footer.site-footer a:hover{color:var(--vermilion)}
.hub-grid{list-style:none; padding:0; margin:20px 0; display:grid; gap:12px}
.hub-grid li{
  border:1px solid var(--line); border-radius:var(--r-md); padding:14px 16px;
  background:var(--panel);
}
.hub-grid a{font-weight:600; text-decoration:none; color:var(--ink)}
.hub-grid a:hover{color:var(--vermilion)}
.hub-grid .locality{display:block; font-size:.82rem; color:var(--ink-dim); margin-top:2px}
.area-heading{
  font-family:'Tiro Bangla',serif; font-style:italic; font-size:1.1rem;
  margin:32px 0 4px; color:var(--sepia); display:flex; align-items:baseline; gap:8px;
}
.area-count{font-family:'JetBrains Mono',monospace; font-size:.75rem; font-style:normal; color:var(--ink-dim)}
.mini-tag{
  display:inline-block; font-size:.65rem; font-weight:700; letter-spacing:.03em;
  text-transform:uppercase; padding:2px 7px; border-radius:999px; margin-left:6px;
  background:var(--line); color:var(--ink-dim); vertical-align:middle;
}
.mini-tag.gold{background:var(--gold-soft); color:var(--gold-ink)}
.badge.gold-outline{border-color:var(--gold); color:var(--gold-ink)}
.guides-controls{
  position:sticky; top:0; z-index:2; margin:24px 0 4px; padding:14px 0 12px;
  background:var(--bg); border-bottom:1px solid var(--line);
}
.guides-search{
  display:block; width:100%; padding:11px 14px; border:1px solid var(--line-strong);
  border-radius:var(--r-md); background:var(--panel); color:var(--ink);
  font:inherit; font-size:.95rem;
}
.guides-search:focus{outline:2px solid var(--vermilion); outline-offset:1px}
.guides-filter-row{display:flex; gap:10px; margin-top:10px; flex-wrap:wrap}
.guides-filter-row select{
  padding:8px 10px; border:1px solid var(--line-strong); border-radius:var(--r-sm);
  background:var(--panel); color:var(--ink); font:inherit; font-size:.85rem;
}
.guides-count{margin:10px 0 0; font-size:.78rem; color:var(--ink-dim); font-family:'JetBrains Mono',monospace}
.guides-empty{
  margin:28px 0; padding:16px; text-align:center; color:var(--ink-dim);
  border:1px dashed var(--line-strong); border-radius:var(--r-md); font-size:.9rem;
}
.area-group[hidden], .hub-grid li[hidden]{display:none}
.motif-wrap{margin:20px 0 28px; opacity:.9}
.pandal-photo{margin:20px 0 28px}
.pandal-photo img{
  display:block; width:100%; height:auto; border-radius:var(--r-lg);
  border:1px solid var(--line);
}
.pandal-photo figcaption{font-size:.72rem; color:var(--ink-dim); margin-top:6px; text-align:right}
.pandal-photo figcaption a{color:var(--ink-dim)}
`;

const FONT_LINK =
  '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Tiro+Bangla:ital@0;1&family=Hind+Siliguri:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Anton&display=swap" rel="stylesheet">';

const ICONS = `<link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png"><link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png"><link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">`;

const ADSENSE_LOADER = ADSENSE_CLIENT_ID
  ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT_ID}" crossorigin="anonymous"></script>`
  : '';

function pageShell({ title, description, canonical, jsonLd, bodyHtml, ogImage }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="theme-color" content="#fdfbf6">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${canonical}">
${ogImage ? `<meta property="og:image" content="${ogImage}">` : ''}
<meta name="twitter:card" content="summary">
${ICONS}
${FONT_LINK}
${ADSENSE_LOADER}
<style>${SHARED_STYLE}</style>
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>` : ''}
</head>
<body>
<header class="site-header">
  <div class="wrap">
    <a class="wordmark" href="/">Pujo Yatra</a>
    <nav class="site-nav">
      <a href="/#/explore">Map</a>
      <a href="/#/route">Route planner</a>
      <a href="/pandal/">All pandals</a>
    </nav>
  </div>
</header>
<div class="wrap">
${bodyHtml}
</div>
<footer class="site-footer">
  <div class="wrap">
    <span>&copy; ${new Date().getFullYear()} Pujo Yatra</span>
    <a href="/">Home</a>
    <a href="/#/explore">Interactive map</a>
    <a href="/#/route">Plan a route</a>
    <a href="/pandal/">All pandal guides</a>
    <a href="/privacy-policy/">Privacy policy</a>
  </div>
</footer>
</body>
</html>
`;
}

// A small hand-drawn-style alpona/diya line motif, in the same spirit as
// Landing.jsx's AccentMotif — used as decorative visual interest on pages
// that don't have a real photo. Purely decorative: it never claims to depict
// the actual pandal, unlike a photo would.
function decorativeMotif() {
  return `<svg class="motif" viewBox="0 0 200 60" width="100%" height="60" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<path d="M10 30 Q 30 10, 50 30 T 90 30 T 130 30 T 170 30 T 190 30" stroke="var(--gold)" stroke-width="1.5" opacity="0.6"/>
<circle cx="100" cy="30" r="6" stroke="var(--vermilion)" stroke-width="1.5" opacity="0.7"/>
<circle cx="100" cy="30" r="2" fill="var(--vermilion)" opacity="0.7"/>
<path d="M40 30 Q 45 20, 50 30 Q 45 40, 40 30 Z" stroke="var(--sepia)" stroke-width="1.2" opacity="0.6"/>
<path d="M150 30 Q 155 20, 160 30 Q 155 40, 150 30 Z" stroke="var(--sepia)" stroke-width="1.2" opacity="0.6"/>
</svg>`;
}

function photoBlock(p, content) {
  const photoPath = findPhoto(p.slug);
  if (photoPath) {
    const photo = content?.photo;
    return `<figure class="pandal-photo">
  <img src="${photoPath}" alt="${escapeHtml(photo?.alt || p.n)}" loading="lazy">
  ${photo?.credit ? `<figcaption>${photo.creditUrl ? `<a href="${photo.creditUrl}" rel="nofollow noopener" target="_blank">${escapeHtml(photo.credit)}</a>` : escapeHtml(photo.credit)}</figcaption>` : ''}
</figure>`;
  }
  return `<div class="motif-wrap">${decorativeMotif()}</div>`;
}

function jsonLdFor(p, canonical, description) {
  return {
    '@context': 'https://schema.org',
    '@type': 'TouristAttraction',
    name: p.n,
    description,
    url: canonical,
    address: {
      '@type': 'PostalAddress',
      addressLocality: p.a,
      addressRegion: 'West Bengal',
      addressCountry: 'IN',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: p.lat,
      longitude: p.lng,
    },
    isAccessibleForFree: true,
  };
}

function nearbyHtmlFor(p) {
  return nearbyPandals(p, 5)
    .map((o) => {
      if (pageSlugs.has(o.slug)) {
        return `<li><a class="name" href="/pandal/${o.slug}/">${escapeHtml(o.n)}</a><span class="dist">${fmtMeters(o.dist)}</span></li>`;
      }
      return `<li><span class="name plain">${escapeHtml(o.n)}</span><span class="dist">${fmtMeters(o.dist)}</span></li>`;
    })
    .join('\n');
}

function badgesFor(p, extra) {
  return [`<span class="badge">${escapeHtml(p.ar)}</span>`, extra, p.b ? '<span class="badge gold">Heritage / bonedi bari</span>' : '', p.m ? '<span class="badge sepia">Flagship pandal</span>' : '']
    .filter(Boolean)
    .join('');
}

// Full researched guide — real history, cited sources.
function fullGuideHtml(p, content) {
  const canonical = `${SITE_URL}/pandal/${p.slug}/`;
  const historyHtml = content.history.map((para) => `<p>${escapeHtml(para)}</p>`).join('\n');
  const sourcesHtml = content.sources
    .map((s) => `<li><a href="${s.url}" rel="nofollow noopener" target="_blank">${escapeHtml(s.title)}</a></li>`)
    .join('\n');
  const mapSrc = `https://maps.google.com/maps?q=${p.lat},${p.lng}&z=16&output=embed`;

  const bodyHtml = `
<nav class="breadcrumb"><a href="/">Pujo Yatra</a> / <a href="/pandal/">Pandal guides</a> / ${escapeHtml(p.n)}</nav>
<h1>${escapeHtml(p.n)}</h1>
<div class="badges">${badgesFor(p, '<span class="badge gold-outline">Full guide</span>')}</div>
${photoBlock(p, content)}
<p class="lead">${escapeHtml(content.summary)}</p>
<article>
${historyHtml}
</article>
<div class="ad-slot"><!-- AdSense unit goes here once the publisher ID above is filled in --></div>
<section class="block">
  <h2>On the map</h2>
  <p>${escapeHtml(p.a)}</p>
  <div class="map-embed"><iframe src="${mapSrc}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="Map showing ${escapeHtml(p.n)}"></iframe></div>
  <div class="cta-row">
    <a class="btn primary" href="/#/route?addPandal=${p.idx}">Plan a walking route</a>
    <a class="btn ghost" href="/#/explore">Open the interactive map</a>
  </div>
</section>
<section class="block">
  <h2>Nearby pandals</h2>
  <ul class="nearby">
${nearbyHtmlFor(p)}
  </ul>
</section>
<section class="block sources">
  <h2>Sources</h2>
  <ol>
${sourcesHtml}
  </ol>
</section>
`;

  return pageShell({
    title: `${p.n} — Pujo Yatra`,
    description: content.summary,
    canonical,
    jsonLd: jsonLdFor(p, canonical, content.summary),
    bodyHtml,
  });
}

// Quick profile — every fact here comes straight from pandals.json (name,
// locality, area, heritage/flagship flags, coordinates). No invented
// history. Still a genuinely unique page per pandal: its own address, map,
// and nearby-pandal list computed from real distances.
function quickProfileHtml(p) {
  const canonical = `${SITE_URL}/pandal/${p.slug}/`;
  const mapSrc = `https://maps.google.com/maps?q=${p.lat},${p.lng}&z=16&output=embed`;
  const kindLine = p.b
    ? 'a heritage (bonedi bari) Durga Puja'
    : p.m
    ? 'one of the flagship pandals tracked on the Pujo Yatra map'
    : 'a community (sarbojanin) Durga Puja pandal';
  const summary = `${p.n} is ${kindLine} in ${p.a}, part of Pujo Yatra's ${p.ar} cluster.`;

  const bodyHtml = `
<nav class="breadcrumb"><a href="/">Pujo Yatra</a> / <a href="/pandal/">Pandal guides</a> / ${escapeHtml(p.n)}</nav>
<h1>${escapeHtml(p.n)}</h1>
<div class="badges">${badgesFor(p, '<span class="badge">Quick profile</span>')}</div>
${photoBlock(p, null)}
<p class="lead">${escapeHtml(summary)}</p>
<section class="note-flag">This is a quick profile built from Pujo Yatra's own pandal database — location and category are real, but the write-up of this pandal's history hasn't been researched yet. <a href="/pandal/">Full guides</a> are being added one by one.</section>
<section class="block">
  <h2>On the map</h2>
  <p>${escapeHtml(p.a)}</p>
  <div class="map-embed"><iframe src="${mapSrc}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="Map showing ${escapeHtml(p.n)}"></iframe></div>
  <div class="cta-row">
    <a class="btn primary" href="/#/route?addPandal=${p.idx}">Plan a walking route</a>
    <a class="btn ghost" href="/#/explore">Open the interactive map</a>
  </div>
</section>
<section class="block">
  <h2>Nearby pandals</h2>
  <ul class="nearby">
${nearbyHtmlFor(p)}
  </ul>
</section>
`;

  return pageShell({
    title: `${p.n} — Pujo Yatra`,
    description: summary,
    canonical,
    jsonLd: jsonLdFor(p, canonical, summary),
    bodyHtml,
  });
}

function pandalPageHtml(p) {
  const content = PANDAL_CONTENT[p.n];
  return content ? fullGuideHtml(p, content) : quickProfileHtml(p);
}

// This page is fully crawlable/JS-free by default — every <li> below is
// real markup in the raw HTML, present whether or not the script at the
// bottom runs (a crawler, or a visitor with JS disabled, still sees the
// complete list). The search box and filters are a progressive-enhancement
// layer on top: plain vanilla JS toggling a `hidden` attribute, no build
// step or framework needed for one page. Filters match what's already
// visibly on the page — the Guide/Profile tag and the area groupings —
// rather than inventing criteria nothing else here surfaces.
function hubPageHtml() {
  const guideCount = withSlugs.filter((p) => PANDAL_CONTENT[p.n]).length;
  const byArea = new Map();
  for (const p of withSlugs) {
    if (!byArea.has(p.ar)) byArea.set(p.ar, []);
    byArea.get(p.ar).push(p);
  }
  const sortedAreas = [...byArea.keys()].sort((a, b) => a.localeCompare(b));
  const areaOptions = sortedAreas
    .map((area) => `<option value="${escapeHtml(area)}">${escapeHtml(area)}</option>`)
    .join('\n');

  const sections = sortedAreas
    .map((area) => {
      const list = byArea.get(area);
      const items = list
        .sort((a, b) => a.n.localeCompare(b.n))
        .map((p) => {
          const isGuide = !!PANDAL_CONTENT[p.n];
          const tag = isGuide
            ? '<span class="mini-tag gold">Guide</span>'
            : '<span class="mini-tag">Profile</span>';
          return `<li data-name="${escapeHtml(p.n)}" data-locality="${escapeHtml(p.a)}" data-type="${isGuide ? 'guide' : 'profile'}"><a href="/pandal/${p.slug}/">${escapeHtml(p.n)}</a> ${tag}<span class="locality">${escapeHtml(p.a)}</span></li>`;
        })
        .join('\n');
      return `<section class="area-group" data-area="${escapeHtml(area)}"><h2 class="area-heading">${escapeHtml(area)} <span class="area-count">${list.length}</span></h2><ul class="hub-grid">${items}</ul></section>`;
    })
    .join('\n');

  const bodyHtml = `
<nav class="breadcrumb"><a href="/">Pujo Yatra</a> / Pandal guides</nav>
<h1>Pandal guides</h1>
<p class="lead">Every one of the ${withSlugs.length} Durga Puja pandals mapped by Pujo Yatra, with ${guideCount} full researched guides so far and quick profiles for the rest. Every pandal here is also on the <a href="/#/explore">interactive map</a>.</p>
<section class="note-flag"><span class="mini-tag gold">Guide</span> pages have real, sourced history. <span class="mini-tag">Profile</span> pages are honest quick references built from Pujo Yatra's own location data while their history is researched.</section>
<div class="guides-controls">
  <input type="search" id="guideSearch" class="guides-search" placeholder="Search a pandal or a para…" autocomplete="off" aria-label="Search pandal guides">
  <div class="guides-filter-row">
    <select id="guideType" aria-label="Filter by page type">
      <option value="all">All pages</option>
      <option value="guide">Full guides only</option>
      <option value="profile">Quick profiles only</option>
    </select>
    <select id="guideArea" aria-label="Filter by area">
      <option value="all">All areas</option>
${areaOptions}
    </select>
  </div>
  <p class="guides-count" id="guidesCount" role="status"></p>
</div>
<p class="guides-empty" id="guidesEmpty" hidden>No pandals match your search.</p>
${sections}
<script>
(function () {
  var searchInput = document.getElementById('guideSearch');
  var typeSelect = document.getElementById('guideType');
  var areaSelect = document.getElementById('guideArea');
  var countEl = document.getElementById('guidesCount');
  var emptyEl = document.getElementById('guidesEmpty');
  var groups = Array.prototype.slice.call(document.querySelectorAll('.area-group'));
  var totalCount = document.querySelectorAll('.hub-grid li').length;

  function applyFilters() {
    var q = searchInput.value.trim().toLowerCase();
    var type = typeSelect.value;
    var area = areaSelect.value;
    var shown = 0;

    groups.forEach(function (group) {
      var areaMatches = area === 'all' || area === group.getAttribute('data-area');
      var groupShown = 0;

      Array.prototype.forEach.call(group.querySelectorAll('li'), function (li) {
        var name = (li.getAttribute('data-name') || '').toLowerCase();
        var locality = (li.getAttribute('data-locality') || '').toLowerCase();
        var typeMatches = type === 'all' || type === li.getAttribute('data-type');
        var textMatches = !q || name.indexOf(q) !== -1 || locality.indexOf(q) !== -1;
        var visible = areaMatches && typeMatches && textMatches;
        li.hidden = !visible;
        if (visible) { groupShown += 1; shown += 1; }
      });

      group.hidden = groupShown === 0;
    });

    countEl.textContent = shown === totalCount
      ? 'Showing all ' + totalCount + ' pandals.'
      : 'Showing ' + shown + ' of ' + totalCount + ' pandals.';
    emptyEl.hidden = shown !== 0;
  }

  searchInput.addEventListener('input', applyFilters);
  typeSelect.addEventListener('change', applyFilters);
  areaSelect.addEventListener('change', applyFilters);
  applyFilters();
})();
</script>
`;

  return pageShell({
    title: 'Pandal guides — Pujo Yatra',
    description: `Every Durga Puja pandal mapped by Pujo Yatra — ${guideCount} with full researched history, the rest as quick location profiles.`,
    canonical: `${SITE_URL}/pandal/`,
    bodyHtml,
  });
}

function privacyPolicyHtml() {
  const bodyHtml = `
<nav class="breadcrumb"><a href="/">Pujo Yatra</a> / Privacy policy</nav>
<h1>Privacy policy</h1>
<p class="lead">Last updated ${new Date().toISOString().slice(0, 10)}.</p>
<article>
<p>Pujo Yatra ("we", "the site") is a free, non-commercial map and route-planning guide to Durga Puja pandals in Kolkata, along with the pandal history pages linked from it. This page explains what data is collected when you use the site.</p>
<h2>Information we collect</h2>
<p>The map, route planner, and pandal pages do not require an account and do not collect your name, email address, or any personal identifiers. If you use the "start from my location" option in the route planner, your device's location is requested through your browser's own geolocation permission prompt and is used only to draw your position on the map for that session — it is not stored on any server we control.</p>
<h2>Analytics</h2>
<p>We use Vercel Analytics to understand aggregate traffic (e.g. which pages are visited, roughly how many people visit). This is privacy-friendly, cookie-free analytics that does not track you individually across sites.</p>
<h2>Advertising</h2>
<p>Some pages on this site may display advertisements served by Google AdSense. Google, as a third-party vendor, uses cookies to serve ads based on your prior visits to this and other websites. You can opt out of personalized advertising by visiting <a href="https://adssettings.google.com" rel="nofollow noopener" target="_blank">Google's Ads Settings</a>, or more generally at <a href="https://www.aboutads.info" rel="nofollow noopener" target="_blank">www.aboutads.info</a>.</p>
<h2>Third-party links</h2>
<p>Pandal history pages link out to the news articles, heritage sites, and organisers' own websites used as sources. We are not responsible for the privacy practices of those external sites.</p>
<h2>Contact</h2>
<p>Questions about this policy can be raised through the site's GitHub repository or contact details listed there.</p>
</article>
`;
  return pageShell({
    title: 'Privacy policy — Pujo Yatra',
    description: 'Privacy policy for Pujo Yatra: what data is collected by the map, route planner, and pandal guide pages.',
    canonical: `${SITE_URL}/privacy-policy/`,
    bodyHtml,
  });
}

function sitemapXml(urls) {
  const items = urls
    .map((u) => `  <url><loc>${u}</loc></url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</urlset>\n`;
}

function robotsTxt() {
  return `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`;
}

// ---------------------------------------------------------------------------
const PHOTO_README = `Drop a real photo you have the rights to use here, named exactly after the
pandal's slug (see the URL / the console output of buildPandalPages.mjs):

  sovabazar-rajbari.jpg
  deshapriya-park.jpg
  ...

Supported extensions: .jpg, .jpeg, .png, .webp — first match wins.
buildPandalPages.mjs picks these up automatically, no code change needed.

To credit the photographer/license (required for most Creative Commons
photos), add a "photo" field to that pandal's entry in
scripts/pandalContent.mjs:

  photo: {
    alt: 'Description of the photo',
    credit: 'Photo by Jane Doe, CC BY-SA 4.0',
    creditUrl: 'https://link-to-the-original-or-license',
  },

Do not put in a photo you found on another site/social media without
checking you actually have the right to reuse it — most pandal photos
online belong to the photographer or publication that took them, and this
site carries ads, which raises the stakes on getting that wrong.
`;

async function main() {
  await rm(PANDAL_DIR, { recursive: true, force: true });
  await mkdir(PANDAL_DIR, { recursive: true });
  await mkdir(PHOTO_DIR, { recursive: true });
  if (!existsSync(path.join(PHOTO_DIR, 'README.md'))) {
    await writeFile(path.join(PHOTO_DIR, 'README.md'), PHOTO_README, 'utf8');
  }

  const missing = Object.keys(PANDAL_CONTENT).filter((n) => !withSlugs.some((p) => p.n === n));
  if (missing.length) {
    console.warn('WARNING: pandalContent.mjs has entries not found in pandals.json:', missing);
  }

  // Every pandal gets a page now: full guide where PANDAL_CONTENT has an
  // entry, honest quick profile otherwise.
  for (const p of withSlugs) {
    const dir = path.join(PANDAL_DIR, p.slug);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'index.html'), pandalPageHtml(p), 'utf8');
  }

  await writeFile(path.join(PANDAL_DIR, 'index.html'), hubPageHtml(), 'utf8');

  const privacyDir = path.join(PUBLIC_DIR, 'privacy-policy');
  await mkdir(privacyDir, { recursive: true });
  await writeFile(path.join(privacyDir, 'index.html'), privacyPolicyHtml(), 'utf8');

  const sitemapUrls = [
    `${SITE_URL}/`,
    `${SITE_URL}/pandal/`,
    `${SITE_URL}/privacy-policy/`,
    ...withSlugs.map((p) => `${SITE_URL}/pandal/${p.slug}/`),
  ];
  await writeFile(path.join(PUBLIC_DIR, 'sitemap.xml'), sitemapXml(sitemapUrls), 'utf8');
  await writeFile(path.join(PUBLIC_DIR, 'robots.txt'), robotsTxt(), 'utf8');

  const guideCount = withSlugs.filter((p) => PANDAL_CONTENT[p.n]).length;
  console.log(`Generated ${withSlugs.length} pandal pages: ${guideCount} full guides, ${withSlugs.length - guideCount} quick profiles.`);
  console.log('Also wrote: /pandal/ hub, /privacy-policy/, /sitemap.xml, /robots.txt');
  console.log(`\nSITE_URL: ${SITE_URL}`);
}

main();
