import { useEffect, useMemo, useRef, useState } from 'react';
import {
  aanloopMeldingen, afstandTekst, autoOmleidingNodig, BORDEN, DOELGROEP_NAAM, geldendType, KNELPUNT_SOORTEN, knelpuntSymbolen, kruisingenVan, omleidingSleutel, SYMBOOL_NAMEN, symboolOmschrijving, tekenbasis, typeCode,
  type Knelpunt, type KnelpuntSoort, type KruisingMethode, type Maatregeltype, type Symbool, type SymboolType,
} from '../../core';
import { Kaart, type KaartHandle } from '../Kaart';
import { berekenOmleiding } from '../omleiding';
import { symboolSvg } from '../symboolgrafiek';
import { Melding, nieuweId } from '../ui';
import type { TraceTabProps } from '../paginas/TracePagina';
import { tapi, type Plan } from './api';
import { KNELPUNT_KLEUR, KNELPUNT_NAAM, naamMaatregel, station, tijdNL, TypeKiezer, useReviewtijd } from './gemeen';
import { useSessie } from './Sessie';

const PALET: { type: SymboolType; code?: string }[] = [
  ...Object.keys(BORDEN).map((code) => ({ type: 'bord' as const, code })),
  ...(['baken', 'afzethek', 'schrikhek', 'barrier', 'verkeerslicht', 'verkeersregelaar', 'pijlwagen', 'flitslicht', 'rijplaat', 'loopplank', 'tekst'] as SymboolType[]).map((type) => ({ type })),
];

/** Maatregel die bij een knelpunt geldt: de eigen (aangepaste) maatregel, anders die van het wegvak. */
export function maatregelVan(k: Knelpunt, plan: Plan): Maatregeltype | null {
  const w = plan.wegvakken.find((x) => x.id === k.wegvakId);
  return k.maatregel ?? (w ? geldendType(w) : null);
}
/** Symbolen van de detailtekening: de bewaarde aanpassing, anders de automatische plaatsing. */
export function symbolenVan(k: Knelpunt, plan: Plan): Symbool[] {
  if (k.symbolen.length || k.aangepast) return k.symbolen;
  const m = maatregelVan(k, plan);
  return m ? knelpuntSymbolen(k, plan.wegvakken.find((x) => x.id === k.wegvakId), plan.trace.invoer, m) : [];
}

