import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  bepaalComplexiteit, euro, factuurOnvolledig, KLASSEN, spoedVoorstel, stelFactuurOp,
  type Complexiteit, type Facturatie, type Factuur, type Instellingen, type Klant, type PlanUitwerking, type Project,
} from '../../core';
import { api } from '../api';
import { maakFactuurPdf } from '../factuur';
import { download } from '../pdf';
import { Melding, Veld } from '../ui';

export const downloadFactuur = (f: Factuur) => download(maakFactuurPdf(f).output('blob'), `${f.nummer}_${f.projectnummer || 'factuur'}.pdf`);

/** Factuur van een project: voorstel uit de tarieven, aanmaken en bijwerken zolang hij concept is. */
export function useFactuur(project: Project, klant: Klant | null, plan: PlanUitwerking) {
  const [instellingen, setInstellingen] = useState<Instellingen | null>(null);
  const [facturen, setFacturen] = useState<Factuur[] | null>(null);
  const [fout, setFout] = useState('');
  useEffect(() => {
    Promise.all([api.instellingen(), api.facturen(project.id)])
      .then(([i, f]) => { setInstellingen(i); setFacturen(f); })
      .catch((e) => setFout(`Tarieven of facturen laden mislukt: ${(e as Error).message}`));
  }, [project.id]);

  const voorstel = useMemo(() => (instellingen ? stelFactuurOp(project, klant, plan, instellingen) : null), [project, klant, plan, instellingen]);
  const factuur = facturen?.[0] ?? null;

  /** Maak de factuur aan, of stel een bestaand concept opnieuw op. Een verzonden factuur blijft ongemoeid. */
  const maak = useCallback(async (): Promise<Factuur | null> => {
    if (!voorstel || !facturen) return null;
    setFout('');
    try {
      if (factuur && factuur.status !== 'concept') return factuur;
      const f = factuur ? await api.bewaarFactuur({ ...voorstel, id: factuur.id, nummer: factuur.nummer }) : await api.nieuweFactuur(voorstel);
      setFacturen([f, ...facturen.filter((x) => x.id !== f.id)]);
      return f;
    } catch (e) {
      setFout(`Factuur maken mislukt: ${(e as Error).message}`);
      return null;
    }
  }, [voorstel, facturen, factuur]);

  const zetStatus = useCallback(async (status: Factuur['status']) => {
    if (!factuur || !facturen) return;
    try {
      const f = await api.bewaarFactuur({ ...factuur, status });
      setFacturen([f, ...facturen.filter((x) => x.id !== f.id)]);
    } catch (e) { setFout((e as Error).message); }
  }, [factuur, facturen]);

  return { instellingen, voorstel, factuur, maak, zetStatus, fout };
}

type Besturing = ReturnType<typeof useFactuur>;

