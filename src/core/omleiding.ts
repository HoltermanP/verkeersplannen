// Automatische omleidingsroute: zoekt over het wegennet van OpenStreetMap de beste route om een afsluiting heen.
// Puur rekenwerk; het ophalen van het wegennet gebeurt in src/web/omleiding.ts.
//
// Werkwijze:
//  1. De wegvakken onder het werkvak worden afgesloten.
//  2. Vanaf beide einden van de afsluiting loopt de app de weg af tot het eerste kruispunt met een weg van
//     voldoende orde: daar begint en eindigt het doorgaande verkeer.
//  3. Tussen die punten wordt de route met de laagste 'weerstand' gezocht (Dijkstra). De weerstand is de lengte
//     maal een factor per wegtype; die factor loopt op als de weg het omgeleide verkeer niet kan verwerken.
//  4. Voor vrachtverkeer wordt dezelfde zoektocht gedaan met de beperkingen voor vracht (gewicht, hoogte,
//     breedte, lengte, vrachtverbod) als harde blokkade. Wijkt die route af omdat de autoroute voor vracht
//     verboden of ongeschikt is, dan krijgt vrachtverkeer een eigen omleiding.

import { Lijn, naarRD, type XY } from './geo';
import type { Fase, LngLat, OmleidingAdvies, Omleidingsroute, Werkpositie } from './types';

export interface OsmWeg { id: number; nodes: number[]; geometry: { lat: number; lon: number }[]; tags?: Record<string, string> }
/** Punt uit OpenStreetMap: een knoop met een afsluiting (paaltje, hek) of een school. */
export interface OsmPunt { id: number; positie: LngLat; tags?: Record<string, string> }

export interface Wegklasse {
  rang: number;
  naam: string;
  /** Eigen verkeer in het maatgevende spitsuur, beide richtingen (mvt/u). */
  eigen: number;
  /** Belasting waarboven de weg zijn functie niet meer goed vervult (mvt/u). */
  aanvaardbaar: number;
  factorAuto: number;
  factorVracht: number;
}

/**
 * Kentallen per wegtype. Dit zijn aannames van de app, geen tellingen: per straat is er geen open bron met
 * intensiteiten. De wegbeheerder toetst de route aan eigen telcijfers.
 */
export const WEGKLASSEN: Record<string, Wegklasse> = {
  motorway: { rang: 6, naam: 'autosnelweg', eigen: 4000, aanvaardbaar: 8000, factorAuto: 0.7, factorVracht: 0.7 },
  trunk: { rang: 5, naam: 'autoweg', eigen: 2500, aanvaardbaar: 4000, factorAuto: 0.75, factorVracht: 0.75 },
  primary: { rang: 4, naam: 'hoofdweg', eigen: 1200, aanvaardbaar: 2400, factorAuto: 0.85, factorVracht: 0.85 },
  secondary: { rang: 3, naam: 'gebiedsontsluitingsweg', eigen: 800, aanvaardbaar: 1800, factorAuto: 0.9, factorVracht: 0.9 },
  tertiary: { rang: 2, naam: 'wijkontsluitingsweg', eigen: 500, aanvaardbaar: 1200, factorAuto: 1, factorVracht: 1 },
  unclassified: { rang: 1, naam: 'lokale weg', eigen: 200, aanvaardbaar: 600, factorAuto: 1.15, factorVracht: 1.4 },
  residential: { rang: 0, naam: 'woonstraat', eigen: 100, aanvaardbaar: 400, factorAuto: 1.5, factorVracht: 3 },
  living_street: { rang: -1, naam: 'woonerf', eigen: 30, aanvaardbaar: 100, factorAuto: 4, factorVracht: 12 },
};

/** Grenzen waaronder een beperking een vrachtauto tegenhoudt (wettelijke maxima voor een vrachtwagencombinatie). */
export const VRACHT_EISEN = { gewichtTon: 50, aslastTon: 11.5, hoogteM: 4, breedteM: 2.6, lengteM: 18.75 };

export const OMLEIDING_KLEUR = { alle: '#f6a500', vracht: '#b5179e' } as const;

const AUTO_DICHT = new Set(['no', 'private', 'destination', 'delivery', 'customers', 'agricultural', 'forestry', 'permit', 'military', 'emergency']);
const VRACHT_DICHT = new Set(['no', 'private', 'destination', 'delivery', 'agricultural', 'forestry']);
const AFSLUITING = new Set(['bollard', 'block', 'gate', 'lift_gate', 'swing_gate', 'bus_trap', 'sump_buster', 'chain', 'jersey_barrier', 'planter', 'rising_bollard', 'debris']);

interface Weg {
  id: number;
  naam: string;
  klasse: string;
  rang: number;
  /** 0 = beide richtingen, 1 = alleen in tekenrichting van de weg, -1 = alleen tegen de tekenrichting in. */
  richting: 0 | 1 | -1;
  autoDicht: boolean;
  vracht: string[];
  maxSnelheid?: number;
}

interface Netwerk {
  xy: XY[];
  ll: LngLat[];
  wegen: Weg[];
  sa: number[];
  sb: number[];
  sl: number[];
  sw: number[];
  buren: number[][];
  dichtKnoop: boolean[];
  /** Naam van de school binnen 75 m van het segment, anders leeg. */
  school: string[];
}

const getal = (v?: string): number | undefined => {
  if (!v) return undefined;
  const m = v.replace(',', '.').match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : undefined;
};