export function KnelpuntenTab({ plan, zetPlan, wijzig, bewerkbaar }: TraceTabProps) {
  const { trace, knelpunten } = plan;
  const sessie = useSessie();
  const kaart = useRef<KaartHandle>(null);
  const [gekozen, setGekozen] = useState<string | null>(null);
  const [filter, setFilter] = useState<Set<KnelpuntSoort>>(new Set(KNELPUNT_SOORTEN.filter((s) => s !== 'inrit')));
  const [fout, setFout] = useState('');
  const [bezig, setBezig] = useState('');
  const inReview = trace.status === 'in review' && sessie.heeft('reviewer');
  const k = knelpunten.find((x) => x.id === gekozen) ?? null;
  useReviewtijd(trace.id, 'knelpunt', k?.id ?? null, inReview);
  useEffect(() => { if (trace.lijn.length >= 2) setTimeout(() => kaart.current?.zoomNaar(trace.lijn), 400); }, [trace.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const kruisingen = useMemo(() => kruisingenVan(knelpunten), [knelpunten]);
  const aantallen = useMemo(() => { const m = new Map<KnelpuntSoort, number>(); for (const x of knelpunten) m.set(x.soort, (m.get(x.soort) ?? 0) + 1); return m; }, [knelpunten]);
  if (!trace.verwerking) return <div className="tab-inhoud"><Melding>Verwerk eerst het tracé (tabblad Wegvakken).</Melding></div>;

  const zichtbaar = knelpunten.filter((x) => filter.has(x.soort));
  async function zetMethode(sleutel: string, methode: KruisingMethode) {
    setFout(''); setBezig('Knelpunten en fasering opnieuw bepalen...');
    try {
      await wijzig({ methodes: { ...trace.methodes, [sleutel]: methode } });
      zetPlan(await tapi.verwerk(trace.id));
    } catch (e) { setFout((e as Error).message); }
    setBezig('');
  }
  const kies = (id: string) => { setGekozen(id); };

  if (k) return <Detail key={k.id} k={k} plan={plan} zetPlan={zetPlan} terug={() => setGekozen(null)} magAanpassen={(trace.status === 'concept' && bewerkbaar) || inReview} inReview={inReview} volgende={(() => { const i = zichtbaar.findIndex((x) => x.id === k.id); return zichtbaar[i + 1]?.id ?? null; })()} kies={kies} />;

  return (
    <div className="tab-inhoud twee-kolom kaart-links">
      <section>
        <Kaart
          ref={kaart}
          hoogte="calc(100vh - 280px)"
          start={{ center: trace.lijn[0], zoom: 14 }}
          lijnen={[{ id: 'trace', lijn: trace.lijn, kleur: '#444', breedte: 3 }]}
          markeringen={zichtbaar.map((x) => ({ id: x.id, positie: x.positie, kleur: KNELPUNT_KLEUR[x.soort] }))}
          onMarkeringKlik={kies}
        />
        <div className="legenda-rij">
          {KNELPUNT_SOORTEN.filter((s) => aantallen.has(s)).map((s) => (
            <label key={s}><input type="checkbox" checked={filter.has(s)} onChange={() => { const n = new Set(filter); if (n.has(s)) n.delete(s); else n.add(s); setFilter(n); }} /> <span className="type-vlek" style={{ background: KNELPUNT_KLEUR[s], borderRadius: 6 }} />{KNELPUNT_NAAM[s]} ({aantallen.get(s)})</label>
          ))}
        </div>
      </section>
      <aside>
        {fout && <Melding soort="fout">{fout}</Melding>}
        <div className="kaartje">
          <h3>Wegkruisingen: open ontgraving of boring</h3>
          {bezig && <p className="hint">{bezig}</p>}
          {!kruisingen.length && <p className="hint">Het tracé kruist geen wegen.</p>}
          <table className="lijst-tabel"><tbody>
            {kruisingen.map((x) => (
              <tr key={x.sleutel}>
                <td>{station(x.station)}</td><td>{x.naam}</td>
                <td><select disabled={!bewerkbaar || !!bezig} value={x.methode} onChange={(e) => zetMethode(x.sleutel, e.target.value as KruisingMethode)}><option value="open">Open ontgraving</option><option value="boring">Boring</option></select></td>
              </tr>
            ))}
          </tbody></table>
          <p className="hint">Bij een boring komen er een pers- en een ontvangstkuip als knelpunt; de kruisende weg blijft open.</p>
        </div>
        <div className="scrol" style={{ maxHeight: 420 }}>
          <table className="lijst-tabel">
            <thead><tr><th>Station</th><th>Knelpunt</th><th>Beheerder</th><th /></tr></thead>
            <tbody>
              {zichtbaar.map((x) => (
                <tr key={x.id} className="klikbaar" onClick={() => kies(x.id)}>
                  <td>{station(x.station)}</td>
                  <td><span className="type-vlek" style={{ background: KNELPUNT_KLEUR[x.soort], borderRadius: 6 }} />{x.naam}{x.aangepast && ' *'}</td>
                  <td>{x.wegbeheerder}</td>
                  <td>{x.beoordeeld && <span className="vink" title={`Beoordeeld door ${x.beoordeeld.naam}`}>✓</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">{knelpunten.length} knelpunten{trace.status !== 'concept' ? `, ${knelpunten.filter((x) => x.beoordeeld).length} beoordeeld` : ''}. Klik op een knelpunt voor de detailtekening. * aangepast</p>
      </aside>
    </div>
  );
}

function Detail({ k, plan, zetPlan, terug, magAanpassen, inReview, volgende, kies }: { k: Knelpunt; plan: Plan; zetPlan: (p: Plan) => void; terug: () => void; magAanpassen: boolean; inReview: boolean; volgende: string | null; kies: (id: string) => void }) {
  const { trace } = plan;
  const kaart = useRef<KaartHandle>(null);
  const w = plan.wegvakken.find((x) => x.id === k.wegvakId);
  const [maatregel, setMaatregel] = useState<Maatregeltype | null>(maatregelVan(k, plan));
  const [symbolen, setSymbolen] = useState<Symbool[]>(() => symbolenVan(k, plan));
  const [gewijzigd, setGewijzigd] = useState(false);
  const [toelichting, setToelichting] = useState('');
  const [plaatsen, setPlaatsen] = useState<{ type: SymboolType; code?: string } | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [fout, setFout] = useState('');
  const [oml, setOml] = useState('');
  useEffect(() => { setTimeout(() => kaart.current?.zoomNaar([...k.werkvak, ...symbolen.map((s) => s.positie)], 60), 400); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pas = (s: Symbool[]) => { setSymbolen(s); setGewijzigd(true); };
  const zetMaatregel = (m: Maatregeltype) => {
    setMaatregel(m); setGewijzigd(true);
    // nieuwe maatregel: automatische symbolen opnieuw plaatsen, handmatig geplaatste blijven
    setSymbolen([...knelpuntSymbolen(k, w, trace.invoer, m), ...symbolen.filter((s) => !s.automatisch)]);
  };
  const doe = async (f: () => Promise<Plan>, daarna?: () => void) => { setFout(''); try { zetPlan(await f()); daarna?.(); } catch (e) { setFout((e as Error).message); } };

  async function bepaalOmleiding() {
    if (!w || !maatregel) return;
    const basis = tekenbasis(w, trace.invoer, k.werkvak, maatregel, k.naam, k.aanloop);
    if (!basis) { setFout('De kenmerken van het wegvak ontbreken; de omleiding kan niet automatisch worden bepaald.'); return; }
    setFout('');
    try {
      const sleutel = omleidingSleutel(basis.fase, maatregel.auto, basis.omgeving.intensiteitMvtPerUur.waarde, basis.omgeving.vrachtAandeel.waarde);
      const advies = await berekenOmleiding(basis.fase, maatregel.auto, basis.omgeving, sleutel, setOml);
      const lijn = (advies.routes.find((r) => r.doelgroep !== 'vracht') ?? advies.routes[0])?.lijn ?? [];
      zetPlan(await tapi.zetOmleiding(trace.id, k.id, { advies, lijn }));
    } catch (e) { setFout((e as Error).message); }
    setOml('');
  }

  const gekozenSymbool = symbolen.find((s) => s.id === sel);
  const routes = k.omleiding?.routes.filter((r) => r.lijn.length >= 2) ?? [];
  const omlNodig = !!maatregel && autoOmleidingNodig(maatregel.auto);
  return (
    <div className="tab-inhoud">
      <div className="rij tussen">
        <div className="rij">
          <button onClick={terug}>← Alle knelpunten</button>
          <h3 style={{ margin: 0 }}><span className="type-vlek" style={{ background: KNELPUNT_KLEUR[k.soort], borderRadius: 6 }} />{k.naam} <span className="hint">{KNELPUNT_NAAM[k.soort]}, station {station(k.station)}, {k.wegbeheerder}</span></h3>
        </div>
        {volgende && <button onClick={() => kies(volgende)}>Volgende →</button>}
      </div>
      {fout && <Melding soort="fout">{fout}</Melding>}
      <div className="tekening">
        <div className="palet">
          <h4>Symbolen</h4>
          <fieldset disabled={!magAanpassen} style={{ border: 'none', padding: 0, margin: 0 }}>
            <div className="palet-raster">
              {PALET.map((p) => (
                <button key={p.type + (p.code ?? '')} title={symboolOmschrijving(p.type, p.code)} className={plaatsen?.type === p.type && plaatsen.code === p.code ? 'actief' : ''}
                  onClick={() => setPlaatsen(plaatsen?.type === p.type && plaatsen.code === p.code ? null : p)}>
                  <span dangerouslySetInnerHTML={{ __html: symboolSvg(p.type, p.code, undefined, 22) }} />
                  <small>{p.code ?? SYMBOOL_NAMEN[p.type].split(' ')[0]}</small>
                </button>
              ))}
            </div>
          </fieldset>
          <p className="hint">Kies een symbool en klik op de kaart om het te plaatsen. Sleep om te verplaatsen.</p>
          <button onClick={() => kaart.current?.zoomNaar([...k.werkvak, ...symbolen.map((s) => s.positie)], 60)}>Zoom naar tekening</button>
        </div>
        <div className="tekening-kaart">
          <Kaart
            ref={kaart}
            hoogte="calc(100vh - 290px)"
            start={{ center: k.positie, zoom: 18 }}
            werkvakken={[{ id: k.id, naam: k.naam, lijn: k.werkvak, breedte: trace.invoer.sleufBreedte, actief: true }]}
            lijnen={[{ id: 'trace', lijn: trace.lijn, kleur: '#c01c28', breedte: 2 }]}
            omleidingen={routes.length ? routes.filter((r) => r.doelgroep !== 'vracht').map((r) => r.lijn) : k.omleidingLijn ? [k.omleidingLijn] : []}
            omleidingenVracht={routes.filter((r) => r.doelgroep === 'vracht').map((r) => r.lijn)}
            symbolen={symbolen}
            symbolenBewerkbaar={magAanpassen}
            geselecteerd={sel}
            plaatsen={magAanpassen ? plaatsen : null}
            onPlaats={(pos) => {
              if (!plaatsen) return;
              const label = plaatsen.type === 'tekst' ? prompt('Tekst') ?? 'tekst' : symboolOmschrijving(plaatsen.type, plaatsen.code);
              const nieuw: Symbool = { id: nieuweId(), type: plaatsen.type, code: plaatsen.code, positie: pos, automatisch: false, label };
              pas([...symbolen, nieuw]); setSel(nieuw.id);
            }}
            onVerplaats={(id, pos) => pas(symbolen.map((s) => (s.id === id ? { ...s, positie: pos } : s)))}
            onSelecteer={setSel}
          />
        </div>
        <div className="controlepaneel">
          <div className="kaartje">
            <p>{k.toelichting}</p>
            <p className="hint">Bron: {k.bron}. Werkvak {station(k.van)} - {station(k.tot)}.{k.methode && ` Methode: ${k.methode === 'open' ? 'open ontgraving' : 'boring'}.`}</p>
            {aanloopMeldingen(k.werkvak, k.aanloop).map((m, i) => <div key={i} className="controle waarschuwing">{m}</div>)}
            {k.aangepast && <Melding soort="info">Aangepast door {k.aangepast.naam} op {tijdNL(k.aangepast.op)}: {k.aangepast.toelichting}</Melding>}
            {k.beoordeeld && <p className="vink">✓ beoordeeld door {k.beoordeeld.naam}</p>}
          </div>
          <div className="kaartje">
            <h4>Maatregel ter plaatse</h4>
            {maatregel
              ? <><p><b>{typeCode(maatregel)}</b>: {naamMaatregel(maatregel.auto)}</p><TypeKiezer waarde={maatregel} onChange={zetMaatregel} disabled={!magAanpassen} /></>
              : <><p className="handmatig">Het wegvak staat op handmatig beoordelen; er is nog geen maatregel.</p>{magAanpassen && <button onClick={() => zetMaatregel({ auto: 'A0', fiets: 'F0', voet: 'V0' })}>Maatregel kiezen</button>}</>}
          </div>
          {gekozenSymbool && (
            <div className="kaartje">
              <h4>Geselecteerd</h4>
              <p>{gekozenSymbool.label ?? symboolOmschrijving(gekozenSymbool.type, gekozenSymbool.code)}</p>
              {magAanpassen && <button className="gevaar" onClick={() => { pas(symbolen.filter((s) => s.id !== gekozenSymbool.id)); setSel(null); }}>Verwijderen</button>}
            </div>
          )}
          {(omlNodig || k.omleiding || k.omleidingLijn) && (
            <div className="kaartje omleiding-advies">
              <h4>Omleiding</h4>
              {oml && <p className="hint">{oml}</p>}
              {!k.omleiding && !oml && <p className="hint">De maatregel vraagt een omleiding; die is nog niet bepaald.</p>}
              {k.omleiding?.routes.map((r, i) => (
                <div key={i}><b>{DOELGROEP_NAAM[r.doelgroep]}</b>, {r.richtingTekst}: {afstandTekst(r.lengte)}{r.omrijden > 0 && ` (${afstandTekst(r.omrijden)} om)`}
                  <div className="hint">Via {r.stappen.map((x) => x.straat).join(', ')}.</div>
                  {r.aandacht.map((a, j) => <div key={j} className="controle waarschuwing">{a}</div>)}
                </div>
              ))}
              {k.omleiding?.waarschuwingen.map((x, i) => <div key={i} className="controle waarschuwing">{x}</div>)}
              {magAanpassen && <div className="rij">
                <button disabled={!!oml || gewijzigd} title={gewijzigd ? 'Leg eerst de aanpassing vast' : ''} onClick={bepaalOmleiding}>{k.omleiding ? 'Opnieuw berekenen' : 'Automatisch bepalen'}</button>
                {k.omleidingLijn && <button onClick={() => doe(() => tapi.zetOmleiding(trace.id, k.id, { advies: null, lijn: [] }))}>Verwijderen</button>}
              </div>}
            </div>
          )}
          {magAanpassen && gewijzigd && (
            <div className="kaartje">
              <h4>Aanpassing vastleggen</h4>
              <textarea className="toelichting" placeholder="Toelichting (verplicht): wat is aangepast en waarom?" value={toelichting} onChange={(e) => setToelichting(e.target.value)} />
              <div className="rij">
                <button className="primair" disabled={toelichting.trim().length < 5} onClick={() => doe(() => tapi.pasKnelpuntAan(trace.id, k.id, { symbolen, maatregel, toelichting }), () => { setGewijzigd(false); setToelichting(''); })}>Vastleggen</button>
                <button onClick={() => { setSymbolen(symbolenVan(k, plan)); setMaatregel(maatregelVan(k, plan)); setGewijzigd(false); }}>Ongedaan maken</button>
              </div>
            </div>
          )}
          {inReview && !gewijzigd && !k.beoordeeld && (
            <button className="primair" onClick={() => doe(() => tapi.beoordeelKnelpunt(trace.id, k.id), () => (volgende ? kies(volgende) : terug()))}>Akkoord met deze tekening{volgende ? ' en volgende' : ''}</button>
          )}
        </div>
      </div>
    </div>
  );
}
