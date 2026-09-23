// A small, single-purpose clock utility — always Kolkata (IST) wall-clock
// time, regardless of the visitor's own device timezone. This app is
// Kolkata-specific (see pujaDates.js for the same "always IST" convention
// around the Puja calendar), so "what time is it" on the hero should mean
// "what time is it in Kolkata right now", not wherever the browser happens
// to be — useful for someone checking the map from outside the city too.

// hourCycle:'h23' (not hour12:false) is deliberate — some engines format
// hour12:false as "24:MM" at midnight instead of "00:MM"; hourCycle:'h23'
// reliably gives 00-23.
const PARTS_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

// Returns { hour: 0-23, minute: 0-59 } for Asia/Kolkata at the given instant.
export function getKolkataParts(now = new Date()) {
  const parts = PARTS_FMT.formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour').value);
  const minute = Number(parts.find((p) => p.type === 'minute').value);
  return { hour, minute };
}

// Manual 12-hour conversion (rather than a second Intl formatter) so the
// display is fully predictable across browsers — some locales drop the
// leading zero or lowercase am/pm, which would fight the hero's all-caps
// mono styling. Returns the digits and the AM/PM suffix separately so the
// suffix can be styled smaller, like a real digital clock's face.
export function formatKolkataTime({ hour, minute }) {
  const period = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return { digits: `${String(h12).padStart(2, '0')}:${String(minute).padStart(2, '0')}`, period };
}