function vrachtBeperkingen(t: Record<string, string>): string[] {
  const uit: string[] = [];
  const hgv = t.hgv ?? t.goods;
  if (hgv && VRACHT_DICHT.has(hgv)) uit.push(hgv === 'no' ? 'verboden voor vrachtverkeer' : 'vrachtverkeer alleen als bestemmingsverkeer');
  const gewicht = getal(t.maxweight) ?? getal(t['maxweight:hgv']);
  if (gewicht !== undefined && gewicht < VRACHT_EISEN.gewichtTon) uit.push(`maximaal ${gewicht} t`);
  const aslast = getal(t.maxaxleload);
  if (aslast !== undefined && aslast < VRACHT_EISEN.aslastTon) uit.push(`aslast maximaal ${aslast} t`);
  const hoogte = getal(t.maxheight) ?? getal(t['maxheight:physical']);
  if (hoogte !== undefined && hoogte < VRACHT_EISEN.hoogteM) uit.push(`doorrijhoogte ${hoogte} m`);
  const breedte = getal(t.maxwidth) ?? getal(t['maxwidth:physical']);
  if (breedte !== undefined && breedte < VRACHT_EISEN.breedteM) uit.push(`breedte maximaal ${breedte} m`);
  const lengte = getal(t.maxlength);
  if (lengte !== undefined && lengte < VRACHT_EISEN.lengteM) uit.push(`lengte maximaal ${lengte} m`);
  return uit;
}

function leesWeg(w: OsmWeg): Weg | null {
  const t = w.tags ?? {};
  const klasse = (t.highway ?? '').replace(/_link$/, '');
  const k = WEGKLASSEN[klasse];
  if (!k) return null;
  const toegang = t.motorcar ?? t.motor_vehicle ?? t.vehicle ?? t.access;
  const rotonde = t.junction === 'roundabout' || t.junction === 'circular';
  let richting: 0 | 1 | -1 = 0;
  if (t.oneway === 'yes' || t.oneway === 'true' || t.oneway === '1') richting = 1;
  else if (t.oneway === '-1' || t.oneway === 'reverse') richting = -1;
  else if (t.oneway !== 'no' && (rotonde || t.highway === 'motorway')) richting = 1;
  return {
    id: w.id,
    naam: t.name ?? t.ref ?? (rotonde ? 'rotonde' : ''),
    klasse,
    rang: k.rang,
    richting,
    autoDicht: toegang !== undefined && AUTO_DICHT.has(toegang),
    vracht: vrachtBeperkingen(t),
    maxSnelheid: getal(t.maxspeed),
  };
}

const sub = (a: XY, b: XY): XY => [a[0] - b[0], a[1] - b[1]];
const dot = (a: XY, b: XY) => a[0] * b[0] + a[1] * b[1];
const norm = (a: XY) => Math.hypot(a[0], a[1]);
const eenheid = (a: XY): XY => { const l = norm(a); return l === 0 ? [1, 0] : [a[0] / l, a[1] / l]; };

function afstandTotSegment(p: XY, a: XY, b: XY): number {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
  return norm(sub(p, [a[0] + ab[0] * t, a[1] + ab[1] * t]));
}

/** Afstand langs de lijn (station) van de projectie van p; voor en voorbij de lijn telt de verlenging mee. */
function station(l: Lijn, p: XY): number {
  let best = Infinity, s = 0;
  const n = l.pts.length;
  for (let i = 1; i < n; i++) {
    const a = l.pts[i - 1], ab = sub(l.pts[i], a);
    const l2 = dot(ab, ab);
    let t = l2 === 0 ? 0 : dot(sub(p, a), ab) / l2;
    if (i > 1) t = Math.max(0, t);
    if (i < n - 1) t = Math.min(1, t);
    const d = norm(sub(p, [a[0] + ab[0] * t, a[1] + ab[1] * t]));
    if (d < best) { best = d; s = l.cum[i - 1] + t * Math.sqrt(l2); }
  }
  return s;
}

export function bouwNetwerk(wegen: OsmWeg[], punten: OsmPunt[] = []): Netwerk {
  const index = new Map<number, number>();
  const net: Netwerk = { xy: [], ll: [], wegen: [], sa: [], sb: [], sl: [], sw: [], buren: [], dichtKnoop: [], school: [] };
  const knoop = (id: number, g: { lat: number; lon: number }) => {
    let i = index.get(id);
    if (i === undefined) {
      i = net.xy.length;
      index.set(id, i);
      net.ll.push([g.lon, g.lat]);
      net.xy.push(naarRD([g.lon, g.lat]));
      net.buren.push([]);
      net.dichtKnoop.push(false);
    }
    return i;
  };
  const gezien = new Set<number>();
  for (const w of wegen) {
    if (gezien.has(w.id) || !w.nodes || !w.geometry || w.nodes.length !== w.geometry.length) continue;
    gezien.add(w.id);
    const weg = leesWeg(w);
    if (!weg) continue;
    const wi = net.wegen.push(weg) - 1;
    for (let i = 1; i < w.nodes.length; i++) {
      if (!w.geometry[i - 1] || !w.geometry[i]) continue;
      const a = knoop(w.nodes[i - 1], w.geometry[i - 1]), b = knoop(w.nodes[i], w.geometry[i]);
      if (a === b) continue;
      const si = net.sa.push(a) - 1;
      net.sb.push(b);
      net.sl.push(norm(sub(net.xy[a], net.xy[b])));
      net.sw.push(wi);
      net.school.push('');
      net.buren[a].push(si);
      net.buren[b].push(si);
    }
  }
  for (const p of punten) {
    const t = p.tags ?? {};
    const i = index.get(p.id);
    if (t.barrier && i !== undefined && AFSLUITING.has(t.barrier)) {
      const toegang = t.motorcar ?? t.motor_vehicle ?? t.vehicle ?? t.access;
      if (toegang !== 'yes' && toegang !== 'permissive') net.dichtKnoop[i] = true;
    }
    if (t.amenity === 'school' || t.amenity === 'kindergarten') {
      const s = naarRD(p.positie);
      for (let si = 0; si < net.sa.length; si++) {
        const a = net.xy[net.sa[si]], b = net.xy[net.sb[si]];
        if (Math.min(a[0], b[0]) - 75 > s[0] || Math.max(a[0], b[0]) + 75 < s[0] || Math.min(a[1], b[1]) - 75 > s[1] || Math.max(a[1], b[1]) + 75 < s[1]) continue;
        if (afstandTotSegment(s, a, b) <= 75) net.school[si] = t.name ?? 'een school';
      }
    }
  }
  return net;
}

