// Offerte voor het opstellen van het tracéplan en een kostenadvies voor de uitvoering van de verkeersmaatregelen.
// De uitvoeringskosten volgen uit de fasering: per week het materiaal van het voortschrijdende werkvak en van de
// knelpunten die in die week vallen, de huurdagen, het plaatsen en verplaatsen, de inzet van verkeersregelaars en de
// eenmalige kosten: opstart van het project, aan- en afvoer van materiaal en het plaatsen van verkeerslichten.
// Prijzen komen van de pagina Tarieven; ontbreekt een prijs, dan rekent de app met een richtprijs (aanname).

import { dagenTussen, plusDagen } from '../kalender';
import { prijsgroep, type Materiaalprijzen } from '../materiaalkosten';
import { materiaalstaat, type MateriaalRegel } from '../plaatsing';
import { SYMBOOL_NAMEN } from '../symbolen';
import type { Bedrijfsgegevens, Factuurregel, Instellingen } from '../tarieven';
import type { Klant, Symbool } from '../types';
import { legeIntake } from '../werktypes';
import { dagplanning } from './fasering';
import { knelpuntSymbolen, principetypes, tekenbasis } from './tekening';
import type { Traceplan } from './toelichting';
import { geldendType, type Knelpunt, type Prijsinstelling, type Wegvak } from './types';

export const POST_PLAATSEN = 'Plaatsen en verwijderen afzetting (per locatie)';
export const POST_VERPLAATSEN = 'Verplaatsen voortschrijdend werkvak (per werkdag)';
export const POST_OPSTART = 'Opstartkosten project (eenmalig)';
export const POST_TRANSPORT = 'Aan- en afvoer materiaal (per rit)';
export const POST_LICHT_PLAATSEN = 'Plaatsen en afstellen verkeerslichtinstallatie (per plaatsing)';
const REGELAAR = 'Inzet verkeersregelaars (per dienst)';
const LICHTSET = 'Verkeerslichtinstallatie (set, incl. accu/voeding en programmering)';

/**
 * Richtprijzen exclusief btw: per stuk per dag, per dienst of per keer. Dit zijn aannames van de app om direct een
 * orde van grootte te kunnen geven; vul je eigen prijzen in op de pagina Tarieven, die gaan altijd voor.
 */
export const UITVOERING_RICHTPRIJZEN: Record<string, number> = {
  'Verkeersbord (alle typen)': 1.25,
  'Bordvoet met ballast (zandzak of voetplaat)': 0.5,
  'Bakenlamp (geel, knipperend of continu)': 0.4,
  [SYMBOOL_NAMEN.baken]: 0.6,
  [SYMBOOL_NAMEN.schrikhek]: 1.5,
  [SYMBOOL_NAMEN.afzethek]: 1,
  [SYMBOOL_NAMEN.barrier]: 2.5,
  [SYMBOOL_NAMEN.flitslicht]: 1,
  [SYMBOOL_NAMEN.rijplaat]: 6,
  [SYMBOOL_NAMEN.loopplank]: 7.5,
  [SYMBOOL_NAMEN.pijlwagen]: 85,
  [SYMBOOL_NAMEN.keet]: 15,
  [LICHTSET]: 95,
  [REGELAAR]: 520,
  [POST_PLAATSEN]: 350,
  [POST_VERPLAATSEN]: 95,
  [POST_OPSTART]: 250,
  [POST_TRANSPORT]: 110,
  [POST_LICHT_PLAATSEN]: 250,
};
/** Prijsgroepen van het tracéplan die op de pagina Tarieven in te vullen zijn. */
export const UITVOERING_PRIJSGROEPEN = [POST_OPSTART, POST_TRANSPORT, POST_PLAATSEN, POST_VERPLAATSEN, POST_LICHT_PLAATSEN];

