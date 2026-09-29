// The "Saved Routes" list — Load/Fork/Delete on each saved route. Pure
// props-in, no local state.
export function SavedRoutesList({ savedRoutes, activeRouteId, onLoad, onFork, onDelete }) {
  return (
    <div className="route-saved">
      <div className="route-sidebar-head">
        <h2>
          Saved Routes
          {savedRoutes.length > 0 && <span className="route-count">{savedRoutes.length}</span>}
        </h2>
      </div>
      {savedRoutes.length === 0 ? (
        <p className="route-empty">Build a route above, then save it with a name to keep it here.</p>
      ) : (
        <div className="route-saved-list">
          {savedRoutes.map((r) => (
            <div key={r.id} className={`route-saved-item${activeRouteId === r.id ? ' active' : ''}`}>
              <button type="button" className="route-saved-info" onClick={() => onLoad(r.id)}>
                <span className="route-saved-name">{r.name}</span>
                <span className="route-saved-sub">
                  {r.stops.length} stop{r.stops.length === 1 ? '' : 's'}
                </span>
              </button>
              <button
                type="button"
                className="route-stop-edit"
                aria-label={`Fork ${r.name} into a new route`}
                title="Fork: start a new route from a copy of this one"
                onClick={() => onFork(r.id)}
              >
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <rect x="9" y="9" width="12" height="12" rx="2" />
                  <path d="M6 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V6" />
                </svg>
              </button>
              <button
                type="button"
                className="route-stop-remove"
                aria-label={`Delete ${r.name}`}
                onClick={() => onDelete(r.id, r.name)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