type Profiel = 'auto' | 'vracht';

/** Belasting van een wegtype met het omgeleide verkeer erbij, als deel van wat aanvaardbaar is. */
export const belasting = (klasse: string, omgeleid: number) => (WEGKLASSEN[klasse].eigen + omgeleid) / WEGKLASSEN[klasse].aanvaardbaar;

function wegFactor(w: Weg, profiel: Profiel, omgeleid: number, eigenWeg = ''): number {
  if (w.autoDicht) return Infinity;
  if (profiel === 'vracht' && w.vracht.length) return Infinity;
  const k = WEGKLASSEN[w.klasse];
  let f = profiel === 'auto' ? k.factorAuto : k.factorVracht;
  // op de afgesloten weg zelf reed dit verkeer al: daar komt niets bij
  const b = eigenWeg && w.naam === eigenWeg ? 0 : belasting(w.klasse, omgeleid);
  if (b > 1) f *= Math.min(4, 1 + 2 * (b - 1));
  if (profiel === 'vracht' && w.rang > 0 && w.maxSnelheid !== undefined && w.maxSnelheid <= 30) f *= 1.5;
  return f;
}

/** Mag het segment bereden worden van knoop 'van' naar de andere kant? */
const magRijden = (net: Netwerk, si: number, van: number) => {
  const r = net.wegen[net.sw[si]].richting;
  return r === 0 || (r === 1 ? net.sa[si] === van : net.sb[si] === van);
};
const overkant = (net: Netwerk, si: number, van: number) => (net.sa[si] === van ? net.sb[si] : net.sa[si]);

interface Pad { knopen: number[]; segmenten: number[] }

function kortstePad(net: Netwerk, van: number, naar: number, factor: number[], schoolFactor: number, dicht: Set<number>): Pad | null {
  const n = net.xy.length;
  const afstand = new Float64Array(n).fill(Infinity);
  const viaSeg = new Int32Array(n).fill(-1);
  const klaar = new Uint8Array(n);
  // binaire heap van [kosten, knoop]
  const hk: number[] = [], hn: number[] = [];
  const duw = (k: number, kn: number) => {
    let i = hk.push(k) - 1;
    hn.push(kn);
    while (i > 0) {
      const o = (i - 1) >> 1;
      if (hk[o] <= hk[i]) break;
      [hk[o], hk[i]] = [hk[i], hk[o]];
      [hn[o], hn[i]] = [hn[i], hn[o]];
      i = o;
    }
  };
  const haal = (): number => {
    const top = hn[0];
    const lk = hk.pop()!, ln = hn.pop()!;
    if (hk.length) {
      hk[0] = lk; hn[0] = ln;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < hk.length && hk[l] < hk[m]) m = l;
        if (r < hk.length && hk[r] < hk[m]) m = r;
        if (m === i) break;
        [hk[m], hk[i]] = [hk[i], hk[m]];
        [hn[m], hn[i]] = [hn[i], hn[m]];
        i = m;
      }
    }
    return top;
  };
  afstand[van] = 0;
  duw(0, van);
  while (hk.length) {
    const u = haal();
    if (klaar[u]) continue;
    klaar[u] = 1;
    if (u === naar) break;
    for (const si of net.buren[u]) {
      if (dicht.has(si) || !magRijden(net, si, u)) continue;
      const f = factor[net.sw[si]];
      if (f === Infinity) continue;
      const v = overkant(net, si, u);
      if (klaar[v] || (net.dichtKnoop[v] && v !== naar)) continue;
      const k = afstand[u] + net.sl[si] * f * (net.school[si] ? schoolFactor : 1);
      if (k < afstand[v]) { afstand[v] = k; viaSeg[v] = si; duw(k, v); }
    }
  }
  if (afstand[naar] === Infinity) return null;
  const knopen = [naar], segmenten: number[] = [];
  for (let u = naar; u !== van;) {
    const si = viaSeg[u];
    segmenten.push(si);
    u = overkant(net, si, u);
    knopen.push(u);
  }
  return { knopen: knopen.reverse(), segmenten: segmenten.reverse() };
}

interface Afsluiting { dicht: Set<number>; primair: Set<number> }

