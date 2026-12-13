import type { LngLat, WaardeStatus, Wegbeheerdersoort } from '../types';

export interface Bronverwijzing {
  titel: string;
  url?: string;
  datum?: string; // ISO datum van de bron of van het uitlezen
  /** Soort regeling: richtlijn tijdelijke verkeersmaatregelen, handboek/nadere regels kabels en leidingen, of verordening. */
  soort?: 'tvm' | 'handboek' | 'verordening';
}

export interface ProfielWaarde<T> {
  waarde: T;
  status: WaardeStatus;
  bron?: Bronverwijzing;
  notitie?: string;
}

export type Tijdvak = [string, string]; // ["09:00","16:00"], over middernacht toegestaan

export interface Loket {
  naam: string;
  url?: string;
  viaMelvin: boolean;
}

export interface Decemberstop {
  van: string; // MM-DD
  tot: string; // MM-DD (tot en met)
  alleenWinkelgebied: boolean;
}

export interface ProfielEvenement {
  naam: string;
  /** Terugkerend: MM-DD, of eenmalig: yyyy-mm-dd */
  van: string;
  tot: string;
  terugkerend: boolean;
  gebied?: string;
}

/** Alle regels die per wegbeheerder kunnen verschillen. */
export interface ProfielRegels {
  aanvraagtermijnBuitenRijbaanDagen: number;
  aanvraagtermijnRijbaanDagen: number;
  werkbareUrenWerkdag: Tijdvak[];
  werkbareUrenWeekend: Tijdvak[];
  spitstijden: Tijdvak[];
  hulpdienstVrijeBreedte: number;
  hulpdienstVrijeHoogte: number;
  maxOpenSleuf: number;
  maxOpenSleufTweeKanten: number;
  voetgangerMinBreedte: number;
  voetgangerDraaicirkel: number;
  hellingbaanVanafHoogteverschilCm: number;
  fietserMinBreedteEenrichting: number;
  fietserMinBreedteTweerichting: number;
  rijbaanMinTweerichting: number;
  rijbaanMinTweerichtingBus: number;
  rijbaanMinEenStrook: number;
  bordenMaxDagenVooraf: number;
  decemberstop: Decemberstop | null;
  verkeersbesluitVanafMaanden: number;
  ovAfstemmingTermijnDagen: number;
  evenementenTermijnWeken: number;
  loket: Loket;
  verkeersregelaarsVerplichtBijVerkeerslichten: boolean;
  tekeningformaat: string;
  evenementen: ProfielEvenement[];
  bijzonderheden: string[];
}

export type ProfielSleutel = keyof ProfielRegels;

export type ProfielLaagData = { [K in ProfielSleutel]?: ProfielWaarde<ProfielRegels[K]> };

export type LaagNiveau = 'landelijk' | 'provincie' | 'gemeente' | 'gebied';

export interface GebiedProfiel {
  id: string;
  gemeentecode: string;
  naam: string;
  /** Polygoon (buitenring) in WGS84 */
  polygoon: LngLat[];
  regels: ProfielLaagData;
}

export interface ProvincieProfiel {
  naam: string;
  /** Regels voor wegen in beheer van de provincie */
  provincialeWegen: ProfielLaagData;
  /** Regionale regels die voor alle wegen in de provincie gelden (zeldzaam) */
  alleWegen: ProfielLaagData;
  documenten: Bronverwijzing[];
}

export interface GemeenteProfiel {
  code: string; // CBS-code zonder GM-prefix, bijv. "1783"
  naam: string;
  provincie?: string;
  regels: ProfielLaagData;
  documenten: Bronverwijzing[];
  laatstGecontroleerd?: string;
}

export interface OpgelosteWaarde<T> extends ProfielWaarde<T> {
  laag: LaagNiveau;
  laagNaam: string;
}

export type OpgelostProfiel = { [K in ProfielSleutel]: OpgelosteWaarde<ProfielRegels[K]> };

export interface ProfielContext {
  gemeentecode?: string;
  gemeentenaam?: string;
  provincie?: string;
  wegbeheerder: Wegbeheerdersoort;
  punt?: LngLat;
  peildatum?: string; // voor 'verouderd'
}
