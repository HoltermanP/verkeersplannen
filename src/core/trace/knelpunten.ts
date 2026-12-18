// Knelpuntdetectie: plekken langs het tracé die maatwerk vragen en een eigen detailtekening krijgen.
// Zuivere functie van tracé + brondata + wegvakken. De maatregel op een knelpunt is maatwerk van de
// verkeerskundige; de app stelt er zelf geen voor, behalve het type van het wegvak bij een afsluiting en de
// afzetting van een pers- of ontvangstkuip (die wordt met de maten van de kuip opnieuw gemeten en beoordeeld).

import { Wegennet } from '../aanloop';
import { Lijn, naarWGS, type XY } from '../geo';
import type { LngLat } from '../types';
import { BRON_NAAM, valtUit, type Brondata, type NwbWegvak, type Obstakel } from './brondata';
import { classificeer } from './classificatie';
import { bboxVan, deelLijn, dichtstOpLijn, hoekTussen, puntInVlak, Raster, snijpunten } from './ruimtelijk';
import { Bronindex, isAutoweg, isRotonde, meetDoorsnede } from './segmentatie';
import { geldendType, kuipMaten, type Beslisregel, type Kenmerk, type Knelpunt, type KnelpuntSoort, type KruisingMethode, type TraceInvoer, type Wegvak, type WegvakKenmerken } from './types';

/** Afstand (m) waarbinnen een rotonde of kruispunt bij het tracé hoort. */
export const NABIJ_KRUISPUNT = 25;
/** Ruimte (m) voor en na een knelpunt die op de detailtekening komt. */
export const MARGE_TEKENING = 15;
/** Afstand (m) van de rand van de pers- en ontvangstkuip tot de kant van de gekruiste rijbaan. */
export const KUIP_AFSTAND = 3;
/** Afstand (m) waarbinnen een brandweerkazerne of ambulancepost een knelpunt is. */
export const AFSTAND_HULPDIENST = 300;
/** Kortste stuk water (m langs het tracé) dat als waterkruising telt; smallere sloten en duikers blijven buiten beeld. */
export const MIN_WATER = 5;
/** Kortste stuk brug of tunnel (m langs het tracé) dat als kunstwerk telt. */
export const MIN_KUNSTWERK = 3;
/** Vanaf deze lengte (m) kan water onder het tracé een watergang in de lengterichting zijn in plaats van een kruising. */
export const MIN_WATER_LANGS = 15;

type Ruw = Pick<Knelpunt, 'sleutel' | 'soort' | 'naam' | 'station' | 'van' | 'tot' | 'toelichting' | 'bron'> & { punt?: XY; kruising?: string; methode?: KruisingMethode; maatregel?: Knelpunt['maatregel']; kuip?: { lengte: number; breedte: number }; straat?: string };

/** Station als kilometer+meter, bv. 5+298. */
export const stationTekst = (meter: number) => { const r = Math.round(meter); return `${Math.floor(r / 1000)}+${String(r % 1000).padStart(3, '0')}`; };

export interface VlakStuk { van: number; tot: number; type: string }
/** Water langs het tracé; langs = de watergang loopt met het tracé mee (geen kruising), dwars = breedte van het water haaks op het tracé. */
export interface WaterStuk extends VlakStuk { langs: boolean; dwars: number }

/**
 * Stukken van het tracé die binnen een BGT-vlak van water, brug of tunnel liggen, per meter bemonsterd.
 * Bij water wordt de breedte haaks op het tracé gemeten: is het water daar veel smaller dan het stuk lang is, dan is het
 * een sloot of vaart die met het tracé meeloopt (de lijn ligt op de oever of in de sloot) en geen kruising.
 */
