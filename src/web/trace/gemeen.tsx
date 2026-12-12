// Gedeelde hulpjes voor de tracéplan-tabs.
import { useEffect, useRef } from 'react';
import { CATALOGUS, geldendType, moetHandmatig, typeCode, type Kenmerk, type Knelpunt, type KnelpuntSoort, type Maatregeltype, type Wegvak } from '../../core';
import { tapi } from './api';

export const HANDMATIG_KLEUR = '#c01c28';
const PALET = ['#1a73e8', '#188038', '#e37400', '#9334e6', '#00838f', '#c2185b', '#5d4037', '#7cb342', '#3949ab', '#f9a825', '#00695c', '#6d4c41'];

/** Vaste kleur per maatregeltype binnen een plan (op volgorde van eerste voorkomen langs het tracé). */
export function typeKleuren(wegvakken: Wegvak[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const w of wegvakken) {
    const t = geldendType(w);
    if (!t || moetHandmatig(w)) continue;
    const c = typeCode(t);
    if (!m.has(c)) m.set(c, PALET[m.size % PALET.length]);
  }
  return m;
}
export const codeVan = (w: Wegvak) => (moetHandmatig(w) ? 'handmatig' : typeCode(geldendType(w)!));
export const kleurVan = (w: Wegvak, kleuren: Map<string, string>) => (moetHandmatig(w) ? HANDMATIG_KLEUR : kleuren.get(typeCode(geldendType(w)!)) ?? '#666');

export const KNELPUNT_KLEUR: Record<KnelpuntSoort, string> = {
  rotonde: '#9334e6', kruispunt: '#5f6368', 'wegkruising open': '#c01c28', perskuip: '#e37400', ontvangstkuip: '#e37400',
  inrit: '#9aa0a6', bushalte: '#1a73e8', school: '#188038', zorginstelling: '#00838f', afsluiting: '#000000',
};
export const KNELPUNT_NAAM: Record<KnelpuntSoort, string> = {
  rotonde: 'Rotonde', kruispunt: 'Kruispunt', 'wegkruising open': 'Wegkruising, open ontgraving', perskuip: 'Perskuip (boring)', ontvangstkuip: 'Ontvangstkuip (boring)',
  inrit: 'Inrit', bushalte: 'Bushalte', school: 'School', zorginstelling: 'Zorginstelling', afsluiting: 'Weg dicht (omleiding)',
};

export const station = (m: number) => `${Math.floor(m / 1000)}+${String(Math.round(m % 1000)).padStart(3, '0')}`;
export const datumNL = (iso: string) => new Date(iso).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' });
export const tijdNL = (iso: string) => new Date(iso).toLocaleString('nl-NL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const naamMaatregel = (id: string) => CATALOGUS.find((m) => m.id === id)?.naam ?? id;

export function KenmerkWaarde<T>({ k, toon }: { k: Kenmerk<T>; toon?: (v: T) => string }) {
  if (k.waarde === null || k.soort === 'ontbreekt') return <span className="handmatig" title={k.bron}>ontbreekt</span>;
  return <span title={`${k.bron} (${k.soort})`}>{toon ? toon(k.waarde) : String(k.waarde)}{k.soort === 'kental' && <span className="hint"> (kental)</span>}</span>;
}

/** Keuze van een maatregel voor auto, fiets en voetganger uit de bestaande catalogus. */
export function TypeKiezer({ waarde, onChange, disabled }: { waarde: Maatregeltype; onChange: (t: Maatregeltype) => void; disabled?: boolean }) {
  const kies = (m: 'auto' | 'fiets' | 'voet', label: string) => (
    <label className="veld"><span className="veld-label">{label}</span>
      <select disabled={disabled} value={waarde[m]} onChange={(e) => onChange({ ...waarde, [m]: e.target.value })}>
        {CATALOGUS.filter((c) => c.modaliteit === m).map((c) => <option key={c.id} value={c.id}>{c.id} {c.naam}</option>)}
      </select>
    </label>
  );
  return <div className="type-kiezer">{kies('auto', 'Auto')}{kies('fiets', 'Fiets')}{kies('voet', 'Voetganger')}</div>;
}

/** Meet hoe lang een reviewer een wegvak of knelpunt open heeft en meldt dat in blokken aan de server. Telt alleen als het venster zichtbaar is. */
export function useReviewtijd(traceId: string, soort: 'wegvak' | 'knelpunt', onderwerpId: string | null, actief: boolean) {
  const sinds = useRef(0);
  useEffect(() => {
    if (!actief || !onderwerpId) return;
    sinds.current = Date.now();
    let telt = !document.hidden;
    const meld = () => {
      const s = Math.round((Date.now() - sinds.current) / 1000);
      sinds.current = Date.now();
      if (telt && s >= 1 && s < 600) tapi.reviewtijd(traceId, { soort, onderwerpId, seconden: s }).catch(() => { /* meting is bijzaak */ });
    };
    const zicht = () => { if (document.hidden) { meld(); telt = false; } else { telt = true; sinds.current = Date.now(); } };
    const timer = window.setInterval(meld, 30000);
    document.addEventListener('visibilitychange', zicht);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', zicht); meld(); };
  }, [traceId, soort, onderwerpId, actief]);
}

export const kruisingNaam = (k: Knelpunt) => k.naam.replace(/^(Perskuip|Ontvangstkuip|Wegkruising)\s*/i, '');
