import { useEffect, useState } from 'react';
import { download } from '../pdf';
import { Melding } from '../ui';
import type { TraceTabProps } from '../paginas/TracePagina';
import { tapi } from './api';
import { maakTraceplanDxf, maakTraceplanPdf, wegbeheerdersVan, type VrijgaveInfo } from './pdf';

const veilig = (s: string) => s.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '');

export function UitvoerTab({ plan }: TraceTabProps) {
  const { trace } = plan;
  const [vrij, setVrij] = useState<VrijgaveInfo | null>(null);
  const [bezig, setBezig] = useState('');
  const [fout, setFout] = useState('');
  const [metInritten, setMetInritten] = useState(false);
  useEffect(() => { tapi.vrijgave(trace.id).then(setVrij).catch((e) => setFout(e.message)); }, [trace.id, trace.status]);
  if (!trace.verwerking) return <div className="tab-inhoud"><Melding>Verwerk eerst het tracé (tabblad Wegvakken).</Melding></div>;
  const beheerders = wegbeheerdersVan(plan);
  const basis = `${trace.projectnummer}-${veilig(trace.naam)}`;

  async function pdf(wegbeheerder?: string) {
    setFout('');
    try {
      // de status wordt bij elke export opnieuw bij de server opgevraagd: zonder vrijgave staat er CONCEPT op elk blad
      const v = await tapi.vrijgave(trace.id);
      setVrij(v);
      const blob = await maakTraceplanPdf(plan, v, { wegbeheerder, metInritten, voortgang: setBezig });
      download(blob, `${basis}${wegbeheerder ? '-' + veilig(wegbeheerder) : ''}${v.vrijgegeven ? '' : '-CONCEPT'}.pdf`);
    } catch (e) { setFout((e as Error).message); }
    setBezig('');
  }
  async function dxf(wegbeheerder?: string) {
    setFout('');
    try {
      const v = await tapi.vrijgave(trace.id);
      download(new Blob([maakTraceplanDxf(plan, v, wegbeheerder)], { type: 'application/dxf' }), `${basis}${wegbeheerder ? '-' + veilig(wegbeheerder) : ''}${v.vrijgegeven ? '' : '-CONCEPT'}.dxf`);
    } catch (e) { setFout((e as Error).message); }
  }
  const tekeningen = plan.knelpunten.filter((k) => metInritten || k.soort !== 'inrit').length;
  return (
    <div className="tab-inhoud" style={{ maxWidth: 900 }}>
      {fout && <Melding soort="fout">{fout}</Melding>}
      {vrij && (vrij.vrijgegeven
        ? <Melding soort="ok"><b>Vrijgegeven.</b> Kenmerk {vrij.kenmerk}, door {vrij.vrijgave?.naam}, beslistabel versie {vrij.beslistabelVersie}. De export draagt dit kenmerk en heeft geen watermerk.</Melding>
        : <div className="concept-balk">Status "{trace.status}": elke export krijgt het watermerk CONCEPT op alle bladen. Zonder watermerk exporteren kan pas na vrijgave door een reviewer.</div>)}
      <div className="kaartje">
        <h3>Inhoud</h3>
        <p>Voorblad, twee overzichtskaarten (maatregeltypes met knelpunten, fasering), een principetekening per maatregeltype met voortschrijdend werkvak, {tekeningen} detailtekeningen van knelpunten (met omleiding waar die is bepaald), de faseringstabel en de verantwoording per wegvak.</p>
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
      <p className="hint">De app dient niets in bij wegbeheerders; de bestanden zijn voor eigen verzending. De DXF staat in RD-coördinaten.</p>
    </div>
  );
}
