import { useEffect, useMemo, useRef, useState } from 'react';
import {
  gemeenteProfiel, LANDELIJKE_BASIS, losProfielOp, MEEGELEVERDE_GEMEENTEN, PROFIEL_LABELS, normaliseerProvincie,
  type GebiedProfiel, type GemeenteProfiel, type LngLat, type ProfielRegels, type ProfielSleutel, type ProfielWaarde, type WaardeStatus,
} from '../../core';
import { api } from '../api';
import { Kaart, type KaartHandle, type TekenModus } from '../Kaart';
import { toonWaarde } from '../pdf';
import { AdresZoeker, Melding, StatusLabel, Veld, nieuweId } from '../ui';

type Codec = { naarTekst: (v: unknown) => string; vanTekst: (t: string) => unknown };
const getal: Codec = { naarTekst: (v) => String(v ?? ''), vanTekst: (t) => Number(t.replace(',', '.')) };
const tijdvakken: Codec = {
  naarTekst: (v) => ((v as [string, string][]) ?? []).map((x) => x.join('-')).join(', '),
  vanTekst: (t) => t.split(',').map((x) => x.trim()).filter(Boolean).map((x) => x.split('-').map((y) => y.trim()) as [string, string]),
};
const tekst: Codec = { naarTekst: (v) => String(v ?? ''), vanTekst: (t) => t };
const jaNee: Codec = { naarTekst: (v) => (v ? 'ja' : 'nee'), vanTekst: (t) => /^j/i.test(t) };
const regels: Codec = { naarTekst: (v) => ((v as string[]) ?? []).join('\n'), vanTekst: (t) => t.split('\n').map((x) => x.trim()).filter(Boolean) };
const december: Codec = {
  naarTekst: (v) => { const d = v as ProfielRegels['decemberstop']; return d ? `${d.van} t/m ${d.tot}${d.alleenWinkelgebied ? ' winkelgebied' : ''}` : 'geen'; },
  vanTekst: (t) => { const m = t.match(/(\d\d-\d\d)\s*t\/m\s*(\d\d-\d\d)/); return m ? { van: m[1], tot: m[2], alleenWinkelgebied: /winkel/i.test(t) } : null; },
};
const loket: Codec = {
  naarTekst: (v) => { const l = v as ProfielRegels['loket']; return `${l.naam}; ${l.url ?? ''}; ${l.viaMelvin ? 'melvin' : 'eigen loket'}`; },
  vanTekst: (t) => { const [naam, url, m] = t.split(';').map((x) => x.trim()); return { naam, url: url || undefined, viaMelvin: /melvin/i.test(m ?? naam) }; },
};
const evenementen: Codec = {
  naarTekst: (v) => ((v as ProfielRegels['evenementen']) ?? []).map((e) => `${e.naam}; ${e.van}; ${e.tot}; ${e.terugkerend ? 'jaarlijks' : 'eenmalig'}${e.gebied ? '; ' + e.gebied : ''}`).join('\n'),
  vanTekst: (t) => t.split('\n').map((r) => r.split(';').map((x) => x.trim())).filter((r) => r[0]).map(([naam, van, tot, soort, gebied]) => ({ naam, van, tot: tot || van, terugkerend: /jaar/i.test(soort ?? ''), gebied })),
};
const CODECS: Record<ProfielSleutel, Codec> = {
  aanvraagtermijnBuitenRijbaanDagen: getal, aanvraagtermijnRijbaanDagen: getal, werkbareUrenWerkdag: tijdvakken, werkbareUrenWeekend: tijdvakken, spitstijden: tijdvakken,
  hulpdienstVrijeBreedte: getal, hulpdienstVrijeHoogte: getal, maxOpenSleuf: getal, maxOpenSleufTweeKanten: getal, voetgangerMinBreedte: getal, voetgangerDraaicirkel: getal,
  hellingbaanVanafHoogteverschilCm: getal, fietserMinBreedteEenrichting: getal, fietserMinBreedteTweerichting: getal, rijbaanMinTweerichting: getal, rijbaanMinTweerichtingBus: getal,
  rijbaanMinEenStrook: getal, bordenMaxDagenVooraf: getal, decemberstop: december, verkeersbesluitVanafMaanden: getal, ovAfstemmingTermijnDagen: getal, evenementenTermijnWeken: getal,
  loket, verkeersregelaarsVerplichtBijVerkeerslichten: jaNee, tekeningformaat: tekst, evenementen, bijzonderheden: regels,
};
const HINTS: Partial<Record<ProfielSleutel, string>> = {
  werkbareUrenWerkdag: '09:00-16:00, 19:00-07:00', decemberstop: '11-15 t/m 12-31 winkelgebied, of: geen', loket: 'naam; url; melvin of eigen loket',
  evenementen: 'per regel: naam; van; tot; jaarlijks/eenmalig; gebied (datums MM-DD bij jaarlijks)',
};

