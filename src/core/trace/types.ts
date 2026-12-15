// Datamodel van het tracéplan: graafwerk over meerdere kilometers langs de weg.
// Coördinaten in WGS84 (lon, lat) zoals de rest van de app; rekenwerk in RD (EPSG:28992).

import type { CrowStatus } from '../crow96b';
import type { LngLat, OmleidingAdvies, Symbool, Wegbeheerdersoort, Wegcategorie } from '../types';

export type KruisingMethode = 'open' | 'boring';

export interface Gebruiker {
  id: string;
  naam: string;
}

export interface TraceInvoer {
  /** Breedte van de sleuf in meter. */
  sleufBreedte: number;
  /**
   * Werkruimte naast de sleuf in meter (uitkomende grond, loopruimte, materieel), gelijk verdeeld aan weerszijden van de sleuf.
   * Sleuf en werkruimte samen zijn het werkvak waar de afzetting omheen komt. Ontbreekt de waarde (ouder plan), dan geldt WERKRUIMTE_STANDAARD.
   */
  werkruimte?: number;
  /** Zijde van de weg waar de sleuf ligt, gezien in de tekenrichting van het tracé. Controlewaarde naast de meting uit de BGT. */
  zijde: 'links' | 'rechts';
  /** Verwachte dagproductie in meter sleuf per werkdag. */
  dagproductie: number;
  startdatum: string; // ISO yyyy-mm-dd
  /** Maximale lengte van het voortschrijdende werkvak in meter. */
  maxWerkvakLengte: number;
  /** Methode voor wegkruisingen waarvoor niets apart is gekozen. */
  standaardMethode: KruisingMethode;
  /** Mag een weg volledig dicht (met omleiding) als er geen andere maatregel past? */
  afsluitingToegestaan: boolean;
  /** Afstand (m) waarbinnen een school of zorginstelling een knelpunt is. */
  afstandSchoolZorg: number;
  /** Afstand (m) waarbinnen een bushalte een knelpunt is. */
  afstandBushalte: number;
  /** Extra werkdagen per wegkruising in open ontgraving en per boring (voor de fasering). */
  dagenPerKruising: number;
  dagenPerBoring: number;
  /** Maten (m) van de pers- en ontvangstkuip bij een boring of persing, inclusief werkruimte. Ontbreken ze (ouder plan), dan gelden KUIP_STANDAARD. */
  perskuipLengte?: number;
  ontvangstkuipLengte?: number;
  kuipBreedte?: number;
}

/** Standaardmaten van de kuipen: aanname van de app, per project aan te passen. */
export const KUIP_STANDAARD = { perskuipLengte: 4, ontvangstkuipLengte: 2.5, kuipBreedte: 2 };
export const kuipMaten = (i: TraceInvoer) => ({
  perskuipLengte: i.perskuipLengte ?? KUIP_STANDAARD.perskuipLengte,
  ontvangstkuipLengte: i.ontvangstkuipLengte ?? KUIP_STANDAARD.ontvangstkuipLengte,
  kuipBreedte: i.kuipBreedte ?? KUIP_STANDAARD.kuipBreedte,
});

/** Standaard werkruimte naast de sleuf: aanname van de app (ca. 0,8 m uitkomende grond en 0,6 m loopruimte), per project aan te passen. */
export const WERKRUIMTE_STANDAARD = 1.4;
/** Breedte van het werkvak langs het tracé: sleuf plus werkruimte. */
export const werkvakBreedte = (i: Pick<TraceInvoer, 'sleufBreedte' | 'werkruimte'>) => Math.round((i.sleufBreedte + Math.max(0, i.werkruimte ?? WERKRUIMTE_STANDAARD)) * 100) / 100;

export const standaardInvoer = (vandaag = new Date().toISOString().slice(0, 10)): TraceInvoer => ({
  sleufBreedte: 0.6, werkruimte: WERKRUIMTE_STANDAARD, zijde: 'rechts', dagproductie: 100, startdatum: vandaag, maxWerkvakLengte: 100, standaardMethode: 'open',
  afsluitingToegestaan: false, afstandSchoolZorg: 200, afstandBushalte: 50, dagenPerKruising: 1, dagenPerBoring: 2, ...KUIP_STANDAARD,
});

