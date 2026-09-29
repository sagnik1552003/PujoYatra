// Was copy-pasted identically in both PujoMap.jsx and RoutePlanner.jsx —
// consolidated here so there's one definition of "mobile" for the app's
// 640px breakpoint (matches the CSS breakpoint both pages' stylesheets use).
export function isMobileViewport() {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches;
}
