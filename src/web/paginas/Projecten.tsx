import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { legeIntake, WERKTYPES, werktype, type Fase, type Klant, type Project } from '../../core';
import { api } from '../api';
import { Melding, Veld, nieuweId } from '../ui';

export function nieuweFase(naam: string, p?: Project): Fase {
  return {
    id: nieuweId(), naam, werkvak: [], positie: p?.intake.positie ?? 'trottoir', zijde: p?.intake.zijde ?? 'rechts',
    werkvakBreedte: p?.intake.werkvakBreedte ?? 1.5, keuze: {}, symbolenVergrendeld: false, symbolen: [], omleiding: [],
  };
}

export function Projecten() {
  const [projecten, setProjecten] = useState<Project[] | null>(null);
  const [klanten, setKlanten] = useState<Klant[]>([]);
  const [fout, setFout] = useState('');
  const [nieuw, setNieuw] = useState({ naam: '', klantId: '', werktypeId: 'huisaansluiting-trottoir' });
  const [filter, setFilter] = useState('');
  const [weg, setWeg] = useState<(Project & { verwijderd: string })[]>([]);
  const [backup, setBackup] = useState<{ map: string; gemaakt: string | null } | null>(null);
  const nav = useNavigate();
  useEffect(() => {
    Promise.all([api.projecten(), api.klanten()]).then(([p, k]) => { setProjecten(p); setKlanten(k); }).catch((e) => setFout(e.message));
    api.prullenbak().then((x) => setWeg(x.projecten)).catch(() => {});
    api.gezondheid().then((g) => setBackup({ map: g.backupMap, gemaakt: g.laatsteBackup?.gemaakt ?? null })).catch(() => {});
  }, []);
  async function zetTerug(id: string) {
    await api.herstel('projecten', id);
    const [p, x] = await Promise.all([api.projecten(), api.prullenbak()]);
    setProjecten(p); setWeg(x.projecten);
  }

  async function maak() {
    const intake = legeIntake(nieuw.werktypeId);
    const nu = new Date().toISOString();
    const jaar = new Date().getFullYear();
    const volgnummer = String((projecten?.length ?? 0) + 1).padStart(3, '0');
    const p: Project = {
      id: '', klantId: nieuw.klantId || null, naam: nieuw.naam || werktype(nieuw.werktypeId).naam, projectnummer: `VP${jaar}-${volgnummer}`,
      status: 'intake', aangemaakt: nu, gewijzigd: nu, opsteller: localStorage.getItem('opsteller') ?? '', intake, omgeving: null, fasen: [],
      versies: [{ nummer: 1, datum: nu.slice(0, 10), omschrijving: 'Eerste opzet' }],
    };
    p.fasen = [nieuweFase('1', p)];
    const opgeslagen = await api.nieuwProject(p);
    nav(`/project/${opgeslagen.id}`);
  }

  const k = (id: string | null) => klanten.find((x) => x.id === id)?.bedrijf ?? '-';
  const zichtbaar = (projecten ?? []).filter((p) => !filter || `${p.naam} ${p.projectnummer} ${k(p.klantId)} ${p.omgeving?.gemeente.waarde.naam ?? ''}`.toLowerCase().includes(filter.toLowerCase()));
  return (
    <div className="pagina">
      <h1>Projecten</h1>
      {fout && <Melding soort="fout">Server niet bereikbaar: {fout}. Start de app met <code>npm start</code> of dubbelklik op Verkeersplannen.command.</Melding>}
      <section className="kaartje">
        <h2>Nieuw verkeersplan</h2>
        <div className="rij">
          <Veld label="Projectnaam"><input value={nieuw.naam} onChange={(e) => setNieuw({ ...nieuw, naam: e.target.value })} placeholder="Bijv. Glasvezel Havenstraat Naaldwijk" /></Veld>
          <Veld label="Klant">
            <select value={nieuw.klantId} onChange={(e) => setNieuw({ ...nieuw, klantId: e.target.value })}>
              <option value="">(later kiezen)</option>
              {klanten.map((x) => <option key={x.id} value={x.id}>{x.bedrijf}</option>)}
            </select>
          </Veld>
          <Veld label="Type werk">
            <select value={nieuw.werktypeId} onChange={(e) => setNieuw({ ...nieuw, werktypeId: e.target.value })}>
              {WERKTYPES.map((w) => <option key={w.id} value={w.id}>{w.naam}</option>)}
            </select>
          </Veld>
          <button className="primair" onClick={maak}>Aanmaken</button>
        </div>
      </section>
      <div className="rij tussen">
        <h2>Overzicht</h2>
        <input className="zoekveld" placeholder="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>
      {projecten === null ? <p>Laden...</p> : zichtbaar.length === 0 ? <p className="hint">Nog geen projecten.</p> : (
        <table className="lijst">
          <thead><tr><th>Nr.</th><th>Project</th><th>Klant</th><th>Gemeente</th><th>Werk</th><th>Start</th><th>Status</th><th>Gewijzigd</th></tr></thead>
          <tbody>
            {zichtbaar.map((p) => (
              <tr key={p.id}>
                <td>{p.projectnummer}</td>
                <td><Link to={`/project/${p.id}`}>{p.naam}</Link></td>
                <td>{k(p.klantId)}</td>
                <td>{p.omgeving?.gemeente.waarde.naam || '-'}</td>
                <td>{werktype(p.intake.werktypeId).naam}</td>
                <td>{p.intake.startdatum}</td>
                <td><span className={'status ' + p.status.replace(' ', '-')}>{p.status}</span></td>
                <td>{new Date(p.gewijzigd).toLocaleString('nl-NL')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {weg.length > 0 && (
        <details className="prullenbak">
          <summary>Prullenbak ({weg.length})</summary>
          <table className="lijst">
            <thead><tr><th>Nr.</th><th>Project</th><th>Klant</th><th>Verwijderd</th><th /></tr></thead>
            <tbody>
              {weg.map((p) => (
                <tr key={p.id}><td>{p.projectnummer}</td><td>{p.naam}</td><td>{k(p.klantId)}</td><td>{new Date(p.verwijderd).toLocaleString('nl-NL')}</td><td className="acties"><button onClick={() => zetTerug(p.id)}>Terugzetten</button></td></tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
      {backup && <p className="hint">Back-up van de database: {backup.gemaakt ? `laatste op ${new Date(backup.gemaakt).toLocaleString('nl-NL')}` : 'nog geen'} in {backup.map}. Dagelijks, de laatste 30 blijven staan.</p>}
    </div>
  );
}
