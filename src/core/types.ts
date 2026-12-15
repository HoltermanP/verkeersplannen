// Kern-datamodel van de verkeersplannen-app.
// Coördinaten worden opgeslagen in WGS84 (lon, lat) zoals de kaart ze levert;
// rekenwerk in meters gebeurt in RD (EPSG:28992), zie geo.ts.

export type LngLat = [number, number];

/** Herkomst en betrouwbaarheid van een waarde. */
export type WaardeStatus =
  | 'geverifieerd' // uit geldende lokale regeling of bevestigd door wegbeheerder
  | 'uitgelezen' // uit een bron gehaald (handmatig of AI), nog niet nagekeken
  | 'afgeleid' // overgenomen uit regio of landelijke basis
  | 'verouderd'; // bron gewijzigd of ouder dan de geldigheidstermijn

export type BronStatus =
  | 'open data' // automatisch opgehaald uit een open bron
  | 'geschat' // afgeleid door de app (bijv. intensiteit uit wegtype)
  | 'handmatig' // ingevoerd of bevestigd door de ingenieur
  | 'klant'; // aangeleverd door de klant

export interface Bronwaarde<T> {
  waarde: T;
  bron: BronStatus;
  toelichting?: string; // bijv. "PDOK NWB wegvak 147291186"
}

export type Werkpositie =
  | 'berm'
  | 'trottoir'
  | 'fietspad'
  | 'parkeerstrook'
  | 'rijbaan'
  | 'kruispunt';

export type WerktijdType = 'dag' | 'nacht' | 'dag+nacht' | 'weekend';

export interface Klant {
  id: string;
  bedrijf: string;
  contactpersoon: string;
  telefoon: string;
  calamiteitennummer: string; // 24/7
  email: string;
  brl9101: boolean;
  notities?: string;
  /** Factuuradres: straat en huisnummer. */
  adres?: string;
  postcodePlaats?: string;
  /** Afwijkend e-mailadres voor facturen. */
  factuurEmail?: string;
}

export interface Intake {
  werktypeId: string;
  omschrijving: string;
  werkmethode: string;
  adres: string;
  positie: Werkpositie;
  /** Breedte van het werkvak in meter, exclusief veiligheidsruimte. */
  werkvakBreedte: number;
  /** Lengte van het werkvak in meter (wordt ook uit de getekende lijn berekend). */
  werkvakLengte: number;
  /** Zijde van de weg waar het werk ligt, gezien in tekenrichting van de lijn. */
  zijde: 'links' | 'rechts' | 'midden';
  startdatum: string; // ISO yyyy-mm-dd
  duurWerkdagen: number;
  werktijden: WerktijdType;
  metersPerDag?: number;
  flexibiliteit: {
    nachtwerk: boolean;
    weekendwerk: boolean;
    inDelen: boolean;
    volledigeAfsluitingToegestaan: boolean;
    opschuiven: boolean;
  };
  bereikbaarheid: {
    geblokkeerdeInritten: number;
    maxDuurBlokkadeUren: number;
    adresVanTweeKantenBereikbaar: boolean;
  };
  materieel: string;
  eigenAfzetmateriaal: string;
  verkeersregelaars: { beschikbaar: boolean; aantal: number };
  opdrachtgeversvoorwaarden: string;
  klicMeldnummer: string;
  instemmingsbesluitNummer: string;
  opmerkingen: string;
}

export interface Wegprofiel {
  rijbaanBreedte: Bronwaarde<number>;
  rijstroken: Bronwaarde<number>;
  fietsvoorziening: Bronwaarde<'geen' | 'fietsstrook' | 'vrijliggend fietspad'>;
  fietspadBreedte: Bronwaarde<number>;
  trottoirBreedte: Bronwaarde<number>;
  parkeerstrookBreedte: Bronwaarde<number>;
  bermBreedte: Bronwaarde<number>;
}

export type Wegbeheerdersoort = 'G' | 'P' | 'R' | 'W' | 'T' | 'onbekend';
export type Wegcategorie = 'erftoegangsweg' | 'gebiedsontsluitingsweg' | 'stroomweg';

export interface PuntObject {
  naam: string;
  soort: string;
  afstand: number; // meter tot het werkvak
  positie?: LngLat;
  bron: string;
}

export interface GemeenteRef { code: string; naam: string; provincie?: string }
/** Gemeente met de lengte werkvak (m) die erin ligt. */
export interface GemeenteAandeel extends GemeenteRef { lengte: number }

