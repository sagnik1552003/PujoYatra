import { useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';

// RoutePlanner's "start from my current location" toggle — geolocation
// state plus the live-location marker it manages on the map. `showToast`
// (RoutePlanner's page-level toast) is passed in rather than owned here,
// since it's shared with several other things on that page.
export function useMyLocation(mapRef, showToast) {
  const [startFromLocation, setStartFromLocation] = useState(false);
  const [myLocation, setMyLocation] = useState(null); // { lat, lng } once granted
  const [locating, setLocating] = useState(false);
  const myLocationMarkerRef = useRef(null);

  const toggle = () => {
    if (startFromLocation) {
      setStartFromLocation(false);
      setMyLocation(null);
      if (myLocationMarkerRef.current) {
        myLocationMarkerRef.current.remove();
        myLocationMarkerRef.current = null;
      }
      return;
    }
    if (!navigator.geolocation) {
      showToast('Geolocation is not supported by this browser.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setLocating(false);
        setMyLocation(loc);
        setStartFromLocation(true);

        const map = mapRef.current;
        if (map) {
          if (myLocationMarkerRef.current) myLocationMarkerRef.current.remove();
          const el = document.createElement('div');
          el.className = 'user-location';
          el.innerHTML = '<div class="pulse"></div><div class="dot"></div>';
          myLocationMarkerRef.current = new maplibregl.Marker({ element: el }).setLngLat([loc.lng, loc.lat]).addTo(map);
        }
      },
      () => {
        setLocating(false);
        showToast('Could not get your location — check browser permissions.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return { startFromLocation, myLocation, locating, toggle };
}
