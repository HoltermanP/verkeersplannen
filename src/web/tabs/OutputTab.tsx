import { useEffect, useState } from 'react';
import { aanvraaggegevens, bewonersbrief, naarDXF, planeisenTelling, samenvatting, toetsPlaneisen, type ProjectStatus } from '../../core';
import { api } from '../api';
import type { TabProps } from '../paginas/ProjectPagina';
import { download, maakBewonersbriefPdf, maakVerkeersplanPdf } from '../pdf';
import type { Ondergrond } from '../pdok';
import { Melding, Veld } from '../ui';
import { FactuurKaart, useFactuur } from './FactuurKaart';

const volgordeStatus = (s: string) => ['ontbreekt', 'handmatig', 'voldaan', 'n.v.t.'].indexOf(s);
const STATUSSEN: ProjectStatus[] = ['intake', 'in uitwerking', 'ter controle', 'ingediend', 'goedgekeurd', 'afgekeurd', 'uitgevoerd'];

export function OutputTab({ project, wijzig, plan, klant }: TabProps) {
  const [bezig, setBezig] = useState('');
  const [fout, setFout] = useState('');
  const [ondergrond, setOndergrond] = useState<Ondergrond>('bgt');
  const [metBestaand, setMetBestaand] = useState(true);
  const [historie, setHistorie] = useState<{ id: number; opgeslagen: string }[]>([]);
  const [omschrijving, setOmschrijving] = useState('');
  const [factuurMelding, setFactuurMelding] = useState('');
  const factuur = useFactuur(project, klant, plan);
  useEffect(() => { api.historie(project.id).then(setHistorie).catch(() => {}); }, [project.id]);
  const bestandsnaam = (ext: string, extra = '') => `${project.projectnummer || 'verkeersplan'}${extra}_v${project.versies.at(-1)?.nummer ?? 1}.${ext}`;
  const totaal = plan.fasen.map((f) => samenvatting(f.controles)).reduce((a, b) => ({ fout: a.fout + b.fout, waarschuwing: a.waarschuwing + b.waarschuwing, ok: a.ok + b.ok, info: 0 }), { fout: 0, waarschuwing: 0, ok: 0, info: 0 });

  const eisen = plan.fasen.map((f) => ({ fase: f.fase.naam, toets: toetsPlaneisen(project, klant, plan, f, { ondergrond }) }));
  const eisenTotaal = eisen.map((x) => planeisenTelling(x.toets)).reduce((a, b) => ({ ontbreekt: a.ontbreekt + b.ontbreekt, handmatig: a.handmatig + b.handmatig }), { ontbreekt: 0, handmatig: 0 });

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
          <p className="hint">Voorblad, bestaande situatie, maatregeltekening per fase (A3 op ronde schaal, borden vergroot met aanhaallijn, dwarsprofiel, maatvoering, opmerkingen, versietabel en akkoordvak), omleidingstekening met genummerde routeborden, toelichting, toets aan eisen en aan indieningseisen, planning, stakeholders, materiaallijst, checklist en aanvraaggegevens.</p>
          <div className="rij">
            <Veld label="Ondergrond tekening"><select value={ondergrond} onChange={(e) => setOndergrond(e.target.value as Ondergrond)}><option value="bgt">BGT</option><option value="luchtfoto">Luchtfoto</option><option value="grijs">Kaart grijs</option><option value="brt">Kaart</option></select></Veld>
            <label><input type="checkbox" checked={metBestaand} onChange={(e) => setMetBestaand(e.target.checked)} /> Met bestaande situatie</label>
            <button className="primair" disabled={!!bezig} onClick={() => doe('PDF', async () => {
              download(await maakVerkeersplanPdf(project, klant, plan, { ondergrond, metBestaand }), bestandsnaam('pdf'));
              // het plan is geleverd: maak direct de factuur (alleen als die er nog niet is)
              if (!factuur.factuur) { const f = await factuur.maak(); if (f) setFactuurMelding(`Factuur ${f.nummer} is aangemaakt als concept. Controleer hem hieronder en download de PDF.`); }
            })}>{bezig === 'PDF' ? 'PDF maken (kaarten laden)...' : 'Download verkeersplan'}</button>
          </div>
        </div>
        {factuurMelding && <Melding soort="ok">{factuurMelding}</Melding>}
        <FactuurKaart project={project} plan={plan} wijzig={wijzig} f={factuur} />
        <div className="kaartje">
          <h3>Indieningseisen van wegbeheerders</h3>
          <p className="hint">Wat gemeenten en provincies in hun openbare richtlijnen eisen van tekening en aanvraag (17 richtlijnen, strengste formulering). De eisen van de eigen wegbeheerder gaan voor; de bronnen staan op de pagina Over.</p>
          {eisenTotaal.ontbreekt > 0 ? <Melding soort="fout">{eisenTotaal.ontbreekt} eis(en) waaraan het plan nog niet voldoet; {eisenTotaal.handmatig} zelf na te gaan.</Melding>
            : <Melding soort="ok">Het plan voldoet aan alle eisen die de app kan toetsen; {eisenTotaal.handmatig} punt(en) moet je zelf nagaan.</Melding>}
          {eisen.map((x) => (
            <details key={x.fase} open={x.toets.some((t) => t.status === 'ontbreekt')}>
              <summary>Fase {x.fase}: {planeisenTelling(x.toets).ontbreekt} ontbreekt, {planeisenTelling(x.toets).handmatig} handmatig, {planeisenTelling(x.toets).voldaan} voldaan</summary>
              <table className="lijst"><thead><tr><th>Eis</th><th>Status</th><th>Toelichting</th></tr></thead>
                <tbody>{[...x.toets].sort((a, b) => volgordeStatus(a.status) - volgordeStatus(b.status)).map((t) => (
                  <tr key={t.eis.id}><td title={`${t.eis.eis} (${t.eis.bronnen.length} bronnen)`}>{t.eis.onderdeel === 'tekening' ? 'Tekening' : 'Aanvraag'}: {t.eis.titel}</td><td><b>{t.status}</b></td><td>{t.toelichting}</td></tr>
                ))}</tbody></table>
            </details>
          ))}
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
          <p className="hint">De bewonersbrief (PDF) bevat een kader met wat, waar en wanneer, een kaart van de locatie met het werkvak, de afsluiting en de omleidingsroute, en de gevolgen per vervoerwijze. Past de kaart niet op het eerste blad, dan staat hij groot op pagina 2.</p>
          <h4>Bewonersbrief (tekst, voor e-mail)</h4>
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