export interface Trace {
  id: string;
  naam: string;
  projectnummer: string;
  klantId: string | null;
  /** Wat het werk is, voor de toelichting bij de aanvraag. */
  omschrijving?: string;
  aangemaakt: string;
  gewijzigd: string;
  opsteller: { id: string; naam: string };
  /** Hartlijn van de sleuf. */
  lijn: LngLat[];
  bron?: { bestand: string; formaat: string; meldingen: string[] };
  invoer: TraceInvoer;
  /** Gekozen methode per wegkruising (sleutel = kruising-sleutel, zie Knelpunt.sleutel). */
  methodes: Record<string, KruisingMethode>;
  /** Versie van de beslistabel waarmee de laatste verwerking is gedaan. */
  beslistabelVersie?: number;
  verwerking?: Verwerking;
}

export interface Bronmelding {
  bron: string; // bijv. "NWB (PDOK)"
  ernst: 'fout' | 'waarschuwing' | 'info';
  tekst: string;
}

/** Werk of evenement van een andere partij langs het tracé (planningsfeed van NDW), met het stuk tracé waar het aan raakt. */
export interface WerkLangsTrace {
  id: string;
  soort: 'werk' | 'evenement';
  omschrijving: string;
  bron: string;
  van: string; // ISO-datum
  tot: string;
  afsluiting: boolean;
  /** Kleinste afstand tot het tracé (m). */
  afstand: number;
  stationVan: number;
  stationTot: number;
}

export interface Verwerking {
  op: string;
  lengte: number; // m
  meldingen: Bronmelding[];
  /** Werk en evenementen van anderen binnen 100 m van het tracé die tijdens of na de start van het werk lopen. Ontbreekt als NDW niet is geraadpleegd. */
  anderWerk?: WerkLangsTrace[];
  /** Stand van de NDW-feed waaruit anderWerk komt. */
  anderWerkStand?: string;
}

/** Een kenmerk van een wegvak met de bron waar het vandaan komt. Ontbreekt de bron, dan is waarde null. */
export interface Kenmerk<T> {
  waarde: T | null;
  bron: string;
  /** 'open data' = uit een bron gelezen, 'kental' = aanname van de app, 'ontbreekt' = bron gaf niets of viel uit. */
  soort: 'open data' | 'kental' | 'ontbreekt' | 'handmatig';
}

export type Sleufpositie = 'rijbaan' | 'fietspad' | 'voetpad' | 'parkeervlak' | 'berm' | 'overig' | 'onbekend';

export interface WegvakKenmerken {
  wegbeheerder: Kenmerk<{ soort: Wegbeheerdersoort; naam: string }>;
  gemeente: Kenmerk<string>;
  straat: Kenmerk<string>;
  wegtype: Kenmerk<Wegcategorie>;
  maxSnelheid: Kenmerk<number>;
  binnenKom: Kenmerk<boolean>;
  rijbaanBreedte: Kenmerk<number>;
  fietspad: Kenmerk<boolean>;
  voetpad: Kenmerk<boolean>;
  /** Strook waarin de hartlijn van de sleuf ligt. */
  sleufpositie: Kenmerk<Sleufpositie>;
  /** Kleinste afstand van de sleufrand tot de kant van de rijbaan (m); 0 als de sleuf in de rijbaan ligt. */
  afstandTotRijbaan: Kenmerk<number>;
  /** Hoe diep de sleuf (verste rand) in de rijbaan ligt, gemeten vanaf de rijbaankant (m); 0 als hij erbuiten ligt. */
  diepteInRijbaan: Kenmerk<number>;
  /** Aan welke kant van de sleuf de rijbaan ligt (tekenrichting). */
  rijbaanZijde: Kenmerk<'links' | 'rechts'>;
  /** Breedte van de strook waarin de sleuf ligt (fietspad, voetpad, ...) en het grootste aaneengesloten deel dat ernaast overblijft (m). */
  strookBreedte: Kenmerk<number>;
  strookRest: Kenmerk<number>;
  /** Rijdt er een buslijn over de weg? */
  busroute: Kenmerk<boolean>;
  intensiteit: Kenmerk<number>; // mvt/u
  vrachtAandeel: Kenmerk<number>;
  // De kenmerken hieronder ontbreken bij wegvakken die vóór brondataversie 2 zijn verwerkt.
  /** Eenrichtingsverkeer voor autoverkeer (rijrichting uit het NWB). */
  eenrichting?: Kenmerk<boolean>;
  /** Aantal rijstroken (Wegkenmerkendatabase; niet overal gevuld). */
  rijstroken?: Kenmerk<number>;
  /** Fiets- of suggestiestrook op de rijbaan (Wegkenmerkendatabase). */
  fietsstrook?: Kenmerk<boolean>;
  /** Breedte van de parkeerstrook aan de werkzijde van de rijbaan (m); 0 = geen parkeerstrook. */
  parkeerBreedte?: Kenmerk<number>;
  /** Gemeentecode (NWB), voor de regels van de gemeente. */
  gemeentecode?: Kenmerk<string>;
}

