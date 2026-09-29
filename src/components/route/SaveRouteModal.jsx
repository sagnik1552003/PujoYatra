import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// The "Save route" trigger + name-input modal, fully self-contained (owns
// its own open/name state, seeded from `activeRoute` when opened).
// `onSave`/`onSaveAsNew` receive the trimmed name.
//
// The trigger button renders inline wherever this is composed (the sidebar
// save-row), but the scrim+modal are portaled to document.body — the
// original markup had them as top-level siblings of the whole page, not
// nested inside the sidebar; portaling preserves that instead of trapping
// them inside the sidebar's own stacking context (see Collaborators.jsx for
// the same pattern, and why it matters — a descendant of a
// position:relative + z-index ancestor can't out-rank a later sibling of
// that ancestor no matter its own z-index).
export function SaveRouteModal({ activeRoute, activeRouteId, stopsCount, onSave, onSaveAsNew }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const nameInputRef = useRef(null);

  const openModal = () => {
    setName(activeRoute ? activeRoute.name : '');
    setOpen(true);
  };

  useEffect(() => {
    if (open) setTimeout(() => nameInputRef.current?.focus(), 0);
  }, [open]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave(name.trim());
    setOpen(false);
  };

  const handleSaveAsNew = () => {
    if (!name.trim()) return;
    onSaveAsNew(name.trim());
    setOpen(false);
  };

  return (
    <>
      <div className="route-save-row">
        <button
          type="button"
          className="route-save-btn"
          onClick={openModal}
          disabled={stopsCount === 0}
          title={stopsCount === 0 ? 'Add at least one stop first' : undefined}
        >
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" strokeLinejoin="round" />
            <path d="M17 21v-8H7v8M7 3v5h8" strokeLinejoin="round" />
          </svg>
          {activeRouteId ? 'Update saved route' : 'Save route'}
        </button>
        <p className="route-save-hint">Saving keeps your stops here — start a new route with “+ New”.</p>
      </div>

      {createPortal(
        <>
          <div className={`modal-scrim${open ? ' open' : ''}`} onClick={() => setOpen(false)} aria-hidden="true"></div>
          {open && (
            <div
              className="route-name-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="saveModalTitle"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-head">
                <h2 id="saveModalTitle">{activeRouteId ? 'Update route' : 'Save route'}</h2>
                <button type="button" className="modal-close" onClick={() => setOpen(false)} aria-label="Cancel">
                  ×
                </button>
              </div>
              <form onSubmit={handleSubmit}>
                <label className="field">
                  <span>Route name*</span>
                  <input
                    ref={nameInputRef}
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Sunday evening circuit"
                    required
                  />
                </label>
                <div className="modal-actions">
                  <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
                    Cancel
                  </button>
                  {activeRouteId && (
                    <button type="button" className="btn-secondary" onClick={handleSaveAsNew} disabled={!name.trim()}>
                      Save as new
                    </button>
                  )}
                  <button type="submit" className="btn-primary" disabled={!name.trim()}>
                    {activeRouteId ? 'Update' : 'Save'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </>,
        document.body
      )}
    </>
  );
}
