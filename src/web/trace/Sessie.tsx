import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Gebruiker, Rol } from '../../core';
import { Melding, Veld } from '../ui';
import { tapi } from './api';

interface SessieWaarde { gebruiker: Gebruiker; heeft: (...r: Rol[]) => boolean; uitloggen: () => void }
const Ctx = createContext<SessieWaarde | null>(null);
export const useSessie = () => useContext(Ctx)!;

/** Toont de inhoud alleen aan een ingelogde gebruiker; anders het inlogscherm (of het aanmaken van de eerste beheerder). */
export function MetLogin({ children }: { children: ReactNode }) {
  const [stand, setStand] = useState<{ gebruiker: Gebruiker | null; eersteGebruik: boolean } | null>(null);
  const [fout, setFout] = useState('');
  const [v, setV] = useState({ email: '', naam: '', wachtwoord: '' });
  useEffect(() => { tapi.ik().then(setStand).catch((e) => setFout(e.message)); }, []);

  if (fout && !stand) return <div className="pagina"><Melding soort="fout">Server niet bereikbaar: {fout}</Melding></div>;
  if (!stand) return <div className="pagina">Laden...</div>;
  if (stand.gebruiker) {
    const g = stand.gebruiker;
    return (
      <Ctx.Provider value={{ gebruiker: g, heeft: (...r) => r.some((x) => g.rollen.includes(x)), uitloggen: () => tapi.uit().then(() => setStand({ gebruiker: null, eersteGebruik: false })) }}>
        {children}
      </Ctx.Provider>
    );
  }
  const stuur = async (e: React.FormEvent) => {
    e.preventDefault();
    setFout('');
    try {
      const r = stand.eersteGebruik ? await tapi.eerste(v) : await tapi.login(v);
      setStand({ gebruiker: r.gebruiker, eersteGebruik: false });
    } catch (err) { setFout((err as Error).message); }
  };
  return (
    <div className="pagina">
      <form className="kaartje" style={{ maxWidth: 420, margin: '40px auto' }} onSubmit={stuur}>
        <h2>{stand.eersteGebruik ? 'Eerste gebruik: beheerder aanmaken' : 'Inloggen voor tracéplannen'}</h2>
        {stand.eersteGebruik && <p className="hint">Er zijn nog geen gebruikers. Dit account wordt beheerder en krijgt ook de rollen opsteller en reviewer. Meer gebruikers maak je daarna aan onder Beheer.</p>}
        <Veld label="E-mailadres" breed><input type="email" autoComplete="username" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} required /></Veld>
        {stand.eersteGebruik && <Veld label="Naam" breed><input value={v.naam} onChange={(e) => setV({ ...v, naam: e.target.value })} required /></Veld>}
        <Veld label="Wachtwoord" breed hint={stand.eersteGebruik ? 'Minstens 10 tekens' : undefined}>
          <input type="password" autoComplete={stand.eersteGebruik ? 'new-password' : 'current-password'} value={v.wachtwoord} onChange={(e) => setV({ ...v, wachtwoord: e.target.value })} required />
        </Veld>
        {fout && <Melding soort="fout">{fout}</Melding>}
        <div className="rij"><button className="primair" type="submit">{stand.eersteGebruik ? 'Beheerder aanmaken' : 'Inloggen'}</button></div>
      </form>
    </div>
  );
}

export function GebruikerBalk() {
  const s = useSessie();
  return (
    <span className="hint">
      {s.gebruiker.naam} ({s.gebruiker.rollen.join(', ')}) · <a href="#" onClick={(e) => { e.preventDefault(); s.uitloggen(); }}>uitloggen</a>
    </span>
  );
}
