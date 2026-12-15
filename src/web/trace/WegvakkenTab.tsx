import { useEffect, useMemo, useRef, useState } from 'react';
import { geldendType, moetHandmatig, typeCode, VELD_LABEL, type Invoerveld, type Maatregeltype, type Wegvak } from '../../core';
import { Kaart, type KaartHandle } from '../Kaart';
import { Melding } from '../ui';
import type { TraceTabProps } from '../paginas/TracePagina';
import { tapi } from './api';
import { codeVan, HANDMATIG_KLEUR, KenmerkWaarde, kleurVan, naamMaatregel, station, tijdNL, TypeKiezer, typeKleuren } from './gemeen';

const STANDAARD: Maatregeltype = { auto: 'A0', fiets: 'F0', voet: 'V0' };

export function WegvakkenTab({ plan, zetPlan }: TraceTabProps) {
  const { trace, wegvakken } = plan;
  const kaart = useRef<KaartHandle>(null);
  const [gekozen, setGekozen] = useState<string | null>(null);
  const [bezig, setBezig] = useState('');
  const [fout, setFout] = useState('');
  const kleuren = useMemo(() => typeKleuren(wegvakken), [wegvakken]);
  const w = wegvakken.find((x) => x.id === gekozen) ?? null;
  useEffect(() => { if (trace.lijn.length >= 2) setTimeout(() => kaart.current?.zoomNaar(trace.lijn), 400); }, [trace.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function verwerk(vers: boolean) {
    setFout(''); setBezig('Bronnen ophalen (NWB, BGT, Wegkenmerkendatabase, OpenStreetMap, NDW) en tracé verwerken...');
    try { zetPlan(await tapi.verwerk(trace.id, vers)); } catch (e) { setFout((e as Error).message); }
    setBezig('');
  }
  const kies = (id: string) => {
    setGekozen(id);
    const x = wegvakken.find((v) => v.id === id);
    if (x) kaart.current?.zoomNaar(x.lijn, 120);
  };

  const handmatig = wegvakken.filter(moetHandmatig).length;
  const groepen = new Set(wegvakken.map((x) => x.groep)).size;
  return (
    <div className="tab-inhoud twee-kolom kaart-links">
      <section>
        <Kaart
          ref={kaart}
          hoogte="calc(100vh - 300px)"
          start={trace.lijn.length ? { center: trace.lijn[0], zoom: 14 } : undefined}
          lijnen={wegvakken.length ? wegvakken.map((x) => ({ id: x.id, lijn: x.lijn, kleur: kleurVan(x, kleuren), breedte: 6, gekozen: x.id === gekozen })) : trace.lijn.length >= 2 ? [{ id: 'trace', lijn: trace.lijn, kleur: '#888', breedte: 3 }] : []}
          onLijnKlik={kies}
        />
        <div className="legenda-rij">
          {[...kleuren].map(([code, kleur]) => <span key={code}><span className="type-vlek" style={{ background: kleur }} />{code}</span>)}
          {handmatig > 0 && <span><span className="type-vlek" style={{ background: HANDMATIG_KLEUR }} />handmatig beoordelen</span>}
        </div>
      </section>
      <aside>
        {fout && <Melding soort="fout">{fout}</Melding>}
        <div className="kaartje">
          <div className="rij tussen">
            <h3 style={{ margin: 0 }}>Wegvakken</h3>
            <span className="rij">
              <button className="primair" disabled={!!bezig || trace.lijn.length < 2} onClick={() => verwerk(false)}>{wegvakken.length ? 'Opnieuw verwerken' : 'Tracé verwerken'}</button>
              {wegvakken.length > 0 && <button disabled={!!bezig} title="Haal de brongegevens opnieuw op in plaats van de bewaarde kopie te gebruiken" onClick={() => verwerk(true)}>Bronnen verversen</button>}
            </span>
          </div>
          {bezig && <p className="hint">{bezig}</p>}
          {trace.verwerking && <p className="hint">Verwerkt op {tijdNL(trace.verwerking.op)} met beslistabel versie {trace.beslistabelVersie}. {wegvakken.length} wegvakken in {groepen} groepen, {kleuren.size} maatregeltypes{handmatig ? `, ${handmatig} handmatig te beoordelen` : ''}.</p>}
          {!trace.verwerking && <p className="hint">Het tracé is nog niet verwerkt. Bij verwerken wordt het opgedeeld in wegvakken en krijgt elk wegvak een maatregeltype uit de beslistabel.</p>}
          {trace.verwerking?.meldingen.map((m, i) => <Melding key={i} soort={m.ernst === 'info' ? 'info' : m.ernst}><b>{m.bron}:</b> {m.tekst}</Melding>)}
        </div>
        {w && <Detail key={w.id} w={w} plan={plan} zetPlan={zetPlan} setFout={setFout} />}
        {wegvakken.length > 0 && (
          <div className="scrol" style={{ maxHeight: w ? 260 : 520 }}>
            <table className="lijst-tabel">
              <thead><tr><th>Nr</th><th>Van - tot</th><th>Straat</th><th>Beheerder</th><th>km/u</th><th>Type</th></tr></thead>
              <tbody>
                {wegvakken.map((x) => (
                  <tr key={x.id} className={'klikbaar' + (x.id === gekozen ? ' gekozen' : '')} onClick={() => kies(x.id)}>
                    <td>{x.volgorde}</td>
                    <td>{station(x.van)} - {station(x.tot)}</td>
                    <td>{x.kenmerken.straat.waarde ?? '-'}</td>
                    <td>{x.kenmerken.wegbeheerder.waarde?.naam ?? '-'}</td>
                    <td>{x.kenmerken.maxSnelheid.waarde ?? '?'}</td>
                    <td><span className="type-vlek" style={{ background: kleurVan(x, kleuren) }} /><span className={moetHandmatig(x) ? 'handmatig' : ''}>{codeVan(x)}</span>{x.override && ' *'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {wegvakken.some((x) => x.override) && <p className="hint">* maatregeltype met de hand gekozen</p>}
      </aside>
    </div>
  );
}

/** Telling invoeren in plaats van het kental: de drempels voor voorrangsregeling, verkeerslichten en fietsers op de rijbaan hangen aan de intensiteit. */
function TellingInvoer({ w, doe }: { w: Wegvak; doe: (b: { intensiteit: number | null; vrachtAandeel?: number | null; bron?: string; heleStraat?: boolean }) => Promise<void> }) {
  const t = w.telling;
  const [open, setOpen] = useState(false);
  const [intensiteit, setIntensiteit] = useState(t ? String(t.intensiteit) : '');
  const [vracht, setVracht] = useState(t && t.vrachtAandeel !== null ? String(Math.round(t.vrachtAandeel * 100)) : '');
  const [bron, setBron] = useState(t?.bron ?? '');
  const [heleStraat, setHeleStraat] = useState(true);
  const i = Number(intensiteit.replace(',', '.')), v = vracht.trim() === '' ? null : Number(vracht.replace(',', '.')) / 100;
  const geldig = i >= 1 && i <= 20000 && (v === null || (v >= 0 && v <= 1)) && bron.trim().length >= 3;
  if (!open) {
    return (
      <p className="hint">
        {t ? `Telling ingevoerd door ${t.naam} op ${tijdNL(t.op)}: ${t.bron}. ` : 'Intensiteit en vrachtaandeel zijn kentallen per wegcategorie. '}
        <button onClick={() => setOpen(true)}>{t ? 'Telling wijzigen' : 'Telling invoeren'}</button>
        {t && <> <button onClick={() => doe({ intensiteit: null, heleStraat })}>Terug naar kental</button></>}
      </p>
    );
  }
  return (
    <div className="kaartje" style={{ margin: '8px 0' }}>
      <div className="rij">
        <label>Intensiteit maatgevend uur, beide richtingen (mvt/u) <input type="number" min={1} max={20000} value={intensiteit} onChange={(e) => setIntensiteit(e.target.value)} style={{ width: 90 }} /></label>
        <label>Vracht (%) <input type="number" min={0} max={100} placeholder="kental" value={vracht} onChange={(e) => setVracht(e.target.value)} style={{ width: 70 }} /></label>
      </div>
      <input className="toelichting" placeholder="Herkomst (verplicht): bijvoorbeeld telling gemeente, datum, of verkeersmodel" value={bron} onChange={(e) => setBron(e.target.value)} />
      {w.kenmerken.straat.waarde && <label className="vinkjes"><input type="checkbox" checked={heleStraat} onChange={(e) => setHeleStraat(e.target.checked)} /> Ook voor de andere wegvakken van {w.kenmerken.straat.waarde}</label>}
      <div className="rij">
        <button className="primair" disabled={!geldig} onClick={async () => { await doe({ intensiteit: i, vrachtAandeel: v, bron, heleStraat }); setOpen(false); }}>Telling vastleggen en opnieuw classificeren</button>
        <button onClick={() => setOpen(false)}>Annuleren</button>
      </div>
    </div>
  );
}

function Detail({ w, plan, zetPlan, setFout }: { w: Wegvak; plan: TraceTabProps['plan']; zetPlan: TraceTabProps['zetPlan']; setFout: (s: string) => void }) {
  const k = w.kenmerken, c = w.classificatie;
  const type = geldendType(w);
  const [nieuw, setNieuw] = useState<Maatregeltype>(type ?? STANDAARD);
  const [toelichting, setToelichting] = useState('');
  const [open, setOpen] = useState(moetHandmatig(w));
  const doe = async (f: () => Promise<TraceTabProps['plan']>) => { setFout(''); try { zetPlan(await f()); setOpen(false); setToelichting(''); } catch (e) { setFout((e as Error).message); } };
  const jaNee = (b: boolean) => (b ? 'ja' : 'nee');
  const m = (n: number) => `${n.toLocaleString('nl-NL', { maximumFractionDigits: 1 })} m`;
  return (
    <div className="kaartje">
      <h3>Wegvak {w.volgorde}: {k.straat.waarde ?? 'onbekende straat'} <span className="hint">{station(w.van)} - {station(w.tot)} ({Math.round(w.tot - w.van)} m)</span></h3>
      {moetHandmatig(w)
        ? <Melding soort="waarschuwing"><b>Handmatig beoordelen.</b> {c.handmatig.join(' ') || 'Geen passende regel in de beslistabel.'}</Melding>
        : <p><b>{typeCode(type!)}</b>: {naamMaatregel(type!.auto)}; {naamMaatregel(type!.fiets).toLowerCase()}; {naamMaatregel(type!.voet).toLowerCase()}.{c.afsluiting && ' Omleiding nodig.'}</p>}
      {w.override && <Melding soort="info">Overschreven door {w.override.naam} op {tijdNL(w.override.op)}{c.voorstel ? ` (voorstel was ${typeCode(c.voorstel)})` : ''}: {w.override.toelichting}</Melding>}
      {c.plaatshouders.length > 0 && <Melding soort="waarschuwing">Dit voorstel leunt op regels die nog niet zijn geverifieerd: {c.plaatshouders.join(', ')}.</Melding>}
      {c.opmerkingen?.map((o, i) => <p key={i} className="hint">{o}</p>)}
      <dl className="kenmerken">
        <dt>Wegbeheerder</dt><dd><KenmerkWaarde k={k.wegbeheerder} toon={(v) => v.naam} /></dd>
        <dt>Gemeente</dt><dd><KenmerkWaarde k={k.gemeente} /></dd>
        <dt>Wegtype</dt><dd><KenmerkWaarde k={k.wegtype} /></dd>
        <dt>Max. snelheid</dt><dd><KenmerkWaarde k={k.maxSnelheid} toon={(v) => `${v} km/u`} /></dd>
        <dt>Bebouwde kom</dt><dd><KenmerkWaarde k={k.binnenKom} toon={(v) => (v ? 'binnen' : 'buiten')} /></dd>
        <dt>Rijbaanbreedte</dt><dd><KenmerkWaarde k={k.rijbaanBreedte} toon={m} /></dd>
        <dt>Fietspad / voetpad</dt><dd><KenmerkWaarde k={k.fietspad} toon={jaNee} /> / <KenmerkWaarde k={k.voetpad} toon={jaNee} /></dd>
        <dt>Sleuf ligt in</dt><dd><KenmerkWaarde k={k.sleufpositie} /></dd>
        <dt>Afstand tot rijbaan</dt><dd><KenmerkWaarde k={k.afstandTotRijbaan} toon={m} /> (rijbaan <KenmerkWaarde k={k.rijbaanZijde} /> van de sleuf)</dd>
        <dt>Diepte in rijbaan</dt><dd><KenmerkWaarde k={k.diepteInRijbaan} toon={m} /></dd>
        <dt>Buslijn</dt><dd><KenmerkWaarde k={k.busroute} toon={jaNee} /></dd>
        {k.eenrichting && <><dt>Rijrichting</dt><dd><KenmerkWaarde k={k.eenrichting} toon={(v) => (v ? 'eenrichtingsverkeer' : 'beide richtingen')} />{k.rijstroken && k.rijstroken.waarde !== null && <>, <KenmerkWaarde k={k.rijstroken} toon={(v) => `${v} rijstrook${v === 1 ? '' : 'en'}`} /></>}</dd></>}
        {k.fietsstrook && <><dt>Fietsstrook</dt><dd><KenmerkWaarde k={k.fietsstrook} toon={jaNee} /></dd></>}
        {k.parkeerBreedte && <><dt>Parkeerstrook</dt><dd><KenmerkWaarde k={k.parkeerBreedte} toon={(v) => (v ? `${m(v)} aan de werkzijde` : 'geen aan de werkzijde')} /></dd></>}
        <dt>Intensiteit</dt><dd><KenmerkWaarde k={k.intensiteit} toon={(v) => `${v} mvt/u`} />, vracht <KenmerkWaarde k={k.vrachtAandeel} toon={(v) => `${Math.round(v * 100)}%`} /></dd>
      </dl>
      <TellingInvoer w={w} doe={(b) => doe(() => tapi.telling(plan.trace.id, w.id, b))} />
      <details>
        <summary>Verantwoording beslistabel ({c.regels.length} regels)</summary>
        <p className="hint">Gebruikte regels: {c.regels.join(', ') || 'geen'}. NWB-wegvakken: {w.nwbWegvakken.join(', ') || 'geen'}.</p>
        <dl className="kenmerken">
          {Object.entries(c.invoer).map(([veld, v]) => <div key={veld} style={{ display: 'contents' }}><dt>{VELD_LABEL[veld as Invoerveld] ?? veld}</dt><dd>{v === null ? <span className="handmatig">ontbreekt</span> : typeof v === 'boolean' ? jaNee(v) : String(v)}</dd></div>)}
        </dl>
      </details>
      <div style={{ marginTop: 8 }}>
          {!open && (
            <div className="rij">
              <button onClick={() => setOpen(true)}>Type overschrijven</button>
              {w.override && <button onClick={() => { const t = prompt('Toelichting bij het intrekken van de override'); if (t) doe(() => tapi.overschrijf(plan.trace.id, w.id, { type: null, toelichting: t })); }}>Override intrekken</button>}
            </div>
          )}
          {open && (
            <div>
              <TypeKiezer waarde={nieuw} onChange={setNieuw} />
              <textarea className="toelichting" placeholder="Toelichting (verplicht): waarom dit maatregeltype?" value={toelichting} onChange={(e) => setToelichting(e.target.value)} />
              <div className="rij">
                <button className="primair" disabled={toelichting.trim().length < 5} onClick={() => doe(() => tapi.overschrijf(plan.trace.id, w.id, { type: nieuw, toelichting }))}>Vastleggen als {typeCode(nieuw)}</button>
                <button onClick={() => setOpen(false)}>Annuleren</button>
              </div>
            </div>
          )}
      </div>
    </div>
  );
}
