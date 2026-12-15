// Segmentatie: knip het tracé in wegvakken waar de wegkenmerken wijzigen.
// Zuivere functie van tracé + brondata (RD-meters). Ontbreekt een bron, dan krijgt het kenmerk soort 'ontbreekt'
// met de reden erbij; er wordt nooit een waarde gegokt.

import { categorieUitNWB, vulSchattingenAan, legeOmgeving } from '../omgeving';
import type { Strook } from '../dwarsprofiel';
import { Lijn, naarWGS, type XY } from '../geo';
import type { LngLat, Wegcategorie } from '../types';
import { BRON_NAAM, valtUit, type BgtVlak, type Brondata, type Bronsleutel, type NwbWegvak, type WkdKenmerk } from './brondata';
import { bboxVan, deelLijn, dichtstOpLijn, hoekTussen, puntInVlak, Raster } from './ruimtelijk';
import type { Kenmerk, Sleufpositie, WegvakKenmerken } from './types';

/** Afstand tussen de meetpunten langs het tracé (m). */
export const STAP = 10;
/** Kortere stukken worden bij het aangrenzende wegvak gevoegd (m). */
export const MIN_LENGTE = 30;
/** Zoekafstand naar het NWB-wegvak waar het tracé langs loopt (m). */
export const ZOEK_NWB = 40;
/** Grootste hoek tussen tracé en weg om nog als "langs de weg" te tellen (graden). */
export const MAX_HOEK = 35;
/** Halve breedte van de dwarsdoorsnede door de BGT (m). */
export const HALVE_DOORSNEDE = 20;
const DSTAP = 0.1;

/** Baansubsoorten in het NWB die geen weg voor autoverkeer zijn. */
const GEEN_RIJBAAN = new Set(['FP', 'VP', 'RP', 'VD', 'VZ', 'BU', 'OVB', 'BUS', 'TRB_FP']);
export const isRotonde = (w: NwbWegvak) => ['NRB', 'MRB', 'TRB', 'GRB'].includes(w.bst);
export const isAutoweg = (w: NwbWegvak) => !GEEN_RIJBAAN.has(w.bst);

/** Indexen over de brondata, gedeeld door segmentatie en knelpuntdetectie. */
export class Bronindex {
  readonly nwb = new Raster<NwbWegvak>(50);
  readonly bgt = new Raster<BgtVlak>(25);
  readonly snelheid = new Map<number, WkdKenmerk<number>[]>();
  readonly kom = new Map<number, WkdKenmerk<string>[]>();
  readonly categorie = new Map<number, WkdKenmerk<string>[]>();
  readonly rijstroken = new Map<number, WkdKenmerk<number>[]>();
  readonly fietsstrook = new Map<number, WkdKenmerk<boolean>[]>();
  readonly bus = new Raster<XY[]>(50);
  constructor(readonly data: Brondata) {
    for (const l of data.busroutes ?? []) this.bus.voegToe(l, bboxVan(l));
    for (const w of data.nwb) this.nwb.voegToe(w, bboxVan(w.lijn));
    for (const v of data.bgt) this.bgt.voegToe(v, bboxVan(v.ringen[0]));
    const vul = <T,>(m: Map<number, WkdKenmerk<T>[]>, l: WkdKenmerk<T>[]) => { for (const k of l) { const x = m.get(k.wvk); if (x) x.push(k); else m.set(k.wvk, [k]); } };
    vul(this.snelheid, data.snelheden);
    vul(this.kom, data.kommen);
    vul(this.categorie, data.wegcategorie);
    vul(this.rijstroken, data.rijstroken ?? []);
    vul(this.fietsstrook, data.fietsstroken ?? []);
  }
  /** Kenmerk uit de Wegkenmerkendatabase dat op dit punt van het wegvak geldt. */
  wkd<T>(m: Map<number, WkdKenmerk<T>[]>, wvk: number, p: XY): WkdKenmerk<T> | null {
    let best: WkdKenmerk<T> | null = null, d = 15;
    for (const k of m.get(wvk) ?? []) {
      const a = dichtstOpLijn(p, k.lijn).afstand;
      if (a < d) { d = a; best = k; }
    }
    return best;
  }
  strookOp(p: XY): { strook: Strook; functie: string } | null {
    // rijbaan gaat voor als vlakken overlappen (bijv. drempel over rijbaan)
    let gevonden: BgtVlak | null = null;
    for (const v of this.bgt.rond(p)) {
      if (!puntInVlak(p, v.ringen)) continue;
      if (v.strook === 'rijbaan') return v;
      gevonden ??= v;
    }
    return gevonden;
  }
  /** Het wegvak waar het tracé op dit punt langs loopt: dichtstbij en ongeveer evenwijdig. */
  wegLangs(p: XY, richting: XY): { w: NwbWegvak; afstand: number; punt: XY } | null {
    let best: { w: NwbWegvak; afstand: number; punt: XY } | null = null;
    for (const w of this.nwb.rond(p, ZOEK_NWB)) {
      if (!isAutoweg(w)) continue;
      const d = dichtstOpLijn(p, w.lijn);
      if (d.afstand > ZOEK_NWB || hoekTussen(richting, d.richting) > MAX_HOEK) continue;
      if (!best || d.afstand < best.afstand) best = { w, afstand: d.afstand, punt: d.punt };
    }
    return best;
  }
}

