import { useEffect, useMemo, useState } from 'react';
import { planeisenTelling, toetsTraceEisen, type Klant } from '../../core';
import { api } from '../api';
import { download } from '../pdf';
import { Melding } from '../ui';
import type { TraceTabProps } from '../paginas/TracePagina';
import { maakTraceplanDxf, maakTraceplanPdf, openPunten, wegbeheerdersVan } from './pdf';

const veilig = (s: string) => s.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '');

export function UitvoerTab({ plan }: TraceTabProps) {
  const { trace } = plan;
  const [bezig, setBezig] = useState('');
  const [fout, setFout] = useState('');
  const [metInritten, setMetInritten] = useState(false);
  const [klant, setKlant] = useState<Klant | null>(null);
  useEffect(() => { api.klanten().then((k) => setKlant(k.find((x) => x.id === trace.klantId) ?? null)).catch(() => {}); }, [trace.klantId]);
  const toets = useMemo(() => toetsTraceEisen(plan, klant), [plan, klant]);
  const telling = planeisenTelling(toets);
  const volgorde = (s: string) => ['ontbreekt', 'handmatig', 'voldaan', 'n.v.t.'].indexOf(s);
  if (!trace.verwerking) return <div className="tab-inhoud"><Melding>Verwerk eerst het tracé (tabblad Wegvakken).</Melding></div>;
  const beheerders = wegbeheerdersVan(plan);
  const open = openPunten(plan);
  const merk = open.length ? '-CONCEPT' : '';
  const basis = `${trace.projectnummer}-${veilig(trace.naam)}`;

  async function pdf(wegbeheerder?: string) {
    setFout('');
    try {
      const blob = await maakTraceplanPdf(plan, { wegbeheerder, metInritten, klant, voortgang: setBezig });
      download(blob, `${basis}${wegbeheerder ? '-' + veilig(wegbeheerder) : ''}${merk}.pdf`);
    } catch (e) { setFout((e as Error).message); }
    setBezig('');
  }
  async function dxf(wegbeheerder?: string) {
    setFout('');
    try {
      download(new Blob([maakTraceplanDxf(plan, wegbeheerder)], { type: 'application/dxf' }), `${basis}${wegbeheerder ? '-' + veilig(wegbeheerder) : ''}${merk}.dxf`);
    } catch (e) { setFout((e as Error).message); }
  }
  const tekeningen = plan.knelpunten.filter((k) => metInritten || k.soort !== 'inrit').length;
  return (
    <div className="tab-inhoud" style={{ maxWidth: 900 }}>
      {fout && <Melding soort="fout">{fout}</Melding>}
      {open.length > 0 && <div className="concept-balk">Nog open: {open.join(' en ')}. Tot dat is opgelost krijgt elke export het watermerk CONCEPT.</div>}
      <div className="kaartje">
        <h3>Inhoud</h3>
        <p>Voorblad, twee overzichtskaarten (maatregeltypes met knelpunten, fasering), een principetekening per maatregeltype met voortschrijdend werkvak, {tekeningen} detailtekeningen van knelpunten (met omleiding waar die is bepaald), de toelichting voor de wegbeheerder, de toets aan de indieningseisen, de faseringstabel en de verantwoording per wegvak.</p>
        <label className="vinkjes"><input type="checkbox" checked={metInritten} onChange={(e) => setMetInritten(e.target.checked)} /> Ook een detailtekening per inrit ({plan.knelpunten.filter((k) => k.soort === 'inrit').length} extra bladen; anders staan de inritten in een lijst)</label>
        {bezig && <p className="hint">{bezig}</p>}
      </div>
      <table className="lijst-tabel" style={{ background: 'var(--wit)' }}>
        <thead><tr><th>Pakket</th><th>Wegvakken</th><th>Knelpunten</th><th /></tr></thead>
        <tbody>
          <tr>
            <td><b>Hele tracé</b></td><td>{plan.wegvakken.length}</td><td>{plan.knelpunten.length}</td>
            <td><span className="rij"><button className="primair" disabled={!!bezig} onClick={() => pdf()}>PDF</button><button disabled={!!bezig} onClick={() => dxf()}>DXF</button></span></td>
          </tr>
          {beheerders.length > 1 && beheerders.map((b) => (
            <tr key={b}>
              <td>Deelpakket {b}</td>
              <td>{plan.wegvakken.filter((w) => (w.kenmerken.wegbeheerder.waarde?.naam ?? 'onbekend') === b).length}</td>
              <td>{plan.knelpunten.filter((k) => k.wegbeheerder === b).length}</td>
              <td><span className="rij"><button disabled={!!bezig} onClick={() => pdf(b)}>PDF</button><button disabled={!!bezig} onClick={() => dxf(b)}>DXF</button></span></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="kaartje">
        <h3>Indieningseisen van wegbeheerders</h3>
        <p className="hint">Wat gemeenten en provincies in hun openbare richtlijnen eisen van tekening en aanvraag. De eisen van de eigen wegbeheerder gaan voor. Deze toets staat ook in de PDF.</p>
        {telling.ontbreekt > 0 ? <Melding soort="fout">{telling.ontbreekt} eis(en) waaraan het plan nog niet voldoet; {telling.handmatig} zelf na te gaan.</Melding>
          : <Melding soort="ok">Het plan voldoet aan alle eisen die de app kan toetsen; {telling.handmatig} punt(en) moet je zelf nagaan.</Melding>}
        <details open={telling.ontbreekt > 0}>
          <summary>{telling.ontbreekt} ontbreekt, {telling.handmatig} handmatig, {telling.voldaan} voldaan</summary>
          <table className="lijst"><thead><tr><th>Eis</th><th>Status</th><th>Toelichting</th></tr></thead>
            <tbody>{[...toets].sort((a, b) => volgorde(a.status) - volgorde(b.status)).map((t) => (
              <tr key={t.eis.id}><td title={t.eis.eis}>{t.eis.onderdeel === 'tekening' ? 'Tekening' : 'Aanvraag'}: {t.eis.titel}</td><td><b>{t.status}</b></td><td>{t.toelichting}</td></tr>
            ))}</tbody></table>
        </details>
      </div>
      <p className="hint">De app dient niets in bij wegbeheerders; de bestanden zijn voor eigen verzending. De DXF staat in RD-coördinaten.</p>
    </div>
  );
}
