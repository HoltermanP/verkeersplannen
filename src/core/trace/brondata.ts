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

export type PoiSoort = 'bushalte' | 'school' | 'zorginstelling';
export interface Poi {
  soort: PoiSoort;
  naam: string;
  positie: XY;
  bron: string;
}

export type Bronsleutel = 'nwb' | 'bgt' | 'snelheid' | 'kom' | 'wegcategorie' | 'osm';
export const BRON_NAAM: Record<Bronsleutel, string> = {
  nwb: 'NWB (PDOK)',
  bgt: 'BGT (PDOK)',
  snelheid: 'Wegkenmerkendatabase, maximumsnelheden (RWS/NDW)',
  kom: 'Wegkenmerkendatabase, komgrenzen (RWS/NDW)',
  wegcategorie: 'Wegkenmerkendatabase, wegcategorisering (RWS/NDW)',
  osm: 'OpenStreetMap (Overpass)',
};

/** Een bron die voor een deel van het tracé niet bereikbaar was. */
export interface Uitval {
  bron: Bronsleutel;
  /** Stations (m langs het tracé) waarvoor de bron ontbreekt. */
  van: number;
  tot: number;
  tekst: string;
}

export interface Brondata {
  opgehaald: string;
  nwb: NwbWegvak[];
  snelheden: WkdKenmerk<number>[];
  kommen: WkdKenmerk<string>[];
  wegcategorie: WkdKenmerk<string>[];
  bgt: BgtVlak[];
  pois: Poi[];
  /** Wegen waar een buslijn over rijdt (OpenStreetMap). */
  busroutes: XY[][];
  uitval: Uitval[];
}

export const legeBrondata = (): Brondata => ({ opgehaald: '', nwb: [], snelheden: [], kommen: [], wegcategorie: [], bgt: [], pois: [], busroutes: [], uitval: [] });
export const valtUit = (b: Brondata, bron: Bronsleutel, s: number) => b.uitval.find((u) => u.bron === bron && s >= u.van - 1e-6 && s <= u.tot + 1e-6);