export interface Doorsnede {
  /** Strook op de hartlijn van de sleuf. */
  positie: Sleufpositie;
  inrit: boolean;
  /** Dichtstbijzijnde rijbaan in de doorsnede; null als er binnen de doorsnede geen rijbaan ligt. */
  rijbaan: { breedte: number; afstand: number; diepte: number; zijde: 'links' | 'rechts' } | null;
  fietspad: boolean;
  voetpad: boolean;
  /** Strook waarin de hartlijn ligt: breedte en grootste aaneengesloten rest naast de sleuf. */
  strook: { breedte: number; rest: number };
  /** Parkeerstrook waarin de sleuf ligt, of die tussen de sleuf en de rijbaan tegen de rijbaan aan ligt. */
  parkeer: { breedte: number } | null;
}

/** Meet de dwarsdoorsnede door de BGT op één punt van het tracé. Offsets positief = links van de tekenrichting. */
export function meetDoorsnede(index: Bronindex, lijn: Lijn, s: number, sleufBreedte: number): Doorsnede {
  const segs: { strook: Strook; van: number; tot: number }[] = [];
  for (let o = -HALVE_DOORSNEDE; o <= HALVE_DOORSNEDE + 1e-9; o += DSTAP) {
    const strook = index.strookOp(lijn.offset(s, o))?.strook ?? 'leeg';
    const laatste = segs[segs.length - 1];
    if (laatste && laatste.strook === strook) laatste.tot = o + DSTAP / 2;
    else segs.push({ strook, van: o - DSTAP / 2, tot: o + DSTAP / 2 });
  }
  const hierSeg = segs.find((x) => x.van <= 0 && x.tot > 0);
  const hier = hierSeg?.strook ?? 'leeg';
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const strook = hierSeg
    ? { breedte: r2(hierSeg.tot - hierSeg.van), rest: r2(Math.max(0, -sleufBreedte / 2 - hierSeg.van, hierSeg.tot - sleufBreedte / 2)) }
    : { breedte: 0, rest: 0 };
  const positie: Sleufpositie = hier === 'rijbaan' || hier === 'ovbaan' ? 'rijbaan' : hier === 'fietspad' || hier === 'voetpad' || hier === 'parkeervlak' || hier === 'berm' ? hier : 'overig';
  const rijbanen = segs.filter((x) => x.strook === 'rijbaan' && x.tot - x.van >= 2);
  const afst = (x: { van: number; tot: number }) => (x.van <= 0 && x.tot >= 0 ? 0 : Math.min(Math.abs(x.van), Math.abs(x.tot)));
  let rijbaan: Doorsnede['rijbaan'] = null;
  let rand: [number, number] | null = null;
  if (rijbanen.length) {
    const r = rijbanen.reduce((a, b) => (afst(a) <= afst(b) ? a : b));
    rand = [r.van, r.tot];
    const half = sleufBreedte / 2;
    if (afst(r) === 0) {
      // hartlijn in de rijbaan: de dichtstbijzijnde kant is de werkzijde
      const naarKant = Math.min(Math.abs(r.van), Math.abs(r.tot));
      rijbaan = { breedte: r2(r.tot - r.van), afstand: 0, diepte: r2(Math.min(r.tot - r.van, naarKant + half)), zijde: Math.abs(r.van) < Math.abs(r.tot) ? 'links' : 'rechts' };
    } else {
      const gat = afst(r) - half; // sleufrand tot rijbaankant
      rijbaan = { breedte: r2(r.tot - r.van), afstand: r2(Math.max(0, gat)), diepte: r2(Math.max(0, -gat)), zijde: r.van > 0 ? 'links' : 'rechts' };
    }
  }
  // fiets- en voetpad tellen mee als ze binnen 10 m van de rijbaan liggen (of van de sleuf als er geen rijbaan is)
  const nabij = (x: { van: number; tot: number }) => (rand ? x.tot >= rand[0] - 10 && x.van <= rand[1] + 10 : afst(x) <= 10);
  // parkeerstrook: de strook waarin de sleuf ligt, of een parkeervlak tussen sleuf en rijbaan dat tegen de rijbaan aan ligt
  let parkeer: Doorsnede['parkeer'] = null;
  if (hier === 'parkeervlak' && hierSeg) parkeer = { breedte: r2(hierSeg.tot - hierSeg.van) };
  else if (rand && !(rand[0] <= 0 && rand[1] >= 0)) {
    const links = rand[0] > 0; // rijbaan links van de sleuf
    const pk = segs.find((x) => x.strook === 'parkeervlak' && x.tot - x.van >= 1.5 && (links ? x.van >= 0 && Math.abs(rand![0] - x.tot) <= 1 : x.tot <= 0 && Math.abs(x.van - rand![1]) <= 1));
    if (pk) parkeer = { breedte: r2(pk.tot - pk.van) };
  }
  return {
    positie, inrit: hier === 'inrit', rijbaan, strook, parkeer,
    fietspad: segs.some((x) => x.strook === 'fietspad' && x.tot - x.van >= 0.8 && nabij(x)),
    voetpad: segs.some((x) => x.strook === 'voetpad' && x.tot - x.van >= 0.8 && nabij(x)),
  };
}

