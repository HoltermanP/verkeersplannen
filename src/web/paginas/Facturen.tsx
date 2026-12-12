import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { euro, factuurOnvolledig, type Factuur } from '../../core';
import { api } from '../api';
import { downloadFactuur } from '../tabs/FactuurKaart';
import { Melding } from '../ui';

const KLEUR = { concept: 'oranje', verzonden: 'blauw', betaald: 'groen' } as const;

export function Facturen() {
  const [facturen, setFacturen] = useState<Factuur[] | null>(null);
  const [fout, setFout] = useState('');
  useEffect(() => { api.facturen().then(setFacturen).catch((e) => setFout(e.message)); }, []);

  async function zetStatus(f: Factuur, status: Factuur['status']) {
    try {
      const n = await api.bewaarFactuur({ ...f, status });
      setFacturen((alle) => (alle ?? []).map((x) => (x.id === n.id ? n : x)));
      setFout('');
    } catch (e) { setFout((e as Error).message); }
  }
  const som = (s: Factuur['status']) => (facturen ?? []).filter((f) => f.status === s).reduce((t, f) => t + f.subtotaal, 0);

  return (
    <div className="pagina">
      <h1>Facturen</h1>
      {fout && <Melding soort="fout">{fout}</Melding>}
      {facturen === null ? <p>Laden...</p> : facturen.length === 0 ? <p className="hint">Nog geen facturen. Een factuur ontstaat zodra je op de tab Output van een project het verkeersplan downloadt.</p> : (
        <>
          <p className="hint">Excl. btw: concept {euro(som('concept'))} · verzonden en nog open {euro(som('verzonden'))} · betaald {euro(som('betaald'))}. Een concept werk je bij op de tab Output van het project.</p>
          <table className="lijst">
            <thead><tr><th>Nummer</th><th>Datum</th><th>Klant</th><th>Project</th><th>Klasse</th><th className="rechts">Excl. btw</th><th className="rechts">Incl. btw</th><th>Vervalt</th><th>Status</th><th /></tr></thead>
            <tbody>
              {facturen.map((f) => {
                const mist = factuurOnvolledig(f);
                return (
                  <tr key={f.id}>
                    <td><b>{f.nummer}</b></td>
                    <td>{f.datum}</td>
                    <td>{f.klant.bedrijf || <span className="badge rood">ontbreekt</span>}</td>
                    <td><Link to={`/project/${f.projectId}/output`}>{f.projectnummer}</Link> {f.projectnaam}</td>
                    <td>{f.klasse}{f.klasseHandmatig ? ' (handmatig)' : ''}</td>
                    <td className="rechts">{euro(f.subtotaal)}</td>
                    <td className="rechts">{euro(f.totaal)}</td>
                    <td>{f.vervaldatum}</td>
                    <td><span className={'badge ' + KLEUR[f.status]}>{f.status}</span></td>
                    <td className="acties">
                      <button onClick={() => downloadFactuur(f)}>PDF</button>
                      {f.status === 'concept' && <button disabled={mist.length > 0} title={mist.length ? `Ontbreekt: ${mist.join(', ')}` : 'Legt de factuur vast'} onClick={() => { if (confirm(`Factuur ${f.nummer} als verzonden vastleggen? Daarna is hij niet meer te wijzigen.`)) zetStatus(f, 'verzonden'); }}>Verzonden</button>}
                      {f.status === 'verzonden' && <button onClick={() => zetStatus(f, 'betaald')}>Betaald</button>}
                      {f.status === 'betaald' && <button onClick={() => zetStatus(f, 'verzonden')}>Toch niet betaald</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
