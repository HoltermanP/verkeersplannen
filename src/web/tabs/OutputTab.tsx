import { useEffect, useState } from 'react';
import { aanvraaggegevens, bewonersbrief, naarDXF, samenvatting, type ProjectStatus } from '../../core';
import { api } from '../api';
import type { TabProps } from '../paginas/ProjectPagina';
import { download, maakBewonersbriefPdf, maakVerkeersplanPdf } from '../pdf';
import type { Ondergrond } from '../pdok';
import { Melding, Veld } from '../ui';

const STATUSSEN: ProjectStatus[] = ['intake', 'in uitwerking', 'ter controle', 'ingediend', 'goedgekeurd', 'afgekeurd', 'uitgevoerd'];

export function OutputTab({ project, wijzig, plan, klant }: TabProps) {
  const [bezig, setBezig] = useState('');
  const [fout, setFout] = useState('');
  const [ondergrond, setOndergrond] = useState<Ondergrond>('bgt');
  const [metBestaand, setMetBestaand] = useState(true);
  const [historie, setHistorie] = useState<{ id: number; opgeslagen: string }[]>([]);
  const [omschrijving, setOmschrijving] = useState('');
  useEffect(() => { api.historie(project.id).then(setHistorie).catch(() => {}); }, [project.id]);
  const bestandsnaam = (ext: string, extra = '') => `${project.projectnummer || 'verkeersplan'}${extra}_v${project.versies.at(-1)?.nummer ?? 1}.${ext}`;
  const totaal = plan.fasen.map((f) => samenvatting(f.controles)).reduce((a, b) => ({ fout: a.fout + b.fout, waarschuwing: a.waarschuwing + b.waarschuwing, ok: a.ok + b.ok, info: 0 }), { fout: 0, waarschuwing: 0, ok: 0, info: 0 });

  async function doe(naam: string, f: () => Promise<void>) {
    setBezig(naam); setFout('');
    try { await f(); } catch (e) { setFout(`${naam} mislukt: ${(e as Error).message}`); }
    setBezig('');
  }

  return (
    <div className="tab-inhoud twee-kolom">
      <section>
        {totaal.fout > 0 ? <Melding soort="fout">De regelcontrole meldt {totaal.fout} fout(en). Los deze op of licht ze toe voordat je indient.</Melding>
          : <Melding soort="ok">Geen harde fouten in de regelcontrole; {totaal.waarschuwing} aandachtspunten.</Melding>}
        {fout && <Melding soort="fout">{fout}</Melding>}
        <div className="kaartje">
          <h3>Verkeersplan (PDF)</h3>
          <p className="hint">Voorblad, bestaande situatie, maatregeltekening per fase (A3), omleidingstekening, toelichting, toets aan eisen, planning, stakeholders, materiaallijst, checklist en aanvraaggegevens.</p>
          <div className="rij">
            <Veld label="Ondergrond tekening"><select value={ondergrond} onChange={(e) => setOndergrond(e.target.value as Ondergrond)}><option value="bgt">BGT</option><option value="luchtfoto">Luchtfoto</option><option value="grijs">Kaart grijs</option><option value="brt">Kaart</option></select></Veld>
            <label><input type="checkbox" checked={metBestaand} onChange={(e) => setMetBestaand(e.target.checked)} /> Met bestaande situatie</label>
            <button className="primair" disabled={!!bezig} onClick={() => doe('PDF', async () => download(await maakVerkeersplanPdf(project, klant, plan, { ondergrond, metBestaand }), bestandsnaam('pdf')))}>{bezig === 'PDF' ? 'PDF maken (kaarten laden)...' : 'Download verkeersplan'}</button>
          </div>
        </div>
        <div className="kaartje">
          <h3>Overige uitvoer</h3>
          <div className="rij wrap">
            {plan.fasen.map((f) => (
              <button key={f.fase.id} disabled={!!bezig} onClick={() => doe('Bewonersbrief', async () => download(await maakBewonersbriefPdf(project, klant, plan, f), bestandsnaam('pdf', `_bewonersbrief_fase${f.fase.naam}`)))}>Bewonersbrief fase {f.fase.naam} (PDF)</button>
            ))}
            <button onClick={() => download(new Blob([naarDXF(plan.fasen)], { type: 'application/dxf' }), bestandsnaam('dxf'))}>Tekening DXF (RD-coördinaten)</button>
            <button onClick={() => download(new Blob([JSON.stringify(aanvraaggegevens(project, plan, klant), null, 2)], { type: 'application/json' }), bestandsnaam('json', '_aanvraag'))}>Aanvraaggegevens (JSON)</button>
            <button onClick={() => download(new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' }), bestandsnaam('json', '_project'))}>Projectbestand (JSON)</button>
          </div>
          <h4>Bewonersbrief (tekst)</h4>
          {plan.fasen[0] && <textarea className="brief" readOnly value={bewonersbrief(project, plan, plan.fasen[0], klant)} />}
        </div>
      </section>
      <aside>
        <div className="kaartje">
          <h3>Status en indienen</h3>
          <Veld label="Status"><select value={project.status} onChange={(e) => wijzig((p) => ({ ...p, status: e.target.value as ProjectStatus }))}>{STATUSSEN.map((s) => <option key={s}>{s}</option>)}</select></Veld>
          <p className="hint">Indienen gaat via {plan.profiel.loket.waarde.naam}{plan.profiel.loket.waarde.url ? <> (<a href={plan.profiel.loket.waarde.url} target="_blank" rel="noreferrer">openen</a>)</> : null}. Rechtstreeks indienen vanuit de app vraagt afstemming met NDW over de Melvin-koppeling.</p>
          <Veld label="Reactie wegbeheerder" hint="Opmerkingen en afkeuringen; neem lokale eisen ook op in het gemeenteprofiel" breed>
            <textarea value={project.reactieWegbeheerder ?? ''} onChange={(e) => wijzig((p) => ({ ...p, reactieWegbeheerder: e.target.value }))} />
          </Veld>
        </div>
        <div className="kaartje">
          <h3>Versies</h3>
          <ul className="compact">{project.versies.map((v) => <li key={v.nummer}>v{v.nummer} · {v.datum} · {v.omschrijving}</li>)}</ul>
          <div className="rij"><input placeholder="Omschrijving wijziging" value={omschrijving} onChange={(e) => setOmschrijving(e.target.value)} />
            <button onClick={() => { wijzig((p) => ({ ...p, versies: [...p.versies, { nummer: (p.versies.at(-1)?.nummer ?? 0) + 1, datum: new Date().toISOString().slice(0, 10), omschrijving: omschrijving || 'Revisie' }] })); setOmschrijving(''); }}>Nieuwe versie</button>
          </div>
          <details><summary>Automatisch opgeslagen tussenversies ({historie.length})</summary>
            <ul className="compact">{historie.slice(0, 30).map((h) => <li key={h.id}>{new Date(h.opgeslagen).toLocaleString('nl-NL')} <button className="link" onClick={async () => { if (confirm('Deze tussenversie terugzetten?')) { const v = await api.historieVersie(project.id, h.id); wijzig(() => v); } }}>terugzetten</button></li>)}</ul>
          </details>
        </div>
      </aside>
    </div>
  );
}
