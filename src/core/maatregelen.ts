import { bijCrowWijziging, CROW96B } from './crow96b';
import type { ProfielWaarden } from './profiel/resolve';
import type { RuimteResultaat } from './ruimte';
import type { Intake, Omgeving } from './types';

/**
 * Maatregelcatalogus en beslisregels.
 * De app gebruikt eigen codes (A, F, V). De koppeling met het standaardmaatregelnummer in
 * CROW 96b vult de ingenieur in (CROW-inhoud wordt niet overgenomen, zie onderzoeksdocument).
 */

export type Modaliteit = 'auto' | 'fiets' | 'voet';

export interface Maatregel {
  id: string;
  modaliteit: Modaliteit;
  naam: string;
  beschrijving: string;
  hinder: number; // 0 = geen, hoger = meer hinder (voor sortering)
  omleiding: boolean;
  crowReferentie: string;
}

export const CATALOGUS: Maatregel[] = [
  { id: 'A0', modaliteit: 'auto', naam: 'Geen maatregel voor autoverkeer', beschrijving: 'Het werk ligt buiten de rijbaan en de veiligheidsruimte; autoverkeer houdt het volledige profiel.', hinder: 0, omleiding: false, crowReferentie: 'Werk naast de rijbaan (96b), nummer invullen' },
  { id: 'A1', modaliteit: 'auto', naam: 'Versmalling, tweerichtingsverkeer blijft', beschrijving: 'De rijbaan wordt versmald; verkeer in beide richtingen kan elkaar passeren langs het werkvak.', hinder: 1, omleiding: false, crowReferentie: 'Versmalling rijbaan (96b), nummer invullen' },
  { id: 'A2', modaliteit: 'auto', naam: 'Wisselstrook met voorrangsregeling', beschrijving: 'Eén rijstrook voor beide richtingen; de richting met het werkvak op de eigen rijstrook verleent voorrang (RVV F5), de andere richting heeft voorrang (F6). Vooraanduiding met J17, niet met F5.', hinder: 2, omleiding: false, crowReferentie: 'Wisselstrook met voorrangsregeling (96b), nummer invullen' },
  { id: 'A3', modaliteit: 'auto', naam: 'Wisselstrook met tijdelijke verkeerslichten', beschrijving: 'Eén rijstrook, verkeer wordt per richting afgewikkeld met tijdelijke verkeerslichten.', hinder: 3, omleiding: false, crowReferentie: 'Wisselstrook met verkeerslichten (96b), nummer invullen' },
  { id: 'A4', modaliteit: 'auto', naam: 'Wisselstrook met verkeersregelaars', beschrijving: 'Eén rijstrook, verkeer wordt per richting doorgelaten door verkeersregelaars (Regeling verkeersregelaars 2009).', hinder: 3.5, omleiding: false, crowReferentie: 'Wisselstrook met verkeersregelaars (96b), nummer invullen' },
  { id: 'A5', modaliteit: 'auto', naam: 'Eenrichtingsverkeer met omleiding', beschrijving: 'Eén richting rijdt langs het werk; de andere richting wordt omgeleid (RVV C2).', hinder: 4, omleiding: true, crowReferentie: 'Afsluiting één richting (96b), nummer invullen' },
  { id: 'A6', modaliteit: 'auto', naam: 'Volledige afsluiting met omleiding', beschrijving: 'De weg wordt voor autoverkeer afgesloten (RVV C1, bestemmingsverkeer waar mogelijk); omleiding via de aangegeven route.', hinder: 6, omleiding: true, crowReferentie: 'Volledige afsluiting met omleiding (96b), nummer invullen' },
  { id: 'F0', modaliteit: 'fiets', naam: 'Geen maatregel voor fietsers', beschrijving: 'Fietsers houden hun voorziening.', hinder: 0, omleiding: false, crowReferentie: '-' },
  { id: 'F1', modaliteit: 'fiets', naam: 'Fietspad versmald', beschrijving: 'Fietsers blijven op het fietspad met een smallere doorgang langs het werkvak.', hinder: 1, omleiding: false, crowReferentie: 'Maatregel fietspad (96b), nummer invullen' },
  { id: 'F2', modaliteit: 'fiets', naam: 'Fietsers op de rijbaan', beschrijving: 'Fietsers worden langs het werk via de rijbaan geleid en mengen met autoverkeer bij lage snelheid.', hinder: 2, omleiding: false, crowReferentie: 'Fietsers op rijbaan (96b), nummer invullen' },
  { id: 'F3', modaliteit: 'fiets', naam: 'Tijdelijk fietspad, afgeschermd', beschrijving: 'Een tijdelijk fietspad op parkeerstrook of rijbaan, afgeschermd van autoverkeer.', hinder: 2.5, omleiding: false, crowReferentie: 'Tijdelijk fietspad (96b), nummer invullen' },
  { id: 'F4', modaliteit: 'fiets', naam: 'Fietsomleiding', beschrijving: 'Fietsers worden via een sociaal veilige route omgeleid.', hinder: 4, omleiding: true, crowReferentie: 'Omleiding fietsers (96b), nummer invullen' },
  { id: 'V0', modaliteit: 'voet', naam: 'Geen maatregel voor voetgangers', beschrijving: 'Voetgangers houden hun voorziening.', hinder: 0, omleiding: false, crowReferentie: '-' },
  { id: 'V1', modaliteit: 'voet', naam: 'Trottoir versmald', beschrijving: 'Voetgangers lopen langs het werkvak over het resterende trottoir, afgeschermd met afzethekken.', hinder: 1, omleiding: false, crowReferentie: 'Maatregel voetpad (96b), nummer invullen' },
  { id: 'V2', modaliteit: 'voet', naam: 'Tijdelijk voetpad, afgeschermd', beschrijving: 'Een tijdelijk voetpad op parkeerstrook of rijbaan, afgeschermd met barriers of hekken, met hellingbanen bij hoogteverschil.', hinder: 2, omleiding: false, crowReferentie: 'Tijdelijk voetpad (96b), nummer invullen' },
  { id: 'V3', modaliteit: 'voet', naam: 'Voetgangers naar de overzijde', beschrijving: 'Voetgangers steken voor en na het werkvak over naar het trottoir aan de overzijde.', hinder: 3, omleiding: true, crowReferentie: 'Voetgangers oversteken (96b), nummer invullen' },
];

