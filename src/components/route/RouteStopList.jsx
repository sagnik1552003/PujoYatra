import { useState } from 'react';

// The draggable numbered stop list. `dragIndex` is purely this widget's own
// UI state (nothing outside it reads it), so it's owned here rather than in
// the parent.
export function RouteStopList({ resolvedStops, reorderStops, removeStop, flyToStop, openCustomPopover }) {
  const [dragIndex, setDragIndex] = useState(null);
  const moveStop = (i, dir) => reorderStops(i, i + dir);

  return (
    <div className="route-stop-list">
      {resolvedStops.length === 0 && (
        <p className="route-empty">No stops yet. Click a pandal, search below, or drop a custom pin on the map.</p>
      )}
      {resolvedStops.map(({ stop, loc }, i) => (
        <div
          key={stop.id}
          className={`route-stop${dragIndex === i ? ' dragging' : ''}`}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = 'move';
            setDragIndex(i);
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (dragIndex !== null && dragIndex !== i) reorderStops(dragIndex, i);
            setDragIndex(null);
          }}
          onDragEnd={() => setDragIndex(null)}
        >
          <span className="route-stop-handle" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor">
              <circle cx="8" cy="6" r="1.5" /><circle cx="16" cy="6" r="1.5" />
              <circle cx="8" cy="12" r="1.5" /><circle cx="16" cy="12" r="1.5" />
              <circle cx="8" cy="18" r="1.5" /><circle cx="16" cy="18" r="1.5" />
            </svg>
          </span>
          <span className="route-stop-num">{String(i + 1).padStart(2, '0')}</span>
          <button type="button" className="route-stop-info" onClick={() => flyToStop(loc)}>
            <span className="route-stop-name">{loc.name}</span>
            <span className="route-stop-sub">{loc.subtitle}</span>
          </button>
          <span className="route-stop-move">
            <button type="button" disabled={i === 0} aria-label="Move up" onClick={() => moveStop(i, -1)}>
              ▲
            </button>
            <button type="button" disabled={i === resolvedStops.length - 1} aria-label="Move down" onClick={() => moveStop(i, 1)}>
              ▼
            </button>
          </span>
          {stop.type === 'custom' && (
            <button
              type="button"
              className="route-stop-edit"
              aria-label="Edit stop"
              onClick={() => openCustomPopover({ lat: stop.lat, lng: stop.lng }, stop)}
            >
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M12 20h9" strokeLinecap="round" />
                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" strokeLinejoin="round" />
              </svg>
            </button>
          )}
          <button type="button" className="route-stop-remove" aria-label={`Remove ${loc.name}`} onClick={() => removeStop(stop.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
