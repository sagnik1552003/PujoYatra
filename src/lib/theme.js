// Shared between PujoMap (the main map page) and RoutePlanner (the route
// page) — both run their own MapLibre instance and need to agree on which
// tile style and which saved preference to boot with.

export const MAP_STYLES = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};

export function getInitialTheme() {
  try {
    const saved = localStorage.getItem('pujo-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* localStorage unavailable (private mode etc.) — fall through */
  }
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}
