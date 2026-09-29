// Presentational half of PujoMap's "suggest a missing pandal" flow — all
// state/effects/handlers live in hooks/useSuggestPandal.js; this just
// renders the placing-banner, the form/success modal, and the toast that
// flow uses. `areas` seeds the area-name datalist for autocomplete.
export function SuggestPandalModal({
  suggestMode,
  setSuggestMode,
  suggestLatLng,
  suggestName,
  setSuggestName,
  suggestArea,
  setSuggestArea,
  suggestAddress,
  setSuggestAddress,
  suggestMarquee,
  setSuggestMarquee,
  suggestBonedi,
  setSuggestBonedi,
  suggestNotes,
  setSuggestNotes,
  suggestNameInputRef,
  toast,
  cancelSuggest,
  handleSuggestSubmit,
  buildSuggestSummary,
  handleCopySummary,
  areas,
}) {
  return (
    <>
      {suggestMode === 'placing' && (
        <div className="suggest-banner" role="status">
          <span>Tap the map to mark the pandal’s spot</span>
          <button type="button" onClick={cancelSuggest}>
            Cancel
          </button>
        </div>
      )}

      <div
        className={`modal-scrim${suggestMode === 'form' || suggestMode === 'success' ? ' open' : ''}`}
        onClick={cancelSuggest}
        aria-hidden="true"
      ></div>

      {(suggestMode === 'form' || suggestMode === 'success') && (
        <div className="suggest-modal" role="dialog" aria-modal="true" aria-labelledby="suggestModalTitle" onClick={(e) => e.stopPropagation()}>
          {suggestMode === 'form' ? (
            <>
              <div className="modal-head">
                <h2 id="suggestModalTitle">Suggest a pandal</h2>
                <button type="button" className="modal-close" onClick={cancelSuggest} aria-label="Close">
                  ×
                </button>
              </div>
              <p className="modal-sub">Drop a pin, tell us a little about it, and we’ll take it from there.</p>

              <div className="suggest-location">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M12 21s7-6.5 7-11.5A7 7 0 0 0 5 9.5C5 14.5 12 21 12 21z" />
                  <circle cx="12" cy="9.5" r="2.3" />
                </svg>
                <span>
                  {suggestLatLng ? `${suggestLatLng.lat.toFixed(5)}, ${suggestLatLng.lng.toFixed(5)}` : 'No location yet'}
                </span>
                <button type="button" onClick={() => setSuggestMode('placing')}>
                  {suggestLatLng ? 'Change location' : 'Place on map'}
                </button>
              </div>

              <form onSubmit={handleSuggestSubmit}>
                <label className="field">
                  <span>Pandal name*</span>
                  <input
                    ref={suggestNameInputRef}
                    type="text"
                    value={suggestName}
                    onChange={(e) => setSuggestName(e.target.value)}
                    placeholder="e.g. Chetla Agrani Sangha"
                    required
                  />
                </label>
                <label className="field">
                  <span>Area / para</span>
                  <input
                    type="text"
                    list="suggestAreaList"
                    value={suggestArea}
                    onChange={(e) => setSuggestArea(e.target.value)}
                    placeholder="e.g. South Kolkata"
                  />
                  <datalist id="suggestAreaList">
                    {areas.map((a) => (
                      <option key={a} value={a} />
                    ))}
                  </datalist>
                </label>
                <label className="field">
                  <span>Address / landmark</span>
                  <input
                    type="text"
                    value={suggestAddress}
                    onChange={(e) => setSuggestAddress(e.target.value)}
                    placeholder="Nearest crossing or landmark"
                  />
                </label>

                <div className="suggest-flags">
                  <label>
                    <input type="checkbox" checked={suggestMarquee} onChange={(e) => setSuggestMarquee(e.target.checked)} />
                    Marquee / big-ticket
                  </label>
                  <label>
                    <input type="checkbox" checked={suggestBonedi} onChange={(e) => setSuggestBonedi(e.target.checked)} />
                    Bonedi (family) puja
                  </label>
                </div>

                <label className="field">
                  <span>Anything else? (optional)</span>
                  <textarea
                    value={suggestNotes}
                    onChange={(e) => setSuggestNotes(e.target.value)}
                    rows={2}
                    placeholder="Theme, timings, whatever's useful"
                  ></textarea>
                </label>

                <div className="modal-actions">
                  <button type="button" className="btn-secondary" onClick={cancelSuggest}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary" disabled={!suggestName.trim() || !suggestLatLng}>
                    Continue
                  </button>
                </div>
              </form>
            </>
          ) : (
            <>
              <div className="modal-head">
                <h2 id="suggestModalTitle">Ready to send</h2>
                <button type="button" className="modal-close" onClick={cancelSuggest} aria-label="Close">
                  ×
                </button>
              </div>
              <p className="modal-sub">
                Pujo Yatra doesn’t have a submission box yet — copy this and send it our way (email, social, however you’d
                reach us) and we’ll get {suggestName.trim()} added.
              </p>
              <pre className="suggest-summary">{buildSuggestSummary()}</pre>
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={handleCopySummary}>
                  Copy details
                </button>
                <button type="button" className="btn-primary" onClick={cancelSuggest}>
                  Done
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <div className={`toast${toast ? ' show' : ''}`} role="status" aria-live="polite">
        {toast}
      </div>
    </>
  );
}