/** Handmatig ingevoerde telling voor een wegvak; vervangt het kental van de app. */
export interface Telling {
  /** Motorvoertuigen per uur in het maatgevende uur, beide richtingen samen. */
  intensiteit: number;
  /** Aandeel vrachtverkeer (0-1); null = kental van de app houden. */
  vrachtAandeel: number | null;
  /** Herkomst: telling, verkeersmodel, opgave wegbeheerder. */
  bron: string;
  door: string;
  naam: string;
  op: string;
}

export interface Maatregeltype {
  auto: string;
  fiets: string;
  voet: string;
}
export const typeCode = (m: Maatregeltype) => `${m.auto}/${m.fiets}/${m.voet}`;

export interface Classificatie {
  /** Voorstel uit de beslistabel; null als er geen regel past of invoer ontbreekt. */
  voorstel: Maatregeltype | null;
  /** Gebruikte regels (id's) per modaliteit. */
  regels: string[];
  /** Regels met status 'nog te verifiëren' of 'aanname' waarop het voorstel leunt. */
  plaatshouders: string[];
  /** Redenen om handmatig te beoordelen. Niet leeg = wegvak staat op "handmatig beoordelen". */
  handmatig: string[];
  /** Berekende invoer van de beslistabel, ter verantwoording. */
  invoer: Record<string, number | string | boolean | null>;
  /** Weg moet dicht: omleiding nodig. */
  afsluiting: boolean;
  /** Opmerkingen uit de meting. */
  opmerkingen?: string[];
}

export interface Override {
  type: Maatregeltype;
  toelichting: string;
  door: string;
  naam: string;
  op: string;
}

export interface Wegvak {
  id: string;
  volgorde: number;
  /** Station (m langs het tracé). */
  van: number;
  tot: number;
  lijn: LngLat[];
  nwbWegvakken: number[];
  kenmerken: WegvakKenmerken;
  classificatie: Classificatie;
  override?: Override;
  telling?: Telling;
  /** Groep van aangrenzende wegvakken met hetzelfde type en dezelfde beheerder. */
  groep: string;
}

/** Het maatregeltype dat geldt: de handmatige keuze, anders het voorstel. */
export const geldendType = (w: Wegvak): Maatregeltype | null => w.override?.type ?? w.classificatie.voorstel;
export const moetHandmatig = (w: Wegvak) => !w.override && (w.classificatie.handmatig.length > 0 || !w.classificatie.voorstel);

export type KnelpuntSoort =
  | 'rotonde'
  | 'kruispunt'
  | 'wegkruising open'
  | 'perskuip'
  | 'ontvangstkuip'
  | 'inrit'
  | 'bushalte'
  | 'school'
  | 'zorginstelling'
  | 'hulpdienst'
  | 'spoorkruising'
  | 'waterkruising'
  | 'kunstwerk'
  | 'afsluiting';