export const maatregel = (id?: string) => CATALOGUS.find((m) => m.id === id);

export interface Kandidaat {
  maatregel: Maatregel;
  haalbaar: boolean;
  aanbevolen: boolean;
  voordelen: string[];
  nadelen: string[];
  redenen: string[]; // waarom (niet) haalbaar
}

export interface Extra {
  code: string;
  omschrijving: string;
}

export interface Maatregelpakket {
  auto: Kandidaat[];
  fiets: Kandidaat[];
  voet: Kandidaat[];
  keuze: { auto: string; fiets: string; voet: string };
  extra: Extra[];
  aandachtspunten: string[];
}

/** Drempels voor wisselstroken, uit de CROW 96b-regelset. */
export const WISSELSTROOK = Object.fromEntries(
  Object.entries(CROW96B.wisselstrook).map(([k, v]) => [k, v.waarde]),
) as { [K in keyof typeof CROW96B.wisselstrook]: number };
bijCrowWijziging(() => { for (const [k, v] of Object.entries(CROW96B.wisselstrook)) (WISSELSTROOK as Record<string, number>)[k] = v.waarde; });

/** Intensiteit in personenauto-equivalenten: vrachtverkeer telt zwaarder (factor uit de regelset). */
export const paePerUur = (mvtPerUur: number, vrachtAandeel: number) => Math.round(mvtPerUur * (1 + Math.max(0, Math.min(1, vrachtAandeel)) * (WISSELSTROOK.paeFactorVracht - 1)));
/** Capaciteit van een wisselstrook met verkeerslichten (pae/u, beide richtingen samen) naar lengte van het werkvak. */
export const verkeerslichtenMaxPae = (werkvakLengte: number) => (werkvakLengte <= 30 ? WISSELSTROOK.verkeerslichtenMaxIntensiteitTot30m : WISSELSTROOK.verkeerslichtenMaxIntensiteitTot80m);

function kand(id: string, haalbaar: boolean, redenen: string[], voordelen: string[] = [], nadelen: string[] = []): Kandidaat {
  return { maatregel: maatregel(id)!, haalbaar, aanbevolen: false, voordelen, nadelen, redenen };
}

export interface GeneratorInvoer {
  omgeving: Omgeving;
  intake: Intake;
  ruimte: RuimteResultaat;
  profiel: ProfielWaarden;
  werkvakLengte: number;
}