export interface UitvoeringsRegel {
  fase: string;
  post: 'Voortschrijdend werkvak' | 'Knelpunten' | 'Arbeid';
  omschrijving: string;
  aantal: number;
  eenheid: string;
  /** Huurdagen; null als de duur al in het aantal zit (dienst, keer). */
  dagen: number | null;
  prijs: number;
  /** De prijs is een richtprijs van de app, geen eigen tarief. */
  richtprijs: boolean;
  kosten: number;
}
export interface Uitvoeringskosten {
  regels: UitvoeringsRegel[];
  perFase: { fase: string; periode: string; kosten: number }[];
  perPost: { post: string; kosten: number }[];
  totaal: number;
  /** Prijsgroepen waarvoor met een richtprijs is gerekend. */
  richtprijzen: string[];
  uitgangspunten: string[];
}

const EIGEN_AFZETTING = new Set<Knelpunt['soort']>(['wegkruising open', 'perskuip', 'ontvangstkuip', 'afsluiting']);
const cent = (x: number) => Math.round(x * 100) / 100;

/** Symbolen van de detailtekening van een knelpunt: de bewaarde aanpassing, anders de automatische plaatsing. */
export function knelpuntTekening(k: Knelpunt, wegvakken: Wegvak[], plan: Traceplan): Symbool[] {
  if (k.symbolen.length || k.aangepast) return k.symbolen;
  const w = wegvakken.find((x) => x.id === k.wegvakId);
  return knelpuntSymbolen(k, w, plan.trace.invoer, k.maatregel ?? (!k.kuip && w ? geldendType(w) : null));
}

