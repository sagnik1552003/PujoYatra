// Day/night split for the hero illustration crossfade — deliberately the
// visitor's own device-local time, not a fixed timezone. (Contrast with
// kolkataClock.js, which is Kolkata time on purpose for the on-image clock
// readout — the hero *illustration* is meant to echo what it looks like
// outside the visitor's own window right now, not Kolkata's.)
//
// Day:   06:00–17:59
// Night: 18:00–05:59
export function isDaytime(date = new Date()) {
  const hour = date.getHours();
  return hour >= 6 && hour < 18;
}

// Milliseconds from `date` until the next day/night boundary (06:00 or
// 18:00, whichever comes first) — lets the caller schedule exactly one
// timer per real boundary crossing instead of polling on an interval.
export function msUntilNextBoundary(date = new Date()) {
  const hour = date.getHours();
  const next = new Date(date);
  if (hour < 6) {
    next.setHours(6, 0, 0, 0);
  } else if (hour < 18) {
    next.setHours(18, 0, 0, 0);
  } else {
    next.setDate(next.getDate() + 1);
    next.setHours(6, 0, 0, 0);
  }
  return Math.max(0, next.getTime() - date.getTime());
}
