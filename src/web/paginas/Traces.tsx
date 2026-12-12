import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Melding, Veld } from '../ui';
import { tapi, type TraceRegel } from '../trace/api';
import { GebruikerBalk, MetLogin, useSessie } from '../trace/Sessie';

export const STATUS_KLEUR: Record<string, string> = { concept: 'grijs', 'in review': 'blauw', vrijgegeven: 'groen' };

function Lijst() {
  const sessie = useSessie();
  const nav = useNavigate();
  const [lijst, setLijst] = useState<TraceRegel[] | null>(null);
  const [naam, setNaam] = useState('');
  const [fout, setFout] = useState('');
  useEffect(() => { tapi.traces().then(setLijst).catch((e) => setFout(e.message)); }, []);
  const maak = async () => {
    try { const t = await tapi.nieuw(naam); nav(`/trace/${t.id}`); } catch (e) { setFout((e as Error).message); }
  };
  return (
    <div className="pagina">
      <div className="rij tussen"><h1>Tracéplannen</h1><GebruikerBalk /></div>
      <p className="hint">Verkeersplan voor graafwerk over meerdere kilometers langs de weg (kabels en leidingen). Elk plan wordt door een verkeerskundige beoordeeld en vrijgegeven voordat het naar buiten gaat.</p>
      {fout && <Melding soort="fout">{fout}</Melding>}
      {sessie.heeft('opsteller', 'beheerder') && (
        <section className="kaartje">
          <h2>Nieuw tracéplan</h2>
          <div className="rij">
            <Veld label="Naam"><input value={naam} onChange={(e) => setNaam(e.target.value)} placeholder="Bijv. MS-kabel Heerenveen - Joure" /></Veld>
            <button className="primair" onClick={maak} disabled={!naam.trim()}>Aanmaken</button>
          </div>
        </section>
      )}
      <div className="rij tussen">
        <h2>Overzicht</h2>
        {sessie.heeft('beheerder') && <span><Link to="/beheer/beslistabel">Beslistabel</Link> · <Link to="/beheer/gebruikers">Gebruikers en prijzen</Link></span>}
      </div>
      {lijst === null ? <p>Laden...</p> : lijst.length === 0 ? <p className="hint">Nog geen tracéplannen.</p> : (
        <table className="lijst">
          <thead><tr><th>Nr.</th><th>Tracé</th><th>Lengte</th><th>Start</th><th>Opsteller</th><th>Status</th><th>Gewijzigd</th></tr></thead>
          <tbody>
            {lijst.map((t) => (
              <tr key={t.id}>
                <td>{t.projectnummer}</td>
                <td><Link to={`/trace/${t.id}`}>{t.naam}</Link></td>
                <td>{t.lengte ? `${(t.lengte / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 2 })} km` : '-'}</td>
                <td>{t.startdatum}</td>
                <td>{t.opsteller}</td>
                <td><span className={'badge ' + STATUS_KLEUR[t.status]}>{t.status}</span></td>
                <td>{new Date(t.gewijzigd).toLocaleString('nl-NL')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function Traces() {
  return <MetLogin><Lijst /></MetLogin>;
}
