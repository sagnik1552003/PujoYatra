import { useEffect, useState } from 'react';
import { HashRouter, Routes, Route } from 'react-router-dom';
import { Analytics } from '@vercel/analytics/react';
import Landing from './pages/Landing.jsx';
import PujoMap from './pages/PujoMap.jsx';
import RoutePlanner from './pages/RoutePlanner.jsx';
import { RouteProvider } from './context/RouteContext.jsx';
import { ChatProvider } from './context/ChatContext.jsx';
import ChatPanel from './components/chat/ChatPanel.jsx';
import { loadPandals } from './lib/pandals.js';
import { getInitialTheme } from './lib/theme.js';

// Every page in this app (Landing's showcase/stats, PujoMap's markers,
// RoutePlanner's search/pins, RouteContext's resolveStop) reads the PANDALS
// array assuming it's already there — none of them are written to handle it
// arriving later. Rather than teach every one of those call sites to wait,
// the whole app waits here, once, before any of them mount: PANDALS is
// guaranteed fully loaded (see lib/pandals.js) by the time <Routes> renders
// for the first time, same as when it was a synchronous JSON import.
export default function App() {
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'error'

  useEffect(() => {
    // Matches what PujoMap/RoutePlanner each do on mount — applied here too
    // so the loading screen itself (which loads before either of them ever
    // gets a chance to) isn't stuck in the light theme for a user who has
    // dark saved.
    document.documentElement.setAttribute('data-theme', getInitialTheme());
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadPandals()
      .then(() => {
        if (!cancelled) setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const retry = () => {
    setStatus('loading');
    loadPandals()
      .then(() => setStatus('ready'))
      .catch(() => setStatus('error'));
  };

  return (
    <>
      {status === 'ready' && (
        <RouteProvider>
          <HashRouter>
            {/* ChatProvider wraps <Routes> so the assistant conversation
                survives moving between /explore and /route; ChatPanel is a
                sibling of the pages and shows itself only on those two. */}
            <ChatProvider>
              <Routes>
                <Route path="/" element={<Landing />} />
                <Route path="/explore" element={<PujoMap />} />
                <Route path="/route" element={<RoutePlanner />} />
              </Routes>
              <ChatPanel />
            </ChatProvider>
          </HashRouter>
        </RouteProvider>
      )}
      {status === 'loading' && (
        <div className="app-boot-screen" role="status" aria-live="polite">
          <span className="app-boot-mark">প</span>
          <p>Loading Pujo Yatra…</p>
        </div>
      )}
      {status === 'error' && (
        <div className="app-boot-screen" role="alert">
          <span className="app-boot-mark">প</span>
          <p>Couldn't load the pandal data. Check your connection and try again.</p>
          <button type="button" className="app-boot-retry" onClick={retry}>
            Retry
          </button>
        </div>
      )}
      {/* Renders nothing visible — injects Vercel's analytics beacon script.
          Kept outside the loading gate above so a page view is still
          recorded even if the pandal-data fetch is slow or fails. Safe as a
          no-op on any host other than Vercel (see its docs), so this
          doesn't need gating behind an env check either. Must be enabled
          for this project in the Vercel dashboard (Project → Analytics) for
          data to actually start flowing; the package alone doesn't turn it
          on. */}
      <Analytics />
    </>
  );
}
