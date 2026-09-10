import { useEffect, useMemo, useRef, useState } from 'react';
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

export default function Landing() {
  const rootRef = useRef(null);
  const navigate = useNavigate();
  const { savedRoutes, loadRoute } = useRoute();
  useScrollReveal(rootRef);

  useEffect(() => {
    document.body.classList.add('landing-scroll');
    return () => document.body.classList.remove('landing-scroll');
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
          </nav>
        </div>

        <HeroVisual />

        <div className="hero-content">
          <div className="hero-main">
            <p className="hero-eyebrow reveal">পুজো আসছে।</p>
            <h1 className="hero-headline reveal">
              Find the
              <br />
              pandals worth
              <br />
              walking for
            </h1>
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
        <div className="map-preview-frame reveal">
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
          <li className="reveal" style={{ '--i': 0 }}>
            <span className="chapter-num">01</span>
            <h3>Find your next pandal.</h3>
            <p>Filter by area, by marquee big-ticket pujas, or by quiet bonedi family traditions.</p>
          </li>
          <li className="reveal" style={{ '--i': 1 }}>
            <span className="chapter-num">02</span>
            <h3>Know what you're walking into.</h3>
            <p>See the neighbourhood, the type of puja, and what's nearby — food, pharmacies, the nearest metro.</p>
          </li>
          <li className="reveal" style={{ '--i': 2 }}>
            <span className="chapter-num">03</span>
            <h3>Turn a list into a route.</h3>
            <p>Pick the pandals you care about. Reorder them, drop a custom stop, and let the road decide the order.</p>
          </li>
          <li className="reveal" style={{ '--i': 3 }}>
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
            <li key={p.n} className="showcase-item reveal">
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
