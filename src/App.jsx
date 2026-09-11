import { HashRouter, Routes, Route } from 'react-router-dom';
import { Analytics } from '@vercel/analytics/react';
import Landing from './components/Landing.jsx';
import PujoMap from './components/PujoMap.jsx';
import RoutePlanner from './components/RoutePlanner.jsx';
import { RouteProvider } from './context/RouteContext.jsx';

export default function App() {
  return (
    <RouteProvider>
      <HashRouter>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/explore" element={<PujoMap />} />
          <Route path="/route" element={<RoutePlanner />} />
        </Routes>
      </HashRouter>
      {/* Renders nothing visible — injects Vercel's analytics beacon script.
          Safe as a no-op on any host other than Vercel (see its docs), so
          this doesn't need gating behind an env check. Must be enabled for
          this project in the Vercel dashboard (Project → Analytics) for
          data to actually start flowing; the package alone doesn't turn it
          on. */}
      <Analytics />
    </RouteProvider>
  );
}