export interface Omgeving {
  gescandOp?: string;
  /** Kenmerk van de lijn waarlangs de scan het wegprofiel heeft gemeten (zie aanloopSleutel). */
  gescandVoor?: string;
  gemeente: Bronwaarde<{ code: string; naam: string }>;
  /** Alle gemeenten waarin een werkvak ligt, volgens de gemeentegrenzen; de eerste is de gemeente van het project. */
  gemeenten?: GemeenteAandeel[];
  provincie: Bronwaarde<string>;
  straatnaam: Bronwaarde<string>;
  woonplaats: Bronwaarde<string>;
  wegbeheerder: Bronwaarde<{ soort: Wegbeheerdersoort; naam: string }>;
  binnenBebouwdeKom: Bronwaarde<boolean>;
  wegcategorie: Bronwaarde<Wegcategorie>;
  maxSnelheid: Bronwaarde<number>;
  intensiteitMvtPerUur: Bronwaarde<number>; // maatgevend spitsuur, beide richtingen
  vrachtAandeel: Bronwaarde<number>; // 0..1
  fietsintensiteit: Bronwaarde<'laag' | 'gemiddeld' | 'hoog'>;
  profiel: Wegprofiel;
  busroute: Bronwaarde<boolean>;
  hoofdfietsroute: Bronwaarde<boolean>;
  aanrijrouteHulpdiensten: Bronwaarde<boolean>;
  winkelgebied: Bronwaarde<boolean>;
  bushaltes: PuntObject[];
  scholen: PuntObject[];
  gevoeligeObjecten: PuntObject[];
  adressenInWerkvak: number;
  andereWerken: string[];
  /** Werkzaamheden en evenementen van anderen in de buurt, uit de open planningsfeed van NDW (Melvin). */
  werkenNdw?: AnderWerk[];
  /** Tijdstip waarop de NDW-feed voor deze locatie is geraadpleegd. */
  werkenNdwOp?: string;
  evenementen: Evenement[];
  waarschuwingen: string[];
}

/** Werk of evenement van een andere partij, zoals gemeld bij NDW. */
export interface AnderWerk {
  id: string;
  soort: 'werk' | 'evenement';
  omschrijving: string;
  /** Meldende partij, meestal de wegbeheerder. */
  bron: string;
  van: string; // ISO date
  tot: string;
  /** Meter tot het werkvak of de omleidingsroute. */
  afstand: number;
  afsluiting: boolean;
  positie: LngLat;
  /** Niet het werk zelf maar de omleidingsroute ervan loopt hier langs. */
  viaOmleiding?: boolean;
}

/** Afwijkende wegsituatie van één fase (ligt in een andere straat dan de rest van het project). */
export interface FaseOmgeving {
  /** Kenmerk van het werkvak waarlangs is gemeten (zie aanloopSleutel). */
  gescandVoor: string;
  straatnaam: Bronwaarde<string>;
  maxSnelheid: Bronwaarde<number>;
  profiel: Wegprofiel;
}

export interface RouteBevinding {
  soort: 'ander werk' | 'evenement' | 'openbaar vervoer' | 'hulpdienst' | 'zorg' | 'school' | 'beperking';
  tekst: string;
  ernst: 'waarschuwing' | 'info';
  positie?: LngLat;
}

/** Toets van de omleidingsroute op bereikbaarheid en op werk van anderen. */
export interface RouteToets {
  /** Kenmerk van de route waarop is getoetst. */
  sleutel: string;
  getoetstOp: string;
  bevindingen: RouteBevinding[];
  /** Onderdelen die niet konden worden nagegaan (bron niet bereikbaar). */
  nietGetoetst: string[];
}

export interface Evenement {
  naam: string;
  van: string; // ISO date
  tot: string;
  bron: string;
}

export type SymboolType =
  | 'bord'
  | 'baken'
  | 'schrikhek'
  | 'afzethek'
  | 'barrier'
  | 'verkeerslicht'
  | 'verkeersregelaar'
  | 'pijlwagen'
  | 'flitslicht'
  | 'rijplaat'
  | 'loopplank'
  | 'keet'
  | 'tekst';

export interface Symbool {
  id: string;
  type: SymboolType;
  code?: string; // RVV-code of WIU-code bij borden
  label?: string;
  positie: LngLat;
  rotatie?: number; // graden, 0 = noord
  aantal?: number;
  /** Tekst op een tekstbord of onderbord; regels gescheiden door een regeleinde. */
  tekst?: string;
  /** Routenummer of -letter op omleidingsborden. */
  nummer?: string;
  /** Pijl op een routebord. */
  pijl?: 'rechtdoor' | 'links' | 'rechts';
  automatisch: boolean; // door app geplaatst (true) of handmatig (false)
  /** Staat op een zijweg of tak van een kruising, niet langs de weg van het werkvak (naam van die weg, of leeg). */
  zijweg?: string;
}

