// Wegverloop vóór en na een werkvak. De plaatsing zet borden en de invoeging op afstand vóór het werkvak;
// die volgen de weg en houden op waar de weg ophoudt (T-kruising, doodlopend), in plaats van rechtdoor te lopen.

import { Lijn, naarRD, naarWGS, type XY } from './geo';
import type { LngLat } from './types';

/** lengte = genoeg weg gevonden; kruispunt = de weg eindigt op een kruising zonder doorgaande richting; onbekend = geen weggegevens. */
export type AanloopEinde = 'lengte' | 'kruispunt' | 'doodlopend' | 'onbekend';

export interface AanloopKant {
  /** Lijn vanaf het uiteinde van het werkvak, van het werkvak af, op dezelfde zijdelingse afstand tot de wegas als het werkvak. */
  lijn: LngLat[];
  einde: AanloopEinde;
  /** Aantal zijwegen dat binnen deze lijn op de weg uitkomt. */
  zijwegen: number;
}

export interface Aanloop {
  /** Kenmerk van het werkvak waarvoor dit is bepaald; na een wijziging van het werkvak geldt het niet meer. */
  sleutel: string;
  bron: string;
  /** Vóór het begin van het werkvak (tegen de tekenrichting in) en na het einde. */
  voor: AanloopKant;
  na: AanloopKant;
}

/** Zoekafstand van het werkvak tot de wegas (m), grootste hoek tussen werkvak en weg, en grootste knik waarbij een weg nog "rechtdoor" gaat (graden). */
export const AANLOOP_ZOEK = 40;
export const AANLOOP_MAX_HOEK = 35;
export const AANLOOP_LENGTE = 400;

