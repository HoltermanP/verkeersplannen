import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { Projecten } from './paginas/Projecten';
import { ProjectPagina } from './paginas/ProjectPagina';
import { Klanten } from './paginas/Klanten';
import { Profielen } from './paginas/Profielen';
import { KlantIntake } from './paginas/KlantIntake';
import { Over } from './paginas/Over';
import { Tarieven } from './paginas/Tarieven';
import { Facturen } from './paginas/Facturen';
import { Traces } from './paginas/Traces';
import { TracePagina } from './paginas/TracePagina';
import { BeslistabelPagina, GebruikersPagina } from './paginas/TraceBeheer';
import { Vangnet } from './ui';

export function App() {
  const loc = useLocation();
  if (loc.pathname.startsWith('/intake/')) {
    return (
      <Routes>
        <Route path="/intake/:token" element={<Vangnet><KlantIntake /></Vangnet>} />
      </Routes>
    );
  }
  return (
    <div className="app">
      <header className="kopbalk">
        <div className="logo">Verkeersplannen</div>
        <nav>
          <NavLink to="/" end>Projecten</NavLink>
          <NavLink to="/traces">Tracéplannen</NavLink>
          <NavLink to="/klanten">Klanten</NavLink>
          <NavLink to="/facturen">Facturen</NavLink>
          <NavLink to="/tarieven">Tarieven</NavLink>
          <NavLink to="/profielen">Gemeenteprofielen</NavLink>
          <NavLink to="/over">Over en aannames</NavLink>
        </nav>
      </header>
      <main>
        <Vangnet key={loc.pathname}>
        <Routes>
          <Route path="/" element={<Projecten />} />
          <Route path="/project/:id/*" element={<ProjectPagina />} />
          <Route path="/traces" element={<Traces />} />
          <Route path="/trace/:id/*" element={<TracePagina />} />
          <Route path="/beheer/beslistabel" element={<BeslistabelPagina />} />
          <Route path="/beheer/gebruikers" element={<GebruikersPagina />} />
          <Route path="/klanten" element={<Klanten />} />
          <Route path="/facturen" element={<Facturen />} />
          <Route path="/tarieven" element={<Tarieven />} />
          <Route path="/profielen" element={<Profielen />} />
          <Route path="/over" element={<Over />} />
        </Routes>
        </Vangnet>
      </main>
    </div>
  );
}