export function vlakkenLangsTrace(traceRD: XY[], data: Brondata): { bruggen: VlakStuk[]; tunnels: VlakStuk[]; water: WaterStuk[] } {
  const lijn = new Lijn(traceRD);
  const L = lijn.lengte, n = Math.max(1, Math.round(L));
  const st = (i: number) => (L * i) / n;
  const zonderObstakels = (s: number) => Boolean(valtUit(data, 'obstakels', s));
  const vlakIndex = new Raster<Obstakel>(25);
  for (const o of data.obstakels ?? []) if (o.ringen) vlakIndex.voegToe(o, bboxVan(o.ringen[0]));
  const inVlak = (soort: Obstakel['soort'], p: XY) => vlakIndex.rond(p).find((x) => x.soort === soort && puntInVlak(p, x.ringen!));
  const stukken = (soort: Obstakel['soort'], minimum: number) => {
    const uit: VlakStuk[] = [];
    for (let i = 0; i <= n; i++) {
      const o = zonderObstakels(st(i)) ? undefined : inVlak(soort, lijn.punt(st(i)));
      if (!o) continue;
      const l = uit[uit.length - 1];
      if (l && st(i) - l.tot <= 2) l.tot = st(i); else uit.push({ van: st(i), tot: st(i), type: o.type });
    }
    // delen die kort na elkaar komen (brug met gescheiden dekken, sloot met een dam) horen bij elkaar
    const samen: VlakStuk[] = [];
    for (const x of uit.filter((y) => y.tot - y.van >= minimum)) {
      const l = samen[samen.length - 1];
      if (l && x.van - l.tot <= 15) l.tot = x.tot; else samen.push(x);
    }
    return samen;
  };
  // breedte van het water haaks op het tracé ter plaatse van station s, tot hoogstens 'max' m naar elke kant
  const dwarsOp = (s: number, max: number) => {
    const p = lijn.punt(s), r = lijn.richting(Math.min(Math.max(s, 0.01), L - 0.01));
    let breedte = inVlak('water', p) ? 1 : 0;
    if (!breedte) return 0;
    for (const z of [1, -1]) for (let k = 1; k <= max; k++) { if (!inVlak('water', [p[0] - z * k * r[1], p[1] + z * k * r[0]])) break; breedte++; }
    return breedte;
  };
  const water = stukken('water', MIN_WATER).map((w): WaterStuk => {
    const lengte = w.tot - w.van, max = Math.ceil(lengte);
    const metingen = [0.25, 0.5, 0.75].map((f) => dwarsOp(w.van + f * lengte, max)).sort((a, b) => a - b);
    const dwars = metingen[1];
    return { ...w, dwars, langs: lengte >= MIN_WATER_LANGS && dwars < lengte * 0.5 };
  });
  return { bruggen: stukken('brug', MIN_KUNSTWERK), tunnels: stukken('tunnel', MIN_KUNSTWERK), water };
}