export function genereerMaatregelen({ omgeving: o, intake, ruimte: r, profiel: p, werkvakLengte }: GeneratorInvoer): Maatregelpakket {
  const snelheid = o.maxSnelheid.waarde;
  const intensiteit = o.intensiteitMvtPerUur.waarde;
  const pae = paePerUur(intensiteit, o.vrachtAandeel.waarde);
  const maxPaeLichten = verkeerslichtenMaxPae(werkvakLengte);
  const bus = o.busroute.waarde || o.vrachtAandeel.waarde > 0.1;
  const minTwee = bus ? p.rijbaanMinTweerichtingBus : p.rijbaanMinTweerichting;
  const minEen = Math.max(p.rijbaanMinEenStrook, 0);
  const hulpdienst = p.hulpdienstVrijeBreedte;
  const afsluitingMag = intake.flexibiliteit.volledigeAfsluitingToegestaan;
  const regelaars = intake.verkeersregelaars.beschikbaar;
  const aandacht: string[] = [];

  // ---------- Autoverkeer ----------
  const auto: Kandidaat[] = [];
  const geenInname = !r.werkInRijbaan;
  auto.push(kand('A0', geenInname, [geenInname ? 'Werkvak en veiligheidsruimte liggen buiten de rijbaan.' : `Inname rijbaan ${r.rijbaan.inname} m.`]));
  const restOk2 = r.restRijbaan >= minTwee;
  auto.push(kand('A1', !geenInname && restOk2 && !r.kruispunt,
    [`Resterend ${r.restRijbaan} m, nodig voor tweerichting ${minTwee} m${bus ? ' (bus/vracht)' : ''}.`],
    ['Geen wachttijden', 'Geen omleiding'], ['Lagere snelheid gewenst langs werkvak']));
  const restOk1 = r.restRijbaan >= minEen;
  const hulpOk = r.restRijbaan >= hulpdienst;
  const vrRedenen = [`Resterend ${r.restRijbaan} m, nodig voor één strook ${minEen} m; hulpdiensten ${hulpdienst} m.`];
  const voorrangOk = restOk1 && werkvakLengte <= WISSELSTROOK.voorrangMaxLengte && pae <= WISSELSTROOK.voorrangMaxIntensiteit && snelheid <= WISSELSTROOK.voorrangMaxSnelheid;
  auto.push(kand('A2', !geenInname && !restOk2 && voorrangOk && !r.kruispunt,
    [...vrRedenen, `Werkvak ${Math.round(werkvakLengte)} m (max ${WISSELSTROOK.voorrangMaxLengte}), ${pae} pae/u (max ${WISSELSTROOK.voorrangMaxIntensiteit}), ${snelheid} km/u (max ${WISSELSTROOK.voorrangMaxSnelheid}).`],
    ['Goedkoop, geen regelaars of lichten'], ['Alleen bij goed overzicht en weinig verkeer; er mag geen wachtrij ontstaan']));
  const lichtenOk = restOk1 && werkvakLengte <= WISSELSTROOK.verkeerslichtenMaxLengte && pae <= maxPaeLichten;
  auto.push(kand('A3', !geenInname && !restOk2 && lichtenOk && !r.kruispunt,
    [...vrRedenen, `Werkvak ${Math.round(werkvakLengte)} m (max ${WISSELSTROOK.verkeerslichtenMaxLengte}), ${pae} pae/u (max ${maxPaeLichten} bij deze lengte).`],
    ['Werkt ook bij meer verkeer en langer werkvak', 'Dag en nacht inzetbaar'], ['Wachttijden en wachtrijen in de spits', 'Huur van verkeerslichtinstallatie']));
  auto.push(kand('A4', !geenInname && !restOk2 && restOk1 && !r.kruispunt,
    [...vrRedenen, regelaars ? `Klant heeft ${intake.verkeersregelaars.aantal} verkeersregelaars.` : 'Klant heeft geen eigen verkeersregelaars; inhuur nodig.'],
    ['Flexibel, geschikt voor kort werk of piekmomenten'], ['Personeelskosten', 'Niet geschikt voor langdurig werk', 'Provincies en gemeenten als Zuid-Holland, Noord-Holland en Nijmegen eisen bij een halve rijbaanafzetting verkeerslichten; regelaars alleen gemotiveerd']));
  const eenrichtingOk = restOk1;
  auto.push(kand('A5', !geenInname && !restOk2 && eenrichtingOk,
    [...vrRedenen, 'Vraagt een omleidingsroute voor de andere richting.'],
    ['Geen wachttijden voor de open richting'], ['Omleiding nodig', 'Bus- en hulpdienstroutes in één richting']));
  auto.push(kand('A6', !geenInname && afsluitingMag,
    [afsluitingMag ? 'Volledige afsluiting toegestaan volgens intake.' : 'Volledige afsluiting niet toegestaan volgens intake.'],
    ['Meeste werkruimte, kortste uitvoeringsduur'], ['Omleiding en afstemming met hulpdiensten, OV en bewoners nodig']));

  // aanbevolen = haalbare met minste hinder, met voorkeuren
  const autoHaalbaar = auto.filter((k) => k.haalbaar);
  let autoKeuze = autoHaalbaar.sort((a, b) => a.maatregel.hinder - b.maatregel.hinder)[0];
  // Bij langdurig werk verkeerslichten boven regelaars; bij één dag regelaars acceptabel
  if (autoKeuze?.maatregel.id === 'A4' && intake.duurWerkdagen > 1) {
    autoKeuze = autoHaalbaar.find((k) => k.maatregel.id === 'A5') ?? autoHaalbaar.find((k) => k.maatregel.id === 'A6') ?? autoKeuze;
  }
  if (!autoKeuze) {
    autoKeuze = auto.find((k) => k.maatregel.id === 'A6')!;
    aandacht.push('Geen haalbare maatregel voor autoverkeer binnen de intake; volledige afsluiting voorgesteld. Overleg met de klant of afsluiting toegestaan is.');
  }
  autoKeuze.aanbevolen = true;
  if (['A2', 'A3', 'A4'].includes(autoKeuze.maatregel.id) && !hulpOk) {
    aandacht.push(`Resterende rijbaan ${r.restRijbaan} m is smaller dan de vrije doorgang voor hulpdiensten (${hulpdienst} m). Afstemmen met de veiligheidsregio of werkvak versmallen.`);
  }
  if (r.kruispunt) aandacht.push('Werk op een kruispunt: fasering per tak handmatig uitwerken.');

  // ---------- Fietsers ----------
  const fiets: Kandidaat[] = [];
  const fv = r.fiets.voorziening;
  const fietsGeraakt = r.fiets.inname > 0 || (fv === 'geen' && autoKeuze.maatregel.id === 'A6');
  const minF = p.fietserMinBreedteEenrichting;
  fiets.push(kand('F0', !fietsGeraakt, [fietsGeraakt ? 'Fietsvoorziening wordt geraakt.' : fv === 'geen' ? 'Geen aparte fietsvoorziening; fietsers rijden mee met de autoverkeersmaatregel.' : 'Fietsvoorziening blijft vrij.']));
  fiets.push(kand('F1', fietsGeraakt && fv !== 'geen' && r.fiets.rest >= minF, [`Rest fietsvoorziening ${r.fiets.rest} m, nodig ${minF} m.`]));
  const mengenOk = snelheid <= WISSELSTROOK.fietsMengenMaxSnelheid && intensiteit <= WISSELSTROOK.fietsMengenMaxIntensiteit && autoKeuze.maatregel.id !== 'A6';
  fiets.push(kand('F2', fietsGeraakt && mengenOk, [`${snelheid} km/u (max ${WISSELSTROOK.fietsMengenMaxSnelheid}), ${intensiteit} mvt/u (max ${WISSELSTROOK.fietsMengenMaxIntensiteit}).`], ['Eenvoudig'], ['Fietsers mengen met autoverkeer; snelheidsverlaging naar 30 km/u aanbevolen']));
  const ruimteVoorTijdelijk = r.parkeer.rest + Math.max(0, r.restRijbaan - minTwee) >= minF;
  fiets.push(kand('F3', fietsGeraakt && ruimteVoorTijdelijk, [`Beschikbaar op parkeerstrook/rijbaan: ${Math.round((r.parkeer.rest + Math.max(0, r.restRijbaan - minTwee)) * 100) / 100} m, nodig ${minF} m.`], ['Fietsers gescheiden van autoverkeer'], ['Afschermmateriaal nodig']));
  fiets.push(kand('F4', fietsGeraakt, ['Altijd mogelijk; omweg en sociale veiligheid beoordelen.'], [], ['Omweg', 'Hoofdfietsroute vraagt extra aandacht']));
  const fietsKeuze = fiets.filter((k) => k.haalbaar).sort((a, b) => a.maatregel.hinder - b.maatregel.hinder)[0] ?? fiets[0];
  fietsKeuze.aanbevolen = true;
  if (o.hoofdfietsroute.waarde && fietsKeuze.maatregel.id !== 'F0') aandacht.push('Hoofdfietsroute: fietsers zoveel mogelijk langs het werk leiden, geen stalen rijplaten in de fietsroute.');

  // ---------- Voetgangers ----------
  const voet: Kandidaat[] = [];
  const voetGeraakt = r.voet.inname > 0;
  const minV = p.voetgangerMinBreedte;
  voet.push(kand('V0', !voetGeraakt, [voetGeraakt ? `Inname trottoir ${r.voet.inname} m.` : 'Trottoir blijft vrij.']));
  voet.push(kand('V1', voetGeraakt && r.voet.rest >= minV, [`Rest trottoir ${r.voet.rest} m, nodig ${minV} m.`]));
  const ruimteVoetTijdelijk = r.parkeer.rest + Math.max(0, r.restRijbaan - (autoKeuze.maatregel.id === 'A1' ? minTwee : minEen)) + (autoKeuze.maatregel.id === 'A6' ? r.restRijbaan : 0);
  voet.push(kand('V2', voetGeraakt && r.voet.rest < minV && ruimteVoetTijdelijk >= minV + 0.3, [`Beschikbaar naast werkvak: ${Math.round(ruimteVoetTijdelijk * 100) / 100} m, nodig ${minV} m plus afscherming.`], ['Voetgangers blijven aan dezelfde kant', 'Toegankelijk met hellingbanen'], ['Afschermmateriaal nodig']));
  const zorg = o.gevoeligeObjecten.some((x) => /zorg|ziekenhuis|verpleeg|gezondheid/i.test(x.soort) && x.afstand < 100);
  voet.push(kand('V3', voetGeraakt && r.voet.rest < minV, [zorg ? 'Zorginstelling in de buurt: oversteken is minder geschikt.' : 'Vraagt een veilige oversteek voor en na het werkvak en een trottoir aan de overzijde.'], ['Weinig materiaal'], ['Omweg en oversteek', 'Niet geschikt bij veel minder mobiele voetgangers']));
  const voetKeuze = voet.filter((k) => k.haalbaar).sort((a, b) => a.maatregel.hinder - b.maatregel.hinder)[0] ?? voet[0];
  voetKeuze.aanbevolen = true;

  // ---------- Extra maatregelen ----------
  const extra: Extra[] = [];
  if (r.werkInRijbaan && snelheid >= 50 && autoKeuze.maatregel.id !== 'A6') extra.push({ code: 'A1-30', omschrijving: `Tijdelijke snelheidsverlaging naar ${snelheid > 60 ? 50 : 30} km/u langs het werkvak (RVV A1).` });
  if (r.parkeer.inname > 0) extra.push({ code: 'E1', omschrijving: 'Tijdelijk parkeerverbod langs het werkvak (RVV E1) met onderbord datum of periode, minimaal 72 uur vooraf plaatsen en de plaatsing met foto vastleggen. Er is geen landelijke termijn; gemeenten hanteren 48 uur tot 10 werkdagen, controleer de lokale regel.' });
  if (o.bushaltes.some((h) => h.afstand <= 50)) extra.push({ code: 'OV', omschrijving: 'Bushalte binnen 50 m van het werkvak: tijdelijke halte of opheffing afstemmen met de vervoerder.' });
  if (o.scholen.some((s) => s.afstand <= 200) && r.werkInRijbaan) extra.push({ code: 'VKR', omschrijving: 'School binnen 200 m: werk buiten schooltijden plannen of verkeersregelaars inzetten bij begin en eind van de schooldag.' });
  if (intake.bereikbaarheid.geblokkeerdeInritten > 0) extra.push({ code: 'BER', omschrijving: `${intake.bereikbaarheid.geblokkeerdeInritten} in-/uitritten geblokkeerd: rijplaten of loopplanken en afstemming met bewoners/bedrijven.` });
  if (intake.werktijden !== 'dag') extra.push({ code: 'VL', omschrijving: 'Werk in het donker: verlichting op bakens en werkvak, flitslichten bij invoeging.' });
  if (o.aanrijrouteHulpdiensten.waarde) aandacht.push('Aanrijroute hulpdiensten: plan vooraf melden bij de veiligheidsregio.');

  return {
    auto, fiets, voet,
    keuze: { auto: autoKeuze.maatregel.id, fiets: fietsKeuze.maatregel.id, voet: voetKeuze.maatregel.id },
    extra, aandachtspunten: aandacht,
  };
}
