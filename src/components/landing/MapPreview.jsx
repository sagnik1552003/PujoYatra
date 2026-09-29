import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { PANDALS } from '../../lib/pandals.js';
import { MAP_STYLES, getInitialTheme } from '../../lib/theme.js';

// A real, functional preview of the actual map — the same MapLibre
// infrastructure and marker artwork the main map page uses, sampled down to
// the marquee (flagship) pandals only so the section stays light while still
// being the genuine product rather than an illustration standing in for it.
export function MapPreview() {
  const containerRef = useRef(null);
  const mapRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const theme = getInitialTheme();
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLES[theme],
      center: [88.365, 22.565],
      zoom: 10.9,
      minZoom: 9.5,
      maxZoom: 15,
      attributionControl: { compact: true },
      cooperativeGestures: true,
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    map.on('load', () => {
      PANDALS.filter((p) => p.m).forEach((p) => {
        const el = document.createElement('div');
        el.className = 'pandal-pin marquee';
        el.innerHTML = '<div class="pin-body"><span class="pin-photo"></span></div>';
        el.title = p.n;
        new maplibregl.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(map);
      });
    });
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  return (
    <div
      className="map-preview-canvas"
      ref={containerRef}
      role="img"
      aria-label="Preview of the Pujo Yatra pandal map showing flagship pandals across Kolkata"
    />
  );
}