export function uitvoeringskosten(plan: Traceplan, prijzen: Materiaalprijzen = {}): Uitvoeringskosten {
  const { trace, wegvakken, knelpunten, fasen } = plan;
  const regels: UitvoeringsRegel[] = [];
  const richt = new Set<string>();
  const prijsVan = (groep: string) => {
    if (prijzen[groep] > 0) return { prijs: prijzen[groep], richtprijs: false };
    richt.add(groep);
    return { prijs: UITVOERING_RICHTPRIJZEN[groep] ?? 0, richtprijs: true };
  };
  const voeg = (fase: string, post: UitvoeringsRegel['post'], m: Pick<MateriaalRegel, 'omschrijving' | 'code' | 'aantal' | 'eenheid'>, dagen: number | null) => {
    if (m.aantal <= 0) return;
    // losse verkeerslichten en regelaars worden afgerekend via de regel per set of per dienst
    if ([SYMBOOL_NAMEN.verkeerslicht, SYMBOOL_NAMEN.verkeersregelaar].includes(m.omschrijving)) return;
    const groep = prijsgroep(m);
    const { prijs, richtprijs } = prijsVan(groep);
    const zelfde = regels.find((r) => r.fase === fase && r.post === post && r.omschrijving === groep && r.dagen === dagen);
    if (zelfde) { zelfde.aantal += m.aantal; zelfde.kosten = cent(zelfde.aantal * (dagen ?? 1) * prijs); return; }
    regels.push({ fase, post, omschrijving: groep, aantal: m.aantal, eenheid: m.eenheid, dagen, prijs, richtprijs, kosten: cent(m.aantal * (dagen ?? 1) * prijs) });
  };
  const staat = (symbolen: Symbool[], werkvak: Knelpunt['werkvak'], werkdagen: number) => {
    const intake = { ...legeIntake(), duurWerkdagen: werkdagen };
    return materiaalstaat(symbolen, { werkvak } as Parameters<typeof materiaalstaat>[1], intake);
  };

  const types = principetypes(wegvakken, trace.invoer, trace.lijn);
  const dagen = trace.verwerking ? dagplanning(trace.verwerking.lengte, trace.invoer, knelpunten) : [];
  const perFase: Uitvoeringskosten['perFase'] = [];
  let eersteSet = true, eersteLicht = true, gestart = false;
  const arbeid = (fase: string, omschrijving: string, aantal: number, eenheid: string) => voeg(fase, 'Arbeid', { omschrijving, aantal, eenheid }, null);
  const heeftLicht = (ms: Iterable<MateriaalRegel>) => [...ms].some((m) => m.omschrijving === LICHTSET);

  for (const f of fasen) {
    const naam = `Fase ${f.nummer} (week ${f.week.slice(6)})`;
    const kalenderdagen = dagenTussen(f.van, f.tot) + 1;

    // Voortschrijdend werkvak: één set op het werk; per prijsgroep het grootste aantal van de maatregeltypes in deze week.
    const set = new Map<string, MateriaalRegel>();
    for (const p of types.filter((t) => t.wegvakken.some((w) => f.wegvakken.includes(w.id)))) {
      const basis = tekenbasis(p.wegvak, trace.invoer, p.werkvak, p.type, p.code, p.aanloop);
      if (!basis) continue;
      for (const m of staat(basis.symbolen, p.werkvak, f.werkdagen)) {
        const sleutel = prijsgroep(m) + '|' + m.eenheid;
        const oud = set.get(sleutel);
        if (!oud || m.aantal > oud.aantal) set.set(sleutel, { ...m, omschrijving: prijsgroep(m), code: undefined });
      }
    }
    for (const m of set.values()) voeg(naam, 'Voortschrijdend werkvak', m, m.eenheid === 'dienst' ? null : kalenderdagen);
    if (set.size) {
      voeg(naam, 'Arbeid', { omschrijving: POST_VERPLAATSEN, aantal: f.werkdagen, eenheid: 'dag' }, null);
      // de set van het werkvak komt één keer en gaat aan het eind weer weg
      if (eersteSet) { arbeid(naam, POST_PLAATSEN, 1, 'keer'); arbeid(naam, POST_TRANSPORT, 2, 'rit'); eersteSet = false; }
      if (eersteLicht && heeftLicht(set.values())) { arbeid(naam, POST_LICHT_PLAATSEN, 1, 'keer'); eersteLicht = false; }
    }

    // Knelpunten in deze week met een eigen afzetting (kruising, kuip, afsluiting of een handmatig aangepaste tekening), zolang het
    // werk ter plaatse is (minstens één dag). Bij de andere knelpunten (bushalte, school, kruispunt, rotonde, inrit) staat het
    // voortschrijdende werkvak, dat hierboven al is geteld.
    let eigenAfzetting = false;
    for (const k of knelpunten.filter((x) => f.knelpunten.includes(x.id) && (EIGEN_AFZETTING.has(x.soort) || x.aangepast))) {
      const sym = knelpuntTekening(k, wegvakken, plan);
      if (!sym.length) continue;
      const werkdagen = Math.max(1, dagen.filter((d) => d.tot > k.van && d.van < k.tot).length);
      const huur = Math.min(kalenderdagen, werkdagen);
      const materiaal = staat(sym, k.werkvak, werkdagen);
      for (const m of materiaal) voeg(naam, 'Knelpunten', m, m.eenheid === 'dienst' ? null : huur);
      arbeid(naam, POST_PLAATSEN, 1, 'keer');
      if (heeftLicht(materiaal)) arbeid(naam, POST_LICHT_PLAATSEN, 1, 'keer');
      eigenAfzetting = true;
    }
    // het extra materiaal voor de knelpunten van deze week komt in één rit en gaat in één rit terug
    if (eigenAfzetting) arbeid(naam, POST_TRANSPORT, 2, 'rit');
    if (!gestart && regels.some((r) => r.fase === naam)) { arbeid(naam, POST_OPSTART, 1, 'keer'); gestart = true; }
    perFase.push({ fase: naam, periode: `${f.van} t/m ${f.tot}`, kosten: cent(regels.filter((r) => r.fase === naam).reduce((s, r) => s + r.kosten, 0)) });
  }

  const posten: UitvoeringsRegel['post'][] = ['Voortschrijdend werkvak', 'Knelpunten', 'Arbeid'];
  return {
    regels, perFase,
    perPost: posten.map((post) => ({ post, kosten: cent(regels.filter((r) => r.post === post).reduce((s, r) => s + r.kosten, 0)) })),
    totaal: cent(regels.reduce((s, r) => s + r.kosten, 0)),
    richtprijzen: [...richt],
    uitgangspunten: [
      'Kosten van de tijdelijke verkeersmaatregelen, exclusief btw; het graafwerk zelf zit er niet in.',
      'Huur per kalenderdag van de week waarin het werk daar is; het voortschrijdende werkvak telt als één set die elke werkdag wordt verplaatst.',
      'Wegkruisingen in open ontgraving, pers- en ontvangstkuipen, afsluitingen en handmatig aangepaste knelpunten hebben een eigen afzetting voor de dagen dat het werk daar is, met één keer plaatsen en verwijderen. Bij bushaltes, scholen, kruispunten, rotondes en inritten staat het voortschrijdende werkvak.',
      'Eenmalige kosten: opstart van het project (werkvoorbereiding, laden, instructie), aan- en afvoer van de set van het werkvak (twee ritten) en per week met knelpuntafzettingen twee ritten extra, en het plaatsen en afstellen van een verkeerslichtinstallatie per plaatsing. Een minimale huurtermijn en een opslag voor schade of vermissing zijn niet gerekend.',
      'Omleidingsborden tellen alleen mee waar de omleidingsroute al is bepaald.',
      'Wegvakken en knelpunten die nog op handmatig beoordelen staan hebben geen maatregel en dus geen kosten: het bedrag is dan een ondergrens.',
    ],
  };
}

