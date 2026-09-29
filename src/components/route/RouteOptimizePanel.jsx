import { useState } from 'react';

// The "Optimize route" button + fix-start/fix-end options panel. Owns its
// own open/fixStart/fixEnd state (pure UI concerns for this widget) — the
// parent only owns `optimizing` (a loading flag) and the actual
// `onOptimize(fixStart, fixEnd)` logic, since that needs `reorderAllStops`
// and triggers the map's own re-render.
//
// `onOptimize` must return a boolean (or resolve to one): true closes the
// panel, false leaves it open. This preserves the original behavior — the
// panel stays open if optimizing failed (so the visitor can just retry
// without reopening it), and only closes once a reorder actually happened
// (including the "already shortest" no-op case, which still counts as a
// completed optimize).
export function RouteOptimizePanel({ resolvedStops, optimizing, onOptimize }) {
  const [panelOpen, setPanelOpen] = useState(false);
  const [fixStart, setFixStart] = useState(false);
  const [fixEnd, setFixEnd] = useState(false);

  if (resolvedStops.length === 0) return null;

  const handleOptimizeClick = async () => {
    const succeeded = await onOptimize(fixStart, fixEnd);
    if (succeeded) setPanelOpen(false);
  };

  return (
    <div className="route-optimize">
      <button
        type="button"
        className="route-optimize-btn"
        onClick={() => setPanelOpen((v) => !v)}
        disabled={resolvedStops.length < 3}
        title={resolvedStops.length < 3 ? 'Add at least 3 stops to optimize the order' : undefined}
      >
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M3 17l5-10 4 7 3-5 6 8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Optimize route
      </button>

      {panelOpen && resolvedStops.length >= 3 && (
        <div className="route-optimize-panel">
          <div
            className="toggle-row"
            role="switch"
            aria-checked={fixStart}
            aria-label={`Keep ${resolvedStops[0].loc.name} as the starting stop`}
            tabIndex={0}
            onClick={() => setFixStart((v) => !v)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setFixStart((v) => !v))}
          >
            <span>Fix start: {resolvedStops[0].loc.name}</span>
            <div className={`switch${fixStart ? ' on' : ''}`} aria-hidden="true"></div>
          </div>
          <div
            className="toggle-row"
            role="switch"
            aria-checked={fixEnd}
            aria-label={`Keep ${resolvedStops[resolvedStops.length - 1].loc.name} as the ending stop`}
            tabIndex={0}
            onClick={() => setFixEnd((v) => !v)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setFixEnd((v) => !v))}
          >
            <span>Fix end: {resolvedStops[resolvedStops.length - 1].loc.name}</span>
            <div className={`switch${fixEnd ? ' on' : ''}`} aria-hidden="true"></div>
          </div>
          <p className="route-save-hint">
            {fixStart && fixEnd
              ? 'Keeps both ends in place, reorders the stops between them.'
              : fixStart
              ? 'Keeps the start in place, finds the best order for the rest.'
              : fixEnd
              ? 'Keeps the end in place, finds the best order for the rest.'
              : 'Finds the shortest order overall — any stop can end up first or last.'}
          </p>
          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={() => setPanelOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={handleOptimizeClick} disabled={optimizing}>
              {optimizing ? 'Optimizing…' : 'Optimize'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