export interface Fase {
  id: string;
  naam: string;
  /** Getekende hartlijn van het werkvak. */
  werkvak: LngLat[];
  /** Wegverloop vóór en na het werkvak (uit het NWB); zonder dit tekent de plaatsing rechtdoor in het verlengde van het werkvak. */
  aanloop?: import('./aanloop').Aanloop;
  positie: Werkpositie;
  zijde: 'links' | 'rechts' | 'midden';
  werkvakBreedte: number;
  van?: string;
  tot?: string;
  /** Keuze van de ingenieur; leeg = advies van de maatregelgenerator volgen. */
  keuze: { auto?: string; fiets?: string; voet?: string };
  /** Symbolen niet automatisch opnieuw plaatsen na wijzigingen (handmatig bewerkt). */
  symbolenVergrendeld: boolean;
  symbolen: Symbool[];
  /** Hoofdroute van de omleiding: automatisch bepaald (zie omleidingAdvies) of met de hand getekend. */
  omleiding: LngLat[];
  /** Uitkomst van de automatische routeberekening; ontbreekt bij een handgetekende omleiding. */
  omleidingAdvies?: OmleidingAdvies;
  /** Bij afsluiting van één richting: welke richting wordt omgeleid (heen = tekenrichting van het werkvak). */
  omleidingRichting?: 'heen' | 'terug';
  /** Routenummer of -letter op de omleidingsborden; leeg = voorstel van de app. */
  omleidingNummer?: string;
  /** Eigen wegprofiel, straat en snelheid als de fase in een andere straat ligt; leeg = gegevens van het project. */
  eigen?: FaseOmgeving;
  /** Gemeente waarin het werkvak van deze fase ligt, als dat een andere is dan die van het project. */
  gemeente?: GemeenteRef;
  /** Kenmerk van het werkvak waarlangs de laatste scan deze fase heeft gemeten. */
  gemetenVoor?: string;
  /** Uitkomst van de toets van de omleidingsroute. */
  routeToets?: RouteToets;
}

export interface Omleidingsroute {
  /** 'overig' = alle verkeer behalve vracht, als vracht een eigen route heeft. */
  doelgroep: 'alle' | 'overig' | 'vracht';
  /** heen = in de tekenrichting van het werkvak. */
  richting: 'beide' | 'heen' | 'terug';
  richtingTekst: string;
  lijn: LngLat[];
  lengte: number; // meter
  /** Extra afstand ten opzichte van de afgesloten route (meter). */
  omrijden: number;
  stappen: { straat: string; wegtype: string; lengte: number }[];
  beslispunten: number;
  aandacht: string[];
}

export interface OmleidingAdvies {
  /** Kenmerk van de invoer (werkvak, maatregel, intensiteit) waarop de route is berekend. */
  sleutel: string;
  berekendOp: string;
  bron: string;
  routes: Omleidingsroute[];
  vrachtApart: boolean;
  vrachtReden: string;
  uitgangspunten: string[];
  waarschuwingen: string[];
}

export interface ProjectVersie {
  nummer: number;
  datum: string;
  omschrijving: string;
  /** Wat er ten opzichte van de vorige versie is gewijzigd; vastgelegd zodra de volgende versie begint. */
  wijzigingen?: string[];
}

/** Levering aan de klant en, als dat wordt bijgehouden, het vervolg bij de wegbeheerder. */
export interface Levering {
  geleverdOp?: string; // ISO date
  /** De klant dient in principe zelf in. */
  indiener?: 'klant' | 'wij';
  ingediendOp?: string;
  besluitOp?: string;
}

export type ProjectStatus = 'intake' | 'in uitwerking' | 'ter controle' | 'geleverd' | 'ingediend' | 'goedgekeurd' | 'afgekeurd' | 'uitgevoerd';

export interface Project {
  id: string;
  klantId: string | null;
  naam: string;
  projectnummer: string;
  status: ProjectStatus;
  aangemaakt: string;
  gewijzigd: string;
  opsteller: string;
  intake: Intake;
  omgeving: Omgeving | null;
  fasen: Fase[];
  versies: ProjectVersie[];
  reactieWegbeheerder?: string;
  levering?: Levering;
  /** Sjabloon: dient als uitgangspunt voor nieuwe projecten en staat niet in het overzicht. */
  sjabloon?: boolean;
  uren?: number;
  /** Keuzes voor de factuur (klasse, toeslagen); leeg = voorstel volgen. */
  facturatie?: import('./tarieven').Facturatie;
}