export const aanloopSleutel = (werkvak: LngLat[]) => werkvak.map((p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`).join(';');
const onbekend = (): AanloopKant => ({ lijn: [], einde: 'onbekend', zijwegen: 0 });
export const geenAanloop = (werkvak: LngLat[], bron: string): Aanloop => ({ sleutel: aanloopSleutel(werkvak), bron, voor: onbekend(), na: onbekend() });

const sub = (a: XY, b: XY): XY => [a[0] - b[0], a[1] - b[1]];
const dot = (a: XY, b: XY) => a[0] * b[0] + a[1] * b[1];
const norm = (a: XY) => Math.hypot(a[0], a[1]);
const unit = (a: XY): XY => { const n = norm(a) || 1; return [a[0] / n, a[1] / n]; };
const sleutel = (p: XY) => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`;
const COS = Math.cos((AANLOOP_MAX_HOEK * Math.PI) / 180);

interface Tak { pts: XY[] }

/** Wegennet uit losse weglijnen (RD). Knopen liggen op de uiteinden en waar lijnen een punt delen. */
export class Wegennet {
  private takken: Tak[] = [];
  private bij = new Map<string, { tak: Tak; begin: boolean }[]>();

  constructor(wegen: XY[][]) {
    const lijnen = wegen.filter((w) => w.length >= 2);
    const gebruik = new Map<string, number>();
    for (const l of lijnen) {
      for (const k of new Set(l.map(sleutel))) gebruik.set(k, (gebruik.get(k) ?? 0) + 1);
      for (const p of [l[0], l[l.length - 1]]) gebruik.set(sleutel(p), (gebruik.get(sleutel(p)) ?? 0) + 1); // een uiteinde is altijd een knoop
    }
    for (const l of lijnen) {
      let deel: XY[] = [l[0]];
      for (let i = 1; i < l.length; i++) {
        deel.push(l[i]);
        if (i === l.length - 1 || (gebruik.get(sleutel(l[i])) ?? 0) >= 2) {
          if (deel.length >= 2 && new Lijn(deel).lengte > 0.1) this.voegToe({ pts: deel });
          deel = [l[i]];
        }
      }
    }
  }
  private voegToe(t: Tak) {
    this.takken.push(t);
    for (const [p, begin] of [[t.pts[0], true], [t.pts[t.pts.length - 1], false]] as [XY, boolean][]) {
      const k = sleutel(p);
      if (!this.bij.has(k)) this.bij.set(k, []);
      this.bij.get(k)!.push({ tak: t, begin });
    }
  }

  /** Volg de weg vanaf punt p in richting u (eenheidsvector), tot maxLengte, een kruising zonder doorgaande richting of het einde van de weg. */
  volg(p: XY, u: XY, maxLengte = AANLOOP_LENGTE): { lijn: XY[]; einde: AanloopEinde; zijwegen: number } {
    // dichtstbijzijnde wegdeel dat ongeveer evenwijdig loopt
    let best: { tak: Tak; i: number; q: XY; d: number; vooruit: boolean } | null = null;
    for (const tak of this.takken) {
      for (let i = 1; i < tak.pts.length; i++) {
        const a = tak.pts[i - 1], b = tak.pts[i], ab = sub(b, a), len2 = dot(ab, ab);
        if (len2 < 1e-6) continue;
        const c = dot(unit(ab), u);
        if (Math.abs(c) < COS) continue;
        const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / len2));
        const q: XY = [a[0] + ab[0] * t, a[1] + ab[1] * t];
        const d = norm(sub(p, q));
        if (d <= AANLOOP_ZOEK && (!best || d < best.d)) best = { tak, i, q, d, vooruit: c > 0 };
      }
    }
    if (!best) return { lijn: [], einde: 'onbekend', zijwegen: 0 };

    const pad: XY[] = [best.q];
    let lengte = 0, zijwegen = 0, einde: AanloopEinde = 'lengte';
    const gehad = new Set<Tak>();
    let tak = best.tak, vooruit = best.vooruit;
    let rest = vooruit ? tak.pts.slice(best.i) : tak.pts.slice(0, best.i).reverse();
    for (;;) {
      gehad.add(tak);
      for (const punt of rest) {
        const stap = norm(sub(punt, pad[pad.length - 1]));
        if (stap < 0.01) continue;
        if (lengte + stap >= maxLengte) {
          const f = (maxLengte - lengte) / stap, v = pad[pad.length - 1];
          pad.push([v[0] + (punt[0] - v[0]) * f, v[1] + (punt[1] - v[1]) * f]);
          lengte = maxLengte;
          break;
        }
        pad.push(punt); lengte += stap;
      }
      if (lengte >= maxLengte) break;
      // knoop aan het einde van deze tak: verder over de tak die het meest rechtdoor gaat
      const knoop = vooruit ? tak.pts[tak.pts.length - 1] : tak.pts[0];
      const vorige = vooruit ? tak.pts[tak.pts.length - 2] : tak.pts[1];
      const richting = unit(sub(knoop, vorige));
      const andere = (this.bij.get(sleutel(knoop)) ?? []).filter((x) => x.tak !== tak);
      if (!andere.length) { einde = 'doodlopend'; break; }
      let door: { tak: Tak; begin: boolean; c: number } | null = null;
      for (const x of andere) {
        const eerste = x.begin ? x.tak.pts[1] : x.tak.pts[x.tak.pts.length - 2];
        const c = dot(unit(sub(eerste, knoop)), richting);
        if (!door || c > door.c) door = { ...x, c };
      }
      if (!door || door.c < COS || gehad.has(door.tak)) { einde = 'kruispunt'; break; }
      zijwegen += andere.length - 1;
      tak = door.tak; vooruit = door.begin;
      rest = vooruit ? tak.pts.slice(1) : tak.pts.slice(0, -1).reverse();
    }
    if (pad.length < 2) return { lijn: [], einde, zijwegen };
    // schuif de wegas zijdelings op tot hij door p loopt: de plaatsing rekent vanaf de werkvaklijn
    const as = new Lijn(pad);
    const r = as.richting(0);
    const e = dot(sub(p, best.q), [-r[1], r[0]]);
    return { lijn: as.cum.map((s) => as.offset(s, e)), einde, zijwegen };
  }

  /** Wegverloop vóór en na een werkvak (WGS84). */
  aanloop(werkvak: LngLat[], bron: string, maxLengte = AANLOOP_LENGTE): Aanloop {
    if (werkvak.length < 2) return geenAanloop(werkvak, bron);
    const l = Lijn.vanWGS(werkvak);
    const r0 = l.richting(0), rL = l.richting(l.lengte);
    const kant = (p: XY, u: XY): AanloopKant => { const v = this.volg(p, u, maxLengte); return { lijn: v.lijn.map(naarWGS), einde: v.einde, zijwegen: v.zijwegen }; };
    return { sleutel: aanloopSleutel(werkvak), bron, voor: kant(l.pts[0], [-r0[0], -r0[1]]), na: kant(l.pts[l.pts.length - 1], rL) };
  }
}