// ---------- Offerte voor het opstellen van het tracéplan ----------

export interface TraceOfferte {
  nummer: string;
  datum: string;
  geldigTot: string;
  projectnummer: string;
  projectnaam: string;
  afzender: Bedrijfsgegevens;
  klant: { bedrijf: string; contactpersoon: string; adres: string; postcodePlaats: string };
  regels: Factuurregel[];
  subtotaal: number;
  btwPercentage: number;
  btw: number;
  totaal: number;
  betaaltermijnDagen: number;
  inbegrepen: string[];
}

export function traceOfferte(plan: Traceplan, klant: Klant | null, inst: Instellingen, prijs: Prijsinstelling, datum = new Date().toISOString().slice(0, 10)): TraceOfferte {
  const km = cent((plan.trace.verwerking?.lengte ?? 0) / 1000);
  const regel = (omschrijving: string, aantal: number, p: number): Factuurregel => ({ omschrijving, aantal, prijs: cent(p), bedrag: cent(aantal * cent(p)) });
  const regels = [
    regel('Opstellen tracéplan tijdelijke verkeersmaatregelen (CROW 96b), per kilometer tracé', km, prijs.perKilometer),
    regel('Detailtekening en uitwerking per knelpunt (kruising, rotonde, boring, afsluiting e.d.)', plan.knelpunten.length, prijs.perKnelpunt),
  ].filter((r) => r.aantal > 0);
  const subtotaal = cent(regels.reduce((s, r) => s + r.bedrag, 0));
  const btw = cent((subtotaal * inst.btwPercentage) / 100);
  return {
    nummer: `OFF-${plan.trace.projectnummer}`, datum, geldigTot: plusDagen(datum, 30), projectnummer: plan.trace.projectnummer, projectnaam: plan.trace.naam,
    afzender: inst.bedrijf,
    klant: { bedrijf: klant?.bedrijf ?? '', contactpersoon: klant?.contactpersoon ?? '', adres: klant?.adres ?? '', postcodePlaats: klant?.postcodePlaats ?? '' },
    regels, subtotaal, btwPercentage: inst.btwPercentage, btw, totaal: cent(subtotaal + btw), betaaltermijnDagen: inst.betaaltermijnDagen,
    inbegrepen: [
      'Overzichtskaarten, principetekening per maatregeltype, detailtekening per knelpunt, fasering per week en toelichting voor de wegbeheerder (PDF en DXF).',
      'Deelpakket per wegbeheerder.',
      'Eén revisieronde na reactie van de wegbeheerder.',
      'Niet inbegrepen: indienen bij de wegbeheerder, leges, BLVC-plan en het plaatsen van de maatregelen.',
    ],
  };
}