function vindAfsluiting(net: Netwerk, l: Lijn, tolerantie: number, volledig: boolean, kruispunt: boolean): Afsluiting {
  const xs = l.pts.map((p) => p[0]), ys = l.pts.map((p) => p[1]);
  const x0 = Math.min(...xs) - tolerantie, x1 = Math.max(...xs) + tolerantie, y0 = Math.min(...ys) - tolerantie, y1 = Math.max(...ys) + tolerantie;
  const kandidaten: number[] = [];
  for (let si = 0; si < net.sa.length; si++) {
    const a = net.xy[net.sa[si]], b = net.xy[net.sb[si]];
    if (Math.max(a[0], b[0]) >= x0 && Math.min(a[0], b[0]) <= x1 && Math.max(a[1], b[1]) >= y0 && Math.min(a[1], b[1]) <= y1) kandidaten.push(si);
  }
  const primair = new Set<number>();
  const nabij = new Map<number, boolean>(); // segment -> evenwijdig aan het werkvak
  let dichtstbij = -1, dichtstbijAfstand = Infinity;
  const stappen = Math.max(1, Math.ceil(l.lengte / 3));
  for (let i = 0; i <= stappen; i++) {
    const s = (l.lengte * i) / stappen;
    const p = l.punt(s), r = l.richting(s);
    let beste = -1, besteAfstand = Infinity;
    for (const si of kandidaten) {
      const a = net.xy[net.sa[si]], b = net.xy[net.sb[si]];
      const d = afstandTotSegment(p, a, b);
      if (d > tolerantie) continue;
      const evenwijdig = Math.abs(dot(eenheid(sub(b, a)), r)) >= 0.8;
      nabij.set(si, (nabij.get(si) ?? false) || evenwijdig);
      if (evenwijdig && d < besteAfstand) { beste = si; besteAfstand = d; }
      if (d < dichtstbijAfstand) { dichtstbij = si; dichtstbijAfstand = d; }
    }
    if (beste >= 0) primair.add(beste);
  }
  if (!primair.size && dichtstbij >= 0) primair.add(dichtstbij);
  const dicht = new Set(primair);
  const namen = new Set([...primair].map((si) => net.wegen[net.sw[si]].naam).filter(Boolean));
  for (const [si, evenwijdig] of nabij) {
    // gescheiden rijbanen van dezelfde weg gaan bij een volledige afsluiting allebei dicht
    if (kruispunt || (volledig && evenwijdig && namen.has(net.wegen[net.sw[si]].naam))) dicht.add(si);
  }
  return { dicht, primair };
}

interface Uitloop { pad: number[]; lengte: number }

/**
 * Loop vanaf een eind van de afsluiting de weg af, van de afsluiting vandaan, tot het eerste kruispunt met een weg
 * van voldoende orde. 'op' = tegen de rijrichting in (waar het verkeer vandaan komt), 'af' = met de rijrichting mee.
 */
function loopUit(net: Netwerk, start: number, hoe: 'op' | 'af', richting: XY, dicht: Set<number>, minRang: number, naam: string, maxAfstand = 3000): Uitloop {
  const pad = [start];
  let lengte = 0, vorige = -1, r = richting, eersteKruispunt: Uitloop | null = null;
  const bezocht = new Set([start]);
  for (;;) {
    const cur = pad[pad.length - 1];
    const opties = net.buren[cur].filter((si) => {
      if (dicht.has(si) || net.wegen[net.sw[si]].autoDicht) return false;
      const v = overkant(net, si, cur);
      return v !== vorige && !net.dichtKnoop[v];
    });
    const door = opties
      .filter((si) => (hoe === 'op' ? magRijden(net, si, overkant(net, si, cur)) : magRijden(net, si, cur)))
      .map((si) => {
        const v = overkant(net, si, cur);
        const recht = dot(eenheid(sub(net.xy[v], net.xy[cur])), r);
        return { si, v, recht, score: recht + (naam && net.wegen[net.sw[si]].naam === naam ? 0.3 : 0) };
      })
      .filter((o) => o.recht > 0.3 && !bezocht.has(o.v))
      .sort((a, b) => b.score - a.score)[0];
    const zijwegen = opties.filter((si) => si !== door?.si);
    if (zijwegen.length && !eersteKruispunt) eersteKruispunt = { pad: [...pad], lengte };
    if (zijwegen.some((si) => net.wegen[net.sw[si]].rang >= minRang)) return { pad, lengte };
    if (!door || lengte + net.sl[door.si] > maxAfstand) return eersteKruispunt ?? { pad, lengte };
    lengte += net.sl[door.si];
    r = eenheid(sub(net.xy[door.v], net.xy[cur]));
    vorige = cur;
    bezocht.add(door.v);
    pad.push(door.v);
  }
}

interface Route { knopen: number[]; segmenten: number[]; lengte: number; direct: number }

const WINDSTREKEN = ['noord', 'noordoost', 'oost', 'zuidoost', 'zuid', 'zuidwest', 'west', 'noordwest'];
const windstreek = (van: XY, naar: XY) => WINDSTREKEN[Math.round((((Math.atan2(naar[0] - van[0], naar[1] - van[1]) * 180) / Math.PI + 360) % 360) / 45) % 8];
const afgerond = (m: number) => (m >= 1000 ? Math.round(m / 100) * 100 : Math.round(m / 10) * 10);
export const afstandTekst = (m: number) => (m >= 1000 ? `${(Math.round(m / 100) / 10).toLocaleString('nl-NL')} km` : `${Math.round(m / 10) * 10} m`);

export interface OmleidingInvoer {
  wegen: OsmWeg[];
  punten?: OsmPunt[];
  werkvak: LngLat[];
  werkvakBreedte: number;
  positie: Werkpositie;
  zijde: 'links' | 'rechts' | 'midden';
  /** A5 = één richting omgeleid, A6 = volledige afsluiting. */
  maatregel: string;
  /** Alleen bij A5: welke richting wordt omgeleid. Leeg = de richting aan de werkzijde. */
  richting?: 'heen' | 'terug';
  /** Maatgevend spitsuur, beide richtingen (mvt/u). */
  intensiteit: number;
  vrachtAandeel: number;
  rijbaanBreedte: number;
  sleutel?: string;
  nu?: string;
  /** Datum van de kaartgegevens (Overpass: osm3s.timestamp_osm_base). */
  kaartStand?: string;
}

