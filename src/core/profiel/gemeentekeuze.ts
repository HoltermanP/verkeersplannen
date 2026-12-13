import { Lijn, naarWGS, puntInGeometrie, type Geometrie } from '../geo';
import type { GemeenteAandeel, GemeenteRef, LngLat } from '../types';

export interface GemeenteGebied extends GemeenteRef { geometrie: Geometrie }

/**
 * In welke gemeenten ligt een werkvak, en met hoeveel meter? De lijn wordt om de paar meter bemonsterd
 * en elk punt wordt in de gemeentegrenzen gezocht. Grootste aandeel eerst.
 */
export function gemeentenVanLijn(lijn: LngLat[], gebieden: GemeenteGebied[], stap = 5): GemeenteAandeel[] {
  if (!lijn.length || !gebieden.length) return [];
  const punten: LngLat[] = [];
  let perPunt = 0;
  if (lijn.length === 1) punten.push(lijn[0]);
  else {
    const l = Lijn.vanWGS(lijn);
    const n = Math.max(1, Math.ceil(l.lengte / stap));
    perPunt = l.lengte / (n + 1);
    for (let i = 0; i <= n; i++) punten.push(naarWGS(l.punt((l.lengte * i) / n)));
  }
  const telling = new Map<string, GemeenteAandeel>();
  let vorige: GemeenteGebied | undefined;
  for (const p of punten) {
    // het vorige gebied eerst: opeenvolgende punten liggen bijna altijd in dezelfde gemeente
    const g = vorige && puntInGeometrie(p, vorige.geometrie) ? vorige : gebieden.find((x) => puntInGeometrie(p, x.geometrie));
    if (!g) continue;
    vorige = g;
    const t = telling.get(g.code) ?? { code: g.code, naam: g.naam, provincie: g.provincie, lengte: 0 };
    t.lengte += perPunt;
    telling.set(g.code, t);
  }
  return [...telling.values()].map((t) => ({ ...t, lengte: Math.round(t.lengte) })).sort((a, b) => b.lengte - a.lengte);
}

/** Tel de aandelen van meerdere werkvakken op. De volgorde van eerste voorkomen blijft, zodat de gemeente van het project vooraan staat. */
export function telGemeentenOp(lijsten: GemeenteAandeel[][]): GemeenteAandeel[] {
  const uit = new Map<string, GemeenteAandeel>();
  for (const l of lijsten) for (const g of l) {
    const t = uit.get(g.code);
    if (t) t.lengte += g.lengte; else uit.set(g.code, { ...g });
  }
  return [...uit.values()];
}
