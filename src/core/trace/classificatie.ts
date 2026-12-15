// Classificatie: wijs per wegvak een maatregeltype toe via de beslistabel, en groepeer aangrenzende wegvakken.
// De ruimteberekening (veiligheidsruimte, resterende rijbaan) is de bestaande berekenRuimte uit ruimte.ts.

import { CATALOGUS, paePerUur } from '../maatregelen';
import { legeOmgeving } from '../omgeving';
import { gemeenteProfiel, losProfielOp, PROFIEL_LABELS, waarden, type ProfielBronnen, type ProfielWaarden } from '../profiel/resolve';
import { berekenRuimte, type RuimteResultaat } from '../ruimte';
import type { Omgeving } from '../types';
import { beslis, type Invoer } from './beslistabel';
import type { RuwWegvak } from './segmentatie';
import { geldendType, typeCode, werkvakBreedte, type Beslisregel, type Classificatie, type Maatregeltype, type Telling, type TraceInvoer, type Wegvak, type WegvakKenmerken } from './types';

/** Landelijke basiswaarden van de app (gemeentelijke afwijkingen worden hier niet meegenomen; controleer die zelf). */
export const basisProfiel = (): ProfielWaarden => waarden(losProfielOp({ wegbeheerder: 'G' }));

/** Drempels uit het profiel waar de classificatie mee rekent. */
const DREMPELS = ['rijbaanMinTweerichting', 'rijbaanMinTweerichtingBus', 'rijbaanMinEenStrook', 'fietserMinBreedteEenrichting', 'voetgangerMinBreedte'] as const;
type Drempel = (typeof DREMPELS)[number];
export interface WegvakProfiel {
  profiel: ProfielWaarden;
  /** Drempels waarvoor de wegbeheerder een andere waarde hanteert dan de landelijke basis. */
  afwijkingen: { sleutel: Drempel; waarde: number; landelijk: number; laag: string }[];
}
/** Het profiel van de wegbeheerder van dit wegvak: gemeente (of provincie bij een provinciale weg) boven de landelijke basis. */
export function profielVanWegvak(k: WegvakKenmerken, bronnen: ProfielBronnen = {}): WegvakProfiel {
  const basis = basisProfiel();
  const code = k.gemeentecode?.waarde ?? undefined;
  const opgelost = losProfielOp({ wegbeheerder: k.wegbeheerder.waarde?.soort ?? 'onbekend', gemeentecode: code, provincie: gemeenteProfiel(code, bronnen)?.provincie }, bronnen);
  const profiel = waarden(opgelost);
  const afwijkingen = DREMPELS.filter((d) => opgelost[d].laag !== 'landelijk' && profiel[d] !== basis[d])
    .map((d) => ({ sleutel: d, waarde: profiel[d] as number, landelijk: basis[d] as number, laag: opgelost[d].laagNaam }));
  return { profiel, afwijkingen };
}

/** Kenmerken met de handmatig ingevoerde telling in plaats van het kental. */
export function metTelling(k: WegvakKenmerken, t: Telling | undefined): WegvakKenmerken {
  if (!t) return k;
  const bron = `Ingevoerd door ${t.naam}: ${t.bron}`;
  return {
    ...k,
    intensiteit: { waarde: t.intensiteit, soort: 'handmatig', bron },
    vrachtAandeel: t.vrachtAandeel === null ? k.vrachtAandeel : { waarde: t.vrachtAandeel, soort: 'handmatig', bron },
  };
}

/** Parkeerstrook aan de werkzijde: wat het werkvak en de veiligheidsruimte ervan innemen en wat er overblijft (m). */
export function parkeerVanWegvak(k: WegvakKenmerken, veiligheidsruimte: number): { breedte: number; inname: number; rest: number } {
  const b = k.parkeerBreedte?.waarde ?? 0;
  const r2 = (x: number) => Math.round(x * 100) / 100;
  if (!b) return { breedte: 0, inname: 0, rest: 0 };
  if (k.sleufpositie.waarde === 'parkeervlak') { const rest = Math.min(b, k.strookRest.waarde ?? 0); return { breedte: b, inname: r2(b - rest), rest: r2(rest) }; }
  // sleuf in de rijbaan: de strook ligt achter het werkvak en telt niet mee
  if ((k.diepteInRijbaan.waarde ?? 0) > 0 || k.afstandTotRijbaan.waarde === null) return { breedte: b, inname: 0, rest: 0 };
  const totStrook = k.afstandTotRijbaan.waarde - b; // werkvakrand tot de parkeerstrook; negatief als het werkvak er al in ligt
  const inname = Math.max(0, Math.min(b, veiligheidsruimte - totStrook));
  return { breedte: b, inname: r2(inname), rest: r2(b - inname) };
}

