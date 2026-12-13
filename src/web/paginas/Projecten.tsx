import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { datumKort, kopieerProject, legeIntake, volgendProjectnummer, werkPlanUit, WERKTYPES, werktype, type Fase, type GebiedProfiel, type GemeenteProfiel, type Klant, type Project, type ProjectStatus } from '../../core';
import { uitersteIndiendatum } from '../leverpakket';
import { api } from '../api';
import { Melding, Veld, nieuweId } from '../ui';

export function nieuweFase(naam: string, p?: Project): Fase {
  return {
    id: nieuweId(), naam, werkvak: [], positie: p?.intake.positie ?? 'trottoir', zijde: p?.intake.zijde ?? 'rechts',
    werkvakBreedte: p?.intake.werkvakBreedte ?? 1.5, keuze: {}, symbolenVergrendeld: false, symbolen: [], omleiding: [],
  };
}

const OPEN: ProjectStatus[] = ['intake', 'in uitwerking', 'ter controle'];
const STATUSSEN: ProjectStatus[] = ['intake', 'in uitwerking', 'ter controle', 'geleverd', 'ingediend', 'goedgekeurd', 'afgekeurd', 'uitgevoerd'];

export function Projecten() {
  const [projecten, setProjecten] = useState<Project[] | null>(null);
  const [klanten, setKlanten] = useState<Klant[]>([]);
  const [fout, setFout] = useState('');
  const [nieuw, setNieuw] = useState({ naam: '', klantId: '', werktypeId: 'huisaansluiting-trottoir', sjabloonId: '' });
  const [filter, setFilter] = useState('');
  const [fStatus, setFStatus] = useState<'open' | 'alle' | ProjectStatus>('alle');
  const [fKlant, setFKlant] = useState('');
  const [fVan, setFVan] = useState('');
  const [fTot, setFTot] = useState('');
  const [sorteer, setSorteer] = useState<{ op: 'gewijzigd' | 'start' | 'nummer' | 'naam'; op2: 1 | -1 }>({ op: 'gewijzigd', op2: -1 });
  const [bronnen, setBronnen] = useState<{ gemeenten: Record<string, GemeenteProfiel>; gebieden: GebiedProfiel[] } | null>(null);
  const [kopieen, setKopieen] = useState<{ bestand: string; gemaakt: string; grootte: number; soort: string }[]>([]);
  const [backupMelding, setBackupMelding] = useState('');
  const [weg, setWeg] = useState<(Project & { verwijderd: string })[]>([]);
  const [backup, setBackup] = useState<{ map: string; gemaakt: string | null } | null>(null);
  const nav = useNavigate();
  useEffect(() => {
    Promise.all([api.projecten(), api.klanten()]).then(([p, k]) => { setProjecten(p); setKlanten(k); }).catch((e) => setFout(e.message));
    api.prullenbak().then((x) => setWeg(x.projecten)).catch(() => {});
    api.gezondheid().then((g) => setBackup({ map: g.backupMap, gemaakt: g.laatsteBackup?.gemaakt ?? null })).catch(() => {});
    api.profielen().then(setBronnen).catch(() => {});
    api.backups().then((b) => setKopieen(b.backups)).catch(() => {});
  }, []);

  async function backupNu() {
    setBackupMelding('');
    try { await api.maakBackup(); const b = await api.backups(); setKopieen(b.backups); setBackupMelding('Back-up gemaakt.'); } catch (e) { setBackupMelding((e as Error).message); }
  }
  async function zetBackupTerug(bestand: string, gemaakt: string) {
    if (!confirm(`De hele database terugzetten naar de back-up van ${new Date(gemaakt).toLocaleString('nl-NL')}?\n\nAlles wat daarna is gewijzigd (projecten, klanten, facturen, tarieven) verdwijnt uit de app. De huidige stand wordt eerst apart bewaard als 'voor herstel', zodat je dit kunt terugdraaien.`)) return;
    try { const r = await api.zetBackupTerug(bestand); alert(`Teruggezet. De stand van zojuist staat in ${r.veiligheidskopie}.`); location.reload(); } catch (e) { setBackupMelding((e as Error).message); }
  }
  async function zetTerug(id: string) {
    await api.herstel('projecten', id);
    const [p, x] = await Promise.all([api.projecten(), api.prullenbak()]);
    setProjecten(p); setWeg(x.projecten);
  }

  const sjablonen = (projecten ?? []).filter((p) => p.sjabloon);
  const nummer = () => volgendProjectnummer([...(projecten ?? []), ...weg].map((p) => p.projectnummer), new Date().getFullYear());

  async function maak() {
    const nu = new Date().toISOString();
    const sjabloon = sjablonen.find((x) => x.id === nieuw.sjabloonId);
    let p: Project;
    if (sjabloon) {
      p = kopieerProject(sjabloon, { naam: nieuw.naam || sjabloon.naam, projectnummer: nummer(), metLocatie: false, nu, nieuweId });
      if (nieuw.klantId) p.klantId = nieuw.klantId;
      p.opsteller = localStorage.getItem('opsteller') ?? p.opsteller;
    } else {
      const intake = legeIntake(nieuw.werktypeId);
      p = {
        id: '', klantId: nieuw.klantId || null, naam: nieuw.naam || werktype(nieuw.werktypeId).naam, projectnummer: nummer(),
        status: 'intake', aangemaakt: nu, gewijzigd: nu, opsteller: localStorage.getItem('opsteller') ?? '', intake, omgeving: null, fasen: [],
        versies: [{ nummer: 1, datum: nu.slice(0, 10), omschrijving: 'Eerste opzet' }],
      };
    }
    if (!p.fasen.length) p.fasen = [nieuweFase('1', p)];
    const opgeslagen = await api.nieuwProject(p);
    nav(`/project/${opgeslagen.id}`);
  }

  // Lopende plannen waarvan de aanvraag binnen twee weken bij de wegbeheerder moet liggen en die nog niet zijn geleverd.
  const aandacht = useMemo(() => {
    if (!projecten || !bronnen) return [];
    const vandaag = new Date().toISOString().slice(0, 10);
    const grens = new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10);
    return projecten.filter((p) => !p.sjabloon && OPEN.includes(p.status) && !p.levering?.geleverdOp && p.intake.startdatum).flatMap((p) => {
      try {
        const u = uitersteIndiendatum(werkPlanUit(p, klanten.find((x) => x.id === p.klantId) ?? null, bronnen));
        return u && u.datum <= grens ? [{ p, ...u, teLaat: u.datum < vandaag }] : [];
      } catch { return []; }
    }).sort((a, b) => a.datum.localeCompare(b.datum));
  }, [projecten, bronnen, klanten]);

  const k = (id: string | null) => klanten.find((x) => x.id === id)?.bedrijf ?? '-';
  const zichtbaar = (projecten ?? []).filter((p) => !p.sjabloon
    && (!filter || `${p.naam} ${p.projectnummer} ${k(p.klantId)} ${p.omgeving?.gemeente.waarde.naam ?? ''} ${p.omgeving?.straatnaam.waarde ?? ''} ${p.intake.adres}`.toLowerCase().includes(filter.toLowerCase()))
    && (fStatus === 'alle' || (fStatus === 'open' ? OPEN.includes(p.status) : p.status === fStatus))
    && (!fKlant || p.klantId === fKlant)
    && (!fVan || (p.intake.startdatum && p.intake.startdatum >= fVan))
    && (!fTot || (p.intake.startdatum && p.intake.startdatum <= fTot)))
    .sort((a, b) => {
      const w = (p: Project) => ({ gewijzigd: p.gewijzigd, start: p.intake.startdatum || '9999', nummer: p.projectnummer, naam: p.naam.toLowerCase() })[sorteer.op];
      return w(a).localeCompare(w(b)) * sorteer.op2;
    });
  const gefilterd = !!(filter || fStatus !== 'alle' || fKlant || fVan || fTot);
  const kop = (op: typeof sorteer.op, tekst: string) => <th className="sorteer" onClick={() => setSorteer((x) => ({ op, op2: x.op === op ? (x.op2 === 1 ? -1 : 1) : 1 }))}>{tekst}{sorteer.op === op ? (sorteer.op2 === 1 ? ' ▲' : ' ▼') : ''}</th>;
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
          {sjablonen.length > 0 && (
            <Veld label="Op basis van">
              <select value={nieuw.sjabloonId} onChange={(e) => setNieuw({ ...nieuw, sjabloonId: e.target.value })}>
                <option value="">(leeg project)</option>
                {sjablonen.map((x) => <option key={x.id} value={x.id}>Sjabloon: {x.naam}</option>)}
              </select>
            </Veld>
          )}
          {!nieuw.sjabloonId && (
            <Veld label="Type werk">
              <select value={nieuw.werktypeId} onChange={(e) => setNieuw({ ...nieuw, werktypeId: e.target.value })}>
                {WERKTYPES.map((w) => <option key={w.id} value={w.id}>{w.naam}</option>)}
              </select>
            </Veld>
          )}
          <button className="primair" onClick={maak}>Aanmaken</button>
        </div>
        {sjablonen.length > 0 && <p className="hint">Sjablonen: {sjablonen.map((x, i) => <span key={x.id}>{i > 0 && ', '}<Link to={`/project/${x.id}`}>{x.naam}</Link></span>)}. Een sjabloon maak je op een projectpagina met Kopie maken.</p>}
      </section>
      {aandacht.length > 0 && (
        <section className="kaartje">
          <h2>Binnenkort leveren</h2>
          <p className="hint">Lopende plannen waarvan de aanvraag binnen twee weken bij de wegbeheerder moet liggen (start min aanvraagtermijn) en die nog niet aan de klant zijn geleverd.</p>
          <ul className="aandacht-lijst">
            {aandacht.map((x) => <li key={x.p.id}><Link to={`/project/${x.p.id}/output`}>{x.p.projectnummer} {x.p.naam}</Link>: start {datumKort(x.start)}, aanvraagtermijn {x.termijn} dagen, indienen uiterlijk <b className={x.teLaat ? 'rood' : 'oranje'}>{datumKort(x.datum)}</b>{x.teLaat ? ' (voorbij: startdatum of spoed bespreken)' : ''}</li>)}
          </ul>
        </section>
      )}
      <div className="rij tussen">
        <h2>Overzicht</h2>
        <div className="filters">
          <input className="zoekveld" placeholder="Zoek op naam, nummer, klant, gemeente of straat" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <select value={fStatus} onChange={(e) => setFStatus(e.target.value as typeof fStatus)}><option value="alle">Alle statussen</option><option value="open">Nog te leveren</option>{STATUSSEN.map((x) => <option key={x}>{x}</option>)}</select>
          <select value={fKlant} onChange={(e) => setFKlant(e.target.value)}><option value="">Alle klanten</option>{klanten.map((x) => <option key={x.id} value={x.id}>{x.bedrijf}</option>)}</select>
          <label className="hint">Start van <input type="date" value={fVan} onChange={(e) => setFVan(e.target.value)} /></label>
          <label className="hint">t/m <input type="date" value={fTot} onChange={(e) => setFTot(e.target.value)} /></label>
          {gefilterd && <button className="link" onClick={() => { setFilter(''); setFStatus('alle'); setFKlant(''); setFVan(''); setFTot(''); }}>wis filters</button>}
        </div>
      </div>
      {projecten === null ? <p>Laden...</p> : zichtbaar.length === 0 ? <p className="hint">{gefilterd ? 'Geen projecten die aan de filters voldoen.' : 'Nog geen projecten.'}</p> : (
        <table className="lijst">
          <thead><tr>{kop('nummer', 'Nr.')}{kop('naam', 'Project')}<th>Klant</th><th>Gemeente</th><th>Werk</th>{kop('start', 'Start')}<th>Status</th>{kop('gewijzigd', 'Gewijzigd')}</tr></thead>
          <tbody>
            {zichtbaar.map((p) => (
              <tr key={p.id}>
                <td>{p.projectnummer}</td>
                <td><Link to={`/project/${p.id}`}>{p.naam}</Link></td>
                <td>{k(p.klantId)}</td>
                <td>{p.omgeving?.gemeente.waarde.naam || '-'}</td>
                <td>{werktype(p.intake.werktypeId).naam}</td>
                <td>{p.intake.startdatum ? datumKort(p.intake.startdatum) : ''}</td>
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
      {backup && (
        <details className="prullenbak">
          <summary>Back-up van de database: {backup.gemaakt ? `laatste op ${new Date(backup.gemaakt).toLocaleString('nl-NL')}` : 'nog geen'}</summary>
          <p className="hint">Dagelijks een kopie in {backup.map}; de laatste 30 blijven staan. Terugzetten vervangt de hele database door die kopie; de stand van dat moment wordt eerst apart bewaard ('voor herstel').</p>
          <div className="rij"><button onClick={backupNu}>Nu een back-up maken</button>{backupMelding && <span className="hint">{backupMelding}</span>}</div>
          <table className="lijst">
            <thead><tr><th>Gemaakt</th><th>Soort</th><th>Bestand</th><th className="rechts">Grootte</th><th /></tr></thead>
            <tbody>{kopieen.map((b) => <tr key={b.bestand}><td>{new Date(b.gemaakt).toLocaleString('nl-NL')}</td><td>{b.soort}</td><td>{b.bestand}</td><td className="rechts">{(b.grootte / 1e6).toLocaleString('nl-NL', { maximumFractionDigits: 1 })} MB</td><td className="acties"><button onClick={() => zetBackupTerug(b.bestand, b.gemaakt)}>Terugzetten</button></td></tr>)}</tbody>
          </table>
        </details>
      )}
    </div>
  );
}
