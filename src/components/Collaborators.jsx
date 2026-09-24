import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import '../styles.collaborators.css';

// Plain data array — edit here to add/remove/update a collaborator,
// nothing else in this file needs to change. `accent` picks which of the
// app's existing badge accents (see styles.collaborators.css) the card
// uses, so a third collaborator would just need a third token, not a new
// hardcoded color. Any of github/linkedin/instagram can be omitted (falsy)
// on an entry and its button just won't render for that person.
const COLLABORATORS = [
  {
    name: 'Sagnik Ghosh',
    role: 'Developer / Creator',
    initials: 'SG',
    accent: 'gold',
    github: 'https://github.com/sagnik1552003',
    linkedin: 'https://www.linkedin.com/in/sagnik0012',
    instagram: 'https://www.instagram.com/deep_sagnik_ghosh/',
  },
  {
    name: 'Souyas Mitra Mustafi',
    role: 'Developer / Creator',
    initials: 'SM',
    accent: 'vermilion',
    github: 'https://github.com/NotSouyas7x',
    linkedin: 'https://www.linkedin.com/in/souyas-mitra-mustafi/',
    instagram: 'https://www.instagram.com/souyas7x/',
  },
];

function GitHubIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true">
      <path d="M12 .5C5.73.5.5 5.74.5 12.02c0 5.03 3.29 9.3 7.86 10.8.57.1.78-.25.78-.55v-2.13c-3.2.7-3.88-1.36-3.88-1.36-.52-1.34-1.28-1.7-1.28-1.7-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.78 2.71 1.26 3.37.97.1-.75.4-1.26.73-1.55-2.56-.29-5.25-1.28-5.25-5.7 0-1.26.45-2.29 1.18-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a10.98 10.98 0 0 1 5.79 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.24 2.76.12 3.05.74.81 1.18 1.84 1.18 3.1 0 4.43-2.69 5.4-5.26 5.69.42.36.78 1.06.78 2.15v3.19c0 .3.2.66.79.55 4.57-1.5 7.86-5.77 7.86-10.8C23.5 5.74 18.27.5 12 .5Z" />
    </svg>
  );
}

function LinkedInIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="4" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="7.4" cy="7.4" r="1.35" fill="currentColor" />
      <path d="M7.4 10.6v7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path
        d="M11.3 17.6v-4.1c0-1.6.95-2.6 2.35-2.6s2.15.9 2.15 2.6v4.1"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M11.3 10.6v7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="5.5" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="4.3" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="17.3" cy="6.7" r="1.1" fill="currentColor" />
    </svg>
  );
}

// A small "made with ♥ by two people" credit that opens a centered "who
// built this" modal — two typographic collaborator cards (no photos, see
// the card comment below for why), each linking out to GitHub/LinkedIn.
// Self-contained: owns its own open state, wires Escape/outside-click/
// body-scroll-lock/focus-restore itself, so dropping <Collaborators />
// anywhere needs nothing from its parent.
//
// `trigger` lets a caller supply its own trigger element (e.g. the hero's
// icon-only nav button, reusing its existing .hero-nav-btn/.hero-nav-icon-
// btn/.hero-nav-tooltip chrome rather than this component inventing its
// own) — it receives `{ onClick, triggerRef }` and must attach both to
// whatever it renders. Omit it for the plain default text trigger below.
export default function Collaborators({ trigger }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef(null);
  const closeRef = useRef(null);
  const headingId = useId();

  // Escape closes, body scroll locks while open, and focus returns to the
  // trigger on close — same discipline as the app's other modals
  // (PujoMap.jsx's suggest-a-pandal modal, RoutePlanner's save-route
  // modal), just with an explicit scroll-lock here since this sits on the
  // landing page's normal scrolling document rather than the map pages'
  // fixed 100vh layout (which never scrolls in the first place).
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      triggerRef.current?.focus();
    };
  }, [open]);

  const openModal = () => setOpen(true);

  return (
    <>
      {trigger ? (
        trigger({ onClick: openModal, triggerRef })
      ) : (
        <button type="button" ref={triggerRef} className="collab-trigger" onClick={openModal}>
          <span>Made with</span>
          <svg className="collab-heart" viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true">
            <path d="M12 20.5s-7.5-4.6-10-9.3C.4 8 2 4.7 5.3 4.1c2-.36 3.9.5 5 2.1 1.1-1.6 3-2.46 5-2.1C18.6 4.7 20.2 8 18.5 11.2 16 15.9 8.5 20.5 8.5 20.5Z" />
          </svg>
          <span>by two people</span>
          <svg className="collab-trigger-arrow" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}

      {/* Portaled straight to <body> — the trigger can end up anywhere
          (a footer, or here, three levels deep inside the hero's own
          grid layout), and .hero-topbar/.hero-content both create their
          own stacking context (position:relative + z-index), which would
          otherwise trap this modal's z-index inside .hero-topbar's and
          let a later same-z-index sibling (.hero-content) paint over it
          regardless of how high a z-index it's given. Rendering into
          <body> sidesteps that entirely, for wherever this trigger is
          used next too. */}
      {createPortal(
        <>
          {/* Always mounted, class-toggled — same "scrim fades on its
              own, modal box just pops in/out" split PujoMap.jsx's
              .modal-scrim already uses, so closing reads as a smooth
              fade rather than a hard cut even though the modal itself
              has no exit animation. */}
          <div className={`collab-scrim${open ? ' open' : ''}`} onClick={() => setOpen(false)} aria-hidden="true"></div>

          {open && (
            <div
              className="collab-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby={headingId}
              onClick={(e) => e.stopPropagation()}
            >
              <button type="button" ref={closeRef} className="collab-close" onClick={() => setOpen(false)} aria-label="Close">
                ×
              </button>
              <div className="collab-head">
                <h2 id={headingId}>Made with ❤️ for Pujo</h2>
                <p>Meet the people behind Pujo Yatra.</p>
              </div>
              <div className="collab-cards">
                {COLLABORATORS.map((c) => (
                  <div key={c.name} className={`collab-card collab-card-${c.accent}`}>
                    {/* No photos/avatars by design — a circular initials
                        mark instead, the same silhouette every pandal
                        marker on the map already uses, just a monogram in
                        place of a badge image. */}
                    <span className="collab-initials" aria-hidden="true">
                      {c.initials}
                    </span>
                    <span className="collab-name">{c.name}</span>
                    <span className="collab-role">{c.role}</span>
                    <span className="collab-socials">
                      {c.github && (
                        <a
                          href={c.github}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${c.name} on GitHub (opens in a new tab)`}
                        >
                          <GitHubIcon />
                          GitHub
                        </a>
                      )}
                      {c.linkedin && (
                        <a
                          href={c.linkedin}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${c.name} on LinkedIn (opens in a new tab)`}
                        >
                          <LinkedInIcon />
                          LinkedIn
                        </a>
                      )}
                      {c.instagram && (
                        <a
                          href={c.instagram}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${c.name} on Instagram (opens in a new tab)`}
                        >
                          <InstagramIcon />
                          Instagram
                        </a>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>,
        document.body
      )}
    </>
  );
}
