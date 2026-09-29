import { useEffect, useState } from 'react';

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
export function useHeroHeadlineLoop(frameCount, intervalMs = 4200) {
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
