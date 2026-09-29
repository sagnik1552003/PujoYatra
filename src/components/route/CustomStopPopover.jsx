// The on-map "name / note" popover for placing or editing a custom stop.
// Presentational only — `popover` state and the logic that opens/positions/
// saves it (openCustomPopover/closePopover/savePopover in
// pages/RoutePlanner.jsx) stay in the page: they're wound through
// `map.project()`/`map.on('move', ...)` for live screen-position tracking
// and through renderRoute()'s own marker rebuilding, too tightly coupled to
// safely extract without real behavior risk. Must be rendered inside
// .route-map-wrap in the page (not moved elsewhere) — `popover.screen.x/y`
// are pixel coordinates relative to that container, from map.project().
export function CustomStopPopover({ popover, setPopover, nameInputRef, onSubmit, onClose }) {
  if (!popover) return null;

  return (
    <form className="route-popover" style={{ left: popover.screen.x, top: popover.screen.y }} onSubmit={onSubmit}>
      <div className="route-popover-head">
        <span>{popover.editId ? 'Edit stop' : 'New custom stop'}</span>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Cancel">
          ×
        </button>
      </div>
      <label className="field">
        <span>Name*</span>
        <input
          ref={nameInputRef}
          type="text"
          value={popover.name}
          onChange={(e) => setPopover({ ...popover, name: e.target.value })}
          placeholder="e.g. Breakfast stop"
          required
        />
      </label>
      <label className="field">
        <span>Note (optional)</span>
        <input
          type="text"
          value={popover.note}
          onChange={(e) => setPopover({ ...popover, note: e.target.value })}
          placeholder="e.g. Try the kochuri"
        />
      </label>
      <div className="modal-actions">
        <button type="button" className="btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="btn-primary" disabled={!popover.name.trim()}>
          Save
        </button>
      </div>
    </form>
  );
}
