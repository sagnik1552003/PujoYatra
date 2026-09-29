import { useEffect, useState } from 'react';
import { getKolkataParts } from '../lib/kolkataClock.js';

// Live Kolkata (IST) clock for the hero — self-corrects to the next real
// minute boundary each tick (rather than a plain setInterval(60000), which
// would drift out of sync with the wall clock by however long the first
// render happened to lag after the minute ticked over) and pauses while the
// tab is hidden, same discipline as useHeroHeadlineLoop.
export function useKolkataClock() {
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
