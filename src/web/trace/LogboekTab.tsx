import { useEffect, useState } from 'react';
import type { AuditRegel } from '../../core';
import type { TraceTabProps } from '../paginas/TracePagina';
import { tapi, type Prijsindicatie } from './api';
import { tijdNL } from './gemeen';

const euro = (n: number) => n.toLocaleString('nl-NL', { style: 'currency', currency: 'EUR' });
const kort = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v));

export function LogboekTab({ plan }: TraceTabProps) {
  const { trace } = plan;
  const [audit, setAudit] = useState<AuditRegel[]>([]);
  const [prijs, setPrijs] = useState<Prijsindicatie | null>(null);
  useEffect(() => {
    tapi.audit(trace.id).then(setAudit).catch(() => setAudit([]));
    tapi.prijs(trace.id).then(setPrijs).catch(() => setPrijs(null));
  }, [plan]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="tab-inhoud" style={{ maxWidth: 1000 }}>
      {prijs && (
        <div className="kaartje">
          <h3>Prijsindicatie</h3>
          <table className="lijst-tabel"><tbody>
            <tr><td>Tracé</td><td>{prijs.kilometers.toLocaleString('nl-NL', { maximumFractionDigits: 2 })} km x {euro(prijs.instelling.perKilometer)}</td><td style={{ textAlign: 'right' }}>{euro(prijs.bedragKm)}</td></tr>
            <tr><td>Knelpunten</td><td>{prijs.knelpunten} x {euro(prijs.instelling.perKnelpunt)}</td><td style={{ textAlign: 'right' }}>{euro(prijs.bedragKnelpunten)}</td></tr>
            <tr><td><b>Totaal (excl. btw)</b></td><td /><td style={{ textAlign: 'right' }}><b>{euro(prijs.totaal)}</b></td></tr>
          </tbody></table>
        </div>
      )}
      <div className="kaartje">
        <h3>Logboek</h3>
        <div className="scrol" style={{ maxHeight: 420 }}>
          <table className="lijst-tabel">
            <thead><tr><th>Wanneer</th><th>Wie</th><th>Wat</th><th>Onderwerp</th><th>Van</th><th>Naar</th><th>Toelichting</th></tr></thead>
            <tbody>
              {audit.map((a) => <tr key={a.id}><td style={{ whiteSpace: 'nowrap' }}>{tijdNL(a.op)}</td><td>{a.naam}</td><td>{a.actie}</td><td>{a.onderwerp}</td><td>{kort(a.oud).slice(0, 60)}</td><td>{kort(a.nieuw).slice(0, 90)}</td><td>{a.toelichting}</td></tr>)}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
