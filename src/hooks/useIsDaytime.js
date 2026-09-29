import { useEffect, useState } from 'react';
import { isDaytime, msUntilNextBoundary } from '../lib/heroTimeOfDay.js';

// Drives the hero illustration's day/night crossfade — schedules exactly
// one timer for the next real 06:00/18:00 boundary (see
// lib/heroTimeOfDay.js's msUntilNextBoundary) rather than polling, and
// pauses while the tab is hidden, same discipline as useKolkataClock. So a
// tab left open across the boundary updates the image on its own — no
// refresh needed — and catches up immediately if the boundary passed while
// the tab was hidden/backgrounded.
export function useIsDaytime() {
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