export interface OmleidingUitkomst {
  advies: OmleidingAdvies | null;
  fout?: string;
  /** Het zoekgebied was te klein: opnieuw proberen met een groter wegennet. */
  uitbreiden: boolean;
}

export function bepaalOmleiding(inv: OmleidingInvoer): OmleidingUitkomst {
  if (inv.werkvak.length < 2) return { advies: null, fout: 'Teken eerst het werkvak.', uitbreiden: false };
  const net = bouwNetwerk(inv.wegen, inv.punten);
  const l = Lijn.vanWGS(inv.werkvak);
  const volledig = inv.maatregel !== 'A5';
  const tolerantie = Math.min(20, Math.max(8, inv.rijbaanBreedte / 2 + inv.werkvakBreedte / 2 + 4));
  const { dicht, primair } = vindAfsluiting(net, l, tolerantie, volledig, inv.positie === 'kruispunt');
  if (!primair.size) return { advies: null, fout: `Geen rijbaan gevonden binnen ${Math.round(tolerantie)} m van het werkvak (OpenStreetMap).`, uitbreiden: false };

  // Aaneengesloten delen van de afsluiting (bij gescheiden rijbanen één deel per rijbaan)
  const groep = new Map<number, number>();
  const vind = (x: number): number => { const o = groep.get(x) ?? x; if (o === x) return x; const w = vind(o); groep.set(x, w); return w; };
  const perKnoop = new Map<number, number>();
  for (const si of dicht) {
    for (const k of [net.sa[si], net.sb[si]]) {
      const eerder = perKnoop.get(k);
      if (eerder === undefined) perKnoop.set(k, si); else groep.set(vind(si), vind(eerder));
    }
  }
  type Deel = { knopen: Set<number>; eenrichting: boolean; mee: number };
  const delen = new Map<number, Deel>();
  for (const si of dicht) {
    const g = vind(si);
    const d = delen.get(g) ?? { knopen: new Set<number>(), eenrichting: true, mee: 0 };
    d.knopen.add(net.sa[si]).add(net.sb[si]);
    const w = net.wegen[net.sw[si]];
    if (w.richting === 0) d.eenrichting = false;
    else {
      const a = net.xy[net.sa[si]], b = net.xy[net.sb[si]];
      d.mee += dot(eenheid(sub(b, a)), l.richting(station(l, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]))) * w.richting;
    }
    delen.set(g, d);
  }
  const einden = (ds: Deel[]) => {
    let a = -1, b = -1, sa = Infinity, sb = -Infinity;
    for (const d of ds) for (const k of d.knopen) {
      const s = station(l, net.xy[k]);
      // bij gelijk station (zijtak op een kruispunt) telt de knoop die het dichtst bij de lijn ligt
      if (s < sa) { sa = s; a = k; }
      if (s > sb) { sb = s; b = k; }
    }
    return { a, b, sa, sb };
  };
  const alle = [...delen.values()];
  const twee = alle.filter((d) => !d.eenrichting);
  const eenHeen = alle.filter((d) => d.eenrichting && d.mee >= 0);
  const eenTerug = alle.filter((d) => d.eenrichting && d.mee < 0);
  const waarschuwingen: string[] = [];
  const vragen: { richting: 'heen' | 'terug'; van: number; naar: number; lengte: number }[] = [];
  const vraag = (richting: 'heen' | 'terug', ds: Deel[]) => {
    if (!ds.length || vragen.some((v) => v.richting === richting)) return;
    const e = einden(ds);
    if (e.a < 0 || e.a === e.b) return;
    vragen.push(richting === 'heen' ? { richting, van: e.a, naar: e.b, lengte: e.sb - e.sa } : { richting, van: e.b, naar: e.a, lengte: e.sb - e.sa });
  };
  if (twee.length) {
    if (volledig) { vraag('heen', twee); vraag('terug', twee); }
    else vraag(inv.richting ?? (inv.zijde === 'links' ? 'terug' : 'heen'), twee);
  }
  if (volledig || !twee.length) { vraag('heen', eenHeen); vraag('terug', eenTerug); }
  if (!vragen.length) return { advies: null, fout: 'De afsluiting kon niet aan het wegennet worden gekoppeld; teken de omleiding met de hand.', uitbreiden: false };
  if (!volledig && twee.length && inv.zijde === 'midden' && !inv.richting) waarschuwingen.push('Werk in het midden van de weg: de app kan niet zien welke richting blijft rijden. Controleer de omgeleide richting.');
  if (inv.positie === 'kruispunt') waarschuwingen.push('Werk op een kruispunt: de omleiding is bepaald voor de weg in de tekenrichting van het werkvak. Beoordeel de zijtakken zelf.');

  const hoofd = [...primair].map((si) => net.wegen[net.sw[si]]);
  const rang = Math.max(...hoofd.map((w) => w.rang));
  const naam = hoofd.find((w) => w.naam)?.naam ?? '';
  const minRang = Math.max(0, Math.min(rang, 2));
  const omgeleid = Math.round(inv.intensiteit * (volledig ? 1 : 0.5));
  const factorAuto = net.wegen.map((w) => wegFactor(w, 'auto', omgeleid, naam));
  const factorVracht = net.wegen.map((w) => wegFactor(w, 'vracht', omgeleid, naam));
  const beginRichting = l.richting(0), eindRichting = l.richting(l.lengte);

  const zoek = (v: (typeof vragen)[number], profiel: Profiel): Route | null => {
    const uitHeen: XY = [-beginRichting[0], -beginRichting[1]];
    const op = loopUit(net, v.van, 'op', v.richting === 'heen' ? uitHeen : eindRichting, dicht, minRang, naam);
    const af = loopUit(net, v.naar, 'af', v.richting === 'heen' ? eindRichting : uitHeen, dicht, minRang, naam);
    const begin = op.pad[op.pad.length - 1], eind = af.pad[af.pad.length - 1];
    if (begin === eind) return null;
    const pad = kortstePad(net, begin, eind, profiel === 'auto' ? factorAuto : factorVracht, profiel === 'auto' ? 1.5 : 2.5, dicht);
    if (!pad) return null;
    // Het stuk dat de route nog over de afgesloten weg zelf rijdt hoort niet bij de omleiding
    const aanloop = [...op.pad].reverse();
    let i = 0;
    while (i + 1 < aanloop.length && i + 1 < pad.knopen.length - 1 && pad.knopen[i + 1] === aanloop[i + 1]) i++;
    let j = 0;
    const n = pad.knopen.length, m = af.pad.length;
    while (j + 1 < m && n - 2 - j > i && pad.knopen[n - 2 - j] === af.pad[m - 2 - j]) j++;
    const knopen = pad.knopen.slice(i, n - j);
    const segmenten = pad.segmenten.slice(i, n - 1 - j);
    const som = (ks: number[]) => ks.slice(1).reduce((t, k, x) => t + norm(sub(net.xy[k], net.xy[ks[x]])), 0);
    return {
      knopen, segmenten,
      lengte: segmenten.reduce((t, si) => t + net.sl[si], 0),
      direct: som(aanloop.slice(i)) + v.lengte + som(af.pad.slice(0, m - j)),
    };
  };

  const ongeschiktVoorVracht = (r: Route) => r.segmenten.reduce((t, si) => {
    const w = net.wegen[net.sw[si]];
    return t + (w.rang <= 0 || (w.maxSnelheid !== undefined && w.maxSnelheid <= 30) || net.school[si] ? net.sl[si] : 0);
  }, 0);
  const beperkingenOp = (r: Route) => [...new Set(r.segmenten.flatMap((si) => {
    const w = net.wegen[net.sw[si]];
    return w.vracht.map((b) => `${w.naam || WEGKLASSEN[w.klasse].naam}: ${b}`);
  }))];

  const maakRoute = (r: Route, v: (typeof vragen)[number], doelgroep: Omleidingsroute['doelgroep']): Omleidingsroute => {
    const stappen: Omleidingsroute['stappen'] = [];
    const druk = new Map<string, { lengte: number; klasse: string }>();
    const scholen = new Set<string>();
    let rustig = 0;
    for (const si of r.segmenten) {
      const w = net.wegen[net.sw[si]];
      const k = WEGKLASSEN[w.klasse];
      const straat = w.naam || `${k.naam} zonder naam`;
      const laatste = stappen[stappen.length - 1];
      if (laatste && laatste.straat === straat) laatste.lengte += net.sl[si];
      else stappen.push({ straat, wegtype: k.naam, lengte: net.sl[si] });
      if (belasting(w.klasse, omgeleid) > 1 && !(naam && w.naam === naam)) druk.set(straat, { lengte: (druk.get(straat)?.lengte ?? 0) + net.sl[si], klasse: w.klasse });
      if (w.rang <= 0 || (w.maxSnelheid !== undefined && w.maxSnelheid <= 30)) rustig += net.sl[si];
      if (net.school[si]) scholen.add(net.school[si]);
    }
    // korte naamloze verbindingsstukjes weglaten uit de beschrijving
    const schoon = stappen.filter((s) => s.lengte >= 25 || !/zonder naam$/.test(s.straat)).map((s) => ({ ...s, lengte: afgerond(s.lengte) }));
    const aandacht: string[] = [];
    for (const klasse of new Set([...druk.values()].map((d) => d.klasse))) {
      const k = WEGKLASSEN[klasse];
      const namen = [...druk].filter(([, d]) => d.klasse === klasse).map(([straat]) => straat);
      aandacht.push(`${namen.join(', ')} (${k.naam}): met het omgeleide verkeer ca. ${k.eigen + omgeleid} mvt/u in het spitsuur, tegen ca. ${k.aanvaardbaar} mvt/u aanvaardbaar voor dit wegtype. Afstemmen met de wegbeheerder.`);
    }
    if (rustig >= 50) aandacht.push(`${afstandTekst(rustig)} van de route loopt door woonstraten of 30 km/u-gebied.`);
    for (const s of scholen) aandacht.push(`De route komt langs ${s}: rekening houden met begin en eind van de schooldag.`);
    if (doelgroep !== 'vracht' && doelgroep !== 'overig') for (const b of beperkingenOp(r)) aandacht.push(`Beperking voor vrachtverkeer op de route (${b}).`);
    const omrijden = Math.max(0, r.lengte - r.direct);
    if (omrijden > 5000) aandacht.push(`Lange omleiding (${afstandTekst(omrijden)} extra): vooraankondiging op afstand en afstemming met aangrenzende wegbeheerders.`);
    return {
      doelgroep,
      richting: v.richting,
      richtingTekst: `richting ${windstreek(net.xy[v.van], net.xy[v.naar])}`,
      lijn: r.knopen.map((k) => net.ll[k]),
      lengte: afgerond(r.lengte),
      omrijden: afgerond(omrijden),
      stappen: schoon,
      beslispunten: schoon.length + 1,
      aandacht,
    };
  };

  const auto = vragen.map((v) => zoek(v, 'auto'));
  if (auto.some((r) => !r)) {
    return { advies: null, fout: 'Geen omleidingsroute gevonden in het doorzochte gebied. Mogelijk is de weg doodlopend of ligt de route verder weg.', uitbreiden: true };
  }
  const vracht = vragen.map((v) => zoek(v, 'vracht'));
  const zelfdePad = (a: Route, b: Route) => a.knopen.length === b.knopen.length && a.knopen.every((k, i) => k === b.knopen[i]);
  const vrachtPerUur = Math.round(inv.intensiteit * inv.vrachtAandeel);
  const verbodenOpWeg = [...new Set(hoofd.flatMap((w) => w.vracht))];

  let vrachtApart = false, vrachtReden = '', uitbreiden = false;
  const apart = vragen.map(() => false);
  if (verbodenOpWeg.length) {
    vrachtReden = `De afgesloten weg is zelf niet vrij toegankelijk voor vrachtverkeer (${verbodenOpWeg.join(', ')}); een aparte vrachtroute is niet nodig.`;
  } else {
    const redenen: string[] = [];
    let geenBeter = 0;
    vragen.forEach((v, i) => {
      const a = auto[i]!, vr = vracht[i];
      const verboden = beperkingenOp(a);
      const ongeschikt = ongeschiktVoorVracht(a);
      if (verboden.length) {
        if (vr) { apart[i] = true; redenen.push(`de route voor het overige verkeer is voor vracht niet toegestaan (${verboden.join('; ')})`); }
        else { uitbreiden = true; waarschuwingen.push(`Op de omleiding geldt een beperking voor vrachtverkeer (${verboden.join('; ')}) en er is geen vrachtroute gevonden in het doorzochte gebied. Bepaal de vrachtroute met de hand.`); }
      } else if (vr && !zelfdePad(a, vr) && ongeschikt > 200 && ongeschiktVoorVracht(vr) <= 0.5 * ongeschikt && vr.lengte <= Math.max(3 * a.lengte, a.lengte + 3000)) {
        apart[i] = true;
        redenen.push(`de route voor het overige verkeer loopt ${afstandTekst(ongeschikt)} door woonstraten, 30 km/u-gebied of langs een school`);
      } else if (ongeschikt > 200) geenBeter = Math.max(geenBeter, ongeschikt);
    });
    vrachtApart = apart.some(Boolean);
    vrachtReden = vrachtApart
      ? `Aparte omleiding voor vrachtverkeer: ${[...new Set(redenen)].join('; ')}. De vrachtroute volgt wegen zonder gewichts-, hoogte-, breedte- of lengtebeperking en zonder vrachtverbod.`
      : geenBeter
        ? `Eén omleiding voor alle verkeer, maar ${afstandTekst(geenBeter)} daarvan loopt door woonstraten, 30 km/u-gebied of langs een school en een betere route voor vracht is in het doorzochte gebied niet gevonden. Beoordeel breedte en bochten voor vrachtauto's, of wijs in overleg met de wegbeheerder een vrachtroute op afstand aan.`
        : 'Eén omleiding voor alle verkeer: op de route staat in OpenStreetMap geen gewichts-, hoogte-, breedte- of lengtebeperking en geen vrachtverbod, en de route loopt vrijwel geheel over doorgaande wegen.';
    if (!vrachtApart && geenBeter) waarschuwingen.push('Vrachtverkeer rijdt met het overige verkeer door woonstraten: geen betere vrachtroute gevonden.');
  }

  let routes: Omleidingsroute[] = [];
  vragen.forEach((v, i) => {
    if (apart[i]) routes.push(maakRoute(auto[i]!, v, 'overig'), maakRoute(vracht[i]!, v, 'vracht'));
    else routes.push(maakRoute(auto[i]!, v, 'alle'));
  });
  // Heen en terug over precies dezelfde wegen: één route voor beide richtingen
  // (of over dezelfde straten met alleen een andere rijbaan of rotondehelft)
  const spiegel = (a: Omleidingsroute, b: Omleidingsroute) => {
    const sa = a.stappen.map((s) => s.straat), sb = b.stappen.map((s) => s.straat).reverse();
    return sa.length === sb.length && sa.every((s, i) => s === sb[i]) && Math.abs(a.lengte - b.lengte) <= 0.15 * Math.max(a.lengte, b.lengte);
  };
  for (const doelgroep of ['alle', 'overig', 'vracht'] as const) {
    const heen = routes.find((r) => r.doelgroep === doelgroep && r.richting === 'heen');
    const terug = routes.find((r) => r.doelgroep === doelgroep && r.richting === 'terug');
    if (heen && terug && spiegel(heen, terug)) {
      heen.richting = 'beide';
      heen.richtingTekst = 'beide richtingen';
      heen.aandacht = [...new Set([...heen.aandacht, ...terug.aandacht])];
      routes = routes.filter((r) => r !== terug);
    }
  }
  if (!volledig) waarschuwingen.push(`Omgeleid wordt het verkeer ${routes[0].richtingTekst}; de andere richting rijdt langs het werk.`);
  if ([...delen.values()].length > 1 && !volledig) waarschuwingen.push('Gescheiden rijbanen bij het werkvak: controleer welke rijbaan dicht gaat.');

  const uitgangspunten = [
    `Afgesloten: ${naam || 'weg zonder naam'} (${WEGKLASSEN[hoofd[0].klasse].naam}), ${volledig ? 'beide richtingen' : 'één richting'}. Om te leiden verkeer ca. ${omgeleid} mvt/u in het maatgevende spitsuur, waarvan ca. ${Math.round(omgeleid * inv.vrachtAandeel)} vrachtauto's (${Math.round(inv.vrachtAandeel * 100)}%).`,
    'De route is gekozen op de laagste weerstand: lengte maal een factor per wegtype. Wegen van hogere orde wegen lichter; woonstraten en woonerven zwaarder. Kan een weg het omgeleide verkeer naar verwachting niet verwerken, dan loopt de factor verder op, zodat drukke stromen over hoofdwegen worden geleid.',
    'Afgesloten voor de route: wegen verboden voor motorvoertuigen of alleen voor bestemmingsverkeer, tegen de rijrichting van eenrichtingswegen in, en doorgangen met een paaltje of hek. Voor vracht ook: gewicht onder 50 t, hoogte onder 4,0 m, breedte onder 2,6 m, lengte onder 18,75 m en vrachtverboden.',
    'Wegennet en beperkingen komen uit OpenStreetMap. De intensiteiten op de omleidingsroute zijn kentallen per wegtype, geen tellingen. Afslagverboden, tijdelijke afsluitingen en andere werken op de route zijn niet meegenomen: controleer die in Melvin en bij de wegbeheerder.',
  ];
  if (vrachtPerUur < 1 && vrachtApart) waarschuwingen.push('Het aandeel vrachtverkeer is zeer laag; overleg met de wegbeheerder of een aparte vrachtroute nodig is.');

  return {
    advies: { sleutel: inv.sleutel ?? '', berekendOp: inv.nu ?? new Date().toISOString(), bron: `OpenStreetMap${inv.kaartStand ? `, stand ${inv.kaartStand.slice(0, 10).split('-').reverse().join('-')}` : ''}`, routes, vrachtApart, vrachtReden, uitgangspunten, waarschuwingen },
    uitbreiden,
  };
}