export interface Meting {
  s: number;
  weg: NwbWegvak | null;
  snelheid: number | null;
  kom: boolean | null;
  categorie: Wegcategorie | null;
  categorieBron: string;
  busroute: boolean | null;
  /** Eenrichtingsverkeer volgens het NWB; null als de rijrichting niet in de brondata zit. */
  eenrichting: boolean | null;
  rijstroken: number | null;
  /** Fiets- of suggestiestrook op de rijbaan; null als de laag niet bereikbaar was. */
  fietsstrook: boolean | null;
  doorsnede: Doorsnede | null;
}

/** Vertaal de wegcategorie uit de Wegkenmerkendatabase naar de drie categorieën van de app. Onbekende tekst geeft null. */
export function categorieUitWKD(tekst: string): Wegcategorie | null {
  const t = tekst.toLowerCase();
  if (t.includes('erftoegang')) return 'erftoegangsweg';
  if (t.includes('gebiedsontsluiting')) return 'gebiedsontsluitingsweg';
  if (t.includes('stroomweg') || t.includes('autosnelweg') || t.includes('autoweg')) return 'stroomweg';
  return null;
}

export function meet(index: Bronindex, lijn: Lijn, s: number, sleufBreedte: number): Meting {
  const d = index.data;
  const p = lijn.punt(s);
  const langs = valtUit(d, 'nwb', s) ? null : index.wegLangs(p, lijn.richting(s));
  const w = langs?.w ?? null;
  let snelheid: number | null = null, kom: boolean | null = null, categorie: Wegcategorie | null = null, categorieBron = '';
  if (w && langs) {
    if (!valtUit(d, 'snelheid', s)) {
      const v = index.wkd(index.snelheid, w.id, langs.punt)?.waarde;
      snelheid = v && v > 0 ? v : null;
    }
    if (!valtUit(d, 'kom', s)) kom = index.wkd(index.kom, w.id, langs.punt) !== null;
    const c = valtUit(d, 'wegcategorie', s) ? null : index.wkd(index.categorie, w.id, langs.punt);
    const uitWkd = c ? categorieUitWKD(c.waarde) : null;
    if (uitWkd) { categorie = uitWkd; categorieBron = `${BRON_NAAM.wegcategorie}: ${c!.waarde}`; }
    else { categorie = categorieUitNWB(w.beheerderSoort, w.frc); categorieBron = `Afgeleid uit NWB (beheerder ${w.beheerderSoort}, frc ${w.frc})`; }
  }
  // buslijn: een OSM-weg met buslijn binnen 12 m van de wegas
  const busroute = !langs || valtUit(d, 'osm', s) ? null : index.bus.rond(langs.punt, 12).some((l) => dichtstOpLijn(langs.punt, l).afstand <= 12);
  const eenrichting = !w || w.rijrichting === undefined ? null : w.rijrichting === 'H' || w.rijrichting === 'T';
  const rijstroken = !w || !langs || valtUit(d, 'rijstroken', s) ? null : index.wkd(index.rijstroken, w.id, langs.punt)?.waarde ?? null;
  const fietsstrook = !w || !langs || d.fietsstroken === undefined || valtUit(d, 'fietsstrook', s) ? null : index.wkd(index.fietsstrook, w.id, langs.punt) !== null;
  return { s, weg: w, snelheid, kom, categorie, categorieBron, busroute, eenrichting, rijstroken, fietsstrook, doorsnede: valtUit(d, 'bgt', s) ? null : meetDoorsnede(index, lijn, s, sleufBreedte) };
}

