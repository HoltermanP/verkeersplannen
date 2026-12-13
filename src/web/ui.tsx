import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Bronwaarde, WaardeStatus } from '../core';
import { zoekLocatie, type LocatieResultaat } from './pdok';

export function Veld({ label, children, hint, breed }: { label: string; children: ReactNode; hint?: string; breed?: boolean }) {
  return (
    <label className={'veld' + (breed ? ' breed' : '')}>
      <span className="veld-label">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export function Getal({ waarde, onChange, stap = 0.1, min = 0 }: { waarde: number; onChange: (n: number) => void; stap?: number; min?: number }) {
  const [tekst, setTekst] = useState(String(waarde ?? ''));
  useEffect(() => { if (Number(tekst.replace(',', '.')) !== waarde) setTekst(String(waarde ?? '')); }, [waarde]);
  return (
    <input type="text" inputMode="decimal" value={tekst} onChange={(e) => {
      setTekst(e.target.value);
      const n = Number(e.target.value.replace(',', '.'));
      if (!isNaN(n) && e.target.value.trim() !== '' && n >= min) onChange(n);
    }} step={stap} />
  );
}

const BRON_KLEUR: Record<string, string> = { 'open data': 'blauw', geschat: 'oranje', handmatig: 'groen', klant: 'paars' };
export function BronLabel({ b }: { b: Bronwaarde<unknown> }) {
  return <span className={'badge ' + BRON_KLEUR[b.bron]} title={b.toelichting}>{b.bron}</span>;
}

const STATUS_KLEUR: Record<WaardeStatus, string> = { geverifieerd: 'groen', uitgelezen: 'blauw', afgeleid: 'oranje', verouderd: 'rood' };
export function StatusLabel({ s }: { s: WaardeStatus }) {
  return <span className={'badge ' + STATUS_KLEUR[s]}>{s}</span>;
}

export function Melding({ soort = 'info', children }: { soort?: 'info' | 'waarschuwing' | 'fout' | 'ok'; children: ReactNode }) {
  return <div className={'melding ' + soort}>{children}</div>;
}

export function AdresZoeker({ onKies, placeholder = 'Zoek adres, straat of postcode', filter }: { onKies: (r: LocatieResultaat) => void; placeholder?: string; filter?: string }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<LocatieResultaat[]>([]);
  const [fout, setFout] = useState('');
  const t = useRef<number>(0);
  /** Na een keuze staat die naam in het veld; daarvoor niet opnieuw zoeken. */
  const gekozen = useRef('');
  useEffect(() => {
    clearTimeout(t.current);
    if (q.length < 2 || q === gekozen.current) { setRes([]); return; }
    let actueel = true;
    t.current = window.setTimeout(() => {
      zoekLocatie(q, filter).then((r) => { if (actueel) { setRes(r); setFout(''); } }).catch((e) => { if (actueel) setFout(e.message); });
    }, 250);
    return () => { actueel = false; };
  }, [q, filter]);
  return (
    <div className="zoeker">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
      {fout && <div className="hint fout">{fout}</div>}
      {res.length > 0 && (
        <ul className="zoeker-lijst">
          {res.map((r) => (
            <li key={r.id} onClick={() => { onKies(r); gekozen.current = r.weergavenaam; setQ(r.weergavenaam); setRes([]); }}>
              {r.weergavenaam} <span className="hint">{r.type}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function nieuweId() {
  return crypto.randomUUID();
}

/** Vangnet: een fout in één scherm geeft een melding in plaats van een wit scherm. */
export class Vangnet extends Component<{ children: ReactNode }, { fout: Error | null }> {
  state = { fout: null as Error | null };
  static getDerivedStateFromError(fout: Error) { return { fout }; }
  render() {
    if (!this.state.fout) return this.props.children;
    return (
      <div className="pagina smal">
        <Melding soort="fout">Dit scherm is vastgelopen: {this.state.fout.message}. Je gegevens zijn opgeslagen tot de laatste wijziging.</Melding>
        <div className="rij"><button className="primair" onClick={() => location.reload()}>Pagina herladen</button><button onClick={() => this.setState({ fout: null })}>Opnieuw proberen</button></div>
      </div>
    );
  }
}