/** Omgeving in de vorm die de bestaande rekenkern verwacht, gevuld uit de kenmerken van het wegvak. */
export function omgevingVanWegvak(k: WegvakKenmerken): Omgeving {
  const o = legeOmgeving();
  const od = <T,>(waarde: T, toelichting: string) => ({ waarde, bron: 'open data' as const, toelichting });
  if (k.gemeente.waarde) o.gemeente = od({ code: '', naam: k.gemeente.waarde }, k.gemeente.bron);
  if (k.straat.waarde) o.straatnaam = od(k.straat.waarde, k.straat.bron);
  if (k.wegbeheerder.waarde) o.wegbeheerder = od(k.wegbeheerder.waarde, k.wegbeheerder.bron);
  if (k.binnenKom.waarde !== null) o.binnenBebouwdeKom = od(k.binnenKom.waarde, k.binnenKom.bron);
  if (k.wegtype.waarde) o.wegcategorie = od(k.wegtype.waarde, k.wegtype.bron);
  if (k.maxSnelheid.waarde) o.maxSnelheid = od(k.maxSnelheid.waarde, k.maxSnelheid.bron);
  if (k.intensiteit.waarde !== null) o.intensiteitMvtPerUur = { waarde: k.intensiteit.waarde, bron: 'geschat', toelichting: k.intensiteit.bron };
  if (k.vrachtAandeel.waarde !== null) o.vrachtAandeel = { waarde: k.vrachtAandeel.waarde, bron: 'geschat', toelichting: k.vrachtAandeel.bron };
  if (k.busroute.waarde !== null) o.busroute = od(k.busroute.waarde, k.busroute.bron);
  if (k.rijbaanBreedte.waarde !== null) o.profiel.rijbaanBreedte = od(k.rijbaanBreedte.waarde, k.rijbaanBreedte.bron);
  o.profiel.fietsvoorziening = k.fietspad.waarde ? od('vrijliggend fietspad', k.fietspad.bron) : k.fietsstrook?.waarde ? od('fietsstrook', k.fietsstrook.bron) : od('geen', k.fietspad.bron);
  if (k.parkeerBreedte?.waarde) o.profiel.parkeerstrookBreedte = od(k.parkeerBreedte.waarde, k.parkeerBreedte.bron);
  return o;
}

/**
 * Ruimte langs het wegvak met de bestaande berekening. Het gemeten profiel wordt zo aangeboden dat de afstand
 * van de sleuf tot de rijbaan precies de gemeten afstand is:
 *  - sleuf buiten de rijbaan: een strook ter breedte van sleuf + gemeten afstand tussen sleuf en rijbaan;
 *  - sleuf (deels) in de rijbaan: werkvak ter breedte van de gemeten inname vanaf de rijbaankant.
 * Fiets- en voetpad komen uit de meting van de strook waarin de sleuf ligt.
 */
