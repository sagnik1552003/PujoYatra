import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import PANDALS from '../data/pandals.json';
import { MAP_STYLES, getInitialTheme } from '../lib/theme.js';
import { getPujaCountdown } from '../lib/pujaDates.js';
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

// Reveals children with a fade/rise the first time they scroll into view.
// One shared IntersectionObserver (not one per element) — cheap, and each
// element is unobserved once shown since this is a one-way reveal, not a
// repeating scroll effect.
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

function CountdownMark() {
  const countdown = useMemo(() => getPujaCountdown(), []);
  if (countdown.phase === 'before') {
    return (
      <div className="hero-countdown" aria-label={`${countdown.days} days to Maha Shashthi`}>
        <span className="hero-countdown-num">{countdown.days}</span>
        <span className="hero-countdown-label">
          days to
          <br />
          পুজো
        </span>
      </div>
    );
  }
  if (countdown.phase === 'today' || countdown.phase === 'during') {
    return (
      <div className="hero-countdown hero-countdown-live">
        <span className="hero-countdown-pulse" aria-hidden="true"></span>
        <span className="hero-countdown-label">
          পুজো is here
          <br />
          go explore
        </span>
      </div>
    );
  }
  return (
    <div className="hero-countdown">
      <span className="hero-countdown-label">
        see you
        <br />
        next পুজো
      </span>
    </div>
  );
}

// The hero's atmospheric backdrop is a real abstraction of the dataset —
// every dot below is one actual pandal's coordinate, normalized into the
// viewBox — not a decorative stock pattern. A few flagship (marquee) dots
// glow gold, and a short dashed line hints at the route-planning payoff
// without literally drawing a usable map (that's the preview section's job).
function HeroField() {
  const { dots, route } = useMemo(() => {
    const city = PANDALS.filter((p) => p.ar !== 'Rest of Bengal');
    const lats = city.map((p) => p.lat);
    const lngs = city.map((p) => p.lng);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    const W = 1000, H = 720;
    const project = (p) => ({
      x: ((p.lng - minLng) / (maxLng - minLng)) * W,
      // lat increases northward; SVG y increases downward, so flip
      y: H - ((p.lat - minLat) / (maxLat - minLat)) * H,
      m: p.m,
    });
    const dots = city.map(project);
    // a short illustrative route through four real, well-known flagship
    // pandals — foreshadows the route-planning section further down
    const routeNames = ['Sree Bhumi Sporting Club', 'Hatibagan Sarbojonin', 'Kashi Bose Lane Sarbojanin', 'College Square Sarbojanin Durgotsab'];
    const route = routeNames
      .map((n) => PANDALS.find((p) => p.n === n))
      .filter(Boolean)
      .map(project);
    return { dots, route };
  }, []);

  return (
    <svg className="hero-field" viewBox="0 0 1000 720" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id="heroGlow" cx="50%" cy="38%" r="65%">
          <stop offset="0%" stopColor="#3a2118" stopOpacity="0.9" />
          <stop offset="55%" stopColor="#1c1210" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#100b09" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="0" y="0" width="1000" height="720" fill="url(#heroGlow)" />
      {dots.map((d, i) => (
        <circle key={i} cx={d.x} cy={d.y} r={d.m ? 2.6 : 1.1} className={d.m ? 'hero-dot hero-dot-marquee' : 'hero-dot'} />
      ))}
      {route.length > 1 && (
        <polyline
          className="hero-route-line"
          points={route.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
        />
      )}
    </svg>
  );
}

// A small "flagship pandal" preview map — real markers (the same artwork
// the main app uses), a sampled subset (marquee pandals only) rather than
// all 458, so the section stays light while still being the *real* product
// rather than an illustration standing in for it.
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
      zoom: 11.1,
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

  return <div className="map-preview-canvas" ref={containerRef} role="img" aria-label="Preview of the PujoYatra pandal map showing flagship pandals across Kolkata" />;
}

