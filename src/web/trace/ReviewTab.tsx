import { useEffect, useState } from 'react';
import { moetHandmatig, type AuditRegel, type TraceStatus } from '../../core';
import { Melding } from '../ui';
import type { TraceTabProps } from '../paginas/TracePagina';
import { tapi, type Prijsindicatie } from './api';
import { tijdNL } from './gemeen';
import { useSessie } from './Sessie';

const euro = (n: number) => n.toLocaleString('nl-NL', { style: 'currency', currency: 'EUR' });
const duur = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} u ${Math.round((s % 3600) / 60)} min` : s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.round(s)} s`);
const kort = (v: unknown) => (v === null || v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v));

export function ReviewTab({ plan, zetPlan }: TraceTabProps) {
  const { trace, wegvakken, knelpunten, fasen } = plan;
  const sessie = useSessie();
  const [audit, setAudit] = useState<AuditRegel[]>([]);
  const [prijs, setPrijs] = useState<Prijsindicatie | null>(null);
  const [toelichting, setToelichting] = useState('');
  const [fout, setFout] = useState('');
  useEffect(() => {
    tapi.audit(trace.id).then(setAudit).catch(() => setAudit([]));
    if (sessie.heeft('beheerder')) tapi.prijs(trace.id).then(setPrijs).catch(() => setPrijs(null));
  }, [plan]); // eslint-disable-line react-hooks/exhaustive-deps

  const naar = async (status: TraceStatus) => {
    setFout('');
    try { zetPlan(await tapi.status(trace.id, { naar: status, toelichting })); setToelichting(''); } catch (e) { setFout((e as Error).message); }
  };
  const handmatig = wegvakken.filter(moetHandmatig).length;
  const wvKlaar = wegvakken.filter((w) => w.beoordeeld).length, kpKlaar = knelpunten.filter((k) => k.beoordeeld).length;
  const blokkerend = fasen.some((f) => f.conflicten.some((c) => c.ernst === 'blokkerend'));
  const stappen: TraceStatus[] = ['concept', 'in review', 'vrijgegeven'];
  const nu = stappen.indexOf(trace.status);
  return (
    <div className="tab-inhoud" style={{ maxWidth: 1000 }}>
      {fout && <Melding soort="fout">{fout}</Melding>}
      <div className="kaartje">
        <h3>Status</h3>
        <div className="stappen">{stappen.map((s, i) => <span key={s} className={'stap' + (i === nu ? ' nu' : i < nu ? ' klaar' : '')}>{i + 1}. {s}</span>)}</div>
        {trace.status === 'concept' && <>
          <p>De opsteller biedt het plan aan voor review. Daarna zijn tracé en projectgegevens vergrendeld.</p>
          {sessie.heeft('opsteller', 'beheerder') && <button className="primair" disabled={!trace.verwerking} onClick={() => naar('in review')}>Aanbieden voor review</button>}
        </>}
        {trace.status === 'in review' && <>
          <table className="lijst-tabel"><tbody>
            <tr><td>Wegvakken beoordeeld</td><td>{wvKlaar} van {wegvakken.length}</td><td>{wvKlaar === wegvakken.length ? <span className="vink">✓</span> : 'tabblad Wegvakken'}</td></tr>
            <tr><td>Handmatig te beoordelen wegvakken</td><td>{handmatig}</td><td>{handmatig === 0 ? <span className="vink">✓</span> : 'kies een type met toelichting'}</td></tr>
            <tr><td>Knelpunten beoordeeld</td><td>{kpKlaar} van {knelpunten.length}</td><td>{kpKlaar === knelpunten.length ? <span className="vink">✓</span> : 'tabblad Knelpunten'}</td></tr>
            <tr><td>Blokkerende conflicten in de fasering</td><td>{blokkerend ? 'ja' : 'geen'}</td><td>{!blokkerend ? <span className="vink">✓</span> : 'tabblad Fasering'}</td></tr>
          </tbody></table>
          {!sessie.heeft('reviewer') && <Melding soort="info">Alleen een gebruiker met de rol reviewer kan beoordelen en vrijgeven.</Melding>}
          <textarea className="toelichting" style={{ marginTop: 8 }} placeholder="Toelichting (verplicht bij terugzetten naar concept, optioneel bij vrijgave)" value={toelichting} onChange={(e) => setToelichting(e.target.value)} />
          <div className="rij">
            {sessie.heeft('reviewer') && <button className="primair" onClick={() => naar('vrijgegeven')}>Vrijgeven</button>}
            <button disabled={toelichting.trim().length < 5} onClick={() => naar('concept')}>Terug naar concept</button>
          </div>
        </>}
        {trace.status === 'vrijgegeven' && trace.vrijgave && <>
          <Melding soort="ok">Vrijgegeven door <b>{trace.vrijgave.naam}</b> op {tijdNL(trace.vrijgave.op)}. Kenmerk <b>{trace.vrijgave.kenmerk}</b>, beslistabel versie {trace.beslistabelVersie}.{trace.vrijgave.toelichting && ` ${trace.vrijgave.toelichting}`}</Melding>
          {sessie.heeft('reviewer', 'beheerder') && <>
            <textarea className="toelichting" placeholder="Toelichting (verplicht) om de vrijgave in te trekken" value={toelichting} onChange={(e) => setToelichting(e.target.value)} />
            <button disabled={toelichting.trim().length < 5} onClick={() => naar('concept')}>Vrijgave intrekken (terug naar concept)</button>
          </>}
        </>}
      </div>
      {prijs && (
        <div className="kaartje">
          <h3>Prijsindicatie <span className="hint">alleen zichtbaar voor beheerders</span></h3>
          <table className="lijst-tabel"><tbody>
            <tr><td>Tracé</td><td>{prijs.kilometers.toLocaleString('nl-NL', { maximumFractionDigits: 2 })} km x {euro(prijs.instelling.perKilometer)}</td><td style={{ textAlign: 'right' }}>{euro(prijs.bedragKm)}</td></tr>
            <tr><td>Knelpunten</td><td>{prijs.knelpunten} x {euro(prijs.instelling.perKnelpunt)}</td><td style={{ textAlign: 'right' }}>{euro(prijs.bedragKnelpunten)}</td></tr>
            <tr><td><b>Totaal (excl. btw)</b></td><td /><td style={{ textAlign: 'right' }}><b>{euro(prijs.totaal)}</b></td></tr>
          </tbody></table>
          <p className="hint">Gemeten reviewtijd: wegvakken {duur(prijs.reviewSeconden.wegvakken)} (gemiddeld {duur(prijs.reviewSeconden.perWegvak)} per wegvak), knelpunten {duur(prijs.reviewSeconden.knelpunten)} (gemiddeld {duur(prijs.reviewSeconden.perKnelpunt)} per knelpunt).</p>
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
