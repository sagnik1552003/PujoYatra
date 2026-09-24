import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { PANDALS } from '../lib/pandals.js';
import { CURATED_ROUTES } from '../data/curatedRoutes.js';
import { MAP_STYLES, getInitialTheme } from '../lib/theme.js';
import { getPujaCountdown } from '../lib/pujaDates.js';
import { getKolkataParts, formatKolkataTime } from '../lib/kolkataClock.js';
import { isDaytime, msUntilNextBoundary } from '../lib/heroTimeOfDay.js';
import { encodeShareStops } from '../lib/shareRoute.js';
import { useRoute, resolveStop } from '../context/RouteContext.jsx';
import Collaborators from './Collaborators.jsx';
import '../styles.landing.css';

// A handful of real, recognizable flagship ("marquee") pandals spanning
// different neighbourhoods — every field here is taken verbatim from
// pandals.json, nothing invented. Used for the editorial showcase below.
const SHOWCASE_NAMES = [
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
const GUIDE_TEASERS = [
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

const HERO_IMAGE_SRC = '/images/pujo-hero.jpg';
// Same scene, painted for night — see heroTimeOfDay.js for the local-time
// day/night split that picks between the two.
const HERO_IMAGE_NIGHT_SRC = '/images/pujo-hero-night.jpg';

// The hero's headline loops through these continuously (see
// useHeroHeadlineLoop below) — real product messaging, not filler, each one
// a genuine facet of what the app does. Every entry is three lines so the
// headline's reserved layout space never shifts as it switches.
const HERO_HEADLINES = [
  ['Find the', 'pandals worth', 'walking for'],
  ['Build your', 'own Pujo', 'route'],
  ["Walk into", "the city's", 'biggest night'],
];

// Drives the hero headline's looped crossfade: on a fixed interval it
// advances to the next frame, wrapping back to 0 after the last — an
// endless loop, not a one-shot. Returns both the active frame and the one
// that was active just before it, so the outgoing frame can be told apart
// from frames that were never shown yet (see .hero-headline.is-before in
// styles.landing.css) — this also makes the wrap-around from the last
// frame back to the first read the same as every other transition instead
// of jumping backwards.
// Paused under prefers-reduced-motion (holds frame 0, never loops) and
// while the tab is hidden, so it doesn't run in the background.
function useHeroHeadlineLoop(frameCount, intervalMs = 4200) {
  const [frames, setFrames] = useState({ active: 0, before: -1 });

  useEffect(() => {
    if (frameCount <= 1) return undefined;
    const motionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (motionMq.matches) return undefined;

    let id = null;
    const tick = () => {
      setFrames((f) => ({ before: f.active, active: (f.active + 1) % frameCount }));
    };
    const start = () => {
      if (id === null) id = window.setInterval(tick, intervalMs);
    };
    const stop = () => {
      if (id !== null) {
        window.clearInterval(id);
        id = null;
      }
    };
    const onVisibility = () => (document.hidden ? stop() : start());

    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [frameCount, intervalMs]);

  return frames;
}

// Live Kolkata (IST) clock for the hero — self-corrects to the next real
// minute boundary each tick (rather than a plain setInterval(60000), which
// would drift out of sync with the wall clock by however long the first
// render happened to lag after the minute ticked over) and pauses while the
// tab is hidden, same discipline as useHeroHeadlineLoop above.
function useKolkataClock() {
  const [parts, setParts] = useState(() => getKolkataParts());

  useEffect(() => {
    let timeoutId = null;
    const scheduleNextTick = () => {
      const msIntoMinute = Date.now() % 60000;
      timeoutId = window.setTimeout(tick, 60000 - msIntoMinute + 50); // +50ms margin past the boundary
    };
    const tick = () => {
      setParts(getKolkataParts());
      scheduleNextTick();
    };
    const onVisibility = () => {
      if (document.hidden) {
        if (timeoutId !== null) window.clearTimeout(timeoutId);
      } else {
        setParts(getKolkataParts()); // catch up immediately on return
        scheduleNextTick();
      }
    };

    scheduleNextTick();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return parts;
}

// Drives the hero illustration's day/night crossfade — schedules exactly
// one timer for the next real 06:00/18:00 boundary (see
// heroTimeOfDay.js's msUntilNextBoundary) rather than polling, and pauses
// while the tab is hidden, same discipline as useKolkataClock above. So a
// tab left open across the boundary updates the image on its own — no
// refresh needed — and catches up immediately if the boundary passed while
// the tab was hidden/backgrounded.
function useIsDaytime() {
  const [daytime, setDaytime] = useState(() => isDaytime());

  useEffect(() => {
    let timeoutId = null;
    const scheduleNext = () => {
      timeoutId = window.setTimeout(tick, msUntilNextBoundary() + 250); // margin past the boundary
    };
    const tick = () => {
      setDaytime(isDaytime());
      scheduleNext();
    };
    const onVisibility = () => {
      if (document.hidden) {
        if (timeoutId !== null) window.clearTimeout(timeoutId);
      } else {
        setDaytime(isDaytime()); // catch up immediately on return
        if (timeoutId !== null) window.clearTimeout(timeoutId);
        scheduleNext();
      }
    };

    scheduleNext();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return daytime;
}

// Reveals children with a fade/rise the first time they scroll into view.
function useScrollReveal(rootRef) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const targets = root.querySelectorAll('.reveal');
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      targets.forEach((el) => el.classList.add('in-view'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.18, rootMargin: '0px 0px -8% 0px' }
    );
    targets.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [rootRef]);
}

// A small decorative Pujo motif — the equivalent of the reference's floating
// product accent. Simple line art (an alpona-style diya/lamp), not a large
// illustration, so it reads as a graphic accent breaking up the typography
// rather than a second hero image.
function AccentMotif() {
  return (
    <svg className="hero-accent-motif" viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <path
        d="M14 62c8 14 22 21 34 21s26-7 34-21c-10 5-22 8-34 8s-24-3-34-8Z"
        stroke="var(--gold)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M48 10v30" stroke="var(--gold)" strokeWidth="2" strokeLinecap="round" />
      <path
        d="M48 40c-9 0-16 5-16 5s7 5 16 5 16-5 16-5-7-5-16-5Z"
        stroke="var(--gold)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="48" cy="8" r="3.5" fill="var(--gold)" />
    </svg>
  );
}

// Top-left overlay on the hero image — just the current time in Kolkata
// (not the visitor's own timezone; see kolkataClock.js) with a small
// "Kolkata time" subtext underneath. Plain text over the photo, no chip/
// background. Recolors at night — same 6am/6pm boundary the hero
// illustration itself uses (heroTimeOfDay.js), but checked against the
// Kolkata hour this clock is actually displaying, not the visitor's own
// local time that drives the image — the two clocks can disagree (a
// visitor outside India), and the text should always match what it says,
// not what's outside the visitor's own window.
function HeroClock() {
  const { hour, minute } = useKolkataClock();
  const { digits, period } = formatKolkataTime({ hour, minute });
  const isoTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const isNight = hour < 6 || hour >= 18;

  return (
    <div className={`hero-clock${isNight ? ' is-night' : ''}`}>
      <time className="hero-clock-time" dateTime={isoTime}>
        {digits} {period.toLowerCase()}
      </time>
      <span className="hero-clock-caption">Kolkata time</span>
    </div>
  );
}

// Left-panel illustration slot. Points at real asset paths so each is a
// single clear drop-in target (see CLAUDE.md-style asset conventions
// elsewhere in this app) — /public/images/pujo-hero.jpg (day) and
// pujo-hero-night.jpg (night, same composition). Both images are always
// mounted, stacked exactly on top of each other (same .hero-visual-img
// rule: position:absolute, inset:0, identical object-fit/object-position —
// nothing about their layout differs from the single image this used to
// be), and crossfade via opacity/.is-active in styles.landing.css as
// useIsDaytime() flips. Keeping both in the DOM from the start — rather
// than swapping `src` on one <img> — is also what makes the *first*
// crossfade instant instead of triggering a fresh network fetch: the
// browser has already loaded the inactive one by the time it's needed.
// If either file is missing, this renders an honest placeholder for that
// one (not fake artwork) so the layout still reads correctly — same
// fallback this had for the single image, just aware of which of the two
// is actually on screen right now.
function HeroVisual() {
  const [dayFailed, setDayFailed] = useState(false);
  const [nightFailed, setNightFailed] = useState(false);
  const daytime = useIsDaytime();
  const showPlaceholder = daytime ? dayFailed : nightFailed;

  return (
    <div className="hero-visual">
      <img
        className={`hero-visual-img${daytime ? ' is-active' : ''}`}
        src={HERO_IMAGE_SRC}
        alt=""
        aria-hidden={!daytime}
        onError={() => setDayFailed(true)}
      />
      <img
        className={`hero-visual-img${daytime ? '' : ' is-active'}`}
        src={HERO_IMAGE_NIGHT_SRC}
        alt=""
        aria-hidden={daytime}
        onError={() => setNightFailed(true)}
      />
      {showPlaceholder && (
        <div className="hero-visual-placeholder" role="img" aria-label="Hero illustration placeholder">
          <span className="hero-visual-placeholder-mark">প</span>
          <span className="hero-visual-placeholder-note">
            drop illustration at
            <br />
            <code>public/images/{daytime ? 'pujo-hero.jpg' : 'pujo-hero-night.jpg'}</code>
          </span>
        </div>
      )}
      <HeroClock />
    </div>
  );
}

// A real, functional preview of the actual map — the same MapLibre
// infrastructure and marker artwork the main map page uses, sampled down to
// the marquee (flagship) pandals only so the section stays light while still
// being the genuine product rather than an illustration standing in for it.
function MapPreview() {
  const containerRef = useRef(null);
  const mapRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const theme = getInitialTheme();
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLES[theme],
      center: [88.365, 22.565],
      zoom: 10.9,
      minZoom: 9.5,
      maxZoom: 15,
      attributionControl: { compact: true },
      cooperativeGestures: true,
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    map.on('load', () => {
      PANDALS.filter((p) => p.m).forEach((p) => {
        const el = document.createElement('div');
        el.className = 'pandal-pin marquee';
        el.innerHTML = '<div class="pin-body"><span class="pin-photo"></span></div>';
        el.title = p.n;
        new maplibregl.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(map);
      });
    });
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  return (
    <div
      className="map-preview-canvas"
      ref={containerRef}
      role="img"
      aria-label="Preview of the Pujo Yatra pandal map showing flagship pandals across Kolkata"
    />
  );
}

export default function Landing() {
  const rootRef = useRef(null);
  const navigate = useNavigate();
  const { savedRoutes, loadRoute } = useRoute();
  useScrollReveal(rootRef);
  const { active: activeHeadline, before: beforeHeadline } = useHeroHeadlineLoop(HERO_HEADLINES.length);

  useEffect(() => {
    // The rest of the app is a fixed, non-scrolling viewport (see
    // styles.css's shared html/body/#root rules) — only <html> itself is
    // ever the scrolling root, so lifting the lock on <body> alone left
    // <html>'s own `overflow:hidden` clipping everything past the first
    // screen on every device (confirmed with real wheel/touch input, not
    // just scrollIntoView — that API scrolls programmatically even through
    // overflow:hidden, which is what made this look fine in a quick check).
    // Both elements need the override for scrolling to actually work.
    document.documentElement.classList.add('landing-scroll');
    document.body.classList.add('landing-scroll');
    return () => {
      document.documentElement.classList.remove('landing-scroll');
      document.body.classList.remove('landing-scroll');
    };
  }, []);

  const areaCount = useMemo(() => new Set(PANDALS.map((p) => p.ar)).size, []);
  const bonediCount = useMemo(() => PANDALS.filter((p) => p.b).length, []);
  const countdown = useMemo(() => getPujaCountdown(), []);
  // Keep each showcase pandal's PANDALS index alongside its data — the
  // "Explore" link below passes it through as ?pandal=<index> so PujoMap can
  // fly to and highlight this exact record. Looking it up by index rather
  // than re-matching the name on the other end also sidesteps the dataset
  // having one non-unique name (463 unique names across 464 records).
  const showcase = useMemo(
    () =>
      SHOWCASE_NAMES.map((n) => {
        const idx = PANDALS.findIndex((p) => p.n === n);
        return idx === -1 ? null : { ...PANDALS[idx], idx };
      }).filter(Boolean),
    []
  );
  const topRoutes = useMemo(() => savedRoutes.slice(-3).reverse(), [savedRoutes]);

  // Each curated route resolves to a real ?share= link — the exact same
  // mechanism a visitor's own "Share route" produces (lib/shareRoute.js),
  // so "View route" gets that flow's established behaviour for free:
  // auto-loads into an empty workspace, or asks first if there's already
  // a route in progress. Stops don't need real ids for encoding — only
  // pandalIndex is read for a pandal stop — so these are built fresh here
  // rather than going through RouteContext at all.
  const curatedRoutes = useMemo(
    () =>
      CURATED_ROUTES.map((r) => {
        const stops = r.pandalNames
          .map((n) => {
            const pandalIndex = PANDALS.findIndex((p) => p.n === n);
            return pandalIndex === -1 ? null : { type: 'pandal', pandalIndex };
          })
          .filter(Boolean);
        const encoded = encodeShareStops(stops);
        return encoded ? { ...r, stopCount: stops.length, link: `/route?share=${encoded}` } : null;
      })
      .filter(Boolean),
    []
  );

  const openSavedRoute = (id) => {
    loadRoute(id);
    navigate('/route');
  };

  return (
    <div className="landing" ref={rootRef}>
      {/* ---------- 01 — hero: split editorial composition ---------- */}
      <section className="hero">
        <div className="hero-topbar">
          <span className="hero-brand">PUJO YATRA</span>
          <nav className="hero-nav" aria-label="Primary">
            <Link to="/explore" className="hero-nav-btn">
              Map
            </Link>
            <Link to="/route" className="hero-nav-btn">
              Routes
            </Link>
            {/* /pandal/ is a real static path (scripts/buildPandalPages.mjs),
                not a client-side route — a plain <a>, not <Link>, so this is
                an actual navigation rather than an unmatched #/pandal/ hash. */}
            <a href="/pandal/" className="hero-nav-btn">
              Guides
            </a>
            {/* External, unrelated site (a fan-made Pujo playlist hub) — not
                part of this app, so it gets its own icon-only affordance
                rather than pretending to be another in-app section like the
                three links above. rel="noopener noreferrer" since it opens
                in a new tab via target="_blank". The tooltip is a real,
                always-in-the-DOM element (not title=, which is slow to
                appear and unstyleable) shown on hover/focus. */}
            <a
              href="https://devipaksha.in"
              target="_blank"
              rel="noopener noreferrer"
              className="hero-nav-btn hero-nav-icon-btn"
              aria-label="Devipaksha — Pujo playlists (opens in a new tab)"
            >
              <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true">
                <path d="M9 3v10.55A4 4 0 1 0 11 17V7h6V3H9Z" />
              </svg>
              <span className="hero-nav-tooltip" role="tooltip">
                Set the mood — Pujo playlists on Devipaksha
              </span>
            </a>
            {/* "Who built this" — same icon-only treatment as the
                Devipaksha link above (an aside from the four real
                sections, not another one of them), reusing its exact
                .hero-nav-btn/.hero-nav-icon-btn/.hero-nav-tooltip chrome
                rather than inventing new styling. Opens Collaborators'
                modal instead of navigating anywhere. */}
            <Collaborators
              trigger={({ onClick, triggerRef }) => (
                <button
                  type="button"
                  ref={triggerRef}
                  className="hero-nav-btn hero-nav-icon-btn"
                  aria-label="Made with love by two people — meet the team behind Pujo Yatra"
                  onClick={onClick}
                >
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true">
                    <path d="M12 20.5s-7.5-4.6-10-9.3C.4 8 2 4.7 5.3 4.1c2-.36 3.9.5 5 2.1 1.1-1.6 3-2.46 5-2.1C18.6 4.7 20.2 8 18.5 11.2 16 15.9 8.5 20.5 8.5 20.5Z" />
                  </svg>
                  <span className="hero-nav-tooltip" role="tooltip">
                    Made with ❤️ by two people
                  </span>
                </button>
              )}
            />
          </nav>
        </div>

        <HeroVisual />

        <div className="hero-content">
          <div className="hero-main">
            <p className="hero-eyebrow reveal">পুজো আসছে।</p>
            {/* Real heading for assistive tech / SEO — one, static, never
                animated. The cycling frames below are purely decorative
                (aria-hidden), so screen readers get the primary headline
                once instead of three shuffling h1s. */}
            <h1 className="sr-only">{HERO_HEADLINES[0].join(' ')}.</h1>
            <div className="hero-headline-stack reveal" aria-hidden="true">
              {HERO_HEADLINES.map((lines, i) => (
                <p
                  key={i}
                  className={`hero-headline${i === activeHeadline ? ' is-active' : i === beforeHeadline ? ' is-before' : ''}`}
                >
                  {lines.map((line, li) => (
                    <Fragment key={li}>
                      {line}
                      {li < lines.length - 1 && <br />}
                    </Fragment>
                  ))}
                </p>
              ))}
            </div>
            <p className="hero-copy reveal">
              Explore Kolkata's pandals. Build your own Pujo route.
            </p>
            <AccentMotif />
          </div>

          <div className="hero-grid reveal">
            <div className="hero-grid-cell">
              <span className="hero-grid-label">Discover</span>
              <ul className="hero-grid-list">
                <li>Pandals</li>
                <li>Bonedi Bari</li>
                <li>Areas</li>
                <li>Nearby food &amp; metro</li>
              </ul>
            </div>
            <div className="hero-grid-cell">
              <span className="hero-grid-label">{topRoutes.length ? 'Your routes' : 'Plan'}</span>
              {topRoutes.length ? (
                <ul className="hero-grid-routes">
                  {topRoutes.map((r) => (
                    <li key={r.id}>
                      <button type="button" className="hero-route-row" onClick={() => openSavedRoute(r.id)}>
                        <span className="hero-route-name">{r.name}</span>
                        <span className="hero-route-count">
                          {r.stops.length} {r.stops.length === 1 ? 'stop' : 'stops'}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="hero-grid-empty">
                  <span>No saved routes</span>
                  <Link to="/route" className="hero-grid-cta">
                    Plan your first Pujo route →
                  </Link>
                </div>
              )}
            </div>
          </div>

          <div className="hero-bottom reveal">
            <dl className="hero-stats">
              <div>
                <dt>Pandals</dt>
                <dd>{PANDALS.length}</dd>
              </div>
              <div>
                <dt>Areas</dt>
                <dd>{areaCount}</dd>
              </div>
              <div>
                <dt>{countdown.phase === 'before' ? 'Days to পুজো' : countdown.phase === 'after' ? 'Next পুজো' : 'পুজো'}</dt>
                <dd>{countdown.phase === 'before' ? countdown.days : countdown.phase === 'during' || countdown.phase === 'today' ? 'now' : '—'}</dd>
              </div>
            </dl>
            <div className="hero-actions">
              <Link to="/explore" className="btn-hero-primary">
                Explore the map
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                  <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
              <Link to="/route" className="btn-hero-secondary">
                Plan a route
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                  <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- 02 — the map, for real ---------- */}
      <section id="map-preview" className="section-map">
        <div className="section-head reveal">
          <p className="section-kicker">Now find where to go</p>
          <h2>Hundreds of pandals. One map.</h2>
          <p className="section-copy">
            From neighbourhood pujas to iconic pandals, find what's around you and decide where the
            night takes you.
          </p>
        </div>
        <div className="map-preview-frame reveal reveal-left">
          <MapPreview />
          <Link to="/explore" className="map-preview-cta">
            Open the full map
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
              <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        </div>
      </section>

      {/* ---------- 03 — chapters: discovery -> context -> journey -> experience ---------- */}
      <section className="section-chapters">
        <ol className="chapters">
          <li className="reveal reveal-left" style={{ '--i': 0 }}>
            <span className="chapter-num">01</span>
            <h3>Find your next pandal.</h3>
            <p>Filter by area, by marquee big-ticket pujas, or by quiet bonedi family traditions.</p>
          </li>
          <li className="reveal reveal-right" style={{ '--i': 1 }}>
            <span className="chapter-num">02</span>
            <h3>Know what you're walking into.</h3>
            <p>See the neighbourhood, the type of puja, and what's nearby — food, pharmacies, the nearest metro.</p>
          </li>
          <li className="reveal reveal-left" style={{ '--i': 2 }}>
            <span className="chapter-num">03</span>
            <h3>Turn a list into a route.</h3>
            <p>Pick the pandals you care about. Reorder them, drop a custom stop, and let the road decide the order.</p>
          </li>
          <li className="reveal reveal-right" style={{ '--i': 3 }}>
            <span className="chapter-num">04</span>
            <h3>Make the city your itinerary.</h3>
            <p>One night, one plan — from your first pandal to your last, with the walk between them mapped out.</p>
          </li>
        </ol>
      </section>

      {/* ---------- 04 — pandal showcase, real data only ---------- */}
      <section id="pandals" className="section-showcase">
        <div className="section-head reveal">
          <p className="section-kicker">A few to start with</p>
          <h2>Some pandals people cross the city for.</h2>
        </div>
        <ul className="showcase-list">
          {showcase.map((p, i) => (
            <li key={p.n} className={`showcase-item reveal ${i % 2 === 0 ? 'reveal-left' : 'reveal-right'}`}>
              <span className="showcase-index">{String(i + 1).padStart(2, '0')}</span>
              <div className="showcase-mark" aria-hidden="true">
                <span className={`pin-photo${p.b ? ' showcase-mark-bonedi' : ''}`}></span>
              </div>
              <div className="showcase-info">
                <h3>{p.n}</h3>
                <p className="showcase-meta">
                  {p.a} · {p.ar}
                </p>
                <div className="showcase-badges">
                  {p.m && <span className="badge marquee">Marquee</span>}
                  {p.b && <span className="badge bonedi">Bonedi</span>}
                  {!p.m && !p.b && <span className="badge">Sarbojanin</span>}
                </div>
              </div>
              <Link
                to={`/explore?pandal=${p.idx}`}
                className="showcase-link"
                aria-label={`Explore ${p.n} on the map`}
              >
                Explore
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                  <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
            </li>
          ))}
        </ul>
        <p className="showcase-footnote">
          {bonediCount} bonedi bari traditions among the {PANDALS.length} pandals mapped.
        </p>
      </section>

      {/* ---------- 05 — curated routes, real ?share= links, by region ---------- */}
      {curatedRoutes.length > 0 && (
        <section id="curated-routes" className="section-curated">
          <div className="section-head reveal">
            <p className="section-kicker">Don't want to start from a blank route</p>
            <h2>A few routes, already planned.</h2>
            <p className="section-copy">
              Hand-picked stops by neighbourhood. Open one straight into the Route Planner, then
              reorder, add, or drop stops until it's yours.
            </p>
          </div>
          <ul className="curated-list">
            {curatedRoutes.map((r, i) => (
              <li key={r.id} className={`curated-item reveal ${i % 2 === 0 ? 'reveal-left' : 'reveal-right'}`}>
                <span className="curated-region">{r.region}</span>
                <h3>{r.name}</h3>
                <p className="curated-blurb">{r.blurb}</p>
                <p className="curated-meta">
                  {r.stopCount} stop{r.stopCount === 1 ? '' : 's'}
                </p>
                <Link to={r.link} className="curated-cta">
                  View route
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                    <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ---------- 06 — pandal-history guide teasers, real /pandal/ pages ---------- */}
      {GUIDE_TEASERS.length > 0 && (
        <section id="pandal-guides" className="section-guides">
          <div className="section-head reveal">
            <p className="section-kicker">Before you go</p>
            <h2>The stories behind a few pandals.</h2>
            <p className="section-copy">
              Researched, sourced histories — from a puja older than the East India Company's
              defeat at Plassey to today's record-breaking builds.
            </p>
          </div>
          <ul className="curated-list">
            {GUIDE_TEASERS.map((g, i) => (
              <li key={g.slug} className={`curated-item reveal ${i % 2 === 0 ? 'reveal-left' : 'reveal-right'}`}>
                <span className="curated-region">{g.tag}</span>
                <h3>{g.name}</h3>
                <p className="curated-blurb">{g.summary}</p>
                {/* /pandal/<slug>/ is a real static path (scripts/buildPandalPages.mjs),
                    not a client-side route — a plain <a>, not <Link>. */}
                <a className="curated-cta" href={`/pandal/${g.slug}/`}>
                  Read the story
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                    <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </a>
              </li>
            ))}
          </ul>
          <a className="guides-more reveal" href="/pandal/">
            See all pandal guides
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
              <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        </section>
      )}

      <footer className="landing-footer">
        <span>Pujo Yatra — a pandal map for Kolkata's Durga Puja.</span>
        <span className="landing-footer-links">
          <Link to="/explore">Map</Link>
          <Link to="/route">Route Planner</Link>
          <a href="/pandal/">Pandal Guides</a>
        </span>
      </footer>
    </div>
  );
}
