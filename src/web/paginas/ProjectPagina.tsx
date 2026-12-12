import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useNavigate, useParams } from 'react-router-dom';
import { samenvatting, werkPlanUit, type GebiedProfiel, type GemeenteProfiel, type Klant, type PlanUitwerking, type Project } from '../../core';
import { api } from '../api';
import { useAutoAanloop } from '../aanloop';
import { useAutoOmleiding, type OmleidingBesturing } from '../omleiding';
import { Melding } from '../ui';
import { IntakeTab } from '../tabs/IntakeTab';
import { LocatieTab } from '../tabs/LocatieTab';
import { MaatregelTab } from '../tabs/MaatregelTab';
import { PlanningTab } from '../tabs/PlanningTab';
import { TekeningTab } from '../tabs/TekeningTab';
import { OutputTab } from '../tabs/OutputTab';

export interface TabProps {
  project: Project;
  wijzig: (f: (p: Project) => Project) => void;
  plan: PlanUitwerking;
  klant: Klant | null;
  klanten: Klant[];
  herlaadKlanten: () => Promise<void>;
  fase: number;
  setFase: (i: number) => void;
  /** Automatische omleiding: voortgang per fase en opnieuw berekenen. */
  omleiding: OmleidingBesturing;
}

const TABS = [
  ['intake', '1. Intake'],
  ['locatie', '2. Locatie en omgeving'],
  ['maatregel', '3. Ruimte en maatregel'],
  ['planning', '4. Planning'],
  ['tekening', '5. Tekening en controle'],
  ['output', '6. Output en indienen'],
] as const;

export function ProjectPagina() {
  const { id, '*': tab = 'intake' } = useParams();
  const nav = useNavigate();
  const [project, setProject] = useState<Project | null>(null);
  const [klanten, setKlanten] = useState<Klant[]>([]);
  const [bronnen, setBronnen] = useState<{ gemeenten: Record<string, GemeenteProfiel>; gebieden: GebiedProfiel[] }>({ gemeenten: {}, gebieden: [] });
  const [fout, setFout] = useState('');
  const [opslag, setOpslag] = useState<'opgeslagen' | 'wijzigingen' | 'bezig' | 'fout'>('opgeslagen');
  const [fase, setFase] = useState(0);
  const timer = useRef<number>(0);
  const laatste = useRef<Project | null>(null);

  const herlaadKlanten = useCallback(async () => { setKlanten(await api.klanten()); }, []);
  useEffect(() => {
    Promise.all([api.project(id!), api.klanten(), api.profielen()])
      .then(([p, k, b]) => { setProject(p); setKlanten(k); setBronnen(b); })
      .catch((e) => setFout(e.message));
  }, [id]);

  const bewaar = useCallback(async () => {
    if (!laatste.current) return;
    setOpslag('bezig');
    try {
      await api.bewaarProject(laatste.current);
      setOpslag('opgeslagen');
    } catch {
      setOpslag('fout');
    }
  }, []);

  const wijzig = useCallback((f: (p: Project) => Project) => {
    setProject((p) => {
      if (!p) return p;
      const n = f(p);
      laatste.current = n;
      return n;
    });
    setOpslag('wijzigingen');
    clearTimeout(timer.current);
    timer.current = window.setTimeout(bewaar, 700);
  }, [bewaar]);

  useEffect(() => {
    const voor = (e: BeforeUnloadEvent) => { if (opslag !== 'opgeslagen') e.preventDefault(); };
    window.addEventListener('beforeunload', voor);
    return () => window.removeEventListener('beforeunload', voor);
  }, [opslag]);

  const klant = useMemo(() => klanten.find((k) => k.id === project?.klantId) ?? null, [klanten, project?.klantId]);
  const plan = useMemo(() => (project ? werkPlanUit(project, klant, bronnen) : null), [project, klant, bronnen]);

  useAutoAanloop(project, wijzig);
  const omleiding = useAutoOmleiding(project, plan, wijzig, ['maatregel', 'tekening', 'output'].includes(tab));

  if (fout) return <div className="pagina"><Melding soort="fout">{fout}</Melding></div>;
  if (!project || !plan) return <div className="pagina">Laden...</div>;
  const f = Math.min(fase, Math.max(0, project.fasen.length - 1));
  const sv = plan.fasen[f] ? samenvatting(plan.fasen[f].controles) : null;
  const props: TabProps = { project, wijzig, plan, klant, klanten, herlaadKlanten, fase: f, setFase, omleiding };

  return (
    <div className="pagina breed">
      <div className="rij tussen project-kop">
        <div>
          <input className="titel-invoer" value={project.naam} onChange={(e) => wijzig((p) => ({ ...p, naam: e.target.value }))} />
          <div className="hint">{project.projectnummer} · {klant?.bedrijf ?? 'geen klant'} · {plan.omgeving.gemeente.waarde.naam || 'locatie nog niet gescand'} · status {project.status}</div>
        </div>
        <div className="rij">
          {sv && <span className="controle-teller" title="Regelcontrole van de actieve fase"><b className="rood">{sv.fout}</b> fout · <b className="oranje">{sv.waarschuwing}</b> aandacht · <b className="groen">{sv.ok}</b> ok</span>}
          <span className={'opslag ' + opslag}>{{ opgeslagen: 'Opgeslagen', wijzigingen: 'Wijzigingen...', bezig: 'Opslaan...', fout: 'Opslaan mislukt' }[opslag]}</span>
          <button className="gevaar" onClick={async () => { if (confirm('Project definitief verwijderen?')) { await api.verwijderProject(project.id); nav('/'); } }}>Verwijderen</button>
        </div>
      </div>
      <nav className="tabs">
        {TABS.map(([k, t]) => <NavLink key={k} to={`/project/${project.id}/${k}`} className={tab === k || (k === 'intake' && !tab) ? 'actief' : ''}>{t}</NavLink>)}
      </nav>
      {(tab === 'intake' || !tab) && <IntakeTab {...props} />}
      {tab === 'locatie' && <LocatieTab {...props} />}
      {tab === 'maatregel' && <MaatregelTab {...props} />}
      {tab === 'planning' && <PlanningTab {...props} />}
      {tab === 'tekening' && <TekeningTab {...props} />}
      {tab === 'output' && <OutputTab {...props} />}
    </div>
  );
}
