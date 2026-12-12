// Classificatie: wijs per wegvak een maatregeltype toe via de beslistabel, en groepeer aangrenzende wegvakken.
// De ruimteberekening (veiligheidsruimte, resterende rijbaan) is de bestaande berekenRuimte uit ruimte.ts.

import { CATALOGUS, paePerUur } from '../maatregelen';
import { legeOmgeving } from '../omgeving';
import { losProfielOp, waarden, type ProfielWaarden } from '../profiel/resolve';
import { berekenRuimte, type RuimteResultaat } from '../ruimte';
import type { Omgeving } from '../types';
import { beslis, type Invoer } from './beslistabel';
import type { RuwWegvak } from './segmentatie';
import { geldendType, typeCode, type Beslisregel, type Classificatie, type Maatregeltype, type TraceInvoer, type Wegvak, type WegvakKenmerken } from './types';

/** Landelijke basiswaarden van de app (gemeentelijke afwijkingen worden hier niet meegenomen; de reviewer toetst die). */
export const basisProfiel = (): ProfielWaarden => waarden(losProfielOp({ wegbeheerder: 'G' }));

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
  o.profiel.fietsvoorziening = od(k.fietspad.waarde ? 'vrijliggend fietspad' : 'geen', k.fietspad.bron);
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

export function classificeer(ruw: RuwWegvak, invoer: TraceInvoer, regels: Beslisregel[], profiel: ProfielWaarden = basisProfiel()): Classificatie {
  const k = ruw.kenmerken;
  const handmatig = [...ruw.handmatig];
  const r = ruimteVanWegvak(k, invoer.sleufBreedte);
  const werkvakLengte = Math.min(invoer.maxWerkvakLengte, ruw.tot - ruw.van);
  const pae = k.intensiteit.waarde !== null && k.vrachtAandeel.waarde !== null ? paePerUur(k.intensiteit.waarde, k.vrachtAandeel.waarde) : null;
  const bus = k.busroute.waarde === null || k.vrachtAandeel.waarde === null ? null : k.busroute.waarde || k.vrachtAandeel.waarde > 0.1;
  const minTwee = bus ? profiel.rijbaanMinTweerichtingBus : profiel.rijbaanMinTweerichting;

  const inv: Invoer = {
    wegtype: k.wegtype.waarde, snelheid: k.maxSnelheid.waarde, binnenKom: k.binnenKom.waarde,
    afstandTotRijbaan: k.diepteInRijbaan.waarde === null || k.afstandTotRijbaan.waarde === null ? null : k.diepteInRijbaan.waarde > 0 ? 0 : k.afstandTotRijbaan.waarde,
    restRijbaan: r?.ruimte.restRijbaan ?? null, werkvakLengte, pae, intensiteit: k.intensiteit.waarde, busOfVracht: bus, afsluitingToegestaan: invoer.afsluitingToegestaan,
    fietsGeraakt: null, fietsvoorziening: k.fietspad.waarde === null ? null : k.fietspad.waarde ? 'vrijliggend fietspad' : 'geen',
    fietsRest: r ? r.ruimte.fiets.rest : null, ruimteTijdelijkFiets: r && bus !== null ? Math.round(Math.max(0, r.ruimte.restRijbaan - minTwee) * 100) / 100 : null,
    voetGeraakt: k.sleufpositie.waarde === null ? null : k.sleufpositie.waarde === 'voetpad', voetRest: r ? r.ruimte.voet.rest : null, ruimteTijdelijkVoet: null, autoMaatregel: null,
  };

  const gebruikt: Beslisregel[] = [];
  const stap = (m: Beslisregel['modaliteit']): string | null => {
    const u = beslis(regels, m, inv);
    if (u.regel) gebruikt.push(u.regel); else handmatig.push(u.reden!);
    return u.regel?.maatregel ?? null;
  };

  const auto = stap('auto');
  inv.autoMaatregel = auto;
  // Zoals in de bestaande regels: fietsers zijn geraakt als hun pad wordt ingenomen, of als er geen fietsvoorziening is en de weg dicht gaat.
  if (k.sleufpositie.waarde !== null && inv.fietsvoorziening !== null && auto) inv.fietsGeraakt = k.sleufpositie.waarde === 'fietspad' || (inv.fietsvoorziening === 'geen' && auto === 'A6');
  if (r && auto) inv.ruimteTijdelijkVoet = Math.round((Math.max(0, r.ruimte.restRijbaan - (auto === 'A1' ? minTwee : profiel.rijbaanMinEenStrook)) + (auto === 'A6' ? r.ruimte.restRijbaan : 0)) * 100) / 100;
  const fiets = auto ? stap('fiets') : null;
  const voet = auto ? stap('voet') : null;

  const voorstel: Maatregeltype | null = auto && fiets && voet ? { auto, fiets, voet } : null;
  const plaatshouders = gebruikt.filter((x) => x.status === 'nog te verifiëren').map((x) => `${x.id}: ${x.bron}`);
  // De weg moet dicht als er een omleiding nodig is, of als de sleuf in de rijbaan ligt en geen regel past.
  const afsluiting = auto ? Boolean(CATALOGUS.find((m) => m.id === auto)?.omleiding) : inv.restRijbaan !== null && inv.afstandTotRijbaan === 0 && (inv.restRijbaan as number) < profiel.rijbaanMinEenStrook;
  if (!auto && afsluiting) handmatig.push(`Resterende rijbaan ${inv.restRijbaan} m is te smal voor één rijstrook (${profiel.rijbaanMinEenStrook} m): de weg moet dicht, maar afsluiting is in de projectgegevens niet toegestaan.`);
  return { voorstel, regels: gebruikt.map((x) => x.id), plaatshouders, handmatig: [...new Set(handmatig)], invoer: inv, afsluiting };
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

/** Maak wegvakken uit de segmentatie en classificeer ze. Bestaande overrides en beoordelingen blijven staan als het wegvak op dezelfde plek ligt. */
export function maakWegvakken(ruw: RuwWegvak[], invoer: TraceInvoer, regels: Beslisregel[], vorige: Wegvak[] = [], nieuweId: () => string = () => crypto.randomUUID()): Wegvak[] {
  const wegvakken = ruw.map((r, i): Wegvak => {
    const oud = vorige.find((v) => Math.abs(v.van - r.van) < 1 && Math.abs(v.tot - r.tot) < 1);
    return {
      id: oud?.id ?? nieuweId(), volgorde: i + 1, van: r.van, tot: r.tot, lijn: r.lijn, nwbWegvakken: r.nwbWegvakken, kenmerken: r.kenmerken,
      classificatie: { ...classificeer(r, invoer, regels), ...(r.opmerkingen.length ? { opmerkingen: r.opmerkingen } : {}) }, override: oud?.override, groep: '',
    };
  });
  return groepeer(wegvakken);
}
