import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import PANDALS from '../data/pandals.json';
import { MAP_STYLES, getInitialTheme } from '../lib/theme.js';
import { getPujaCountdown } from '../lib/pujaDates.js';
import { useRoute, resolveStop } from '../context/RouteContext.jsx';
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

const HERO_IMAGE_SRC = '/images/pujo-hero.jpg';

// Desktop-only world-clock chip (see HeroClock below) — 'local' is resolved
// to `undefined` at format time, which tells Intl.DateTimeFormat to use the
// browser's own zone rather than a named one. Kolkata leads the list since
// that's the one time genuinely relevant to every visitor of this app,
// wherever they're checking in from.
const CLOCK_ZONES = [
  { id: 'Asia/Kolkata', label: 'Kolkata' },
  { id: 'local', label: 'Local time' },
  { id: 'UTC', label: 'UTC' },
  { id: 'Europe/London', label: 'London' },
  { id: 'America/New_York', label: 'New York' },
  { id: 'Asia/Dubai', label: 'Dubai' },
  { id: 'Asia/Singapore', label: 'Singapore' },
  { id: 'Australia/Sydney', label: 'Sydney' },
];

// A small liquid-glass time chip for the hero's top-right corner — live
// (ticks every second so a minute rollover never lags more than a second),
// with a selectable time zone. Desktop-only: hidden by default in CSS and
// only revealed inside the `min-width:861px` block in styles.landing.css,
// so it never appears — and never costs a render tree change — on mobile.
//
// The zone picker is a custom button + listbox rather than a native
// <select>: a native select's open dropdown is OS-chrome and can't be
// themed to actually match the glass chip, and its open/close timing isn't
// fully ours to control either. This version opens only on a click of the
// zone control itself, and closes on an outside click, Escape, or picking
// an option.
function HeroClock() {
  const [now, setNow] = useState(() => new Date());
  const [zone, setZone] = useState('Asia/Kolkata');
  const [zoneOpen, setZoneOpen] = useState(false);
  const clockRef = useRef(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!zoneOpen) return undefined;
    const onPointerDown = (e) => {
      if (clockRef.current && !clockRef.current.contains(e.target)) setZoneOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setZoneOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [zoneOpen]);

  // Intl treats a missing timeZone as "use the environment's own" — exactly
  // what the 'Local time' option should mean, so it maps to undefined
  // rather than to a hardcoded zone string.
  const resolvedZone = zone === 'local' ? undefined : zone;
  const timeLabel = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: resolvedZone,
      }).format(now);
    } catch {
      return '--:--';
    }
  }, [now, resolvedZone]);
  const dateLabel = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: 'short',
        timeZone: resolvedZone,
      }).format(now);
    } catch {
      return '';
    }
  }, [now, resolvedZone]);
  const activeZone = CLOCK_ZONES.find((z) => z.id === zone) ?? CLOCK_ZONES[0];

  return (
    <div className="hero-clock" ref={clockRef}>
      <div className="hero-clock-readout">
        <span className="hero-clock-time">{timeLabel}</span>
        <span className="hero-clock-date">{dateLabel}</span>
      </div>
      <button
        type="button"
        className={`hero-clock-zone-btn${zoneOpen ? ' open' : ''}`}
        onClick={() => setZoneOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={zoneOpen}
      >
        <span>{activeZone.label}</span>
        <svg className="hero-clock-zone-caret" viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
          <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {zoneOpen && (
        <ul className="hero-clock-zone-list" role="listbox" aria-label="Time zone">
          {CLOCK_ZONES.map((z) => (
            <li key={z.id}>
              <button
                type="button"
                role="option"
                aria-selected={z.id === zone}
                className={`hero-clock-zone-option${z.id === zone ? ' selected' : ''}`}
                onClick={() => {
                  setZone(z.id);
                  setZoneOpen(false);
                }}
              >
                {z.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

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

// Cursor-driven parallax for the desktop hero — a "game menu" style depth
// cue: the background photo drifts opposite the cursor a little more than
// the foreground UI does, so the scene reads as layered rather than flat.
// Desktop-only by construction, not by a width check here: it only ever
// writes the --px/--py custom properties, and only the min-width:861px
// rules in styles.landing.css read them — on mobile the listener is inert
// because nothing there consumes those variables.
// Drives the effect via a direct style write (not React state) so it can
// run every animation frame without forcing a re-render.
function useHeroParallax(heroRef) {
  useEffect(() => {
    const el = heroRef.current;
    if (!el) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    let frame = null;
    let targetX = 0;
    let targetY = 0;

    const apply = () => {
      frame = null;
      el.style.setProperty('--px', targetX.toFixed(4));
      el.style.setProperty('--py', targetY.toFixed(4));
    };
    const schedule = () => {
      if (frame === null) frame = window.requestAnimationFrame(apply);
    };
    // normalized -1..1 from the hero's own center (not the viewport's), so
    // the effect stays centered even though the hero isn't full-viewport
    const onPointerMove = (e) => {
      const rect = el.getBoundingClientRect();
      targetX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      targetY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      schedule();
    };
    const onPointerLeave = () => {
      targetX = 0;
      targetY = 0;
      schedule();
    };

    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerleave', onPointerLeave);
    return () => {
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerleave', onPointerLeave);
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [heroRef]);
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

// Left-panel illustration slot. Points at a real asset path so it's a single
// clear drop-in target (see CLAUDE.md-style asset conventions elsewhere in
// this app) — /public/images/pujo-hero.jpg. Until that file exists, this
// renders an honest placeholder (not fake artwork) so the layout still reads
// correctly.
function HeroVisual() {
  const [failed, setFailed] = useState(false);
  return (
    <div className="hero-visual">
      {!failed && (
        <img
          className="hero-visual-img"
          src={HERO_IMAGE_SRC}
          alt=""
          onError={() => setFailed(true)}
        />
      )}
      {failed && (
        <div className="hero-visual-placeholder" role="img" aria-label="Hero illustration placeholder">
          <span className="hero-visual-placeholder-mark">প</span>
          <span className="hero-visual-placeholder-note">
            drop illustration at
            <br />
            <code>public/images/pujo-hero.jpg</code>
          </span>
        </div>
      )}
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

// ---------- shared shape for both hotspot exit transitions (desktop only) ----------
// Explore -> map and About -> about page both push the camera toward a
// point already painted into the illustration — the receding street on
// the left for Explore, the pandal's own gate on the right for About
// (see .hero.is-exiting / .hero.is-exiting-about in styles.landing.css) —
// while a full-bleed scrim rises to that spot's own haze/glow color, so
// reaching full opacity reads as arriving at (or being swallowed by) that
// specific place, not an unrelated fade to black. navigate() only fires
// once the scrim is fully opaque, so the actual Landing -> destination
// swap happens completely hidden underneath it. A matching sessionStorage
// flag (read once and cleared — see PujoMap.jsx / About.jsx) lets the
// destination page play a brief fade *from* that same tone on arrival, so
// the transition reads as one continuous motion rather than a fade-to-
// black followed by an unrelated pop-in.
// Both hotspots share this one implementation (rather than each having
// its own copy) specifically so they can't drift apart and reintroduce a
// bug independently — this exact logic already had one real bug (a React
// StrictMode double-invoke edge case, fixed in PujoMap.jsx's arrival-fade
// effect) that a second hand-written copy could easily reintroduce.
function useHotspotTransition(navigate, flagKey, path) {
  const firedRef = useRef(false);
  const [exiting, setExiting] = useState(false);

  const handleClick = (e) => {
    // modified clicks (new tab, new window, etc.) should behave like a
    // normal link — only a plain left click gets the cinematic treatment
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    // this hotspot only ever exists on desktop (display:none on mobile),
    // but a click handler can technically still be invoked programmatically
    if (!window.matchMedia('(min-width: 861px)').matches) return;
    e.preventDefault();
    if (firedRef.current) return; // already mid-transition
    firedRef.current = true;

    try {
      sessionStorage.setItem(flagKey, '1');
    } catch {
      /* sessionStorage unavailable (private mode etc.) — the destination
         page simply won't play its arrival fade; navigation still proceeds */
    }

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setExiting(true);
    window.setTimeout(() => navigate(path), reduceMotion ? 0 : 780);
  };

  return { exiting, handleClick };
}

export default function Landing() {
  const rootRef = useRef(null);
  const heroRef = useRef(null);
  const navigate = useNavigate();
  const { savedRoutes, loadRoute } = useRoute();
  useScrollReveal(rootRef);
  useHeroParallax(heroRef);
  const { active: activeHeadline, before: beforeHeadline } = useHeroHeadlineLoop(HERO_HEADLINES.length);

  const { exiting: exploreTransition, handleClick: handleExploreClick } = useHotspotTransition(
    navigate,
    'pj-explore-transition',
    '/explore'
  );
  const { exiting: aboutTransition, handleClick: handleAboutClick } = useHotspotTransition(
    navigate,
    'pj-about-transition',
    '/about'
  );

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
  const showcase = useMemo(
    () => SHOWCASE_NAMES.map((n) => PANDALS.find((p) => p.n === n)).filter(Boolean),
    []
  );
  const topRoutes = useMemo(() => savedRoutes.slice(-3).reverse(), [savedRoutes]);

  const openSavedRoute = (id) => {
    loadRoute(id);
    navigate('/route');
  };

  return (
    <div className="landing" ref={rootRef}>
      {/* ---------- 01 — hero: split editorial composition ---------- */}
      <section
        className={`hero${exploreTransition ? ' is-exiting' : ''}${aboutTransition ? ' is-exiting-about' : ''}`}
        ref={heroRef}
      >
        {/* desktop-only parallax layer — see useHeroParallax + the
            min-width:861px block in styles.landing.css. Hidden by default,
            so this is a no-op on mobile. */}
        <div className="hero-bg-layer" aria-hidden="true"></div>
        {/* the foreground streetlight from the same illustration, isolated
            as its own layer so it can pop up on hover independently of the
            backdrop — see the min-width:861px block in styles.landing.css.
            .hero-streetlight-hit is the hover target: a plain invisible
            region roughly over the pole/lanterns, so hovering elsewhere in
            the hero doesn't trigger it.
            Not aria-hidden on the outer wrapper any more — it now holds two
            real navigation links (the Explore and About hotspots below),
            which need to stay reachable by assistive tech; the purely decorative
            hover-trigger div still carries its own aria-hidden. */}
        <div className="hero-streetlight">
          <div className="hero-streetlight-hit" aria-hidden="true"></div>

          {/* the two hand-lettered signs painted onto the same banners the
              streetlight already carries — hidden until the lamp itself is
              hovered (same :has() trigger as the pop-up), then fade/settle
              in themselves, staggered slightly after the lamp so the
              sequence reads as "lamp lifts, then reveals its signs" rather
              than everything moving at once. Each sign is its own full-
              bleed layer sized identically to .hero-streetlight (same
              inset/cover/center), so — like the streetlight over the
              backdrop — it lands pixel-aligned wherever the artist actually
              painted it, with no hand-tuned coordinates. Both are now real
              navigation, each into its own cinematic transition (see
              useHotspotTransition above); each also gets its own
              independent hover "pop" — see .hero-hotspot-explore:has(...)
              / .hero-hotspot-about:has(...) in styles.landing.css — on top
              of (not instead of) the pair's shared reveal, so hovering one
              doesn't visually affect the other. */}
          <div className="hero-hotspot hero-hotspot-explore">
            <Link to="/explore" className="hero-hotspot-hit" aria-label="Explore the pandal map" onClick={handleExploreClick}></Link>
          </div>
          <div className="hero-hotspot hero-hotspot-about">
            <Link to="/about" className="hero-hotspot-hit" aria-label="About Pujo Yatra" onClick={handleAboutClick}></Link>
          </div>
        </div>
        {/* the scrim the exit transition rises through — see the
            "Explore -> map cinematic transition" block above and
            .hero.is-exiting in styles.landing.css */}
        <div className="hero-exit-scrim" aria-hidden="true"></div>
        <div className="hero-topbar">
          <span className="hero-brand">PUJO YATRA</span>
          <div className="hero-topbar-actions">
            <nav className="hero-nav" aria-label="Primary">
              <Link to="/explore" className="hero-nav-btn">
                Map
              </Link>
              <Link to="/route" className="hero-nav-btn">
                Routes
              </Link>
            </nav>
            <HeroClock />
          </div>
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
              <Link to="/explore" className="showcase-link" aria-label={`Explore ${p.n} on the map`}>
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

      <footer className="landing-footer">
        <span>Pujo Yatra — a pandal map for Kolkata's Durga Puja.</span>
        <span className="landing-footer-links">
          <Link to="/explore">Map</Link>
          <Link to="/route">Route Planner</Link>
        </span>
      </footer>
    </div>
  );
}
