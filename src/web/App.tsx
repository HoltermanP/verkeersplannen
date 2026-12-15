import { useEffect, useState } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { pasCrowToe } from '../core';
import { api } from './api';
import { Crow } from './paginas/Crow';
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
import { BeslistabelPagina, InstellingenPagina } from './paginas/TraceBeheer';
import { Vangnet } from './ui';

export function App() {
  const loc = useLocation();
  const intake = loc.pathname.startsWith('/intake/');
  // eigen invulling van de CROW-regelset moet er zijn voordat een plan wordt doorgerekend
  const [klaar, setKlaar] = useState(intake);
  useEffect(() => {
    if (intake) return;
    api.crow().then(pasCrowToe).catch(() => {}).finally(() => setKlaar(true));
  }, [intake]);
  if (intake) {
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
          <NavLink to="/crow">CROW 96b</NavLink>
          <NavLink to="/over">Over en aannames</NavLink>
        </nav>
      </header>
      <main>
        <Vangnet key={loc.pathname}>
        {!klaar ? <div className="pagina">Laden...</div> : (
        <Routes>
          <Route path="/" element={<Projecten />} />
          <Route path="/project/:id/*" element={<ProjectPagina />} />
          <Route path="/traces" element={<Traces />} />
          <Route path="/trace/:id/*" element={<TracePagina />} />
          <Route path="/beheer/beslistabel" element={<BeslistabelPagina />} />
          <Route path="/beheer/instellingen" element={<InstellingenPagina />} />
          <Route path="/klanten" element={<Klanten />} />
          <Route path="/facturen" element={<Facturen />} />
          <Route path="/tarieven" element={<Tarieven />} />
          <Route path="/profielen" element={<Profielen />} />
          <Route path="/crow/*" element={<Crow />} />
          <Route path="/over" element={<Over />} />
        </Routes>
        )}
        </Vangnet>
      </main>
    </div>
  );
}
