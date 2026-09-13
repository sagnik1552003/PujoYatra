import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import '../styles.about.css';

// A minimal destination page — just what was asked for (navigate here,
// show the "about page background" illustration, arrive via the same
// cinematic transition as the Explore hotspot). No invented bio/mission
// copy: there's no real About content in this project yet, and writing
// placeholder text nobody asked for isn't this task's job.
export default function About() {
  const rootRef = useRef(null);

  // ---------- arrival fade, only when reached via the Landing page's
  // About-hotspot cinematic transition (see Landing.jsx's
  // useHotspotTransition and .hero-exit-scrim / .hero.is-exiting-about) —
  // a one-shot sessionStorage flag, read and cleared immediately below so
  // it can never replay on a refresh, browser back, or any other way of
  // reaching this page. Same shape as PujoMap.jsx's own arrival fade
  // (including the arrivalHandledRef guard — see that component for the
  // full explanation of the React 18 StrictMode double-invoke bug it
  // works around), duplicated deliberately rather than shared: PujoMap's
  // copy is explicitly protected as "keep the Explore transition
  // unchanged" this round, so it's safer not to touch it just to extract
  // a shared hook two callers deep.
  const [showArrivalFade, setShowArrivalFade] = useState(false);
  const [arrivalFadeOut, setArrivalFadeOut] = useState(false);
  const arrivalHandledRef = useRef(false);
  useEffect(() => {
    if (arrivalHandledRef.current) return;
    arrivalHandledRef.current = true;

    let cameFromAboutTransition = false;
    try {
      if (sessionStorage.getItem('pj-about-transition') === '1') {
        sessionStorage.removeItem('pj-about-transition');
        cameFromAboutTransition = window.matchMedia('(min-width: 861px)').matches;
      }
    } catch {
      /* sessionStorage unavailable — just skip the arrival fade */
    }
    if (!cameFromAboutTransition) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    setShowArrivalFade(true);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setArrivalFadeOut(true));
    });
    window.setTimeout(() => setShowArrivalFade(false), 700);
    // deliberately no cleanup — see PujoMap.jsx's identical effect for why
  }, []);

  return (
    <div className="about-page" ref={rootRef}>
      <div className="about-bg" aria-hidden="true"></div>
      {showArrivalFade && (
        <div className={`about-arrival-fade${arrivalFadeOut ? ' fade-out' : ''}`} aria-hidden="true"></div>
      )}
      <div className="about-topbar">
        <Link to="/" className="about-brand">
          PUJO YATRA
        </Link>
        <Link to="/" className="about-back">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Home
        </Link>
      </div>
    </div>
  );
}