export function FactuurKaart({ project, plan, wijzig, f }: { project: Project; plan: PlanUitwerking; wijzig: (f: (p: Project) => Project) => void; f: Besturing }) {
  const { voorstel, factuur, instellingen } = f;
  const afgeleid = useMemo(() => bepaalComplexiteit(plan), [plan]);
  if (!voorstel || !instellingen) return <div className="kaartje"><h3>Factuur</h3>{f.fout ? <Melding soort="fout">{f.fout}</Melding> : <p className="hint">Laden...</p>}</div>;

  const fac = project.facturatie ?? {};
  const zet = (v: Partial<Facturatie>) => wijzig((p) => ({ ...p, facturatie: { ...p.facturatie, ...v } }));
  const vast = factuur && factuur.status !== 'concept';
  const toon = vast ? factuur : voorstel;
  const afwijkend = factuur?.status === 'concept' && (JSON.stringify(factuur.regels) !== JSON.stringify(voorstel.regels) || factuur.referentie !== voorstel.referentie || JSON.stringify(factuur.klant) !== JSON.stringify(voorstel.klant) || JSON.stringify(factuur.afzender) !== JSON.stringify(voorstel.afzender));
  const mist = factuurOnvolledig(toon);
  const tarief = (k: Complexiteit) => instellingen.tarieven.find((t) => t.klasse === k)!;

  return (
    <div className="kaartje">
      <h3>Factuur {factuur && <span className={'badge ' + { concept: 'oranje', verzonden: 'blauw', betaald: 'groen' }[factuur.status]}>{factuur.nummer} · {factuur.status}</span>}</h3>
      {f.fout && <Melding soort="fout">{f.fout}</Melding>}
      <p className="hint">
        Voorstel op basis van het plan: <b>klasse {afgeleid.klasse} ({tarief(afgeleid.klasse).naam.toLowerCase()}, {euro(tarief(afgeleid.klasse).bedrag)})</b>. {afgeleid.redenen.join('; ')}.
        {afgeleid.perFase.length > 1 && <> Per fase: {afgeleid.perFase.map((x) => `${x.fase} = ${x.klasse}`).join(', ')}.</>} De bedragen staan op de pagina <Link to="/tarieven">Tarieven</Link>.
      </p>
      {!vast && (
        <div className="rij">
          <Veld label="Klasse">
            <select value={fac.klasse ?? ''} onChange={(e) => zet({ klasse: (e.target.value || undefined) as Complexiteit | undefined })}>
              <option value="">Voorstel volgen ({afgeleid.klasse})</option>
              {KLASSEN.map((k) => <option key={k} value={k}>{k} · {tarief(k).naam} · {euro(tarief(k).bedrag)}</option>)}
            </select>
          </Veld>
          <Veld label="Bewonersbrieven"><input className="kort" type="number" min={0} value={fac.bewonersbrieven ?? 0} onChange={(e) => zet({ bewonersbrieven: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /></Veld>
          <Veld label="Referentie klant"><input value={fac.referentie ?? ''} placeholder="Inkoopnummer" onChange={(e) => zet({ referentie: e.target.value })} /></Veld>
          <label title="Voorstel: aan als de gewenste start binnen de aanvraagtermijn ligt"><input type="checkbox" checked={fac.spoed ?? spoedVoorstel(plan)} onChange={(e) => zet({ spoed: e.target.checked })} /> Spoedtoeslag</label>
        </div>
      )}
      <table className="lijst">
        <thead><tr><th>Omschrijving</th><th className="rechts">Aantal</th><th className="rechts">Prijs</th><th className="rechts">Bedrag</th></tr></thead>
        <tbody>
          {toon.regels.map((r, i) => <tr key={i}><td>{r.omschrijving}</td><td className="rechts">{r.aantal}</td><td className="rechts">{euro(r.prijs)}</td><td className="rechts">{euro(r.bedrag)}</td></tr>)}
          <tr><td colSpan={3} className="rechts">Subtotaal excl. btw</td><td className="rechts">{euro(toon.subtotaal)}</td></tr>
          <tr><td colSpan={3} className="rechts">Btw {toon.btwPercentage}%</td><td className="rechts">{euro(toon.btw)}</td></tr>
          <tr><td colSpan={3} className="rechts"><b>Totaal incl. btw</b></td><td className="rechts"><b>{euro(toon.totaal)}</b></td></tr>
        </tbody>
      </table>
      {mist.length > 0 && <Melding soort="waarschuwing">Nog niet te versturen, er ontbreekt: {mist.join(', ')}. Vul de eigen gegevens in bij <Link to="/tarieven">Tarieven</Link> en het factuuradres bij <Link to="/klanten">Klanten</Link>{factuur && !vast ? ', en werk daarna de factuur bij' : ''}.</Melding>}
      {afwijkend && <Melding soort="waarschuwing">Het plan of de keuzes zijn gewijzigd sinds factuur {factuur!.nummer} is opgesteld (was {euro(factuur!.totaal)}). Werk de factuur bij om het voorstel hierboven over te nemen.</Melding>}
      <div className="rij">
        {!factuur && <button className="primair" onClick={() => f.maak()}>Factuur maken</button>}
        {factuur && !vast && <button className={afwijkend ? 'primair' : ''} onClick={() => f.maak()}>Factuur bijwerken</button>}
        {factuur && <button onClick={() => downloadFactuur(factuur)}>Download factuur (PDF)</button>}
        {factuur?.status === 'concept' && <button disabled={mist.length > 0 || !!afwijkend} title="Legt de factuur vast; daarna is hij niet meer te wijzigen" onClick={() => { if (confirm(`Factuur ${factuur.nummer} als verzonden vastleggen? Daarna is hij niet meer te wijzigen.`)) f.zetStatus('verzonden'); }}>Markeer als verzonden</button>}
        {factuur?.status === 'verzonden' && <button onClick={() => f.zetStatus('betaald')}>Markeer als betaald</button>}
      </div>
      {!factuur && <p className="hint">De factuur wordt ook automatisch aangemaakt zodra je het verkeersplan downloadt.</p>}
      {vast && <p className="hint">Deze factuur is verzonden en ligt vast. Latere wijzigingen in het plan veranderen hem niet.</p>}
    </div>
  );
}
