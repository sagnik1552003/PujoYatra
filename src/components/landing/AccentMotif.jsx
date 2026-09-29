// A small decorative Pujo motif — the equivalent of the reference's floating
// product accent. Simple line art (an alpona-style diya/lamp), not a large
// illustration, so it reads as a graphic accent breaking up the typography
// rather than a second hero image.
export function AccentMotif() {
  return (
    <svg className="hero-accent-motif" viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <path
        d="M14 62c8 14 22 21 34 21s26-7 34-21c-10 5-22 8-34 8s-24-3-34-8Z"
        stroke="var(--gold)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M48 10v30" stroke="var(--gold)" strokeWidth="2" strokeLinecap="round" />
      <path
        d="M48 40c-9 0-16 5-16 5s7 5 16 5 16-5 16-5-7-5-16-5Z"
        stroke="var(--gold)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="48" cy="8" r="3.5" fill="var(--gold)" />
    </svg>
  );
}
