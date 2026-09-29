import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { decodeShareStops } from '../lib/shareRoute.js';
import { resolveStop } from '../context/RouteContext.jsx';

// RoutePlanner's `?share=<encoded>` link open/accept/dismiss flow. Keyed on
// the `share` value itself (a string, stable across re-renders that don't
// change it) rather than `[]` — a HashRouter navigation to a new ?share=
// link changes only the URL fragment, which doesn't remount RoutePlanner,
// so a mount-only effect would miss a link opened while the planner is
// already sitting on screen. `clearShareParam()` strips the param as soon
// as it's handled, so this never re-fires for the same link twice. If the
// workspace is already empty there's nothing to lose, so it loads straight
// in; otherwise it asks first (`pendingShare`) — the same "never silently
// clobber the working route" rule the rest of the app follows for
// load/fork/save.
//
// `stopsRef` is the page's existing live-stops ref (kept in sync elsewhere,
// for buildPandalMarkers' closure too) — reused here rather than duplicated,
// since this effect needs the *current* stop count without re-running every
// time `stops` itself changes. `flyToFitLocsWhenReady` is the page's own
// "queue a fitBounds until the map actually exists" helper — a share link
// opened as the very first thing on a fresh page load can run before the
// map-init effect has even created the map instance.
export function useSharedRouteLink({ stopsRef, importStops, flyToFitLocsWhenReady }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [pendingShare, setPendingShare] = useState(null); // decoded stops[] from a ?share= link, awaiting confirmation

  const clearShareParam = () =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('share');
        return next;
      },
      { replace: true }
    );

  const shareParam = searchParams.get('share');
  useEffect(() => {
    if (!shareParam) return;
    const decoded = decodeShareStops(shareParam);
    if (!decoded) {
      clearShareParam(); // malformed/tampered link — nothing to import, nothing to ask about
      return;
    }
    if (stopsRef.current.length === 0) {
      importStops(decoded);
      flyToFitLocsWhenReady(decoded.map((s) => resolveStop(s)).filter(Boolean));
      clearShareParam();
    } else {
      setPendingShare(decoded);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shareParam]);

  const handleAcceptSharedRoute = () => {
    if (pendingShare) {
      importStops(pendingShare);
      flyToFitLocsWhenReady(pendingShare.map((s) => resolveStop(s)).filter(Boolean));
    }
    setPendingShare(null);
    clearShareParam();
  };
  const handleDismissSharedRoute = () => {
    setPendingShare(null);
    clearShareParam();
  };

  return { pendingShare, handleAcceptSharedRoute, handleDismissSharedRoute };
}
