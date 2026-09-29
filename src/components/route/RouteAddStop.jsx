import { useMemo, useRef, useState } from 'react';
import { PANDALS } from '../../lib/pandals.js';
import { geocodeAddress } from '../../lib/geocode.js';

// Three ways to add a stop, grouped together since they're all the same
// job ("add a stop"), not three separate concerns: search-a-pandal results,
// "Place custom stop" (toggles the parent's map-click placement mode), and
// address search + results.
//
// `onTogglePlacement` toggles the parent's placement mode — that state also
// drives the parent's own map-click effect and the "click anywhere" banner,
// so it can't be owned here (this component never needs to read its value,
// only flip it). Everything else (the two search boxes, their results,
// address geocoding) is local to this component.
//
// `onAddPandal(idx)` and `onPickAddress(result)` stay thin callbacks into
// the parent: adding a pandal needs `addPandalStop`/`flyToStop`/mobile-sheet
// closing, and picking an address result needs the map (`flyTo`) and
// `openCustomPopover` — both live with the map orchestration in
// pages/RoutePlanner.jsx.
export function RouteAddStop({ isPandalInRoute, onAddPandal, onTogglePlacement, onPickAddress }) {
  const [addStopQuery, setAddStopQuery] = useState('');
  const [addressQuery, setAddressQuery] = useState('');
  const [addressResults, setAddressResults] = useState(null); // null = no search run yet; [] = ran, no matches
  const [addressSearching, setAddressSearching] = useState(false);

  // Guards a search issued while a slower/earlier one is still in flight
  // from overwriting a newer result, same race-guard spirit as
  // routeRequestIdRef for renderRoute()'s OSRM calls.
  const addressRequestIdRef = useRef(0);

  const searchResults = useMemo(() => {
    const q = addStopQuery.trim().toLowerCase();
    if (!q) return [];
    return PANDALS.map((p, idx) => ({ p, idx }))
      .filter(({ p }) => p.n.toLowerCase().includes(q) || p.ar.toLowerCase().includes(q))
      .slice(0, 25);
  }, [addStopQuery]);

  const handleAddressSearch = async () => {
    const q = addressQuery.trim();
    if (!q) return;
    const requestId = ++addressRequestIdRef.current;
    setAddressSearching(true);
    const results = await geocodeAddress(q);
    if (requestId !== addressRequestIdRef.current) return; // a newer search superseded this one
    setAddressSearching(false);
    setAddressResults(results);
  };

  const handlePickAddressResult = (result) => {
    onPickAddress(result);
    setAddressResults(null);
    setAddressQuery('');
  };

  const handleCustomStopClick = () => {
    setAddStopQuery('');
    onTogglePlacement();
  };

  return (
    <div className="route-add-stop">
      <div className="search-wrap route-search-wrap">
        <svg className="search-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="11" cy="11" r="6.5" />
          <path d="M20 20l-4.3-4.3" strokeLinecap="round" />
        </svg>
        <input
          type="text"
          placeholder="+ Add stop — search a pandal…"
          value={addStopQuery}
          onChange={(e) => setAddStopQuery(e.target.value)}
        />
      </div>
      {searchResults.length > 0 && (
        <div className="route-search-results">
          {searchResults.map(({ p, idx }) => (
            <button
              type="button"
              key={idx}
              className={`route-search-item${isPandalInRoute(idx) ? ' added' : ''}`}
              onClick={() => onAddPandal(idx)}
            >
              <span>
                <span className="route-search-item-name">{p.n}</span>
                <span className="route-search-item-sub">{p.ar}</span>
              </span>
              {isPandalInRoute(idx) && <span className="route-search-item-check">✓</span>}
            </button>
          ))}
        </div>
      )}

      <button type="button" className="route-custom-btn" onClick={handleCustomStopClick}>
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
          <path d="M12 21s7-6.5 7-11.5A7 7 0 0 0 5 9.5C5 14.5 12 21 12 21z" />
          <circle cx="12" cy="9.5" r="2.3" />
        </svg>
        Place custom stop
      </button>

      <div className="route-address-divider">
        <span>or</span>
      </div>

      <form
        className="route-address-row"
        onSubmit={(e) => {
          e.preventDefault();
          handleAddressSearch();
        }}
      >
        <input
          type="text"
          placeholder="Enter an address…"
          value={addressQuery}
          onChange={(e) => {
            setAddressQuery(e.target.value);
            setAddressResults(null);
          }}
        />
        <button type="submit" disabled={!addressQuery.trim() || addressSearching}>
          {addressSearching ? 'Finding…' : 'Find'}
        </button>
      </form>
      {addressResults && (
        <div className="route-search-results">
          {addressResults.length === 0 ? (
            <p className="route-empty">No matches — try a more specific address.</p>
          ) : (
            addressResults.map((r, i) => (
              <button
                type="button"
                key={i}
                className="route-search-item"
                title={r.label}
                onClick={() => handlePickAddressResult(r)}
              >
                <span className="route-search-item-name">{r.shortLabel}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