export default function Landing() {
  const rootRef = useRef(null);
  const [scrolled, setScrolled] = useState(false);
  useScrollReveal(rootRef);

  useEffect(() => {
    document.body.classList.add('landing-scroll');
    return () => document.body.classList.remove('landing-scroll');
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const areaCount = useMemo(() => new Set(PANDALS.map((p) => p.ar)).size, []);
  const showcase = useMemo(
    () => SHOWCASE_NAMES.map((n) => PANDALS.find((p) => p.n === n)).filter(Boolean),
    []
  );

  return (
    <div className="landing" ref={rootRef}>
      <nav className={`landing-nav${scrolled ? ' solid' : ''}`}>
        <span className="landing-nav-brand">PujoYatra</span>
        <div className="landing-nav-links">
          <a href="#pandals">Pandals</a>
          <a href="#route">Route Planner</a>
          <Link to="/explore" className="landing-nav-cta">
            Explore Map
          </Link>
        </div>
      </nav>

      {/* ---------- 01 — atmosphere / anticipation ----------
          Deliberately a <section>, not <header> — styles.css has an
          unscoped `header{...}` + `header::before{...}` rule written for
          the main map page's small overlay header, which would otherwise
          leak padding, a mount animation, and a cream fade-scrim onto this
          full-bleed dark hero. RoutePlanner.jsx hit the exact same trap for
          its own topbar; same fix here. */}
      <section className="hero">
        <HeroField />
        <CountdownMark />
        <div className="hero-inner">
          <p className="hero-eyebrow reveal">পুজো আসছে।</p>
          <h1 className="hero-headline reveal">
            And Bengal is waiting
            <br />
            to be explored.
          </h1>
          <p className="hero-brand reveal">PujoYatra</p>
          <p className="hero-statement reveal">
            Discover the pandals. Plan the route. Experience the city.
          </p>
          <div className="hero-actions reveal">
            <Link to="/explore" className="btn-hero-primary">
              Explore Puja
            </Link>
            <a href="#map-preview" className="btn-hero-secondary">
              See the Map
            </a>
          </div>
        </div>
        <div className="hero-scroll-cue" aria-hidden="true">
          <span></span>
        </div>
      </section>

      {/* ---------- 02 — the city wakes up ---------- */}
      <section className="section-transition">
        <p className="reveal">
          Then the city wakes up. Streets fill, lights rise on bamboo and cloth, and for five nights
          every para in Kolkata becomes a destination.
        </p>
        <p className="section-transition-stat reveal">
          <span>{PANDALS.length}</span> pandals · <span>{areaCount}</span> neighbourhoods, mapped
        </p>
      </section>

      {/* ---------- 03 — the map, introduced ---------- */}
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

      {/* ---------- 04 — chapters: discovery -> context -> journey -> experience ---------- */}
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

      {/* ---------- 05 — pandal showcase, real data only ---------- */}
      <section id="pandals" className="section-showcase">
        <div className="section-head reveal">
          <p className="section-kicker">A few to start with</p>
          <h2>Some pandals people cross the city for.</h2>
        </div>
        <ul className="showcase-list">
          {showcase.map((p, i) => (
            <li key={p.n} className={`showcase-item reveal showcase-item-${i % 2 === 0 ? 'a' : 'b'}`}>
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
      </section>

      {/* ---------- 06 — route planning as the payoff ---------- */}
      <section id="route" className="section-route">
        <div className="route-illustration reveal" aria-hidden="true">
          <svg viewBox="0 0 320 120" fill="none">
            <polyline points="20,90 100,30 190,70 300,24" className="route-illustration-line" />
            {[
              [20, 90],
              [100, 30],
              [190, 70],
              [300, 24],
            ].map(([x, y], i) => (
              <g key={i}>
                <circle cx={x} cy={y} r="9" className="route-illustration-dot" />
                <text x={x} y={y + 4} textAnchor="middle" className="route-illustration-num">
                  {i + 1}
                </text>
              </g>
            ))}
          </svg>
        </div>
        <div className="section-head reveal">
          <p className="section-kicker">Plan your journey</p>
          <h2>Your Puja. Your route.</h2>
          <p className="section-copy">
            Find the pandals you want to see. We'll help turn them into a journey — reordered,
            distanced, and routed by real roads.
          </p>
          <Link to="/route" className="btn-route">
            Plan Your Route
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
              <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        </div>
      </section>

      {/* ---------- 07 — then go ---------- */}
      <section className="section-final">
        <p className="section-final-bn reveal">তবে চলো।</p>
        <h2 className="reveal">Then go.</h2>
        <Link to="/explore" className="btn-hero-primary reveal">
          Explore Puja
        </Link>
      </section>

      <footer className="landing-footer">
        <span>PujoYatra — a pandal map for Kolkata's Durga Puja.</span>
        <span className="landing-footer-links">
          <Link to="/explore">Map</Link>
          <Link to="/route">Route Planner</Link>
        </span>
      </footer>
    </div>
  );
}