/** Wegverloop uit een langere lijn waar het werkvak een deel van is (tracé: de sleuf loopt langs de weg). van/tot = station van het werkvak op die lijn. */
export function aanloopUitLijn(werkvak: LngLat[], heleLijn: LngLat[], van: number, tot: number, bron: string, maxLengte = AANLOOP_LENGTE): Aanloop {
  if (heleLijn.length < 2) return geenAanloop(werkvak, bron);
  const l = Lijn.vanWGS(heleLijn);
  const stuk = (a: number, b: number): LngLat[] => {
    const lo = Math.max(0, Math.min(a, b)), hi = Math.min(l.lengte, Math.max(a, b));
    if (hi - lo < 0.5) return [];
    const pts = [l.punt(lo), ...l.pts.filter((_, i) => l.cum[i] > lo && l.cum[i] < hi), l.punt(hi)].map(naarWGS);
    return a > b ? pts.reverse() : pts;
  };
  const voor = stuk(van, van - maxLengte), na = stuk(tot, tot + maxLengte);
  return {
    sleutel: aanloopSleutel(werkvak), bron,
    voor: { lijn: voor, einde: van - maxLengte >= 0 ? 'lengte' : 'onbekend', zijwegen: 0 },
    na: { lijn: na, einde: tot + maxLengte <= l.lengte ? 'lengte' : 'onbekend', zijwegen: 0 },
  };
}

export interface Plek { punt: XY; bearing: number; /** De gevraagde afstand ligt voorbij het einde van de weg. */ voorbij: AanloopEinde | null }

/**
 * Plaats op station s langs het werkvak (s < 0 = vóór het begin, s > lengte = na het einde) met zijdelingse afstand o
 * (positief = links van de tekenrichting). Zonder bekend wegverloop loopt de lijn rechtdoor, zoals voorheen.
 */
export function geleiding(werkvak: LngLat[], aanloop?: Aanloop): (s: number, o: number) => Plek {
  const lijn = Lijn.vanWGS(werkvak);
  const L = lijn.lengte;
  const geldig = aanloop && aanloop.sleutel === aanloopSleutel(werkvak) ? aanloop : undefined;
  const maak = (k: AanloopKant | undefined) => (k && k.einde !== 'onbekend' ? { l: k.lijn.length >= 2 ? new Lijn(k.lijn.map(naarRD)) : null, einde: k.einde, gestapeld: 0 } : null);
  const voor = maak(geldig?.voor), na = maak(geldig?.na);
  return (s, o) => {
    const kant = s < 0 ? voor : s > L ? na : null;
    if (!kant) return { punt: lijn.offset(s, o), bearing: lijn.bearing(Math.min(Math.max(s, 0), L)), voorbij: null };
    const d = s < 0 ? -s : s - L, len = kant.l?.lengte ?? 0, teken = s < 0 ? -1 : 1;
    let dd = d, voorbij: AanloopEinde | null = null;
    if (d > len + 0.5 && kant.einde !== 'lengte') {
      // de weg houdt op: zet het symbool bij het einde van de weg, elk volgende iets dichter bij het werkvak
      voorbij = kant.einde;
      dd = Math.max(0, len - 2 * kant.gestapeld++);
    }
    if (!kant.l) return { punt: lijn.offset(s < 0 ? 0 : L, o), bearing: lijn.bearing(s < 0 ? 0 : L), voorbij };
    // de lijn vóór het werkvak loopt van het werkvak af: links en rechts zijn daar omgekeerd
    return { punt: kant.l.offset(dd, teken * o), bearing: (kant.l.bearing(dd) + (s < 0 ? 180 : 0)) % 360, voorbij };
  };
}

/** Wat de tekenaar moet weten als de weg binnen de nadering ophoudt of zijwegen heeft. */
export function aanloopMeldingen(werkvak: LngLat[], aanloop?: Aanloop): string[] {
  if (!aanloop || aanloop.sleutel !== aanloopSleutel(werkvak)) return [];
  const uit: string[] = [];
  for (const [naam, k] of [['Vóór het begin van het werkvak', aanloop.voor], ['Na het einde van het werkvak', aanloop.na]] as [string, AanloopKant][]) {
    const m = Math.round(k.lijn.length >= 2 ? Lijn.vanWGS(k.lijn).lengte : 0);
    if (k.einde === 'kruispunt') uit.push(`${naam} eindigt de weg na ${m} m op een kruising zonder doorgaande richting. Borden die verder weg horen staan bij die kruising en moeten per tak worden geplaatst; de afzetting loopt niet voorbij de kruising.`);
    if (k.einde === 'doodlopend') uit.push(`${naam} loopt de weg na ${m} m dood. Borden en afzetting zijn daar afgebroken.`);
    if (k.einde === 'onbekend') uit.push(`${naam} is het wegverloop niet bekend; borden en afzetting zijn daar in het verlengde van het werkvak getekend. Controleer de plaatsing.`);
    if (k.zijwegen > 0) uit.push(`${naam} komen ${k.zijwegen} zijweg(en) op de weg uit binnen ${m} m: beoordeel of daar een eigen vooraankondiging nodig is.`);
  }
  return uit;
}
