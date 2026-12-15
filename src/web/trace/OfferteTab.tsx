import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { euro, traceOfferte, uitvoeringskosten, type Instellingen, type Klant } from '../../core';
import { api } from '../api';
import { download } from '../pdf';
import { Melding } from '../ui';
import type { TraceTabProps } from '../paginas/TracePagina';
import { tapi, type Prijsindicatie } from './api';
import { maakKostenadviesPdf, maakOffertePdf } from './offerte';

const veilig = (s: string) => s.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '');
const rechts = { textAlign: 'right' as const };

export function OfferteTab({ plan }: TraceTabProps) {
  const { trace } = plan;
  const [inst, setInst] = useState<Instellingen | null>(null);
  const [prijs, setPrijs] = useState<Prijsindicatie | null>(null);
  const [klant, setKlant] = useState<Klant | null>(null);
  const [fout, setFout] = useState('');
  useEffect(() => {
    api.instellingen().then(setInst).catch((e) => setFout(e.message));
    tapi.prijs(trace.id).then(setPrijs).catch((e) => setFout(e.message));
  }, [trace.id, trace.gewijzigd]);
  useEffect(() => { api.klanten().then((k) => setKlant(k.find((x) => x.id === trace.klantId) ?? null)).catch(() => {}); }, [trace.klantId]);
  const offerte = useMemo(() => (inst && prijs ? traceOfferte(plan, klant, inst, prijs.instelling) : null), [plan, klant, inst, prijs]);
  const kosten = useMemo(() => (inst ? uitvoeringskosten(plan, inst.materiaalprijzen) : null), [plan, inst]);

  if (!trace.verwerking) return <div className="tab-inhoud"><Melding>Verwerk eerst het tracé (tabblad Wegvakken).</Melding></div>;
  const basis = `${trace.projectnummer}-${veilig(trace.naam)}`;
  const uitPdf = trace.bron?.formaat === 'pdf';
  return (
    <div className="tab-inhoud" style={{ maxWidth: 1000 }}>
      {fout && <Melding soort="fout">{fout}</Melding>}
      {uitPdf && <Melding soort="waarschuwing">Het tracé is door Claude uit een PDF afgeleid en langs de wegas gelegd. Controleer de lijn op tabblad 1 voordat je offerte, kostenadvies of plan verstuurt; lengte, knelpunten en bedragen hangen ervan af.</Melding>}
      <div className="kaartje">
        <div className="rij tussen"><h3>Offerte voor het tracéplan</h3>
          <span className="rij">
            <button className="primair" disabled={!offerte} onClick={() => offerte && download(maakOffertePdf(offerte).output('blob'), `${basis}-offerte.pdf`)}>Offerte (PDF)</button>
            <Link to={`/trace/${trace.id}/uitvoer`}>Naar het plan (PDF/DXF)</Link>
          </span>
        </div>
        {offerte && offerte.subtotaal === 0 && <Melding soort="waarschuwing">De prijs per kilometer en per knelpunt staat nog op 0. Vul ze in onder <Link to="/beheer/instellingen">Naam en prijzen</Link>; de offerte rekent dan direct mee.</Melding>}
        {offerte && (
          <table className="lijst-tabel"><tbody>
            {offerte.regels.map((r, i) => <tr key={i}><td>{r.omschrijving}</td><td style={rechts}>{r.aantal.toLocaleString('nl-NL', { maximumFractionDigits: 2 })} x {euro(r.prijs)}</td><td style={rechts}>{euro(r.bedrag)}</td></tr>)}
            <tr><td>Subtotaal excl. btw</td><td /><td style={rechts}>{euro(offerte.subtotaal)}</td></tr>
            <tr><td>Btw {offerte.btwPercentage}%</td><td /><td style={rechts}>{euro(offerte.btw)}</td></tr>
            <tr><td><b>Totaal incl. btw</b></td><td /><td style={rechts}><b>{euro(offerte.totaal)}</b></td></tr>
          </tbody></table>
        )}
        <p className="hint">Prijs per kilometer en per knelpunt stel je in onder <Link to="/beheer/instellingen">Naam en prijzen</Link>; bedrijfsgegevens en btw onder <Link to="/tarieven">Tarieven</Link>.{!klant && ' Er is nog geen opdrachtgever gekozen (tabblad 1).'}{inst && !inst.bedrijf.naam && ' Je bedrijfsgegevens ontbreken nog.'}</p>
      </div>

      {kosten && (
        <div className="kaartje">
          <div className="rij tussen"><h3>Kostenadvies uitvoering verkeersmaatregelen</h3>
            <button disabled={!kosten.regels.length} onClick={() => download(maakKostenadviesPdf(kosten, { nummer: trace.projectnummer, naam: trace.naam, afzender: inst?.bedrijf.naam ?? '' }).output('blob'), `${basis}-kostenadvies.pdf`)}>Kostenadvies (PDF)</button>
          </div>
          {!kosten.regels.length ? <Melding>Nog geen kosten te bepalen: er zijn geen wegvakken of knelpunten met een maatregel.</Melding> : (
            <>
              <table className="lijst-tabel"><tbody>
                {kosten.perPost.map((p) => <tr key={p.post}><td>{p.post}</td><td style={rechts}>{euro(p.kosten)}</td></tr>)}
                <tr><td><b>Totaal excl. btw</b></td><td style={rechts}><b>{euro(kosten.totaal)}</b></td></tr>
              </tbody></table>
              {kosten.richtprijzen.length > 0 && <Melding soort="waarschuwing">Voor {kosten.richtprijzen.length} prijsgroep(en) is geen eigen prijs ingevuld; daar is met een richtprijs van de app gerekend (aanname, gemarkeerd met *). Vul je prijzen in onder <Link to="/tarieven">Tarieven</Link>.</Melding>}
              <details>
                <summary>Per fase ({kosten.perFase.length} weken)</summary>
                <table className="lijst-tabel"><tbody>{kosten.perFase.map((f) => <tr key={f.fase}><td>{f.fase}</td><td>{f.periode}</td><td style={rechts}>{euro(f.kosten)}</td></tr>)}</tbody></table>
              </details>
              <details>
                <summary>Alle regels ({kosten.regels.length})</summary>
                <div className="scrol" style={{ maxHeight: 420 }}>
                  <table className="lijst-tabel">
                    <thead><tr><th>Fase</th><th>Post</th><th>Omschrijving</th><th style={rechts}>Aantal</th><th style={rechts}>Dagen</th><th style={rechts}>Prijs</th><th style={rechts}>Kosten</th></tr></thead>
                    <tbody>{kosten.regels.map((r, i) => <tr key={i}><td>{r.fase}</td><td>{r.post}</td><td>{r.omschrijving}{r.richtprijs && ' *'}</td><td style={rechts}>{r.aantal.toLocaleString('nl-NL')} {r.eenheid}</td><td style={rechts}>{r.dagen ?? ''}</td><td style={rechts}>{euro(r.prijs)}</td><td style={rechts}>{euro(r.kosten)}</td></tr>)}</tbody>
                  </table>
                </div>
              </details>
              <ul className="hint">{kosten.uitgangspunten.map((u, i) => <li key={i}>{u}</li>)}</ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