export function ruimteVanWegvak(k: WegvakKenmerken, sleufBreedte: number): { ruimte: RuimteResultaat; omgeving: Omgeving; fase: { positie: 'berm' | 'rijbaan'; werkvakBreedte: number; zijde: 'links' | 'rechts' } } | null {
  if (k.rijbaanBreedte.waarde === null || k.afstandTotRijbaan.waarde === null || k.diepteInRijbaan.waarde === null || k.binnenKom.waarde === null || !k.maxSnelheid.waarde) return null;
  const o = omgevingVanWegvak(k);
  const inRijbaan = k.diepteInRijbaan.waarde > 0;
  // In de app betekent zijde 'rechts': het werk ligt rechts van de weg, de rijbaan dus links van het werkvak.
  const zijde = k.rijbaanZijde.waarde === 'rechts' ? 'links' as const : 'rechts' as const;
  const fase = inRijbaan
    ? { positie: 'rijbaan' as const, werkvakBreedte: k.diepteInRijbaan.waarde, zijde }
    : { positie: 'berm' as const, werkvakBreedte: sleufBreedte, zijde };
  const h = <T,>(waarde: T) => ({ waarde, bron: 'open data' as const });
  o.profiel.bermBreedte = h(inRijbaan ? 0 : sleufBreedte + k.afstandTotRijbaan.waarde);
  o.profiel.trottoirBreedte = h(0);
  o.profiel.parkeerstrookBreedte = h(0);
  o.profiel.fietspadBreedte = h(0);
  const voorziening = o.profiel.fietsvoorziening.waarde;
  o.profiel.fietsvoorziening = h('geen'); // de bermstrook is alleen rekenhulp; fiets en voet volgen hieronder uit de meting
  const ruimte = berekenRuimte(o, fase);
  o.profiel.fietsvoorziening = h(voorziening);
  const strook = (geraakt: boolean) => {
    const breedte = geraakt ? k.strookBreedte.waarde ?? 0 : 0, rest = geraakt ? k.strookRest.waarde ?? 0 : 0;
    return { origineel: breedte, inname: Math.round((breedte - rest) * 100) / 100, rest };
  };
  ruimte.fiets = { ...strook(k.sleufpositie.waarde === 'fietspad'), voorziening };
  ruimte.voet = strook(k.sleufpositie.waarde === 'voetpad');
  if (k.sleufpositie.waarde === 'fietspad') o.profiel.fietspadBreedte = h(k.strookBreedte.waarde ?? 0);
  if (k.sleufpositie.waarde === 'voetpad') o.profiel.trottoirBreedte = h(k.strookBreedte.waarde ?? 0);
  return { ruimte, omgeving: o, fase };
}

