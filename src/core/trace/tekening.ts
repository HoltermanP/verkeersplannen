// Tekeningen voor het tracéplan. De borden, bakens en hekken komen uit de bestaande plaatsing (plaatsSymbolen);
// hier wordt alleen het wegvak of knelpunt aangeboden in de vorm die de bestaande tekeninggenerator verwacht.

import { aanloopUitLijn, type Aanloop } from '../aanloop';
import { Lijn, naarWGS } from '../geo';
import { plaatsSymbolen, putAfzetting } from '../plaatsing';
import type { RuimteResultaat } from '../ruimte';
import type { Fase, LngLat, Omgeving, Symbool } from '../types';
import { legeIntake } from '../werktypes';
import { basisProfiel, ruimteVanWegvak } from './classificatie';
import { geldendType, moetHandmatig, typeCode, werkvakBreedte, type Knelpunt, type Maatregeltype, type TraceInvoer, type Wegvak, type WegvakKenmerken } from './types';

export interface Tekenbasis { fase: Fase; omgeving: Omgeving; ruimte: RuimteResultaat; symbolen: Symbool[] }

/**
 * Werkvak met automatisch geplaatste symbolen voor een maatregeltype op een wegvak. Null als de kenmerken daarvoor ontbreken.
 * Met 'kuip' gelden de eigen breedte en het eigen dwarsprofiel van een pers- of ontvangstkuip, en wordt de kuip rondom afgezet.
 */
export function tekenbasis(w: Wegvak, invoer: TraceInvoer, werkvak: LngLat[], type: Maatregeltype, naam: string, aanloop?: Aanloop, kuip?: { breedte: number; kenmerken: WegvakKenmerken }): Tekenbasis | null {
  const breedte = kuip?.breedte ?? werkvakBreedte(invoer);
  const r = ruimteVanWegvak(kuip?.kenmerken ?? w.kenmerken, breedte);
  if (!r || werkvak.length < 2) return null;
  const fase: Fase = { id: w.id, naam, werkvak, aanloop, positie: r.fase.positie, zijde: r.fase.zijde, werkvakBreedte: breedte, keuze: type, symbolenVergrendeld: false, symbolen: [], omleiding: [] };
  const intake = legeIntake();
  const symbolen = plaatsSymbolen({ fase, keuze: type, extra: [], ruimte: r.ruimte, omgeving: r.omgeving, intake, profiel: basisProfiel(), put: !!kuip });
  return { fase, omgeving: r.omgeving, ruimte: r.ruimte, symbolen };
}

export interface Principetype {
  /** Maatregeltype en snelheid samen: de plaatsing van borden hangt van de snelheid af. */
  sleutel: string;
  code: string;
  type: Maatregeltype;
  snelheid: number;
  /** Maatgevend wegvak: het wegvak met de kleinste resterende rijbaan (bij gelijke stand de kleinste afstand tot de rijbaan). */
  wegvak: Wegvak;
  wegvakken: Wegvak[];
  lengte: number;
  werkvak: LngLat[];
  /** Wegverloop vóór en na het getekende werkvak: het tracé zelf, want de sleuf loopt langs de weg. */
  aanloop?: Aanloop;
}

/** De maatregeltypes van het tracé, elk met een maatgevend wegvak en een werkvak van de ingestelde lengte voor de principetekening. */
export function principetypes(wegvakken: Wegvak[], invoer: TraceInvoer, trace: LngLat[] = []): Principetype[] {
  const uit = new Map<string, Principetype>();
  const maat = (w: Wegvak) => [Number(w.classificatie.invoer.restRijbaan ?? 99), Number(w.classificatie.invoer.afstandTotRijbaan ?? 99)];
  for (const w of wegvakken) {
    const type = geldendType(w);
    if (!type || moetHandmatig(w) || !w.kenmerken.maxSnelheid.waarde) continue;
    const sleutel = `${typeCode(type)} bij ${w.kenmerken.maxSnelheid.waarde} km/u`;
    const p = uit.get(sleutel);
    if (!p) { uit.set(sleutel, { sleutel, code: typeCode(type), type, snelheid: w.kenmerken.maxSnelheid.waarde, wegvak: w, wegvakken: [w], lengte: w.tot - w.van, werkvak: [] }); continue; }
    p.wegvakken.push(w);
    p.lengte += w.tot - w.van;
    const [a, b] = maat(w), [c, d] = maat(p.wegvak);
    if (a < c || (a === c && b < d)) p.wegvak = w;
  }
  for (const p of uit.values()) {
    // werkvak van de ingestelde lengte, midden in het maatgevende wegvak
    const l = Lijn.vanWGS(p.wegvak.lijn);
    const lengte = Math.min(invoer.maxWerkvakLengte, l.lengte);
    const start = (l.lengte - lengte) / 2;
    const pts = [start, ...l.cum.filter((s) => s > start && s < start + lengte), start + lengte];
    p.werkvak = pts.map((s) => naarWGS(l.punt(s)));
    if (trace.length >= 2) p.aanloop = aanloopUitLijn(p.werkvak, trace, p.wegvak.van + start, p.wegvak.van + start + lengte, 'tracé');
  }
  return [...uit.values()].sort((a, b) => b.lengte - a.lengte);
}

/** Breedte van het werkvak op de detailtekening: de kuip bij een boring, anders de sleuf met werkruimte. */
export const knelpuntBreedte = (k: Knelpunt, invoer: TraceInvoer) => k.kuip?.breedte ?? werkvakBreedte(invoer);

/** Tekenbasis van een knelpunt; een kuip rekent met zijn eigen maten en meting. Null als het dwarsprofiel ontbreekt. */
export function knelpuntBasis(k: Knelpunt, w: Wegvak | undefined, invoer: TraceInvoer, type: Maatregeltype | null): Tekenbasis | null {
  if (!w || !type) return null;
  if (k.kuip && !k.kuip.kenmerken) return null;
  return tekenbasis(w, invoer, k.werkvak, type, k.naam, k.aanloop, k.kuip ? { breedte: k.kuip.breedte, kenmerken: k.kuip.kenmerken! } : undefined);
}

/**
 * Automatische symbolen voor een knelpunt bij de gekozen maatregel, op het werkvak van het knelpunt.
 * Een kuip krijgt altijd de afzetting rondom, ook als er (nog) geen maatregel voor het verkeer is.
 */
export function knelpuntSymbolen(k: Knelpunt, w: Wegvak | undefined, invoer: TraceInvoer, type: Maatregeltype | null): Symbool[] {
  return knelpuntBasis(k, w, invoer, type)?.symbolen ?? (k.kuip ? putAfzetting(k.werkvak, k.kuip.breedte) : []);
}
