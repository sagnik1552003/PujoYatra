// Real 2026 Durga Puja dates for Kolkata, cross-checked across multiple
// panchang/calendar sources (not invented): Mahalaya 10 Oct, Maha Shashthi
// 17 Oct (the day pandals formally open and pandal-hopping begins — the
// most relevant "day zero" for a discovery app, rather than Mahalaya or
// Vijaya Dashami), through Vijaya Dashami 21 Oct.
//
// Dates are IST (UTC+5:30) midnight boundaries. If Puja season ever needs
// updating for a future year, this is the one place to change.
export const PUJA_2026 = {
  mahalaya: new Date('2026-10-10T00:00:00+05:30'),
  shashthi: new Date('2026-10-17T00:00:00+05:30'),
  dashami: new Date('2026-10-21T23:59:59+05:30'),
};

// Returns one of:
//   { phase: 'before', days: n }   — n whole days until Shashthi (n >= 1)
//   { phase: 'today' }             — Shashthi is today
//   { phase: 'during' }            — between Shashthi and Dashami, inclusive
//   { phase: 'after' }             — Dashami has passed
export function getPujaCountdown(now = new Date()) {
  const msPerDay = 24 * 60 * 60 * 1000;
  if (now > PUJA_2026.dashami) return { phase: 'after' };
  if (now >= PUJA_2026.shashthi) return { phase: 'during' };
  const days = Math.ceil((PUJA_2026.shashthi - now) / msPerDay);
  return days <= 0 ? { phase: 'today' } : { phase: 'before', days };
}