export function classificeer(ruw: RuwWegvak, invoer: TraceInvoer, regels: Beslisregel[], wp: ProfielWaarden | WegvakProfiel = basisProfiel()): Classificatie {
  const { profiel, afwijkingen } = 'afwijkingen' in wp ? (wp as WegvakProfiel) : { profiel: wp as ProfielWaarden, afwijkingen: [] };
  const k = ruw.kenmerken;
  const handmatig = [...ruw.handmatig];
  const opmerkingen: string[] = [];
  const r = ruimteVanWegvak(k, werkvakBreedte(invoer));
  const werkvakLengte = Math.min(invoer.maxWerkvakLengte, ruw.tot - ruw.van);
  const pae = k.intensiteit.waarde !== null && k.vrachtAandeel.waarde !== null ? paePerUur(k.intensiteit.waarde, k.vrachtAandeel.waarde) : null;
  const bus = k.busroute.waarde === null || k.vrachtAandeel.waarde === null ? null : k.busroute.waarde || k.vrachtAandeel.waarde > 0.1;
  const eenrichting = k.eenrichting ? k.eenrichting.waarde : null;
  // breedte die voor doorgaand autoverkeer open moet blijven: op een eenrichtingsweg is dat één rijstrook
  const minTwee = eenrichting ? profiel.rijbaanMinEenStrook : bus ? profiel.rijbaanMinTweerichtingBus : profiel.rijbaanMinTweerichting;
  const fietsvoorziening = k.fietspad.waarde === null ? null : k.fietspad.waarde ? 'vrijliggend fietspad' : !k.fietsstrook ? 'geen' : k.fietsstrook.waarde === null ? null : k.fietsstrook.waarde ? 'fietsstrook' : 'geen';
  const parkeer = parkeerVanWegvak(k, r?.ruimte.veiligheidsruimte ?? 0);
  const r2 = (x: number) => Math.round(x * 100) / 100;

  const inv: Invoer = {
    wegtype: k.wegtype.waarde, snelheid: k.maxSnelheid.waarde, binnenKom: k.binnenKom.waarde,
    afstandTotRijbaan: k.diepteInRijbaan.waarde === null || k.afstandTotRijbaan.waarde === null ? null : k.diepteInRijbaan.waarde > 0 ? 0 : k.afstandTotRijbaan.waarde,
    restRijbaan: r?.ruimte.restRijbaan ?? null, werkvakLengte, pae, intensiteit: k.intensiteit.waarde, busOfVracht: bus, afsluitingToegestaan: invoer.afsluitingToegestaan,
    fietsGeraakt: null, fietsvoorziening,
    fietsRest: r ? (fietsvoorziening === 'fietsstrook' ? 0 : r.ruimte.fiets.rest) : null, ruimteTijdelijkFiets: r && bus !== null ? r2(parkeer.rest + Math.max(0, r.ruimte.restRijbaan - minTwee)) : null,
    voetGeraakt: k.sleufpositie.waarde === null ? null : k.sleufpositie.waarde === 'voetpad', voetRest: r ? r.ruimte.voet.rest : null, ruimteTijdelijkVoet: null, autoMaatregel: null, eenrichting,
  };

  const gebruikt: Beslisregel[] = [];
  const stap = (m: Beslisregel['modaliteit']): string | null => {
    const u = beslis(regels, m, inv);
    if (u.regel) gebruikt.push(u.regel); else handmatig.push(u.reden!);
    return u.regel?.maatregel ?? null;
  };

  const auto = stap('auto');
  inv.autoMaatregel = auto;
  // Fietsers zijn geraakt als hun pad wordt ingenomen, als de rijbaan met hun fietsstrook wordt ingenomen, of als er geen fietsvoorziening is en de weg dicht gaat.
  const strookGeraakt = fietsvoorziening === 'fietsstrook' && Boolean(r?.ruimte.werkInRijbaan);
  if (k.sleufpositie.waarde !== null && inv.fietsvoorziening !== null && auto) inv.fietsGeraakt = k.sleufpositie.waarde === 'fietspad' || strookGeraakt || (inv.fietsvoorziening === 'geen' && auto === 'A6');
  if (r && auto) inv.ruimteTijdelijkVoet = r2(parkeer.rest + Math.max(0, r.ruimte.restRijbaan - (auto === 'A1' ? minTwee : profiel.rijbaanMinEenStrook)) + (auto === 'A6' ? r.ruimte.restRijbaan : 0));
  const fiets = auto ? stap('fiets') : null;
  const voet = auto ? stap('voet') : null;

  const voorstel: Maatregeltype | null = auto && fiets && voet ? { auto, fiets, voet } : null;
  const plaatshouders = gebruikt.filter((x) => x.status === 'nog te verifiëren').map((x) => `${x.id}: ${x.bron}`);
  // De weg moet dicht als er een omleiding nodig is, of als de sleuf in de rijbaan ligt en geen regel past.
  const afsluiting = auto ? Boolean(CATALOGUS.find((m) => m.id === auto)?.omleiding) : inv.restRijbaan !== null && inv.afstandTotRijbaan === 0 && (inv.restRijbaan as number) < profiel.rijbaanMinEenStrook;
  if (!auto && afsluiting) handmatig.push(`Resterende rijbaan ${inv.restRijbaan} m is te smal voor één rijstrook (${profiel.rijbaanMinEenStrook} m): de weg moet dicht, maar afsluiting is in de projectgegevens niet toegestaan.`);

  const nl = (x: number) => String(x).replace('.', ',');
  if (strookGeraakt) opmerkingen.push('De fiets- of suggestiestrook op de rijbaan vervalt langs het werkvak; de breedte van de strook staat niet in de Wegkenmerkendatabase.');
  const tijdelijkOpParkeer = parkeer.rest > 0 && (fiets === 'F3' || voet === 'V2');
  if (parkeer.inname > 0 || tijdelijkOpParkeer) {
    opmerkingen.push(`Parkeerstrook van ${nl(parkeer.breedte)} m aan de werkzijde: ${parkeer.inname > 0 ? `${nl(parkeer.inname)} m wordt ingenomen door werkvak en veiligheidsruimte` : 'vrij van het werkvak'}${tijdelijkOpParkeer ? '; de rest is meegeteld als ruimte voor het tijdelijke fiets- of voetpad' : ''}. Tijdelijk parkeerverbod (RVV E1) langs het werkvak nodig, met onderbord en volgens de termijn van de wegbeheerder vooraf geplaatst.`);
  }
  // Hanteert de wegbeheerder een andere drempel dan de landelijke waarde in de beslistabel, dan kan het voorstel omslaan.
  const inRijbaan = auto !== 'A0';
  const toets: Record<Drempel, (number | null)[]> = {
    rijbaanMinTweerichting: inRijbaan && bus === false && !eenrichting ? [inv.restRijbaan as number | null] : [],
    rijbaanMinTweerichtingBus: inRijbaan && bus === true && !eenrichting ? [inv.restRijbaan as number | null] : [],
    rijbaanMinEenStrook: inRijbaan ? [inv.restRijbaan as number | null] : [],
    fietserMinBreedteEenrichting: inv.fietsGeraakt ? [inv.fietsRest as number | null, inv.ruimteTijdelijkFiets as number | null] : [],
    voetgangerMinBreedte: inv.voetGeraakt ? [inv.voetRest as number | null, inv.ruimteTijdelijkVoet === null ? null : r2((inv.ruimteTijdelijkVoet as number) - 0.3)] : [],
  };
  for (const a of afwijkingen) {
    const tekst = `${a.laag}: ${PROFIEL_LABELS[a.sleutel].toLowerCase()} ${nl(a.waarde)} (landelijk ${nl(a.landelijk)})`;
    const slaatOm = toets[a.sleutel].some((x) => x !== null && x >= a.landelijk !== x >= a.waarde);
    if (slaatOm) handmatig.push(`${tekst}. De beslistabel rekent met de landelijke waarde en met de waarde van de wegbeheerder valt de toets anders uit.`);
    else opmerkingen.push(`${tekst}. Voor dit wegvak maakt dat geen verschil.`);
  }
  return { voorstel, regels: gebruikt.map((x) => x.id), plaatshouders, handmatig: [...new Set(handmatig)], invoer: inv, afsluiting, ...(opmerkingen.length ? { opmerkingen } : {}) };
}