/** Heeft de gekozen maatregel voor autoverkeer een omleiding nodig? */
export const autoOmleidingNodig = (keuzeAuto: string) => keuzeAuto === 'A5' || keuzeAuto === 'A6';

/** Kenmerk van de invoer waarop een advies is berekend; verandert de invoer, dan is het advies verouderd. */
export function omleidingSleutel(fase: Fase, keuzeAuto: string, intensiteit: number, vrachtAandeel: number): string {
  return [keuzeAuto, fase.omleidingRichting ?? '', fase.positie, fase.zijde, intensiteit, vrachtAandeel, fase.werkvak.map((p) => p.map((x) => x.toFixed(6)).join(',')).join(';')].join('|');
}

/** Alle omleidingslijnen van een fase, gesplitst naar doelgroep. Een handgetekende route telt als route voor alle verkeer. */
export function omleidingLijnen(fase: Fase): { alle: LngLat[][]; vracht: LngLat[][] } {
  const routes = fase.omleidingAdvies?.routes.filter((r) => r.lijn.length >= 2) ?? [];
  if (!routes.length) return { alle: fase.omleiding.length >= 2 ? [fase.omleiding] : [], vracht: [] };
  return { alle: routes.filter((r) => r.doelgroep !== 'vracht').map((r) => r.lijn), vracht: routes.filter((r) => r.doelgroep === 'vracht').map((r) => r.lijn) };
}

