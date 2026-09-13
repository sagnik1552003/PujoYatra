import { HashRouter, Routes, Route } from 'react-router-dom';
import Landing from './components/Landing.jsx';
import PujoMap from './components/PujoMap.jsx';
import RoutePlanner from './components/RoutePlanner.jsx';
import About from './components/About.jsx';
import { RouteProvider } from './context/RouteContext.jsx';

export default function App() {
  return (
    <RouteProvider>
      <HashRouter>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/explore" element={<PujoMap />} />
          <Route path="/route" element={<RoutePlanner />} />
          <Route path="/about" element={<About />} />
        </Routes>
      </HashRouter>
    </RouteProvider>
  );
}
