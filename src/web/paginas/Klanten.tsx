import { useEffect, useState } from 'react';
import type { Klant } from '../../core';
import { api } from '../api';
import { Melding, Veld } from '../ui';

export const legeKlant = (): Omit<Klant, 'id'> => ({ bedrijf: '', contactpersoon: '', telefoon: '', calamiteitennummer: '', email: '', brl9101: false, notities: '' });

export function KlantFormulier({ klant, onChange }: { klant: Omit<Klant, 'id'>; onChange: (k: Omit<Klant, 'id'>) => void }) {
  const z = (v: Partial<Klant>) => onChange({ ...klant, ...v });
  return (
    <div className="raster">
      <Veld label="Bedrijf"><input value={klant.bedrijf} onChange={(e) => z({ bedrijf: e.target.value })} /></Veld>
      <Veld label="Contactpersoon"><input value={klant.contactpersoon} onChange={(e) => z({ contactpersoon: e.target.value })} /></Veld>
      <Veld label="Telefoon"><input value={klant.telefoon} onChange={(e) => z({ telefoon: e.target.value })} /></Veld>
      <Veld label="24/7 calamiteitennummer" hint="Verplicht bij de meeste wegbeheerders"><input value={klant.calamiteitennummer} onChange={(e) => z({ calamiteitennummer: e.target.value })} /></Veld>
      <Veld label="E-mail"><input value={klant.email} onChange={(e) => z({ email: e.target.value })} /></Veld>
      <Veld label="Factuuradres" hint="Straat en huisnummer"><input value={klant.adres ?? ''} onChange={(e) => z({ adres: e.target.value })} /></Veld>
      <Veld label="Postcode en plaats"><input value={klant.postcodePlaats ?? ''} onChange={(e) => z({ postcodePlaats: e.target.value })} /></Veld>
      <Veld label="E-mail voor facturen" hint="Leeg = gewone e-mail"><input value={klant.factuurEmail ?? ''} onChange={(e) => z({ factuurEmail: e.target.value })} /></Veld>
      <Veld label="BRL 9101-gecertificeerd"><select value={klant.brl9101 ? 'ja' : 'nee'} onChange={(e) => z({ brl9101: e.target.value === 'ja' })}><option value="nee">Nee</option><option value="ja">Ja</option></select></Veld>
    </div>
  );
}

export function Klanten() {
  const [klanten, setKlanten] = useState<Klant[]>([]);
  const [bewerk, setBewerk] = useState<Klant | (Omit<Klant, 'id'> & { id?: string }) | null>(null);
  const [fout, setFout] = useState('');
  const [weg, setWeg] = useState<(Klant & { verwijderd: string })[]>([]);
  const laad = () => Promise.all([api.klanten(), api.prullenbak()]).then(([k, x]) => { setKlanten(k); setWeg(x.klanten); }).catch((e) => setFout(e.message));
  useEffect(() => { laad(); }, []);
  async function bewaar() {
    if (!bewerk) return;
    if (bewerk.id) await api.bewaarKlant(bewerk as Klant);
    else await api.nieuweKlant(bewerk);
    setBewerk(null);
    laad();
  }
  return (
    <div className="pagina">
      <div className="rij tussen"><h1>Klanten</h1><button className="primair" onClick={() => setBewerk(legeKlant())}>Nieuwe klant</button></div>
      {fout && <Melding soort="fout">{fout}</Melding>}
      {bewerk && (
        <section className="kaartje">
          <h2>{bewerk.id ? 'Klant bewerken' : 'Nieuwe klant'}</h2>
          <KlantFormulier klant={bewerk} onChange={(k) => setBewerk({ ...bewerk, ...k })} />
          <Veld label="Notities" breed><textarea value={bewerk.notities ?? ''} onChange={(e) => setBewerk({ ...bewerk, notities: e.target.value })} /></Veld>
          <div className="rij"><button className="primair" onClick={bewaar}>Opslaan</button><button onClick={() => setBewerk(null)}>Annuleren</button></div>
        </section>
      )}
      <table className="lijst">
        <thead><tr><th>Bedrijf</th><th>Contact</th><th>Telefoon</th><th>24/7</th><th>BRL 9101</th><th /></tr></thead>
        <tbody>
          {klanten.map((k) => (
            <tr key={k.id}>
              <td>{k.bedrijf}</td><td>{k.contactpersoon}</td><td>{k.telefoon}</td><td>{k.calamiteitennummer || <span className="badge rood">ontbreekt</span>}</td><td>{k.brl9101 ? 'ja' : 'nee'}</td>
              <td className="acties"><button onClick={() => setBewerk(k)}>Bewerken</button><button className="gevaar" onClick={async () => { if (confirm(`Klant ${k.bedrijf} naar de prullenbak verplaatsen?`)) { setFout(''); try { await api.verwijderKlant(k.id); } catch (e) { setFout((e as Error).message); } laad(); } }}>Verwijderen</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {weg.length > 0 && (
        <details className="prullenbak">
          <summary>Prullenbak ({weg.length})</summary>
          <table className="lijst">
            <tbody>
              {weg.map((k) => (
                <tr key={k.id}><td>{k.bedrijf}</td><td>{k.contactpersoon}</td><td>verwijderd {new Date(k.verwijderd).toLocaleString('nl-NL')}</td><td className="acties"><button onClick={async () => { await api.herstel('klanten', k.id); laad(); }}>Terugzetten</button></td></tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}