export interface RuwWegvak {
  van: number;
  tot: number;
  lijn: LngLat[];
  nwbWegvakken: number[];
  kenmerken: WegvakKenmerken;
  /** Redenen uit de data om dit wegvak handmatig te beoordelen. */
  handmatig: string[];
  /** Opmerkingen die geen handmatige beoordeling afdwingen. */
  opmerkingen: string[];
}

export interface Segmentatie {
  lengte: number;
  metingen: Meting[];
  wegvakken: RuwWegvak[];
}

const meest = <T,>(l: T[]): T => {
  const tel = new Map<string, { v: T; n: number }>();
  for (const v of l) { const k = JSON.stringify(v); const x = tel.get(k); if (x) x.n++; else tel.set(k, { v, n: 1 }); }
  return [...tel.values()].sort((a, b) => b.n - a.n)[0].v;
};
/** Modusfilter over een venster van 5 meetpunten: haalt uitschieters weg (inrit, zijstraat) en laat echte overgangen staan. */
function glad<T>(l: T[]): T[] {
  return l.map((_, i) => meest(l.slice(Math.max(0, i - 2), Math.min(l.length, i + 3))));
}
const pct = (l: number[], p: number) => {
  const s = [...l].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];
};
const r1 = (x: number) => Math.round(x * 10) / 10;

