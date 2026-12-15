// Brondata voor een tracé, zoals de server die ophaalt bij PDOK (NWB, BGT), de Wegkenmerkendatabase van RWS/NDW
// en OpenStreetMap. Alles in RD-meters. De verwerking (segmentatie, classificatie, knelpunten) is een zuivere
// functie van tracé + brondata, zodat hij met vaste testgeometrie te testen is.

import type { Strook } from '../dwarsprofiel';
import type { XY } from '../geo';
import type { Wegbeheerdersoort } from '../types';

export interface NwbWegvak {
  id: number; // wvk_id
  lijn: XY[];
  straat: string;
  gemeente: string;
  beheerderSoort: Wegbeheerdersoort;
  beheerderNaam: string;
  /** Baansubsoort: RB rijbaan, NRB/MRB/TRB rotonde, FP fietspad, enz. */
  bst: string;
  frc: string;
  jteBegin: number;
  jteEind: number;
  /** Rijrichting uit het NWB: H = alleen in de tekenrichting van het wegvak, T = alleen ertegenin, B = beide, O = onbekend. Ontbreekt in brondata van vóór versie 2. */
  rijrichting?: string;
  /** Gemeentecode uit het NWB (bijv. "0244"). */
  gemeentecode?: string;
}

/** Kenmerk uit de Wegkenmerkendatabase, gekoppeld aan een NWB-wegvak, met de geometrie waarop het geldt. */
export interface WkdKenmerk<T> {
  wvk: number;
  lijn: XY[];
  waarde: T;
}

export interface BgtVlak {
  strook: Strook;
  functie: string;
  /** Buitenring gevolgd door eventuele gaten. */
  ringen: XY[][];
}

export type PoiSoort = 'bushalte' | 'school' | 'zorginstelling' | 'hulpdienst';
export interface Poi {
  soort: PoiSoort;
  naam: string;
  positie: XY;
  bron: string;
}

/** Spoor, water of kunstwerk uit de BGT dat het tracé kan kruisen. Een spoor is een lijn, de andere zijn vlakken. */
export type ObstakelSoort = 'spoor' | 'water' | 'brug' | 'tunnel';
export interface Obstakel {
  soort: ObstakelSoort;
  /** Nadere aanduiding uit de BGT, bijv. "trein", "waterloop" of "viaduct". */
  type: string;
  lijn?: XY[];
  ringen?: XY[][];
}

export type Bronsleutel = 'nwb' | 'bgt' | 'snelheid' | 'kom' | 'wegcategorie' | 'osm' | 'rijstroken' | 'fietsstrook' | 'obstakels';
export const BRON_NAAM: Record<Bronsleutel, string> = {
  nwb: 'NWB (PDOK)',
  bgt: 'BGT (PDOK)',
  snelheid: 'Wegkenmerkendatabase, maximumsnelheden (RWS/NDW)',
  kom: 'Wegkenmerkendatabase, komgrenzen (RWS/NDW)',
  wegcategorie: 'Wegkenmerkendatabase, wegcategorisering (RWS/NDW)',
  osm: 'OpenStreetMap (Overpass)',
  rijstroken: 'Wegkenmerkendatabase, rijstroken (RWS/NDW)',
  fietsstrook: 'Wegkenmerkendatabase, fiets- en suggestiestroken (RWS/NDW)',
  obstakels: 'BGT, spoor, water en kunstwerken (PDOK)',
};
/** Bronnen waarvan uitval een wegvak niet op "handmatig beoordelen" zet: ze vullen aan, de maatregel hangt er niet aan. */
export const AANVULLENDE_BRON: Bronsleutel[] = ['wegcategorie', 'rijstroken', 'obstakels'];

/** Versie van de opbouw van de brondata. Bewaarde brondata van een oudere versie wordt bij verwerken opnieuw opgehaald. */
export const BRONDATA_VERSIE = 2;

/** Een bron die voor een deel van het tracé niet bereikbaar was. */
export interface Uitval {
  bron: Bronsleutel;
  /** Stations (m langs het tracé) waarvoor de bron ontbreekt. */
  van: number;
  tot: number;
  tekst: string;
}

export interface Brondata {
  /** Ontbreekt bij brondata van vóór versie 2 (zonder rijrichting, rijstroken, fietsstroken, spoor, water en kunstwerken). */
  versie?: number;
  opgehaald: string;
  nwb: NwbWegvak[];
  snelheden: WkdKenmerk<number>[];
  kommen: WkdKenmerk<string>[];
  wegcategorie: WkdKenmerk<string>[];
  bgt: BgtVlak[];
  pois: Poi[];
  /** Wegen waar een buslijn over rijdt (OpenStreetMap). */
  busroutes: XY[][];
  /** Aantal rijstroken per wegvak (Wegkenmerkendatabase; niet overal gevuld). */
  rijstroken?: WkdKenmerk<number>[];
  /** Wegvakken met een fiets- of suggestiestrook op de rijbaan (Wegkenmerkendatabase; niet overal gevuld). */
  fietsstroken?: WkdKenmerk<boolean>[];
  obstakels?: Obstakel[];
  uitval: Uitval[];
}

export const legeBrondata = (): Brondata => ({ versie: BRONDATA_VERSIE, opgehaald: '', nwb: [], snelheden: [], kommen: [], wegcategorie: [], bgt: [], pois: [], busroutes: [], rijstroken: [], fietsstroken: [], obstakels: [], uitval: [] });
export const valtUit = (b: Brondata, bron: Bronsleutel, s: number) => b.uitval.find((u) => u.bron === bron && s >= u.van - 1e-6 && s <= u.tot + 1e-6);
