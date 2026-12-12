import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { Projecten } from './paginas/Projecten';
import { ProjectPagina } from './paginas/ProjectPagina';
import { Klanten } from './paginas/Klanten';
import { Profielen } from './paginas/Profielen';
import { KlantIntake } from './paginas/KlantIntake';
import { Over } from './paginas/Over';
import { Tarieven } from './paginas/Tarieven';
import { Facturen } from './paginas/Facturen';

export function App() {
  const loc = useLocation();
  if (loc.pathname.startsWith('/intake/')) {
    return (
      <Routes>
        <Route path="/intake/:token" element={<KlantIntake />} />
      </Routes>
    );
  }
  return (
    <div className="app">
      <header className="kopbalk">
        <div className="logo">Verkeersplannen</div>
        <nav>
          <NavLink to="/" end>Projecten</NavLink>
          <NavLink to="/klanten">Klanten</NavLink>
          <NavLink to="/facturen">Facturen</NavLink>
          <NavLink to="/tarieven">Tarieven</NavLink>
          <NavLink to="/profielen">Gemeenteprofielen</NavLink>
          <NavLink to="/over">Over en aannames</NavLink>
        </nav>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Projecten />} />
          <Route path="/project/:id/*" element={<ProjectPagina />} />
          <Route path="/klanten" element={<Klanten />} />
          <Route path="/facturen" element={<Facturen />} />
          <Route path="/tarieven" element={<Tarieven />} />
          <Route path="/profielen" element={<Profielen />} />
          <Route path="/over" element={<Over />} />
        </Routes>
      </main>
    </div>
  );
}