interface GemeenteKeuze { code: string; naam: string; provincie?: string; centroide?: LngLat }

export function Profielen() {
  const [bronnen, setBronnen] = useState<{ gemeenten: Record<string, GemeenteProfiel>; gebieden: GebiedProfiel[] }>({ gemeenten: {}, gebieden: [] });
  const [keuze, setKeuze] = useState<GemeenteKeuze | null>(null);
  const [bewerk, setBewerk] = useState<ProfielSleutel | null>(null);
  const [concept, setConcept] = useState({ tekst: '', status: 'geverifieerd' as WaardeStatus, bronTitel: '', bronUrl: '', notitie: '' });
  const [fout, setFout] = useState('');
  const [tekenen, setTekenen] = useState<TekenModus>(null);
  const [gebiedNaam, setGebiedNaam] = useState('');
  const kaart = useRef<KaartHandle>(null);
  const laad = () => api.profielen().then(setBronnen).catch((e) => setFout(e.message));
  useEffect(() => { laad(); }, []);

  const opgelost = useMemo(() => (keuze ? losProfielOp({ gemeentecode: keuze.code, gemeentenaam: keuze.naam, provincie: keuze.provincie, wegbeheerder: 'G' }, bronnen) : null), [keuze, bronnen]);
  const gp = keuze ? gemeenteProfiel(keuze.code, bronnen) : undefined;
  const gebieden = bronnen.gebieden.filter((g) => g.gemeentecode === keuze?.code);
  const bekend = [...new Set([...Object.keys(MEEGELEVERDE_GEMEENTEN), ...Object.keys(bronnen.gemeenten)])].map((c) => gemeenteProfiel(c, bronnen)!).filter(Boolean);

  async function bewaarRegel() {
    if (!keuze || !bewerk) return;
    const huidig = bronnen.gemeenten[keuze.code] ?? { code: keuze.code, naam: keuze.naam, provincie: keuze.provincie, regels: {}, documenten: [] };
    const waarde: ProfielWaarde<unknown> = {
      waarde: CODECS[bewerk].vanTekst(concept.tekst), status: concept.status,
      bron: concept.bronTitel ? { titel: concept.bronTitel, url: concept.bronUrl || undefined, datum: new Date().toISOString().slice(0, 10) } : undefined,
      notitie: concept.notitie || undefined,
    };
    const nieuw: GemeenteProfiel = { ...huidig, naam: keuze.naam, provincie: keuze.provincie, regels: { ...huidig.regels, [bewerk]: waarde }, laatstGecontroleerd: new Date().toISOString().slice(0, 10) };
    await api.bewaarGemeente(nieuw);
    setBewerk(null);
    laad();
  }
  async function verwijderRegel(k: ProfielSleutel) {
    if (!keuze) return;
    const huidig = bronnen.gemeenten[keuze.code];
    if (!huidig?.regels[k]) return;
    const r = { ...huidig.regels };
    delete r[k];
    await api.bewaarGemeente({ ...huidig, regels: r });
    laad();
  }

  const zoekterm = keuze ? encodeURIComponent(`${keuze.naam} verkeersmaatregelen`) : '';
  return (
    <div className="pagina breed">
      <h1>Gemeenteprofielen</h1>
      <p className="hint">Elke gemeente heeft direct een werkend profiel: landelijke basis, dan provincie, dan gemeente, dan gebied. Vul per gemeente alleen de afwijkingen in, met bron en status. Bij een provinciale weg gelden de provinciale regels.</p>
      {fout && <Melding soort="fout">{fout}</Melding>}
      <div className="twee-kolom">
        <section>
          <div className="rij">
            <AdresZoeker placeholder="Zoek een gemeente" filter="type:gemeente" onKies={(r) => setKeuze({ code: (r.gemeentecode ?? '').replace(/^GM/, ''), naam: r.gemeentenaam ?? r.weergavenaam, provincie: normaliseerProvincie(r.provincienaam), centroide: r.centroide })} />
          </div>
          {keuze && opgelost && (
            <>
              <h2>{keuze.naam} <span className="hint">(code {keuze.code}, {keuze.provincie ?? 'provincie onbekend'})</span></h2>
              <p className="hint">
                Lokale regelgeving zoeken: <a href={`https://lokaleregelgeving.overheid.nl/`} target="_blank" rel="noreferrer">CVDR</a> ·{' '}
                <a href={`https://zoek.officielebekendmakingen.nl/`} target="_blank" rel="noreferrer">Gemeenteblad</a> (zoek op "{decodeURIComponent(zoekterm)}", "werk in uitvoering", "AVOI") ·{' '}
                Automatisch uitlezen met AI volgt in fase 2.
              </p>
              <table className="lijst regels">
                <thead><tr><th>Regel</th><th>Waarde</th><th>Laag</th><th>Status</th><th>Bron</th><th /></tr></thead>
                <tbody>
                  {(Object.keys(LANDELIJKE_BASIS) as ProfielSleutel[]).map((k) => {
                    const v = opgelost[k];
                    const eigen = Boolean(bronnen.gemeenten[keuze.code]?.regels[k]);
                    return (
                      <tr key={k}>
                        <td>{PROFIEL_LABELS[k]}</td>
                        <td>{toonWaarde(v.waarde)}{v.notitie && <div className="hint klein">{v.notitie}</div>}</td>
                        <td className="klein">{v.laagNaam}</td>
                        <td><StatusLabel s={v.status} /></td>
                        <td className="klein">{v.bron?.url ? <a href={v.bron.url} target="_blank" rel="noreferrer">{v.bron.titel}</a> : v.bron?.titel}{v.bron?.datum ? ` (${v.bron.datum})` : ''}</td>
                        <td className="acties">
                          <button onClick={() => { setBewerk(k); setConcept({ tekst: CODECS[k].naarTekst(v.waarde), status: v.laag === 'gemeente' ? v.status : 'geverifieerd', bronTitel: v.laag === 'gemeente' ? v.bron?.titel ?? '' : '', bronUrl: v.laag === 'gemeente' ? v.bron?.url ?? '' : '', notitie: '' }); }}>Lokaal vastleggen</button>
                          {eigen && <button className="link" onClick={() => verwijderRegel(k)}>terug naar basis</button>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
          {!keuze && (
            <>
              <h3>Gemeenten met eigen regels</h3>
              <ul className="compact">{bekend.map((g) => <li key={g.code}><button className="link" onClick={() => setKeuze({ code: g.code, naam: g.naam, provincie: g.provincie })}>{g.naam}</button> <span className="hint">{Object.keys(g.regels).length} regels{g.laatstGecontroleerd ? `, gecontroleerd ${g.laatstGecontroleerd}` : ''}</span></li>)}</ul>
            </>
          )}
        </section>
        <aside>
          {bewerk && keuze && (
            <div className="kaartje">
              <h3>{PROFIEL_LABELS[bewerk]} voor {keuze.naam}</h3>
              <Veld label="Waarde" hint={HINTS[bewerk]} breed>
                {['evenementen', 'bijzonderheden'].includes(bewerk) ? <textarea value={concept.tekst} onChange={(e) => setConcept({ ...concept, tekst: e.target.value })} /> : <input value={concept.tekst} onChange={(e) => setConcept({ ...concept, tekst: e.target.value })} />}
              </Veld>
              <Veld label="Status"><select value={concept.status} onChange={(e) => setConcept({ ...concept, status: e.target.value as WaardeStatus })}><option value="geverifieerd">Geverifieerd (geldende regeling of bevestigd)</option><option value="uitgelezen">Uitgelezen (nog niet nagekeken)</option></select></Veld>
              <Veld label="Bron (titel)" breed><input value={concept.bronTitel} onChange={(e) => setConcept({ ...concept, bronTitel: e.target.value })} placeholder="Bijv. Richtlijn verkeersmaatregelen 2025, art. 4" /></Veld>
              <Veld label="Bron (link)" breed><input value={concept.bronUrl} onChange={(e) => setConcept({ ...concept, bronUrl: e.target.value })} /></Veld>
              <Veld label="Notitie" breed><input value={concept.notitie} onChange={(e) => setConcept({ ...concept, notitie: e.target.value })} /></Veld>
              <div className="rij"><button className="primair" onClick={bewaarRegel}>Opslaan</button><button onClick={() => setBewerk(null)}>Annuleren</button></div>
            </div>
          )}
          {keuze && (
            <div className="kaartje">
              <h3>Gebieden met eigen regels</h3>
              <p className="hint">Bijv. centrum, markt of bedrijventerrein. Een gebied wint van de gemeentelijke regel.</p>
              <ul className="compact">{gebieden.map((g) => <li key={g.id}>{g.naam}: {Object.keys(g.regels).map((k) => PROFIEL_LABELS[k as ProfielSleutel]).join(', ') || 'geen regels'} <button className="link" onClick={async () => { await api.verwijderGebied(g.id); laad(); }}>verwijder</button></li>)}</ul>
              <div className="rij"><input placeholder="Naam gebied" value={gebiedNaam} onChange={(e) => setGebiedNaam(e.target.value)} /><button disabled={!gebiedNaam} onClick={() => setTekenen({ soort: 'polygoon', doel: 'gebied' })}>Teken gebied</button></div>
              <Kaart ref={kaart} hoogte={360} start={keuze.centroide ? { center: keuze.centroide, zoom: 13 } : undefined} gebieden={gebieden} tekenen={tekenen}
                onTekenAnnuleer={() => setTekenen(null)}
                onTekenKlaar={async (_d, pts) => {
                  setTekenen(null);
                  const werk = prompt('Werkbare uren op werkdagen in dit gebied (bijv. 06:00-10:00), leeg = niet afwijkend', '') ?? '';
                  const winkel = confirm('Is dit een winkelgebied met decemberstop 15-11 t/m 31-12?');
                  const r: GebiedProfiel['regels'] = {};
                  const bron = { titel: 'Handmatig vastgelegd gebied', datum: new Date().toISOString().slice(0, 10) };
                  if (werk.trim()) r.werkbareUrenWerkdag = { waarde: tijdvakken.vanTekst(werk) as [string, string][], status: 'uitgelezen', bron };
                  if (winkel) r.decemberstop = { waarde: { van: '11-15', tot: '12-31', alleenWinkelgebied: false }, status: 'uitgelezen', bron };
                  await api.bewaarGebied({ id: nieuweId(), gemeentecode: keuze.code, naam: gebiedNaam, polygoon: pts, regels: r });
                  setGebiedNaam('');
                  laad();
                }} />
            </div>
          )}
          {gp && gp.documenten.length > 0 && (
            <div className="kaartje"><h3>Documenten</h3><ul className="compact">{gp.documenten.map((d, i) => <li key={i}>{d.url ? <a href={d.url} target="_blank" rel="noreferrer">{d.titel}</a> : d.titel}</li>)}</ul></div>
          )}
        </aside>
      </div>
    </div>
  );
}
