import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';

// All state/effects/handlers for PujoMap's "suggest a missing pandal" flow —
// 'idle' -> 'placing' (waiting for a map tap) -> 'form' (pin dropped,
// details form open) -> 'success' (summary ready to copy/share). Only needs
// `mapRef` (to drop/move the draft marker and listen for the placement tap)
// from the page; everything else is self-contained. Returns everything
// components/map/SuggestPandalModal.jsx needs to render the banner/modal,
// plus `startSuggesting`/`suggestMode` for the "Suggest a pandal" button
// that lives in PujoMap's own filter panel.
export function useSuggestPandal(mapRef) {
  const [suggestMode, setSuggestMode] = useState('idle');
  const [suggestLatLng, setSuggestLatLng] = useState(null);
  const [suggestName, setSuggestName] = useState('');
  const [suggestArea, setSuggestArea] = useState('');
  const [suggestAddress, setSuggestAddress] = useState('');
  const [suggestMarquee, setSuggestMarquee] = useState(false);
  const [suggestBonedi, setSuggestBonedi] = useState(false);
  const [suggestNotes, setSuggestNotes] = useState('');
  const [toast, setToast] = useState('');

  const suggestMarkerRef = useRef(null);
  const suggestNameInputRef = useRef(null);
  const toastTimerRef = useRef(null);

  const showToast = (msg) => {
    setToast(msg);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 3200);
  };

  // ---------- drop/move the draft marker ----------
  const placeSuggestMarker = (lngLat) => {
    const map = mapRef.current;
    if (!map) return;
    if (suggestMarkerRef.current) {
      suggestMarkerRef.current.setLngLat(lngLat);
      return;
    }
    const el = document.createElement('div');
    el.className = 'suggest-marker';
    el.innerHTML = '<span class="ring"></span><span class="dot"></span>';
    const marker = new maplibregl.Marker({ element: el, draggable: true, anchor: 'center' })
      .setLngLat(lngLat)
      .addTo(map);
    marker.on('dragend', () => {
      const ll = marker.getLngLat();
      setSuggestLatLng({ lat: ll.lat, lng: ll.lng });
    });
    suggestMarkerRef.current = marker;
  };

  // While 'placing', the next map tap drops the draft marker and opens the form.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || suggestMode !== 'placing') return;
    map.getCanvas().style.cursor = 'crosshair';
    const onClick = (e) => {
      // don't hijack a tap on an existing pandal pin
      if (e.originalEvent && e.originalEvent.target.closest('.pandal-pin')) return;
      placeSuggestMarker(e.lngLat);
      setSuggestLatLng({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      setSuggestMode('form');
    };
    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
      map.getCanvas().style.cursor = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestMode]);

  // Escape cancels placing/the form entirely, from anywhere.
  useEffect(() => {
    if (suggestMode === 'idle') return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') cancelSuggest();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestMode]);

  // Focus the name field the moment the form appears.
  useEffect(() => {
    if (suggestMode === 'form') suggestNameInputRef.current?.focus();
  }, [suggestMode]);

  const startSuggesting = () => {
    setSuggestMode('placing');
  };

  const cancelSuggest = () => {
    if (suggestMarkerRef.current) {
      suggestMarkerRef.current.remove();
      suggestMarkerRef.current = null;
    }
    setSuggestMode('idle');
    setSuggestLatLng(null);
    setSuggestName('');
    setSuggestArea('');
    setSuggestAddress('');
    setSuggestMarquee(false);
    setSuggestBonedi(false);
    setSuggestNotes('');
  };

  const handleSuggestSubmit = (e) => {
    e.preventDefault();
    if (!suggestName.trim() || !suggestLatLng) return;
    setSuggestMode('success');
  };

  const buildSuggestSummary = () => {
    const type = [suggestMarquee && 'Marquee', suggestBonedi && 'Bonedi'].filter(Boolean).join(', ') || 'Sarbojanin';
    const lat = suggestLatLng.lat.toFixed(5);
    const lng = suggestLatLng.lng.toFixed(5);
    return [
      `Pandal name: ${suggestName.trim()}`,
      `Area: ${suggestArea.trim() || '—'}`,
      `Address / landmark: ${suggestAddress.trim() || '—'}`,
      `Type: ${type}`,
      `Location: ${lat}, ${lng}`,
      `Map link: https://www.google.com/maps?q=${lat},${lng}`,
      suggestNotes.trim() ? `Notes: ${suggestNotes.trim()}` : null,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleCopySummary = async () => {
    const text = buildSuggestSummary();
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied! Paste it wherever you’d like to send it to us.');
    } catch {
      showToast('Could not copy automatically — select the text below and copy it by hand.');
    }
  };

  return {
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
    startSuggesting,
    cancelSuggest,
    handleSuggestSubmit,
    buildSuggestSummary,
    handleCopySummary,
  };
}