const sleutelVan = (w: Wegvak) => {
  const t = geldendType(w);
  return `${w.kenmerken.wegbeheerder.waarde?.naam ?? 'onbekend'}|${t && (w.override || !w.classificatie.handmatig.length) ? typeCode(t) : 'handmatig'}`;
};

/** Voeg aangrenzende wegvakken met hetzelfde maatregeltype en dezelfde wegbeheerder samen in een groep. */
export function groepeer(wegvakken: Wegvak[]): Wegvak[] {
  let n = 0, vorige = '';
  return wegvakken.map((w) => {
    const s = sleutelVan(w);
    if (s !== vorige) { n++; vorige = s; }
    return { ...w, groep: `G${n}` };
  });
}

export interface Groep {
  id: string;
  van: number;
  tot: number;
  wegbeheerder: string;
  /** Code van het maatregeltype, of 'handmatig'. */
  type: string;
  wegvakken: Wegvak[];
}
export function groepen(wegvakken: Wegvak[]): Groep[] {
  const uit: Groep[] = [];
  for (const w of wegvakken) {
    const l = uit[uit.length - 1];
    if (l && l.id === w.groep) { l.tot = w.tot; l.wegvakken.push(w); }
    else uit.push({ id: w.groep, van: w.van, tot: w.tot, wegbeheerder: w.kenmerken.wegbeheerder.waarde?.naam ?? 'onbekend', type: sleutelVan(w).split('|')[1], wegvakken: [w] });
  }
  return uit;
}

/** Maak wegvakken uit de segmentatie en classificeer ze. Bestaande overrides blijven staan als het wegvak op dezelfde plek ligt. */
export function maakWegvakken(ruw: RuwWegvak[], invoer: TraceInvoer, regels: Beslisregel[], vorige: Wegvak[] = [], nieuweId: () => string = () => crypto.randomUUID(), bronnen: ProfielBronnen = {}): Wegvak[] {
  const wegvakken = ruw.map((r, i): Wegvak => {
    const oud = vorige.find((v) => Math.abs(v.van - r.van) < 1 && Math.abs(v.tot - r.tot) < 1);
    const kenmerken = metTelling(r.kenmerken, oud?.telling);
    const c = classificeer({ ...r, kenmerken }, invoer, regels, profielVanWegvak(kenmerken, bronnen));
    const opmerkingen = [...r.opmerkingen, ...(c.opmerkingen ?? [])];
    return {
      id: oud?.id ?? nieuweId(), volgorde: i + 1, van: r.van, tot: r.tot, lijn: r.lijn, nwbWegvakken: r.nwbWegvakken, kenmerken,
      classificatie: { ...c, opmerkingen: opmerkingen.length ? opmerkingen : undefined }, override: oud?.override, ...(oud?.telling ? { telling: oud.telling } : {}), groep: '',
    };
  });
  return groepeer(wegvakken);
}