export function segmenteer(traceRD: XY[], sleufBreedte: number, zijde: 'links' | 'rechts', data: Brondata): Segmentatie {
  const lijn = new Lijn(traceRD);
  const L = lijn.lengte;
  const index = new Bronindex(data);
  const n = Math.max(1, Math.round(L / STAP));
  const metingen: Meting[] = [];
  for (let i = 0; i <= n; i++) metingen.push(meet(index, lijn, (L * i) / n, sleufBreedte));

  // Sleutel per meetpunt: wegkenmerken (uit het wegvak) en profiel (uit de BGT), elk apart gladgestreken.
  const wegSleutel = glad(metingen.map((m) => (m.weg ? [m.weg.beheerderSoort, m.weg.beheerderNaam, m.weg.gemeente, m.categorie, m.snelheid, m.kom, m.eenrichting, m.fietsstrook].join('|') : 'geen')));
  const positie = glad(metingen.map((m) => m.doorsnede?.positie ?? 'onbekend'));
  const fiets = glad(metingen.map((m) => m.doorsnede?.fietspad ?? null));
  const voet = glad(metingen.map((m) => m.doorsnede?.voetpad ?? null));
  const sleutel = metingen.map((_, i) => [wegSleutel[i], positie[i], fiets[i], voet[i]].join('#'));

  // Reeksen met dezelfde sleutel; grenzen liggen halverwege twee meetpunten.
  let reeksen: { a: number; b: number; sleutel: string }[] = [];
  for (let i = 0; i <= n; i++) {
    const l = reeksen[reeksen.length - 1];
    if (l && l.sleutel === sleutel[i]) l.b = i; else reeksen.push({ a: i, b: i, sleutel: sleutel[i] });
  }
  const stap = L / n;
  const lengteVan = (r: { a: number; b: number }) => (r.b - r.a + 1) * stap;
  // Te korte reeksen bij de langste buur voegen, kortste eerst.
  while (reeksen.length > 1) {
    const kort = reeksen.map((r, i) => ({ r, i })).filter((x) => lengteVan(x.r) < MIN_LENGTE).sort((x, y) => lengteVan(x.r) - lengteVan(y.r))[0];
    if (!kort) break;
    const voor = reeksen[kort.i - 1], na = reeksen[kort.i + 1];
    const naarVoor = voor && (!na || lengteVan(voor) >= lengteVan(na));
    if (naarVoor) voor.b = kort.r.b; else na.a = kort.r.a;
    reeksen.splice(kort.i, 1);
    // buren met dezelfde sleutel die nu aan elkaar grenzen samenvoegen
    reeksen = reeksen.reduce<typeof reeksen>((acc, r) => { const l = acc[acc.length - 1]; if (l && l.sleutel === r.sleutel) l.b = r.b; else acc.push(r); return acc; }, []);
  }

  const wegvakken = reeksen.map((r, k): RuwWegvak => {
    const van = k === 0 ? 0 : (metingen[r.a].s + metingen[r.a - 1].s) / 2;
    const tot = k === reeksen.length - 1 ? L : (metingen[r.b].s + metingen[r.b + 1].s) / 2;
    return maakWegvak(metingen.slice(r.a, r.b + 1), van, tot, lijn, zijde, data);
  });
  return { lengte: L, metingen, wegvakken };
}

