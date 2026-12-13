import { useEffect, useRef, useState } from 'react';
import { Kaart, type KaartHandle } from '../Kaart';
import { Melding } from '../ui';
import type { TraceTabProps } from '../paginas/TracePagina';
import { datumNL, KNELPUNT_KLEUR, station } from './gemeen';

export const FASE_KLEUREN = ['#1a73e8', '#e37400', '#188038', '#9334e6', '#c2185b', '#00838f', '#f9a825', '#5d4037'];
export const faseKleur = (nummer: number) => FASE_KLEUREN[(nummer - 1) % FASE_KLEUREN.length];

/** Stukken van de wegvakken die binnen een fase vallen (wegvakken worden op de fasegrens geknipt door de kaartlaag per wegvak te kleuren op het midden). */
export function FaseringTab({ plan }: TraceTabProps) {
  const { trace, wegvakken, knelpunten, fasen } = plan;
  const kaart = useRef<KaartHandle>(null);
  const [gekozen, setGekozen] = useState<string | null>(null);
  useEffect(() => { if (trace.lijn.length >= 2) setTimeout(() => kaart.current?.zoomNaar(trace.lijn), 400); }, [trace.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!fasen.length) return <div className="tab-inhoud"><Melding>Verwerk eerst het tracé (tabblad Wegvakken).</Melding></div>;

  const faseVan = (s: number) => fasen.find((f) => s >= f.stationVan && s < f.stationTot) ?? fasen[fasen.length - 1];
  const f = fasen.find((x) => x.id === gekozen);
  const conflicten = fasen.flatMap((x) => x.conflicten.map((c) => ({ ...c, fase: x.nummer })));
  const blokkerend = conflicten.filter((c) => c.ernst === 'blokkerend').length;
  const kies = (id: string) => {
    setGekozen(id);
    const x = fasen.find((y) => y.id === id);
    if (x) kaart.current?.zoomNaar(wegvakken.filter((w) => x.wegvakken.includes(w.id)).flatMap((w) => w.lijn), 80);
  };
  return (
    <div className="tab-inhoud twee-kolom kaart-links">
      <section>
        <Kaart
          ref={kaart}
          hoogte="calc(100vh - 280px)"
          start={{ center: trace.lijn[0], zoom: 14 }}
          lijnen={wegvakken.map((w) => { const x = faseVan((w.van + w.tot) / 2); return { id: w.id, lijn: w.lijn, kleur: faseKleur(x.nummer), breedte: 6, gekozen: x.id === gekozen }; })}
          markeringen={f ? knelpunten.filter((k) => f.knelpunten.includes(k.id) && k.soort !== 'inrit').map((k) => ({ id: k.id, positie: k.positie, kleur: KNELPUNT_KLEUR[k.soort] })) : []}
          onLijnKlik={(id) => { const w = wegvakken.find((x) => x.id === id); if (w) kies(faseVan((w.van + w.tot) / 2).id); }}
        />
        <p className="hint">Wegvakken zijn gekleurd naar de fase (week) waarin het midden van het wegvak wordt gegraven.</p>
      </section>
      <aside>
        <div className="kaartje">
          <h3>Fasering per week</h3>
          <p className="hint">Start {datumNL(trace.invoer.startdatum)}, {trace.invoer.dagproductie} m per werkdag, werkvak maximaal {trace.invoer.maxWerkvakLengte} m. Open kruising: {trace.invoer.dagenPerKruising} dag(en) extra, boring: {trace.invoer.dagenPerBoring}. Klaar op {datumNL(fasen[fasen.length - 1].tot)} ({fasen.reduce((s, x) => s + x.werkdagen, 0)} werkdagen).</p>
          {blokkerend > 0 && <Melding soort="fout">{blokkerend} blokkerend conflict: op de export staat CONCEPT tot dit is opgelost.</Melding>}
        </div>
        <div className="scrol" style={{ maxHeight: 360 }}>
          <table className="lijst-tabel">
            <thead><tr><th>Fase</th><th>Week</th><th>Periode</th><th>Station</th><th>Types</th><th>Beheerder</th><th>Kn.</th><th /></tr></thead>
            <tbody>
              {fasen.map((x) => (
                <tr key={x.id} className={'klikbaar' + (x.id === gekozen ? ' gekozen' : '')} onClick={() => kies(x.id)}>
                  <td><span className="type-vlek" style={{ background: faseKleur(x.nummer) }} />{x.nummer}</td>
                  <td>{x.week.slice(5)}</td>
                  <td>{datumNL(x.van).replace(/ \d{4}$/, '')} - {datumNL(x.tot).replace(/ \d{4}$/, '')}</td>
                  <td>{station(x.stationVan)} - {station(x.stationTot)}</td>
                  <td>{x.types.join(', ')}</td>
                  <td>{x.wegbeheerders.join(', ')}</td>
                  <td>{x.knelpunten.length}</td>
                  <td>{x.conflicten.length > 0 && <span className="handmatig" title={x.conflicten.map((c) => c.tekst).join('\n')}>{x.conflicten.some((c) => c.ernst === 'blokkerend') ? '⛔' : '⚠'}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {f && (
          <div className="kaartje">
            <h3>Fase {f.nummer}, week {f.week.slice(6)}</h3>
            <p>{datumNL(f.van)} t/m {datumNL(f.tot)}, {f.werkdagen} werkdagen, {Math.round(f.stationTot - f.stationVan)} m sleuf.</p>
            <p className="hint">Knelpunten: {knelpunten.filter((k) => f.knelpunten.includes(k.id)).map((k) => k.naam).join('; ') || 'geen'}.</p>
          </div>
        )}
        {conflicten.length > 0 && (
          <div className="kaartje">
            <h3>Conflicten en aandachtspunten</h3>
            {conflicten.map((c, i) => <div key={i} className={'conflict ' + c.ernst}><b>Fase {c.fase}:</b> {c.tekst}</div>)}
          </div>
        )}
      </aside>
    </div>
  );
}
