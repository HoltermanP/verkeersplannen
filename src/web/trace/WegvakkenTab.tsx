import { useEffect, useMemo, useRef, useState } from 'react';
import { geldendType, moetHandmatig, typeCode, VELD_LABEL, type Invoerveld, type Maatregeltype, type Wegvak } from '../../core';
import { Kaart, type KaartHandle } from '../Kaart';
import { Melding } from '../ui';
import type { TraceTabProps } from '../paginas/TracePagina';
import { tapi } from './api';
import { codeVan, HANDMATIG_KLEUR, KenmerkWaarde, kleurVan, naamMaatregel, station, tijdNL, TypeKiezer, typeKleuren, useReviewtijd } from './gemeen';
import { useSessie } from './Sessie';

const STANDAARD: Maatregeltype = { auto: 'A0', fiets: 'F0', voet: 'V0' };

export function WegvakkenTab({ plan, zetPlan, bewerkbaar }: TraceTabProps) {
  const { trace, wegvakken } = plan;
  const sessie = useSessie();
  const kaart = useRef<KaartHandle>(null);
  const [gekozen, setGekozen] = useState<string | null>(null);
  const [bezig, setBezig] = useState('');
  const [fout, setFout] = useState('');
  const kleuren = useMemo(() => typeKleuren(wegvakken), [wegvakken]);
  const inReview = trace.status === 'in review' && sessie.heeft('reviewer');
  const w = wegvakken.find((x) => x.id === gekozen) ?? null;
  useReviewtijd(trace.id, 'wegvak', w?.id ?? null, inReview);
  useEffect(() => { if (trace.lijn.length >= 2) setTimeout(() => kaart.current?.zoomNaar(trace.lijn), 400); }, [trace.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function verwerk(vers: boolean) {
    setFout(''); setBezig('Bronnen ophalen (NWB, BGT, Wegkenmerkendatabase, OpenStreetMap) en tracé verwerken...');
    try { zetPlan(await tapi.verwerk(trace.id, vers)); } catch (e) { setFout((e as Error).message); }
    setBezig('');
  }
  const kies = (id: string) => {
    setGekozen(id);
    const x = wegvakken.find((v) => v.id === id);
    if (x) kaart.current?.zoomNaar(x.lijn, 120);
  };

  const handmatig = wegvakken.filter(moetHandmatig).length;
  const beoordeeld = wegvakken.filter((x) => x.beoordeeld).length;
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
            {bewerkbaar && <span className="rij">
              <button className="primair" disabled={!!bezig || trace.lijn.length < 2} onClick={() => verwerk(false)}>{wegvakken.length ? 'Opnieuw verwerken' : 'Tracé verwerken'}</button>
              {wegvakken.length > 0 && <button disabled={!!bezig} title="Haal de brongegevens opnieuw op in plaats van de bewaarde kopie te gebruiken" onClick={() => verwerk(true)}>Bronnen verversen</button>}
            </span>}
          </div>
          {bezig && <p className="hint">{bezig}</p>}
          {trace.verwerking && <p className="hint">Verwerkt op {tijdNL(trace.verwerking.op)} met beslistabel versie {trace.beslistabelVersie}. {wegvakken.length} wegvakken in {groepen} groepen, {kleuren.size} maatregeltypes{handmatig ? `, ${handmatig} handmatig te beoordelen` : ''}. {trace.status !== 'concept' && `Beoordeeld: ${beoordeeld} van ${wegvakken.length}.`}</p>}
          {!trace.verwerking && <p className="hint">Het tracé is nog niet verwerkt. Bij verwerken wordt het opgedeeld in wegvakken en krijgt elk wegvak een maatregeltype uit de beslistabel.</p>}
          {trace.verwerking?.meldingen.map((m, i) => <Melding key={i} soort={m.ernst === 'info' ? 'info' : m.ernst}><b>{m.bron}:</b> {m.tekst}</Melding>)}
        </div>
        {w && <Detail key={w.id} w={w} plan={plan} zetPlan={zetPlan} inReview={inReview} setFout={setFout} />}
        {wegvakken.length > 0 && (
          <div className="scrol" style={{ maxHeight: w ? 260 : 520 }}>
            <table className="lijst-tabel">
              <thead><tr><th>Nr</th><th>Van - tot</th><th>Straat</th><th>Beheerder</th><th>km/u</th><th>Type</th><th /></tr></thead>
              <tbody>
                {wegvakken.map((x) => (
                  <tr key={x.id} className={'klikbaar' + (x.id === gekozen ? ' gekozen' : '')} onClick={() => kies(x.id)}>
                    <td>{x.volgorde}</td>
                    <td>{station(x.van)} - {station(x.tot)}</td>
                    <td>{x.kenmerken.straat.waarde ?? '-'}</td>
                    <td>{x.kenmerken.wegbeheerder.waarde?.naam ?? '-'}</td>
                    <td>{x.kenmerken.maxSnelheid.waarde ?? '?'}</td>
                    <td><span className="type-vlek" style={{ background: kleurVan(x, kleuren) }} /><span className={moetHandmatig(x) ? 'handmatig' : ''}>{codeVan(x)}</span>{x.override && ' *'}</td>
                    <td>{x.beoordeeld && <span className="vink" title={`Beoordeeld door ${x.beoordeeld.naam}`}>✓</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {wegvakken.some((x) => x.override) && <p className="hint">* maatregeltype overschreven door de reviewer</p>}
      </aside>
    </div>
  );
}

function Detail({ w, plan, zetPlan, inReview, setFout }: { w: Wegvak; plan: TraceTabProps['plan']; zetPlan: TraceTabProps['zetPlan']; inReview: boolean; setFout: (s: string) => void }) {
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
        <dt>Intensiteit</dt><dd><KenmerkWaarde k={k.intensiteit} toon={(v) => `${v} mvt/u`} /></dd>
      </dl>
      <details>
        <summary>Verantwoording beslistabel ({c.regels.length} regels)</summary>
        <p className="hint">Gebruikte regels: {c.regels.join(', ') || 'geen'}. NWB-wegvakken: {w.nwbWegvakken.join(', ') || 'geen'}.</p>
        <dl className="kenmerken">
          {Object.entries(c.invoer).map(([veld, v]) => <div key={veld} style={{ display: 'contents' }}><dt>{VELD_LABEL[veld as Invoerveld] ?? veld}</dt><dd>{v === null ? <span className="handmatig">ontbreekt</span> : typeof v === 'boolean' ? jaNee(v) : String(v)}</dd></div>)}
        </dl>
      </details>
      {inReview && (
        <div style={{ marginTop: 8 }}>
          {!open && (
            <div className="rij">
              {!moetHandmatig(w) && !w.beoordeeld && <button className="primair" onClick={() => doe(() => tapi.beoordeelWegvak(plan.trace.id, w.id))}>Akkoord met {typeCode(type!)}</button>}
              {w.beoordeeld && <span className="vink">✓ beoordeeld door {w.beoordeeld.naam}</span>}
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
      )}
    </div>
  );
}