export function detecteerKnelpunten(
  traceRD: XY[], invoer: TraceInvoer, methodes: Record<string, KruisingMethode>, data: Brondata, wegvakken: Wegvak[],
  vorige: Knelpunt[] = [], nieuweId: () => string = () => crypto.randomUUID(), regels: Beslisregel[] = [],
): Knelpunt[] {
  const lijn = new Lijn(traceRD);
  const L = lijn.lengte;
  const index = new Bronindex(data);
  const ruw: Ruw[] = [];
  const m = (x: number) => Math.round(x);
  const nl = (x: number) => String(Math.round(x * 10) / 10).replace('.', ',');

  // Loop het tracé per meter af: strook onder de hartlijn (voor inritten en de breedte van gekruiste rijbanen).
  const n = Math.max(1, Math.round(L));
  const strook: string[] = [];
  for (let i = 0; i <= n; i++) strook.push(index.strookOp(lijn.punt((L * i) / n))?.strook ?? 'leeg');
  const st = (i: number) => (L * i) / n;
  const idx = (s: number) => Math.max(0, Math.min(n, Math.round((s / L) * n)));

  // ---------- Rotondes ----------
  const ring = data.nwb.filter(isRotonde);
  const groep = new Map<number, number>(); // knoop -> rotondenummer
  const rotondes: NwbWegvak[][] = [];
  for (const w of ring) {
    const bij = [groep.get(w.jteBegin), groep.get(w.jteEind)].filter((x): x is number => x !== undefined);
    const doel = bij[0] ?? rotondes.push([]) - 1;
    if (bij.length === 2 && bij[0] !== bij[1]) { for (const x of rotondes[bij[1]]) { rotondes[doel].push(x); groep.set(x.jteBegin, doel); groep.set(x.jteEind, doel); } rotondes[bij[1]] = []; }
    rotondes[doel].push(w);
    groep.set(w.jteBegin, doel); groep.set(w.jteEind, doel);
  }
  const rotondeBereik: [number, number][] = [];
  for (const r of rotondes.filter((x) => x.length)) {
    const pts = r.flatMap((w) => w.lijn);
    const midden: XY = [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
    const dicht = dichtstOpLijn(midden, lijn.pts);
    const straal = Math.max(...pts.map((p) => Math.hypot(p[0] - midden[0], p[1] - midden[1])));
    if (dicht.afstand > straal + NABIJ_KRUISPUNT) continue;
    // deel van het tracé binnen het bereik van de rotonde
    let van = Infinity, tot = -Infinity;
    for (let i = idx(dicht.station - straal - 60); i <= idx(dicht.station + straal + 60); i++) {
      const p = lijn.punt(st(i));
      if (Math.hypot(p[0] - midden[0], p[1] - midden[1]) <= straal + NABIJ_KRUISPUNT) { van = Math.min(van, st(i)); tot = Math.max(tot, st(i)); }
    }
    if (van > tot) continue;
    const namen = [...new Set(r.map((w) => w.straat).filter(Boolean))];
    rotondeBereik.push([van, tot]);
    ruw.push({ sleutel: `rotonde:${Math.min(...r.map((w) => w.id))}`, soort: 'rotonde', naam: `Rotonde ${namen.slice(0, 2).join(' / ')}`, station: dicht.station, van, tot, bron: BRON_NAAM.nwb,
      toelichting: `Het tracé loopt over ${m(tot - van)} m langs de rotonde (${r[0].bst === 'TRB' ? 'turborotonde' : r[0].bst === 'MRB' ? 'minirotonde' : 'rotonde'}). Fasering per tak en de doorgang voor fietsers en voetgangers uitwerken.` });
  }
  const inRotonde = (s: number) => rotondeBereik.some(([a, b]) => s >= a - 5 && s <= b + 5);

  // ---------- Wegkruisingen: het tracé kruist een weg ----------
  const kruisingen: { station: number; w: NwbWegvak; hoek: number }[] = [];
  for (const w of data.nwb) {
    if (!isAutoweg(w) || isRotonde(w)) continue;
    for (const x of snijpunten(lijn.pts, w.lijn)) kruisingen.push({ station: x.stationA, w, hoek: hoekTussen(lijn.richting(x.stationA), x.richtingB) });
  }
  kruisingen.sort((a, b) => a.station - b.station);
  const clusters: (typeof kruisingen)[] = [];
  for (const k of kruisingen) {
    const l = clusters[clusters.length - 1];
    if (l && k.station - l[l.length - 1].station <= 25 && (l.some((x) => x.w.straat === k.w.straat) || k.station - l[l.length - 1].station <= 8)) l.push(k); else clusters.push([k]);
  }
  const kruisingBereik: [number, number][] = [];
  for (const c of clusters) {
    // breedte van de gekruiste rijbaan langs het tracé, uit de BGT
    let a = idx(c[0].station), b = idx(c[c.length - 1].station);
    while (a > 0 && strook[a - 1] === 'rijbaan' && c[0].station - st(a - 1) <= 20) a--;
    while (b < n && strook[b + 1] === 'rijbaan' && st(b + 1) - c[c.length - 1].station <= 20) b++;
    const van = Math.min(st(a), c[0].station - 2), tot = Math.max(st(b), c[c.length - 1].station + 2);
    const straat = [...new Set(c.map((x) => x.w.straat).filter(Boolean))].join(' / ') || 'naamloze weg';
    const sleutel = `kruising:${[...new Set(c.map((x) => x.w.id))].sort((x, y) => x - y).join('-')}`;
    const methode = methodes[sleutel] ?? invoer.standaardMethode;
    const station = (c[0].station + c[c.length - 1].station) / 2;
    const schuin = Math.min(...c.map((x) => x.hoek)) < 30 ? ' Het tracé kruist de weg onder een kleine hoek.' : '';
    const bij = inRotonde(station) ? ' De kruising ligt op een tak van de rotonde.' : '';
    kruisingBereik.push([van, tot]);
    if (methode === 'open') {
      ruw.push({ sleutel, kruising: sleutel, straat, methode, soort: 'wegkruising open', naam: `Kruising ${straat} (open ontgraving)`, station, van, tot, bron: `${BRON_NAAM.nwb}, wegvak ${c[0].w.id}`,
        toelichting: `Het tracé kruist ${straat} over ${m(tot - van)} m in open ontgraving.${schuin}${bij} De gekruiste weg gaat (deels) dicht: fasering in helften of afsluiting met omleiding uitwerken.` });
    } else {
      // De kuip ligt met zijn rand KUIP_AFSTAND uit de kant van de gekruiste rijbaan en strekt zich van de weg af uit.
      const maten = kuipMaten(invoer);
      const kuip = (soort: 'perskuip' | 'ontvangstkuip', a: number, b: number): Ruw => {
        const lengte = soort === 'perskuip' ? maten.perskuipLengte : maten.ontvangstkuipLengte, Naam = soort === 'perskuip' ? 'Perskuip' : 'Ontvangstkuip';
        return { sleutel: `${sleutel}:${soort}`, kruising: sleutel, straat, methode, soort, naam: `${Naam} boring ${straat}`, station: (a + b) / 2, van: a, tot: b, bron: `${BRON_NAAM.nwb}, wegvak ${c[0].w.id}`,
          kuip: { lengte, breedte: maten.kuipBreedte },
          toelichting: `${Naam} van de boring of persing onder ${straat} (${m(tot - van)} m): ${nl(lengte)} x ${nl(maten.kuipBreedte)} m, met de rand ${KUIP_AFSTAND} m uit de kant van de rijbaan van ${straat}; die weg blijft open.${bij} De kuip is een diepe ontgraving en wordt rondom aaneengesloten afgezet met hekken. Opstelruimte voor de boorinstallatie en de aan- en afvoer uitwerken; plaats en maten van de kuip zijn een aanname van de app.` };
      };
      const p1 = Math.max(0, van - KUIP_AFSTAND), o0 = Math.min(L, tot + KUIP_AFSTAND);
      ruw.push(kuip('perskuip', Math.max(0, p1 - maten.perskuipLengte), p1), kuip('ontvangstkuip', o0, Math.min(L, o0 + maten.ontvangstkuipLengte)));
    }
  }

  // ---------- Kruispunten waar het tracé langs loopt zonder de zijweg te kruisen ----------
  const graad = new Map<number, { n: number; p: XY; straten: Set<string> }>();
  for (const w of data.nwb) {
    if (!isAutoweg(w) || isRotonde(w)) continue;
    for (const [jte, p] of [[w.jteBegin, w.lijn[0]], [w.jteEind, w.lijn[w.lijn.length - 1]]] as [number, XY][]) {
      if (groep.has(jte)) continue; // aansluiting op een rotonde
      const g = graad.get(jte) ?? { n: 0, p, straten: new Set<string>() };
      g.n++; if (w.straat) g.straten.add(w.straat);
      graad.set(jte, g);
    }
  }
  const kruispunten = [...graad.entries()].filter(([, g]) => g.n >= 3).map(([jte, g]) => ({ jte, g, d: dichtstOpLijn(g.p, lijn.pts) }))
    .filter((x) => x.d.afstand <= NABIJ_KRUISPUNT && !inRotonde(x.d.station) && !kruisingBereik.some(([a, b]) => x.d.station >= a - 30 && x.d.station <= b + 30))
    .sort((a, b) => a.d.station - b.d.station);
  let laatste = -Infinity;
  for (const k of kruispunten) {
    if (k.d.station - laatste <= 30) continue; // gescheiden rijbanen: één kruispunt
    laatste = k.d.station;
    ruw.push({ sleutel: `kruispunt:${k.jte}`, soort: 'kruispunt', naam: `Kruispunt ${[...k.g.straten].slice(0, 2).join(' / ')}`, station: k.d.station, van: k.d.station - 10, tot: k.d.station + 10, bron: BRON_NAAM.nwb,
      toelichting: `Kruispunt op ${m(k.d.afstand)} m van de sleuf; het tracé kruist de zijweg niet. Uitzicht en afslaand verkeer langs het werkvak beoordelen.` });
  }

  // ---------- Inritten ----------
  for (let i = 0; i <= n; i++) {
    if (strook[i] !== 'inrit') continue;
    let j = i;
    while (j < n && strook[j + 1] === 'inrit') j++;
    const van = st(i), tot = st(j);
    ruw.push({ sleutel: `inrit:${Math.round((van + tot) / 10) * 5}`, soort: 'inrit', naam: 'Inrit', station: (van + tot) / 2, van, tot, bron: BRON_NAAM.bgt,
      toelichting: `De sleuf kruist een inrit over ${Math.max(1, m(tot - van))} m. Bereikbaarheid regelen (rijplaten of werken in overleg met de gebruiker).` });
    i = j;
  }

  // ---------- Bushaltes, scholen en zorginstellingen ----------
  const gezien = new Map<string, Ruw & { afstand: number }>();
  for (const p of data.pois) {
    const d = dichtstOpLijn(p.positie, lijn.pts);
    const grens = p.soort === 'bushalte' ? invoer.afstandBushalte : p.soort === 'hulpdienst' ? AFSTAND_HULPDIENST : invoer.afstandSchoolZorg;
    if (d.afstand > grens) continue;
    const k = `${p.soort}:${p.naam}:${Math.round(d.station / (p.soort === 'bushalte' ? 30 : 150))}`;
    const oud = gezien.get(k);
    if (oud && oud.afstand <= d.afstand) continue;
    const tekst = p.soort === 'hulpdienst'
      ? `${p.naam} op ${m(d.afstand)} m van de sleuf (grens ${AFSTAND_HULPDIENST} m): de weg is waarschijnlijk uitrukroute. Vrije doorgang voor hulpdiensten borgen en het plan vooraf melden bij de veiligheidsregio.`
      : p.soort === 'bushalte'
      ? `Bushalte op ${m(d.afstand)} m van de sleuf (grens ${invoer.afstandBushalte} m). Tijdelijke halte of opheffing afstemmen met de vervoerder.`
      : `${p.soort === 'school' ? 'School of kinderopvang' : 'Zorginstelling'} op ${m(d.afstand)} m van de sleuf (grens ${invoer.afstandSchoolZorg} m). ${p.soort === 'school' ? 'Looproutes en breng- en haaltijden meenemen.' : 'Bereikbaarheid voor ambulance en minder mobiele voetgangers borgen.'}`;
    gezien.set(k, { sleutel: `${p.soort}:${p.naam}:${Math.round(p.positie[0])}:${Math.round(p.positie[1])}`, soort: p.soort === 'hulpdienst' ? 'hulpdienst' : p.soort, naam: p.soort === 'bushalte' ? `Bushalte ${p.naam === 'Bushalte' ? '' : p.naam}`.trim() : p.naam, station: d.station, van: d.station - 10, tot: d.station + 10, punt: p.positie, bron: p.bron, toelichting: tekst, afstand: d.afstand });
  }
  ruw.push(...gezien.values());

  // ---------- Spoor, water en kunstwerken (BGT) ----------
  const obstakels = data.obstakels ?? [];
  const zonderObstakels = (s: number) => Boolean(valtUit(data, 'obstakels', s));
  const kruisingenSpoor = obstakels.filter((o) => o.soort === 'spoor' && o.lijn).flatMap((o) => snijpunten(lijn.pts, o.lijn!).map((x) => ({ s: x.stationA, type: o.type })))
    .filter((x) => !zonderObstakels(x.s)).sort((a, b) => a.s - b.s);
  const spoorBereik: [number, number][] = [];
  for (const x of kruisingenSpoor) {
    const l = spoorBereik[spoorBereik.length - 1];
    if (l && x.s - l[1] <= 30) l[1] = x.s; else spoorBereik.push([x.s, x.s]);
  }
  for (const [a, b] of spoorBereik) {
    const type = kruisingenSpoor.find((x) => x.s >= a && x.s <= b)?.type || 'trein';
    ruw.push({ sleutel: `spoor:${Math.round((a + b) / 40) * 20}`, soort: 'spoorkruising', naam: `Spoorkruising (${type})`, station: (a + b) / 2, van: a - 5, tot: b + 5, bron: BRON_NAAM.obstakels,
      toelichting: `Het tracé kruist het spoor (${type}). De kruising vraagt toestemming van de spoorbeheerder en is in de regel een boring of persing. Ligt hier een overweg, dan mag wachtend verkeer voor de afzetting, een wisselstrook of verkeerslichten niet op de overweg komen te staan.` });
  }
  // overweg in de weg waar het tracé langs loopt, zonder dat het tracé het spoor kruist
  let laatsteOverweg = -Infinity;
  for (const v of data.bgt.filter((x) => x.functie.toLowerCase() === 'overweg')) {
    const d = v.ringen[0].map((p) => dichtstOpLijn(p, lijn.pts)).reduce((x, y) => (x.afstand <= y.afstand ? x : y));
    if (d.afstand > 30 || spoorBereik.some(([a, b]) => d.station >= a - 50 && d.station <= b + 50) || Math.abs(d.station - laatsteOverweg) <= 50) continue;
    laatsteOverweg = d.station;
    ruw.push({ sleutel: `overweg:${Math.round(d.station / 20) * 20}`, soort: 'spoorkruising', naam: 'Overweg', station: d.station, van: d.station - 10, tot: d.station + 10, bron: BRON_NAAM.bgt,
      toelichting: `Overweg op ${m(d.afstand)} m van de sleuf${obstakels.some((o) => o.soort === 'spoor' && o.lijn && o.lijn.some((p) => Math.hypot(p[0] - d.punt[0], p[1] - d.punt[1]) <= 60)) ? '' : ' volgens de BGT; binnen 30 m van het tracé ligt geen spoor in de BGT, dus controleer of de overweg nog in gebruik is'}. Een wachtrij voor de afzetting, een wisselstrook of verkeerslichten mag niet tot op de overweg reiken: afstand tot de overweg en de opstelruimte uitwerken en afstemmen met de spoorbeheerder.` });
  }
  // water, bruggen en tunnels: stukken van het tracé die binnen het vlak liggen
  const { bruggen, tunnels, water } = vlakkenLangsTrace(traceRD, data);
  // Een weg die het tracé ter plaatse van een brug, viaduct of tunnel kruist, ligt op een ander niveau: dat is geen
  // wegkruising in open ontgraving of met een boring, maar hoort bij het kunstwerk.
  const opKunstwerk = (s: number) => [...bruggen, ...tunnels].find((k) => s >= k.van && s <= k.tot);
  const ongelijkvloers = new Map<VlakStuk, Set<string>>();
  const kruisingStation = new Map<string, number>();
  for (const r of ruw) if (r.kruising && r.soort === 'wegkruising open') kruisingStation.set(r.kruising, r.station);
  for (const r of ruw) if (r.kruising && r.soort !== 'wegkruising open' && !kruisingStation.has(r.kruising)) kruisingStation.set(r.kruising, r.soort === 'perskuip' ? r.tot + KUIP_AFSTAND + 1 : r.van - KUIP_AFSTAND - 1);
  for (let i = ruw.length - 1; i >= 0; i--) {
    const r = ruw[i];
    const k = r.kruising ? opKunstwerk(kruisingStation.get(r.kruising)!) : undefined;
    if (!k) continue;
    if (r.straat) ongelijkvloers.set(k, (ongelijkvloers.get(k) ?? new Set()).add(r.straat));
    ruw.splice(i, 1);
  }
  const gekruist = (k: VlakStuk) => { const x = ongelijkvloers.get(k); return x ? ` Het tracé kruist hier ${[...x].join(' en ')} op een ander niveau (ongelijkvloers): geen wegkruising in open ontgraving. Stem de ligging ook af met de beheerder van die weg.` : ''; };
  for (const b of bruggen) {
    const type = b.type && b.type !== 'niet-bgt' ? b.type : 'brug of viaduct';
    ruw.push({ sleutel: `brug:${Math.round((b.van + b.tot) / 20) * 10}`, soort: 'kunstwerk', naam: `Kunstwerk (${type})`, station: (b.van + b.tot) / 2, van: b.van, tot: b.tot, bron: BRON_NAAM.obstakels,
      toelichting: `Het tracé loopt over ${m(b.tot - b.van)} m over een kunstwerk (${type}). Op het dek is geen berm om in te graven en geen uitwijkruimte naast de rijbaan: ligging van de kabel of leiding en de afzetting op het kunstwerk uitwerken met de beheerder.${gekruist(b)}` });
  }
  for (const t of tunnels) {
    ruw.push({ sleutel: `tunnel:${Math.round((t.van + t.tot) / 20) * 10}`, soort: 'kunstwerk', naam: 'Kunstwerk (tunnel of onderdoorgang)', station: (t.van + t.tot) / 2, van: t.van, tot: t.tot, bron: BRON_NAAM.obstakels,
      toelichting: `Het tracé ligt over ${m(t.tot - t.van)} m op of in een tunnel of onderdoorgang. Ligging van de sleuf en de afzetting ter plaatse uitwerken met de beheerder van het kunstwerk.${gekruist(t)}` });
  }
  for (const w of water) {
    // een watergang die met het tracé meeloopt is geen kruising; verwerkTrace meldt hem als controlepunt voor de ligging
    if (w.langs) continue;
    // water onder een brug hoort bij het kunstwerk
    if (bruggen.some((b) => w.van >= b.van - 5 && w.tot <= b.tot + 5)) continue;
    ruw.push({ sleutel: `water:${Math.round((w.van + w.tot) / 20) * 10}`, soort: 'waterkruising', naam: `Waterkruising${w.type ? ` (${w.type})` : ''}`, station: (w.van + w.tot) / 2, van: w.van, tot: w.tot, bron: BRON_NAAM.obstakels,
      toelichting: `Het tracé kruist water over ${m(w.tot - w.van)} m. De sleuf kan hier niet in open ontgraving doorlopen: kruising (boring, zinker of via een kunstwerk) en de opstelplaats van het materieel uitwerken, in overleg met de waterbeheerder. Smallere watergangen dan ${MIN_WATER} m zijn niet als knelpunt opgenomen.` });
  }

  // ---------- Afsluitingen: wegvakken waar de weg dicht moet ----------
  const dicht = (w: Wegvak) => (w.override ? ['A5', 'A6'].includes(w.override.type.auto) : w.classificatie.afsluiting);
  for (let i = 0; i < wegvakken.length; i++) {
    if (!dicht(wegvakken[i])) continue;
    let j = i;
    while (j + 1 < wegvakken.length && dicht(wegvakken[j + 1]) && wegvakken[j + 1].kenmerken.wegbeheerder.waarde?.naam === wegvakken[i].kenmerken.wegbeheerder.waarde?.naam) j++;
    const van = wegvakken[i].van, tot = wegvakken[j].tot;
    // valt het stuk grotendeels binnen een rotonde of wegkruising, dan dekt dat knelpunt het al
    let gedekt = 0;
    for (let s = van; s <= tot; s += 1) if (inRotonde(s) || kruisingBereik.some(([a, b]) => s >= a - 5 && s <= b + 5)) gedekt++;
    if (gedekt < 0.7 * (tot - van + 1)) {
      const w = wegvakken[i], type = geldendType(w);
      const straat = w.kenmerken.straat.waarde ?? 'de weg';
      ruw.push({ sleutel: `afsluiting:${Math.round(van / 10) * 10}`, soort: 'afsluiting', naam: `Afsluiting ${straat}`, station: (van + tot) / 2, van, tot, bron: 'Classificatie', maatregel: type,
        toelichting: `Over ${m(tot - van)} m blijft te weinig rijbaan over (${w.classificatie.invoer.restRijbaan ?? '?'} m): ${type?.auto === 'A5' ? 'één richting wordt omgeleid' : 'de weg moet dicht'}. Omleidingsroute nodig.` });
    }
    i = j;
  }

  // ---------- Kuipen: dwarsprofiel opnieuw meten met de breedte van de kuip en daarmee de maatregel bepalen ----------
  function beoordeelKuip(k: { lengte: number; breedte: number }, van: number, tot: number, w: Wegvak | null) {
    const geen = (reden: string) => ({ kenmerken: null, voorstel: null, handmatig: [reden], tekst: ` ${reden}` });
    if (!w) return geen('Geen wegvak ter plaatse van de kuip: alleen de afzetting rondom de kuip is getekend.');
    const ds = [van, (van + tot) / 2, tot].filter((s) => !valtUit(data, 'bgt', s)).map((s) => meetDoorsnede(index, lijn, Math.max(0, Math.min(L, s)), k.breedte));
    const metRijbaan = ds.filter((d) => d.rijbaan);
    if (!metRijbaan.length) return geen(`Geen rijbaan gevonden in de BGT ter plaatse van de kuip: de maatregel voor het verkeer is niet bepaald, alleen de afzetting rondom de kuip is getekend.`);
    const bron = `${BRON_NAAM.bgt}, ${ds.length} doorsneden ter plaatse van de kuip (${nl(k.breedte)} m breed)`;
    const od = <T,>(waarde: T): Kenmerk<T> => ({ waarde, bron, soort: 'open data' });
    const r1 = (x: number) => Math.round(x * 10) / 10;
    const midden = ds[Math.floor(ds.length / 2)];
    const zelfde = ds.filter((d) => d.positie === midden.positie);
    const kenmerken: WegvakKenmerken = {
      ...w.kenmerken,
      sleufpositie: od(midden.positie),
      rijbaanBreedte: od(r1(Math.min(...metRijbaan.map((d) => d.rijbaan!.breedte)))),
      afstandTotRijbaan: od(r1(Math.min(...metRijbaan.map((d) => d.rijbaan!.afstand)))),
      diepteInRijbaan: od(r1(Math.max(...metRijbaan.map((d) => d.rijbaan!.diepte)))),
      rijbaanZijde: od(metRijbaan[Math.floor(metRijbaan.length / 2)].rijbaan!.zijde),
      strookBreedte: od(r1(Math.min(...zelfde.map((d) => d.strook.breedte)))),
      strookRest: od(r1(Math.min(...zelfde.map((d) => d.strook.rest)))),
    };
    const c = classificeer({ van, tot, lijn: [], nwbWegvakken: [], kenmerken, handmatig: [], opmerkingen: [] }, { ...invoer, sleufBreedte: k.breedte, werkruimte: 0 }, regels);
    const waar = kenmerken.diepteInRijbaan.waarde! > 0 ? `${nl(kenmerken.diepteInRijbaan.waarde!)} m in de rijbaan` : `${nl(kenmerken.afstandTotRijbaan.waarde!)} m uit de kant van de rijbaan`;
    const tekst = c.voorstel
      ? ` Langs de weg ligt de kuip ${waar}${c.invoer.restRijbaan !== null ? ` (rest rijbaan ${nl(Number(c.invoer.restRijbaan))} m)` : ''}; de afzetting is daarop bepaald.`
      : ` Langs de weg ligt de kuip ${waar}; daarvoor is geen maatregel gevonden: handmatig beoordelen.`;
    return { kenmerken, voorstel: c.voorstel, handmatig: c.voorstel ? [] : c.handmatig, tekst };
  }

  // ---------- Opmaken ----------
  ruw.sort((a, b) => a.station - b.station);
  // wegverloop bij elk knelpunt: alleen rijbanen, en alleen als het NWB er is
  const net = data.nwb.length ? new Wegennet(data.nwb.filter(isAutoweg).map((w) => ({ lijn: w.lijn, naam: w.straat || undefined }))) : null;
  return ruw.map((r): Knelpunt => {
    const oud = vorige.find((v) => v.sleutel === r.sleutel);
    const sw = Math.max(0, Math.min(L - 0.01, r.station));
    const w = wegvakken.find((x) => sw >= x.van && sw <= x.tot) ?? null;
    const van = Math.max(0, r.van), tot = Math.min(L, r.tot);
    // een kuip is zelf het werkvak; bij de andere knelpunten komt er ruimte voor en na op de tekening
    const marge = r.kuip ? 0 : MARGE_TEKENING;
    const stuk = deelLijn(lijn.pts, Math.max(0, van - marge), Math.min(L, tot + marge));
    const kuip = r.kuip ? beoordeelKuip(r.kuip, van, tot, w) : undefined;
    const voorstel = kuip ? kuip.voorstel : r.maatregel ?? null;
    return {
      id: oud?.id ?? nieuweId(), sleutel: r.sleutel, soort: r.soort, naam: r.naam, station: r.station, van, tot,
      positie: naarWGS(r.punt ?? lijn.punt(r.station)) as LngLat, wegvakId: w?.id ?? null, wegbeheerder: w?.kenmerken.wegbeheerder.waarde?.naam ?? 'onbekend',
      toelichting: r.toelichting + (kuip?.tekst ?? ''), bron: r.bron, kruising: r.kruising, methode: r.methode, werkvak: stuk.map(naarWGS) as LngLat[],
      aanloop: net?.aanloop(stuk.map(naarWGS) as LngLat[], BRON_NAAM.nwb),
      ...(kuip ? { kuip: { ...r.kuip!, kenmerken: kuip.kenmerken, handmatig: kuip.handmatig } } : {}),
      maatregel: oud?.aangepast ? oud.maatregel : voorstel, symbolen: oud?.symbolen ?? [],
      omleiding: oud?.omleiding, omleidingLijn: oud?.omleidingLijn, aangepast: oud?.aangepast,
    };
  });
}

/** Kruisingen waarvoor een methode gekozen kan worden: sleutel, naam en gekozen methode. */
export function kruisingenVan(knelpunten: Knelpunt[]): { sleutel: string; naam: string; methode: KruisingMethode; station: number }[] {
  const uit = new Map<string, { sleutel: string; naam: string; methode: KruisingMethode; station: number }>();
  for (const k of knelpunten) {
    if (!k.kruising || !k.methode || uit.has(k.kruising)) continue;
    uit.set(k.kruising, { sleutel: k.kruising, naam: k.naam.replace(/^(Kruising|Perskuip boring|Ontvangstkuip boring) /, '').replace(/ \(open ontgraving\)$/, ''), methode: k.methode, station: k.station });
  }
  return [...uit.values()];
}

export const KNELPUNT_SOORTEN: KnelpuntSoort[] = ['rotonde', 'kruispunt', 'wegkruising open', 'perskuip', 'ontvangstkuip', 'inrit', 'bushalte', 'school', 'zorginstelling', 'hulpdienst', 'spoorkruising', 'waterkruising', 'kunstwerk', 'afsluiting'];
