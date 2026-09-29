import { useState } from 'react';
import { HERO_IMAGE_SRC, HERO_IMAGE_NIGHT_SRC } from '../../data/landingContent.js';
import { useIsDaytime } from '../../hooks/useIsDaytime.js';
import { HeroClock } from './HeroClock.jsx';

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
export function HeroVisual() {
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