export const DOELGROEP_NAAM: Record<Omleidingsroute['doelgroep'], string> = { alle: 'Alle verkeer', overig: 'Overig verkeer (geen vracht)', vracht: 'Vrachtverkeer' };

/** Eén regel per route, voor tekening, toelichting en scherm. */
export function routeRegel(r: Omleidingsroute): string {
  return `${DOELGROEP_NAAM[r.doelgroep]}, ${r.richtingTekst}: ${afstandTekst(r.lengte)}${r.omrijden > 0 ? ` (${afstandTekst(r.omrijden)} om)` : ''} via ${r.stappen.map((s) => s.straat).filter((s, i, a) => s !== a[i - 1]).join(', ')}.`;
}

/** Zoekgebieden, van klein naar groot: binnen 'alle' meter alle wegen, binnen 'hoofd' meter alleen de doorgaande wegen. */
export const ZOEKGEBIEDEN = [
  { alle: 1500, hoofd: 4000, lokaal: true },
  { alle: 3000, hoofd: 10000, lokaal: true },
  { alle: 3000, hoofd: 25000, lokaal: false },
] as const;

/** Overpass-query voor het wegennet rond een punt, met afsluitingen (paaltjes, hekken) en scholen. */
export function omleidingQuery(midden: LngLat, gebied: { alle: number; hoofd: number; lokaal: boolean }): string {
  const [lon, lat] = midden.map((x) => x.toFixed(6));
  const hoofd = `motorway|trunk|primary|secondary|tertiary${gebied.lokaal ? '|unclassified' : ''}`;
  return `[out:json][timeout:40];
(
  way(around:${gebied.alle},${lat},${lon})["highway"~"^(${hoofd}|unclassified|residential|living_street)(_link)?$"];
  way(around:${gebied.hoofd},${lat},${lon})["highway"~"^(${hoofd})(_link)?$"];
)->.w;
.w out geom;
node(w.w)["barrier"];
out;
nwr(around:${gebied.alle},${lat},${lon})["amenity"~"^(school|kindergarten)$"];
out tags center;`;
}

interface OverpassElement { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; nodes?: number[]; geometry?: { lat: number; lon: number }[]; tags?: Record<string, string> }

/** Splits het Overpass-antwoord in wegen en punten (afsluitingen en scholen). */
export function leesOverpass(elementen: OverpassElement[]): { wegen: OsmWeg[]; punten: OsmPunt[] } {
  const wegen: OsmWeg[] = [], punten: OsmPunt[] = [];
  for (const e of elementen) {
    if (e.type === 'way' && e.tags?.highway && e.nodes && e.geometry) wegen.push({ id: e.id, nodes: e.nodes, geometry: e.geometry, tags: e.tags });
    else {
      const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
      if (lat !== undefined && lon !== undefined && (e.tags?.barrier || e.tags?.amenity)) punten.push({ id: e.type === 'node' ? e.id : -e.id, positie: [lon, lat], tags: e.tags });
    }
  }
  return { wegen, punten };
}
