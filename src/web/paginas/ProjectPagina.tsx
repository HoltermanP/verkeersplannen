import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useNavigate, useParams } from 'react-router-dom';
import { kopieerProject, samenvatting, volgendProjectnummer, werkPlanUit, type GebiedProfiel, type GemeenteProfiel, type Klant, type PlanUitwerking, type Project } from '../../core';
import { api, ApiFout } from '../api';
import { useAutoAanloop } from '../aanloop';
import { useAutoOmleiding, type OmleidingBesturing } from '../omleiding';
import { Melding, nieuweId } from '../ui';
import { useRouteToets } from '../routetoets';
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
  ['output', '6. Output en levering'],
] as const;

export function ProjectPagina() {
  const { id, '*': tab = 'intake' } = useParams();
  const nav = useNavigate();
  const [project, setProject] = useState<Project | null>(null);
  const [klanten, setKlanten] = useState<Klant[]>([]);
  const [bronnen, setBronnen] = useState<{ gemeenten: Record<string, GemeenteProfiel>; gebieden: GebiedProfiel[] }>({ gemeenten: {}, gebieden: [] });
  const [fout, setFout] = useState('');
  const [opslag, setOpslag] = useState<'opgeslagen' | 'wijzigingen' | 'bezig' | 'fout' | 'conflict'>('opgeslagen');
  const [fase, setFase] = useState(0);
  const timer = useRef<number>(0);
  const laatste = useRef<Project | null>(null);
  // stand van de server waarop deze pagina verder werkt; de server weigert opslaan vanaf een oudere stand
  const basis = useRef('');
  const bezig = useRef(false), opnieuw = useRef(false), conflict = useRef(false);

  const herlaadKlanten = useCallback(async () => { setKlanten(await api.klanten()); }, []);
  useEffect(() => {
    Promise.all([api.project(id!), api.klanten(), api.profielen()])
      .then(([p, k, b]) => { basis.current = p.gewijzigd; setProject(p); setKlanten(k); setBronnen(b); })
      .catch((e) => setFout(e.message));
  }, [id]);

  const bewaar = useCallback(async () => {
    if (!laatste.current || conflict.current) return;
    // één opslag tegelijk: een tweede zou op de oude stand voortbouwen en zichzelf als conflict zien
    if (bezig.current) { opnieuw.current = true; return; }
    bezig.current = true;
    setOpslag('bezig');
    try {
      for (;;) {
        opnieuw.current = false;
        const r = await api.bewaarProject({ ...laatste.current, gewijzigd: basis.current });
        basis.current = r.gewijzigd;
        if (!opnieuw.current) break;
      }
      setOpslag('opgeslagen');
    } catch (e) {
      conflict.current = e instanceof ApiFout && e.status === 409;
      setOpslag(conflict.current ? 'conflict' : 'fout');
    } finally {
      bezig.current = false;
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
  useRouteToets(project, plan, wijzig, ['tekening', 'output'].includes(tab));

  async function kopie(soort: 'zelfde' | 'leeg' | 'sjabloon') {
    if (!project) return;
    const [alle, bak] = await Promise.all([api.projecten(), api.prullenbak()]);
    const nu = new Date().toISOString();
    const naam = soort === 'sjabloon' ? prompt('Naam van het sjabloon', project.naam) : prompt('Naam van het nieuwe project', soort === 'zelfde' ? `${project.naam} (kopie)` : project.naam);
    if (!naam) return;
    const p = kopieerProject(project, {
      naam, metLocatie: soort === 'zelfde', sjabloon: soort === 'sjabloon', nu, nieuweId,
      projectnummer: soort === 'sjabloon' ? 'SJABLOON' : volgendProjectnummer([...alle, ...bak.projecten].map((x) => x.projectnummer), new Date().getFullYear()),
      omschrijving: soort === 'zelfde' ? `Kopie van ${project.projectnummer}` : undefined,
    });
    const nieuw = await api.nieuwProject(p);
    nav(`/project/${nieuw.id}`);
  }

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
          <div className="hint">{project.sjabloon ? 'Sjabloon' : project.projectnummer} · {klant?.bedrijf ?? 'geen klant'} · {plan.omgeving.gemeente.waarde.naam || 'locatie nog niet gescand'} · status {project.status}</div>
        </div>
        <div className="rij">
          {sv && <span className="controle-teller" title="Regelcontrole van de actieve fase"><b className="rood">{sv.fout}</b> fout · <b className="oranje">{sv.waarschuwing}</b> aandacht · <b className="groen">{sv.ok}</b> ok</span>}
          <span className={'opslag ' + opslag}>{{ opgeslagen: 'Opgeslagen', wijzigingen: 'Wijzigingen...', bezig: 'Opslaan...', fout: 'Opslaan mislukt', conflict: 'Niet opgeslagen' }[opslag]}</span>
          <select value="" style={{ width: 150 }} title="Maak een nieuw project of sjabloon op basis van dit project" onChange={(e) => { const v = e.target.value as 'zelfde' | 'leeg' | 'sjabloon'; e.target.value = ''; if (v) void kopie(v); }}>
            <option value="">Kopie maken...</option>
            <option value="zelfde">Zelfde werk (met locatie en tekening)</option>
            <option value="leeg">Ander werk (intake en klant, zonder locatie)</option>
            <option value="sjabloon">Opslaan als sjabloon</option>
          </select>
          <button className="gevaar" onClick={async () => { if (confirm('Project naar de prullenbak verplaatsen? Je kunt het daar terugzetten.')) { await api.verwijderProject(project.id); nav('/'); } }}>Verwijderen</button>
        </div>
      </div>
      {opslag === 'conflict' && <Melding soort="fout">Dit project is intussen ergens anders gewijzigd (ander tabblad, of de klant heeft de intake ingestuurd). Wijzigingen vanaf nu worden niet opgeslagen. <button onClick={() => location.reload()}>Pagina herladen</button></Melding>}
      {opslag === 'fout' && <Melding soort="fout">Opslaan is mislukt. Controleer of de app nog draait; de volgende wijziging probeert het opnieuw.</Melding>}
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
