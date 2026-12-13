import { useEffect, useState } from 'react';
import { aanvraaggegevens, bewonersbrief, datumKort, euro, materiaalKosten, naarDXF, planeisenTelling, projectVerschillen, samenvatting, toetsPlaneisen, type Instellingen, type Levering, type Project, type ProjectStatus } from '../../core';
import { api } from '../api';
import type { TabProps } from '../paginas/ProjectPagina';
import { download, maakBewonersbriefPdf, maakVerkeersplanPdf } from '../pdf';
import type { Ondergrond } from '../pdok';
import { Melding, Veld } from '../ui';
import { FactuurKaart, useFactuur } from './FactuurKaart';
import { leverMail, maakLeverpakket, materiaalstaatXlsx, uitersteIndiendatum } from '../leverpakket';

const volgordeStatus = (s: string) => ['ontbreekt', 'handmatig', 'voldaan', 'n.v.t.'].indexOf(s);
const STATUSSEN: ProjectStatus[] = ['intake', 'in uitwerking', 'ter controle', 'geleverd', 'ingediend', 'goedgekeurd', 'afgekeurd', 'uitgevoerd'];
const vandaag = () => new Date().toISOString().slice(0, 10);

export function OutputTab({ project, wijzig, plan, klant }: TabProps) {
  const [bezig, setBezig] = useState('');
  const [fout, setFout] = useState('');
  const [ondergrond, setOndergrond] = useState<Ondergrond>('bgt');
  const [metBestaand, setMetBestaand] = useState(true);
  const [historie, setHistorie] = useState<{ id: number; opgeslagen: string }[]>([]);
  const [omschrijving, setOmschrijving] = useState('');
  const [factuurMelding, setFactuurMelding] = useState('');
  const factuur = useFactuur(project, klant, plan);
  const [inst, setInst] = useState<Instellingen | null>(null);
  // stand bij het afsluiten van de vorige versie: basis voor de wijzigingslijst van de huidige
  const [vorige, setVorige] = useState<Project | null>(null);
  const [verschil, setVerschil] = useState<{ titel: string; regels: string[] } | null>(null);
  const versieNr = project.versies.at(-1)?.nummer ?? 1;
  useEffect(() => { api.historie(project.id).then(setHistorie).catch(() => {}); api.instellingen().then(setInst).catch(() => {}); }, [project.id]);
  useEffect(() => {
    setVorige(null);
    if (versieNr > 1) api.versieStand(project.id, versieNr - 1).then(setVorige).catch(() => {});
  }, [project.id, versieNr]);
  const wijzigingen = vorige ? projectVerschillen(vorige, project) : undefined;
  const prijzen = inst?.materiaalprijzen ?? {};
  const mk = materiaalKosten(plan, prijzen);
  const uiterst = uitersteIndiendatum(plan);
  const zetLevering = (v: Partial<Levering>) => wijzig((p) => ({ ...p, levering: { ...p.levering, ...v } }));
  const pdfOpties = { ondergrond, metBestaand, wijzigingen };

  async function nieuweVersie() {
    // de huidige versie is hiermee af: leg de stand vast en bewaar wat erin is gewijzigd
    await api.bewaarVersieStand(project.id, versieNr, project);
    wijzig((p) => ({ ...p, versies: [...p.versies.map((v) => (v.nummer === versieNr && wijzigingen ? { ...v, wijzigingen } : v)), { nummer: versieNr + 1, datum: vandaag(), omschrijving: omschrijving || 'Revisie' }] }));
    setOmschrijving('');
  }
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
        {totaal.fout > 0 ? <Melding soort="fout">De regelcontrole meldt {totaal.fout} fout(en). Los deze op of licht ze toe voordat je het plan levert.</Melding>
          : <Melding soort="ok">Geen harde fouten in de regelcontrole; {totaal.waarschuwing} aandachtspunten.</Melding>}
        {fout && <Melding soort="fout">{fout}</Melding>}
        <div className="kaartje">
          <h3>Verkeersplan (PDF)</h3>
          <p className="hint">Voorblad, bestaande situatie, maatregeltekening per fase (A3 op ronde schaal, borden vergroot met aanhaallijn, dwarsprofiel, maatvoering, opmerkingen, versietabel en akkoordvak), omleidingstekening met genummerde routeborden, toelichting, toets aan eisen en aan indieningseisen, planning, stakeholders, materiaallijst, checklist en aanvraaggegevens.</p>
          <div className="rij">
            <Veld label="Ondergrond tekening"><select value={ondergrond} onChange={(e) => setOndergrond(e.target.value as Ondergrond)}><option value="bgt">BGT</option><option value="luchtfoto">Luchtfoto</option><option value="grijs">Kaart grijs</option><option value="brt">Kaart</option></select></Veld>
            <label><input type="checkbox" checked={metBestaand} onChange={(e) => setMetBestaand(e.target.checked)} /> Met bestaande situatie</label>
            <button className="primair" disabled={!!bezig} onClick={() => doe('PDF', async () => {
              download(await maakVerkeersplanPdf(project, klant, plan, pdfOpties), bestandsnaam('pdf'));
              // het plan is geleverd: maak direct de factuur (alleen als die er nog niet is)
              if (!factuur.factuur) { const f = await factuur.maak(); if (f) setFactuurMelding(`Factuur ${f.nummer} is aangemaakt als concept. Controleer hem hieronder en download de PDF.`); }
            })}>{bezig === 'PDF' ? 'PDF maken (kaarten laden)...' : 'Download verkeersplan'}</button>
          </div>
        </div>
        <div className="kaartje">
          <h3>Leverpakket voor de klant</h3>
          <p className="hint">Eén zip met het verkeersplan, de bewonersbrief per fase, de tekening als DXF, de materiaalstaat (Excel), de aanvraaggegevens en een leesmij met loket en uiterste indiendatum. De klant dient hiermee zelf in.</p>
          <div className="rij">
            <button className="primair" disabled={!!bezig} onClick={() => doe('Leverpakket', async () => download(await maakLeverpakket(project, klant, plan, pdfOpties, prijzen), bestandsnaam('zip', '_leverpakket')))}>{bezig === 'Leverpakket' ? 'Pakket maken (kaarten laden)...' : 'Download leverpakket (zip)'}</button>
            <a className="knop" href={leverMail(project, klant, plan)}>Conceptmail aan klant</a>
          </div>
          <p className="hint">De mail opent in je eigen mailprogramma{klant?.email ? ` (aan ${klant.email})` : '; bij de klant is nog geen e-mailadres ingevuld'}. Voeg de zip zelf als bijlage toe.</p>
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
          <div className="rij tussen"><h3>Materiaalstaat met kosten</h3><button disabled={!mk.regels.length} onClick={() => download(materiaalstaatXlsx(project, plan, prijzen), bestandsnaam('xlsx', '_materiaalstaat'))}>Download Excel</button></div>
          {mk.regels.length === 0 ? <p className="hint">Nog geen materiaal: er zijn geen borden of afzetmaterialen geplaatst.</p> : (
            <table className="lijst">
              <thead><tr><th>Fase</th><th>Omschrijving</th><th className="rechts">Aantal</th><th className="rechts">Dagen</th><th className="rechts">Prijs per dag</th><th className="rechts">Kosten</th></tr></thead>
              <tbody>
                {mk.regels.map((r, i) => <tr key={i}><td>{r.fase}</td><td>{r.omschrijving}{r.code ? ` (${r.code})` : ''}</td><td className="rechts">{r.aantal} {r.eenheid}</td><td className="rechts">{r.eenheid === 'dienst' ? '' : r.dagen}</td><td className="rechts">{r.prijs === null ? '-' : euro(r.prijs)}</td><td className="rechts">{r.kosten === null || r.prijs === null ? '-' : euro(r.kosten)}</td></tr>)}
                <tr><td colSpan={5}><b>Totaal huur excl. btw</b>{mk.zonderPrijs.length ? ` (zonder ${mk.zonderPrijs.length} post(en) zonder prijs)` : ''}</td><td className="rechts"><b>{euro(mk.totaal)}</b></td></tr>
              </tbody>
            </table>
          )}
          <p className="hint">Huurdagen = kalenderdagen van de fase. Prijzen per stuk per dag vul je in op de pagina Tarieven{mk.zonderPrijs.length ? `; nog zonder prijs: ${mk.zonderPrijs.join(', ')}` : ''}.</p>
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
          <h3>Status en levering</h3>
          <Veld label="Status"><select value={project.status} onChange={(e) => wijzig((p) => ({ ...p, status: e.target.value as ProjectStatus }))}>{STATUSSEN.map((s) => <option key={s}>{s}</option>)}</select></Veld>
          <div className="rij">
            <Veld label="Geleverd aan klant op"><input type="date" value={project.levering?.geleverdOp ?? ''} onChange={(e) => zetLevering({ geleverdOp: e.target.value || undefined })} /></Veld>
            {!project.levering?.geleverdOp && <button onClick={() => wijzig((p) => ({ ...p, status: 'geleverd', levering: { ...p.levering, geleverdOp: vandaag() } }))}>Vandaag geleverd</button>}
          </div>
          {uiterst && <p className="hint">Aanvraagtermijn {uiterst.termijn} dagen: de aanvraag moet uiterlijk {datumKort(uiterst.datum)} bij {plan.profiel.loket.waarde.naam} liggen voor een start op {datumKort(uiterst.start)}{uiterst.datum < vandaag() && !project.levering?.ingediendOp ? ' (die datum is voorbij)' : ''}. {plan.profiel.loket.waarde.url ? <a href={plan.profiel.loket.waarde.url} target="_blank" rel="noreferrer">Loket openen</a> : null}</p>}
          <details open={!!(project.levering?.ingediendOp || project.reactieWegbeheerder)}>
            <summary>Indienen en besluit volgen (optioneel)</summary>
            <p className="hint">De klant dient in principe zelf in. Vul dit alleen in als je het vervolg bijhoudt of zelf indient.</p>
            <div className="raster">
              <Veld label="Ingediend door"><select value={project.levering?.indiener ?? 'klant'} onChange={(e) => zetLevering({ indiener: e.target.value as Levering['indiener'] })}><option value="klant">Klant</option><option value="wij">Wij</option></select></Veld>
              <Veld label="Ingediend op"><input type="date" value={project.levering?.ingediendOp ?? ''} onChange={(e) => zetLevering({ ingediendOp: e.target.value || undefined })} /></Veld>
              <Veld label="Besluit op"><input type="date" value={project.levering?.besluitOp ?? ''} onChange={(e) => zetLevering({ besluitOp: e.target.value || undefined })} /></Veld>
            </div>
            <Veld label="Reactie wegbeheerder" hint="Opmerkingen en afkeuringen; neem lokale eisen ook op in het gemeenteprofiel" breed>
              <textarea value={project.reactieWegbeheerder ?? ''} onChange={(e) => wijzig((p) => ({ ...p, reactieWegbeheerder: e.target.value }))} />
            </Veld>
          </details>
        </div>
        <div className="kaartje">
          <h3>Versies</h3>
          <ul className="compact">{project.versies.map((v) => <li key={v.nummer}>v{v.nummer} · {datumKort(v.datum)} · {v.omschrijving}{v.wijzigingen?.length ? <button className="link" onClick={() => setVerschil({ titel: `Gewijzigd in versie ${v.nummer}`, regels: v.wijzigingen! })}>{v.wijzigingen.length} wijziging(en)</button> : null}</li>)}</ul>
          {wijzigingen && (
            <details open={wijzigingen.length > 0 && wijzigingen.length <= 8}>
              <summary>Gewijzigd in versie {versieNr} ten opzichte van versie {versieNr - 1}: {wijzigingen.length}</summary>
              {wijzigingen.length ? <ul className="compact">{wijzigingen.map((w, i) => <li key={i}>{w}</li>)}</ul> : <p className="hint">Nog niets gewijzigd.</p>}
              <p className="hint">Deze lijst komt in de PDF onder Versies en wijzigingen.</p>
            </details>
          )}
          <div className="rij"><input placeholder="Omschrijving wijziging" value={omschrijving} onChange={(e) => setOmschrijving(e.target.value)} />
            <button onClick={() => doe('Nieuwe versie', nieuweVersie)}>Nieuwe versie</button>
          </div>
          <p className="hint">Een nieuwe versie legt de huidige stand vast als versie {versieNr}; wat je daarna wijzigt, komt in de wijzigingslijst van versie {versieNr + 1}.</p>
          {verschil && <Melding soort="info"><b>{verschil.titel}</b> <button className="link" onClick={() => setVerschil(null)}>sluiten</button>{verschil.regels.length ? <ul className="compact">{verschil.regels.map((w, i) => <li key={i}>{w}</li>)}</ul> : <div>Geen verschillen met de huidige stand.</div>}</Melding>}
          <details><summary>Automatisch opgeslagen tussenversies ({historie.length})</summary>
            <ul className="compact">{historie.slice(0, 30).map((h) => <li key={h.id}>{new Date(h.opgeslagen).toLocaleString('nl-NL')} <button className="link" onClick={async () => { const v = await api.historieVersie(project.id, h.id); setVerschil({ titel: `Van de tussenversie van ${new Date(h.opgeslagen).toLocaleString('nl-NL')} naar nu`, regels: projectVerschillen(v, project) }); }}>verschil</button> <button className="link" onClick={async () => { if (confirm('Deze tussenversie terugzetten?')) { const v = await api.historieVersie(project.id, h.id); wijzig(() => v); } }}>terugzetten</button></li>)}</ul>
          </details>
        </div>
      </aside>
    </div>
  );
}