function maakWegvak(ms: Meting[], van: number, tot: number, lijn: Lijn, zijde: 'links' | 'rechts', data: Brondata): RuwWegvak {
  const handmatig: string[] = [];
  const opmerkingen: string[] = [];
  const midden = (van + tot) / 2;
  const ontbreekt = <T,>(bron: Bronsleutel, anders: string): Kenmerk<T> => {
    const u = valtUit(data, bron, midden) ?? data.uitval.find((x) => x.bron === bron && x.van < tot && x.tot > van);
    return { waarde: null, soort: 'ontbreekt', bron: u ? `${BRON_NAAM[bron]} niet bereikbaar: ${u.tekst}` : anders };
  };
  const od = <T,>(waarde: T, bron: string): Kenmerk<T> => ({ waarde, bron, soort: 'open data' });

  // ---- Wegkenmerken uit het NWB-wegvak ----
  const metWeg = ms.filter((m) => m.weg);
  const weg = metWeg.length >= ms.length / 2 ? meest(metWeg.map((m) => m.weg!)) : null;
  const nwbIds = [...new Set(metWeg.map((m) => m.weg!.id))];
  const k = {} as WegvakKenmerken;
  if (weg) {
    const bron = `${BRON_NAAM.nwb}, wegvak ${nwbIds.slice(0, 4).join(', ')}${nwbIds.length > 4 ? ' e.a.' : ''}`;
    k.wegbeheerder = od({ soort: weg.beheerderSoort, naam: weg.beheerderNaam }, bron);
    k.gemeente = od(weg.gemeente, bron);
    k.straat = od(meest(metWeg.map((m) => m.weg!.straat)), bron);
    const cat = meest(metWeg.map((m) => ({ c: m.categorie, b: m.categorieBron })));
    k.wegtype = cat.c ? { waarde: cat.c, bron: cat.b, soort: cat.b.startsWith('Afgeleid') ? 'kental' : 'open data' } : ontbreekt('wegcategorie', 'Geen wegcategorie bekend');
    const snelheden = metWeg.map((m) => m.snelheid).filter((x): x is number => x !== null);
    k.maxSnelheid = snelheden.length >= metWeg.length / 2 ? od(meest(snelheden), BRON_NAAM.snelheid) : ontbreekt('snelheid', `Geen maximumsnelheid voor dit wegvak in de ${BRON_NAAM.snelheid}`);
    const kommen = metWeg.map((m) => m.kom).filter((x): x is boolean => x !== null);
    k.binnenKom = kommen.length >= metWeg.length / 2
      ? od(meest(kommen), meest(kommen) ? BRON_NAAM.kom : `${BRON_NAAM.kom}: wegvak ligt niet binnen een komgrens`)
      : ontbreekt('kom', 'Ligging ten opzichte van de bebouwde kom onbekend');
    k.gemeentecode = weg.gemeentecode ? od(weg.gemeentecode, bron) : { waarde: null, soort: 'ontbreekt', bron: 'Gemeentecode niet in de brondata' };
    const richtingen = metWeg.map((m) => m.eenrichting).filter((x): x is boolean => x !== null);
    k.eenrichting = richtingen.length >= metWeg.length / 2
      ? od(meest(richtingen), `${BRON_NAAM.nwb}: ${meest(richtingen) ? 'eenrichtingsverkeer' : 'verkeer in beide richtingen'}`)
      : { waarde: null, soort: 'ontbreekt', bron: 'Rijrichting niet in de bewaarde brondata; kies "Bronnen verversen"' };
    const stroken = metWeg.map((m) => m.rijstroken).filter((x): x is number => x !== null);
    k.rijstroken = stroken.length >= metWeg.length / 2 ? od(meest(stroken), BRON_NAAM.rijstroken) : ontbreekt('rijstroken', `Niet gevuld voor dit wegvak in de ${BRON_NAAM.rijstroken}`);
    const fs = metWeg.map((m) => m.fietsstrook).filter((x): x is boolean => x !== null);
    k.fietsstrook = fs.length >= metWeg.length / 2
      ? od(fs.filter(Boolean).length >= fs.length * 0.3, fs.some(Boolean) ? BRON_NAAM.fietsstrook : `Geen fiets- of suggestiestrook bekend in de ${BRON_NAAM.fietsstrook} (laag is niet overal gevuld)`)
      : ontbreekt('fietsstrook', 'Fiets- en suggestiestroken niet in de bewaarde brondata; kies "Bronnen verversen"');
    if (k.rijstroken.waarde !== null && (k.rijstroken.waarde >= 3 || (k.rijstroken.waarde >= 2 && k.eenrichting.waarde))) {
      handmatig.push(`Rijbaan met ${k.rijstroken.waarde} rijstroken${k.eenrichting.waarde ? ' in één richting' : ''}: de beslistabel gaat uit van één rijstrook per richting. Rijstrookafzetting handmatig beoordelen.`);
    }
  } else {
    const reden = `Geen weg gevonden binnen ${ZOEK_NWB} m waar het tracé langs loopt`;
    k.gemeentecode = ontbreekt('nwb', reden); k.eenrichting = ontbreekt('nwb', reden); k.rijstroken = ontbreekt('nwb', reden); k.fietsstrook = ontbreekt('nwb', reden);
    k.wegbeheerder = ontbreekt('nwb', reden); k.gemeente = ontbreekt('nwb', reden); k.straat = ontbreekt('nwb', reden);
    k.wegtype = ontbreekt('nwb', reden); k.maxSnelheid = ontbreekt('nwb', reden); k.binnenKom = ontbreekt('nwb', reden);
  }
  const bussen = metWeg.map((m) => m.busroute).filter((x): x is boolean => x !== null);
  k.busroute = weg && bussen.length >= metWeg.length / 2
    ? od(bussen.filter(Boolean).length >= bussen.length * 0.3, bussen.some(Boolean) ? `${BRON_NAAM.osm}: buslijn over deze weg` : `${BRON_NAAM.osm}: geen buslijn over deze weg`)
    : ontbreekt('osm', 'Buslijnen onbekend');

  // ---- Profiel uit de BGT ----
  const metBgt = ms.filter((m) => m.doorsnede).map((m) => ({ s: m.s, d: m.doorsnede! }));
  if (metBgt.length < ms.length / 2) {
    for (const veld of ['rijbaanBreedte', 'fietspad', 'voetpad', 'sleufpositie', 'afstandTotRijbaan', 'diepteInRijbaan', 'rijbaanZijde', 'strookBreedte', 'strookRest', 'parkeerBreedte'] as const) (k[veld] as Kenmerk<unknown>) = ontbreekt('bgt', 'Geen BGT-gegevens voor dit wegvak');
  } else {
    const bgt = `${BRON_NAAM.bgt}, ${metBgt.length} doorsneden`;
    const pos = meest(metBgt.map((x) => x.d.positie));
    k.sleufpositie = od(pos, bgt);
    k.fietspad = od(meest(metBgt.map((x) => x.d.fietspad)), bgt);
    k.voetpad = od(meest(metBgt.map((x) => x.d.voetpad)), bgt);
    const inStrook = metBgt.filter((x) => x.d.positie === pos);
    k.strookBreedte = od(r1(pct(inStrook.map((x) => x.d.strook.breedte), 0.1)), `${bgt}; smalste 10%`);
    k.strookRest = od(r1(pct(inStrook.map((x) => x.d.strook.rest), 0.1)), `${bgt}; kleinste 10% van de ruimte naast de sleuf`);
    // Parkeervakken liggen niet aaneengesloten: de strook telt als hij in minstens 30% van de doorsneden voorkomt.
    const metParkeer = metBgt.filter((x) => x.d.parkeer).map((x) => x.d.parkeer!.breedte);
    k.parkeerBreedte = metParkeer.length >= Math.max(1, metBgt.length * 0.3)
      ? od(r1(pct(metParkeer, 0.5)), `${bgt}; parkeervakken aan de werkzijde in ${Math.round((100 * metParkeer.length) / metBgt.length)}% van de doorsneden`)
      : od(0, `${bgt}; geen parkeerstrook aan de werkzijde`);
    // Maatgevend zijn de doorsneden waar de sleuf in dezelfde strook ligt als het wegvak als geheel (zijstraten en inritten tellen niet mee).
    const eigen = metBgt.filter((x) => x.d.positie === pos && x.d.rijbaan);
    if (eigen.length < Math.max(1, metBgt.length * 0.3)) {
      const geen = `Geen rijbaan binnen ${HALVE_DOORSNEDE} m van de sleuf in de BGT`;
      k.rijbaanBreedte = { waarde: null, soort: 'ontbreekt', bron: geen }; k.afstandTotRijbaan = { waarde: null, soort: 'ontbreekt', bron: geen };
      k.diepteInRijbaan = { waarde: null, soort: 'ontbreekt', bron: geen }; k.rijbaanZijde = { waarde: null, soort: 'ontbreekt', bron: geen };
    } else {
      const afst = eigen.map((x) => x.d.rijbaan!.afstand), breed = eigen.map((x) => x.d.rijbaan!.breedte), diep = eigen.map((x) => x.d.rijbaan!.diepte);
      k.rijbaanBreedte = od(r1(pct(breed, 0.1)), `${bgt}; maatgevend is de smalste 10% (kleinste ${r1(Math.min(...breed))} m)`);
      k.afstandTotRijbaan = od(r1(pct(afst, 0.1)), `${bgt}; maatgevend is de kleinste 10% (kleinste ${r1(Math.min(...afst))} m)`);
      k.diepteInRijbaan = od(r1(pct(diep, 0.9)), `${bgt}; maatgevend is de grootste 10% (grootste ${r1(Math.max(...diep))} m)`);
      const z = meest(eigen.map((x) => x.d.rijbaan!.zijde));
      k.rijbaanZijde = od(z, bgt);
      const kleinste = eigen.reduce((a, b) => (a.d.rijbaan!.afstand <= b.d.rijbaan!.afstand ? a : b));
      if (k.afstandTotRijbaan.waarde! - kleinste.d.rijbaan!.afstand >= 1) opmerkingen.push(`Plaatselijk ligt de sleuf dichter bij de rijbaan: ${r1(kleinste.d.rijbaan!.afstand)} m bij ${Math.round(kleinste.s)} m (maatgevend gerekend: ${k.afstandTotRijbaan.waarde} m).`);
      // Sleuf rechts van de weg betekent: rijbaan links van de sleuf.
      const verwacht = zijde === 'rechts' ? 'links' : 'rechts';
      if (pos !== 'rijbaan' && z !== verwacht) handmatig.push(`Opgegeven zijde van de weg (${zijde}) komt niet overeen met de BGT: de rijbaan ligt ${z} van de sleuf.`);
    }
  }

  // ---- Intensiteit: kental van de app per wegcategorie (zelfde bron als bij losse verkeersplannen) ----
  if (k.wegtype.waarde && k.binnenKom.waarde !== null) {
    const o = legeOmgeving();
    o.binnenBebouwdeKom = { waarde: k.binnenKom.waarde, bron: 'open data' };
    o.wegcategorie = { waarde: k.wegtype.waarde, bron: 'open data' };
    const s = vulSchattingenAan(o);
    k.intensiteit = { waarde: s.intensiteitMvtPerUur.waarde, soort: 'kental', bron: 'Kental van de app per wegcategorie (aanname); vervang door telling' };
    k.vrachtAandeel = { waarde: s.vrachtAandeel.waarde, soort: 'kental', bron: 'Kental van de app (aanname)' };
  } else {
    k.intensiteit = { waarde: null, soort: 'ontbreekt', bron: 'Geen kental zonder wegtype en bebouwde kom' };
    k.vrachtAandeel = { waarde: null, soort: 'ontbreekt', bron: 'Geen kental zonder wegtype en bebouwde kom' };
  }

  for (const [naam, kenmerk] of Object.entries(k) as [string, Kenmerk<unknown>][]) {
    if (kenmerk.soort === 'ontbreekt' && !['intensiteit', 'vrachtAandeel', 'diepteInRijbaan', 'rijbaanZijde', 'gemeente', 'straat', 'strookBreedte', 'strookRest', 'rijstroken', 'gemeentecode', 'parkeerBreedte'].includes(naam)) handmatig.push(`${LABEL[naam] ?? naam} ontbreekt: ${kenmerk.bron}.`);
  }
  return { van, tot, lijn: deelLijn(lijn.pts, van, tot).map(naarWGS), nwbWegvakken: nwbIds, kenmerken: k, handmatig: [...new Set(handmatig)], opmerkingen };
}

export const LABEL: Record<string, string> = {
  wegbeheerder: 'Wegbeheerder', gemeente: 'Gemeente', straat: 'Straat', wegtype: 'Wegtype', maxSnelheid: 'Maximumsnelheid', binnenKom: 'Bebouwde kom',
  rijbaanBreedte: 'Rijbaanbreedte', fietspad: 'Fietspad', voetpad: 'Voetpad', sleufpositie: 'Ligging van de sleuf', afstandTotRijbaan: 'Afstand sleuf tot rijbaan',
  diepteInRijbaan: 'Inname van de rijbaan', strookBreedte: 'Breedte van de strook', strookRest: 'Ruimte naast de sleuf', busroute: 'Buslijn', rijbaanZijde: 'Zijde van de rijbaan', intensiteit: 'Intensiteit', vrachtAandeel: 'Aandeel vracht',
  eenrichting: 'Rijrichting', rijstroken: 'Aantal rijstroken', fietsstrook: 'Fietsstrook', parkeerBreedte: 'Parkeerstrook', gemeentecode: 'Gemeentecode',
};
