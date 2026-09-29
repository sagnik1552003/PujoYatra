import { formatKolkataTime } from '../../lib/kolkataClock.js';
import { useKolkataClock } from '../../hooks/useKolkataClock.js';

// Top-left overlay on the hero image — just the current time in Kolkata
// (not the visitor's own timezone; see lib/kolkataClock.js) with a small
// "Kolkata time" subtext underneath. Plain text over the photo, no chip/
// background. Recolors at night — same 6am/6pm boundary the hero
// illustration itself uses (lib/heroTimeOfDay.js), but checked against the
// Kolkata hour this clock is actually displaying, not the visitor's own
// local time that drives the image — the two clocks can disagree (a
// visitor outside India), and the text should always match what it says,
// not what's outside the visitor's own window.
export function HeroClock() {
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