export interface Knelpunt {
  id: string;
  /** Stabiele sleutel over herverwerkingen heen (soort + bronobject), zodat keuzes en aanpassingen blijven staan. */
  sleutel: string;
  soort: KnelpuntSoort;
  naam: string;
  /** Station (m) op het tracé; bij vlakken het midden. */
  station: number;
  van: number;
  tot: number;
  positie: LngLat;
  wegvakId: string | null;
  wegbeheerder: string;
  toelichting: string;
  bron: string;
  /** Bij wegkruisingen: sleutel van de kruising waar de methode voor gekozen wordt. */
  kruising?: string;
  methode?: KruisingMethode;
  /** Detailtekening: lijn van het werkvak ter plaatse en geplaatste symbolen. */
  werkvak: LngLat[];
  /** Wegverloop vóór en na het werkvak, zodat borden en afzetting de weg volgen. */
  aanloop?: import('../aanloop').Aanloop;
  maatregel: Maatregeltype | null;
  symbolen: Symbool[];
  omleiding?: OmleidingAdvies;
  omleidingLijn?: LngLat[];
  /**
   * Pers- of ontvangstkuip: eigen maten en een eigen meting van het dwarsprofiel, want de kuip is breder dan de sleuf.
   * kenmerken is null als er ter plaatse geen rijbaan of BGT is gevonden; handmatig geeft aan waarom er geen maatregel is voorgesteld.
   */
  kuip?: { lengte: number; breedte: number; kenmerken: WegvakKenmerken | null; handmatig: string[] };
  /** Handmatige aanpassing (symbolen verplaatst/toegevoegd, maatregel gewijzigd). */
  aangepast?: { toelichting: string; door: string; naam: string; op: string };
}

export interface Faseconflict {
  ernst: 'blokkerend' | 'waarschuwing';
  tekst: string;
  betreft: string[]; // id's van wegvakken/knelpunten
}

export interface TraceFase {
  id: string;
  nummer: number;
  /** ISO-week, bijv. "2027-W03". */
  week: string;
  van: string; // eerste werkdag
  tot: string; // laatste werkdag
  stationVan: number;
  stationTot: number;
  wegvakken: string[];
  knelpunten: string[];
  types: string[];
  wegbeheerders: string[];
  werkdagen: number;
  conflicten: Faseconflict[];
}

// ---------- Beslistabel ----------

export type Invoerveld =
  | 'wegtype' | 'snelheid' | 'binnenKom' | 'afstandTotRijbaan' | 'restRijbaan' | 'werkvakLengte' | 'pae' | 'intensiteit'
  | 'busOfVracht' | 'afsluitingToegestaan' | 'fietsGeraakt' | 'fietsvoorziening' | 'fietsRest' | 'ruimteTijdelijkFiets'
  | 'voetGeraakt' | 'voetRest' | 'ruimteTijdelijkVoet' | 'autoMaatregel' | 'eenrichting';

export type Operator = '=' | '!=' | '<' | '<=' | '>' | '>=';

export interface Voorwaarde {
  veld: Invoerveld;
  op: Operator;
  waarde: number | string | boolean;
}

export interface Beslisregel {
  id: string;
  modaliteit: 'auto' | 'fiets' | 'voet';
  /** Regels worden per modaliteit in deze volgorde doorlopen; de eerste die past wint. */
  volgorde: number;
  voorwaarden: Voorwaarde[];
  maatregel: string;
  /** Herkomst van de regel en van de drempelwaarden. */
  bron: string;
  status: CrowStatus;
  toelichting: string;
}

export interface BeslistabelVersie {
  versie: number;
  aangemaakt: string;
  door: string;
  omschrijving: string;
  /** Een versie waarmee een plan is gemaakt, wordt niet meer gewijzigd. */
  vergrendeld: boolean;
  regels: Beslisregel[];
}

// ---------- Logboek en prijs ----------

export interface AuditRegel {
  id: number;
  traceId: string;
  op: string;
  door: string;
  naam: string;
  actie: string;
  onderwerp: string; // bijv. "wegvak 3" of "knelpunt rotonde ..."
  oud: unknown;
  nieuw: unknown;
  toelichting: string;
}

export interface Prijsinstelling {
  perKilometer: number;
  perKnelpunt: number;
}
