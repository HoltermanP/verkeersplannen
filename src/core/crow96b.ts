/**
 * CROW 96b-regelset: alle rekenwaarden die de app uit CROW-publicatie 96b
 * "Werk in uitvoering" (editie 2020) hoort te halen, op één plek.
 *
 * Elke waarde heeft een bron (paragraaf, tabel of maatregelnummer in 96b) en een status:
 *  - 'nog te verifiëren': plaatshouder van de app; de waarde is nog niet aan de publicatie getoetst.
 *  - 'geverifieerd':      overgenomen uit 96b, met de bron ingevuld.
 *  - 'openbare bron':     overgenomen uit een openbaar gepubliceerd gemeentelijk of provinciaal handboek dat
 *                         naar 96b verwijst; nog te verifiëren aan 96b zelf. Bij meerdere bronnen is de
 *                         strengste waarde gekozen en de afwijking genoteerd.
 *  - 'aanname':           96b geeft hiervoor geen getal; waarde blijft een keuze van de app of de gemeente.
 *
 * Bewust niet gebruikt: de CROW Kennisbank zelf (CROW staat gebruik van de content voor AI-doeleinden niet toe)
 * en kopieën van CROW-pagina's op sites van derden.
 *
 * Invullen na ontvangst van de publicatie: zet waarde, bron en status per regel.
 * Deze inhoud valt onder de CROW-licentie en hoort alleen in de privérepository.
 */

export const CROW96B_EDITIE = 'CROW-publicatie 96b, Werk in uitvoering (2020)';

export type CrowStatus = 'nog te verifiëren' | 'openbare bron' | 'geverifieerd' | 'aanname';

export interface CrowWaarde<T> {
  waarde: T;
  bron: string; // bijv. "96b §4.3, tabel 4.2"
  status: CrowStatus;
  notitie?: string;
}

const tv = <T>(waarde: T, bron: string, notitie?: string): CrowWaarde<T> => ({ waarde, bron, status: 'nog te verifiëren', notitie });
const ob = <T>(waarde: T, bron: string, notitie?: string): CrowWaarde<T> => ({ waarde, bron, status: 'openbare bron', notitie });
const IN_TE_VULLEN = '96b, paragraaf/tabel in te vullen';

/** Openbare handboeken die naar 96b verwijzen en waaruit waarden zijn overgenomen (geraadpleegd 11-12-2026). */
export const OPENBARE_BRONNEN = {
  wijdemeren: { titel: 'Gemeente Wijdemeren, Veilig werken langs de weg, Handboek tijdelijke verkeersmaatregelen (dec. 2023)', url: 'https://www.wijdemeren.nl/nl/Leefomgeving/Handboek-veilig-werken-aan-de-weg/Handboek-veilig-werken-aan-de-weg.pdf' },
  amersfoort: { titel: 'Gemeente Amersfoort, Handboek inrichting openbare ruimte, bijlage 3 Verkeersmaatregelen (25-6-2019)', url: 'https://www.amersfoort.nl/sites/default/files/Bijlage%203%20Verkeersmaatregelen%20-%20handboek%20inrichting%20openbare%20ruimte%20gemeente%20Amersfoort%2025%20juni%202019%20(pdf%20426%20kB)_1.pdf' },
  zwijndrecht: { titel: 'Gemeente Zwijndrecht, Nadere regels tijdelijke verkeersmaatregelen 2025 (CVDR745799, 24-10-2025)', url: 'https://lokaleregelgeving.overheid.nl/CVDR745799/1' },
  aalsmeer: { titel: 'Gemeente Aalsmeer, Algemene Richtlijn Tijdelijke Verkeersmaatregelen (nov. 2024)', url: 'https://www.aalsmeer.nl/sites/aalsmeer/files/2024-09/ARTV_Algemene%20richtlijn%20tijdelijke%20verkeersmaatregelen-Aalsmeer.pdf' },
  groningen: { titel: 'Gemeente Groningen, Richtlijn tijdelijke verkeersmaatregelen bij wegwerkzaamheden en evenementen (2026)', url: 'https://gemeente.groningen.nl/file/richtlijn-tijdelijke-verkeersmaatregelen-bij-wegwerkzaamheden-en-evenementen' },
  westland: { titel: 'Gemeente Westland, Richtlijn verkeersmaatregelen 2.0 (gmb-2024-521755)', url: 'https://zoek.officielebekendmakingen.nl/gmb-2024-521755.pdf' },
  westbetuwe: { titel: 'Gemeente West Betuwe, Richtlijnen tijdelijke verkeersmaatregelen (CVDR719741, 16-5-2024)', url: 'https://lokaleregelgeving.overheid.nl/CVDR719741/1' },
  hoekschewaard: { titel: 'Gemeente Hoeksche Waard, Voorwaarden TVM bij wegwerkzaamheden (2024)', url: 'https://www.gemeentehw.nl/wp-content/uploads/2024/02/TVM-voorwaarden-wegwerkzaamheden.pdf' },
  middendrenthe: { titel: 'Gemeente Midden-Drenthe, Handboek (Gemeenteblad 2026, 3930)', url: 'https://zoek.officielebekendmakingen.nl/gmb-2026-3930.pdf' },
} as const;
const B = OPENBARE_BRONNEN;

/** Parameters per snelheidsklasse (maximumsnelheid ter plaatse, km/u). */
export interface SnelheidsKlasse {
  totEnMet: number; // bovengrens klasse in km/u (Infinity voor de hoogste)
  veiligheidsruimteZijdelings: CrowWaarde<number>; // m
  voorwaarschuwingAfstand: CrowWaarde<number>; // m eerste bord vóór werkvak
  bakenAfstandLangs: CrowWaarde<number>; // m tussen bakens langs werkvak
  bakenAfstandInvoeging: CrowWaarde<number>; // m tussen bakens in de invoeging
  taperLengte: CrowWaarde<number>; // m lengte invoeging/uitbuiging
}

/*
 * Veiligheidsruimte zijdelings = vrije ruimte tussen afzetting en werkruimte (0,60 m bij open scheiding)
 * + breedte langsafzetting met bakens (0,50 m) + obstakelvrees (0,25 m binnen de kom, 0,50 m buiten de kom).
 * Bron: Wijdemeren p. 5. Binnen de kom gelezen als ≤50 km/u. Bij een gesloten scheiding (hekken, barrier)
 * kan de vrije ruimte vervallen; de app rekent met de open scheiding (strengste).
 * Bakenafstand langs het werkvak: Wijdemeren p. 4 geeft een bandbreedte; de kleinste (strengste) is gekozen.
 * Bakenafstand in invoeging: Amersfoort p. 74, ca. 1,50 m bij verleggingen en versmallingen (strenger dan de app had).
 */
const VR_BINNEN = 0.6 + 0.5 + 0.25;
const VR_BUITEN = 0.6 + 0.5 + 0.5;
const vrNotitie = (kom: string) => `0,60 m vrije ruimte + 0,50 m afzetting + ${kom} obstakelvrees; bij gesloten scheiding kan de vrije ruimte vervallen.`;
const klasse = (totEnMet: number, vr: number, binnen: boolean, vw: number, bl: number, blBand: string, tl: number): SnelheidsKlasse => ({
  totEnMet,
  veiligheidsruimteZijdelings: ob(vr, `${B.wijdemeren.titel}, p. 5`, vrNotitie(binnen ? '0,25 m (binnen de kom)' : '0,50 m (buiten de kom)')),
  voorwaarschuwingAfstand: tv(vw, IN_TE_VULLEN, 'Geen openbare bron gevonden; plaatshouder van de app.'),
  bakenAfstandLangs: ob(bl, `${B.wijdemeren.titel}, p. 4`, `Bandbreedte ${blBand} m; kleinste waarde gekozen. Amersfoort p. 74 noemt max. ca. 5 à 6 m voor overige afzettingen.`),
  bakenAfstandInvoeging: ob(1.5, `${B.amersfoort.titel}, p. 74`, 'Ca. 1,50 m bij rijstrookverleggingen, versmallingen en verbredingen.'),
  taperLengte: tv(tl, IN_TE_VULLEN, 'Geen openbare bron gevonden; plaatshouder van de app.'),
});

export const CROW96B = {
  snelheidsklassen: [
    klasse(30, VR_BINNEN, true, 30, 3, '3-5', 10),
    klasse(50, VR_BINNEN, true, 50, 5, '5-8', 20),
    klasse(60, VR_BUITEN, false, 100, 8, '8-10', 40),
    klasse(80, VR_BUITEN, false, 150, 10, '10-12', 80),
    klasse(Infinity, VR_BUITEN, false, 300, 10, '10-12 (80 km/u, hoogste klasse in de bron)', 150),
  ] as SnelheidsKlasse[],

  breedtes: {
    rijbaanMinTweerichting: tv(5.5, IN_TE_VULLEN, '2 x 2,75 m'),
    rijbaanMinTweerichtingBus: tv(6.0, IN_TE_VULLEN, '2 x 3,00 m bij bus- of veel vrachtverkeer'),
    rijbaanMinEenStrook: ob(3.5, `${B.zwijndrecht.titel}, voorwaarden wegafzetting`, 'Overblijvende rijstrook min. 3,50 m, in bochten 4,50 m. Gelijk aan de hulpdienstbreedte 3,50 m (o.a. Hoeksche Waard, Gorinchem, Midden-Drenthe, Aalsmeer). Afwijking: de app had 3,00 m.'),
    fietserMinBreedteEenrichting: tv(1.5, IN_TE_VULLEN),
    fietserMinBreedteTweerichting: tv(2.5, IN_TE_VULLEN),
    voetgangerMinBreedte: ob(1.5, `${B.aalsmeer.titel}, §4.3; ${B.groningen.titel}`, 'Strengste: 1,50 m (Aalsmeer tijdelijk voetpad, Groningen voor mindervaliden). Afwijkingen: Amersfoort p. 72/75 en Zwijndrecht 1,20 m; Westland §8.5 en West Betuwe §8.1 1,00 m; Groningen staat 1,20 m toe over max. 10 m en 0,90 m bij puntvernauwing. Gemeentelijke laag gaat voor.'),
    voetgangerDraaicirkel: ob(1.5, `${B.westland.titel}, §8.5`),
    hellingbaanVanafHoogteverschilCm: ob(2, `${B.westland.titel}, §8.5`, 'Voorkeur helling 1:25.'),
  },

  wisselstrook: {
    voorrangMaxLengte: ob(25, `${B.zwijndrecht.titel}, voorwaarden wegafzetting`, 'Verkeerslichten of verkeersregelaars verplicht bij werkvak langer dan 25 m bij één rijstrook per richting. Afwijking: de app had 50 m.'),
    voorrangMaxIntensiteit: tv(300, IN_TE_VULLEN, 'mvt/u beide richtingen'),
    voorrangMaxSnelheid: tv(50, IN_TE_VULLEN, 'km/u'),
    verkeerslichtenMaxLengte: ob(80, `${B.zwijndrecht.titel}, voorwaarden wegafzetting`, 'VRI-werkvak max. 80 m. Afwijking: de app had 300 m. Langer kan in overleg met de wegbeheerder.'),
    verkeerslichtenMaxIntensiteit: tv(1000, IN_TE_VULLEN, 'mvt/u'),
    fietsMengenMaxSnelheid: tv(50, IN_TE_VULLEN, 'km/u'),
    fietsMengenMaxIntensiteit: tv(500, IN_TE_VULLEN, 'mvt/u'),
  },

  /** Standaardmaatregel in 96b per app-code. Nummer vullen na ontvangst van de publicatie. */
  maatregelnummers: Object.fromEntries(
    ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'F1', 'F2', 'F3', 'F4', 'V1', 'V2', 'V3'].map((c) => [c, tv<string | null>(null, '96b, maatregelnummer in te vullen')]),
  ) as Record<string, CrowWaarde<string | null>>,
};

export type CrowBreedte = keyof typeof CROW96B.breedtes;

export function snelheidsKlasse(snelheid: number): SnelheidsKlasse {
  return CROW96B.snelheidsklassen.find((k) => snelheid <= k.totEnMet) ?? CROW96B.snelheidsklassen[CROW96B.snelheidsklassen.length - 1];
}

/** Platte lijst van alle regels, voor overzicht en controle. */
export function crowRegels(): { sleutel: string; waarde: unknown; bron: string; status: CrowStatus; notitie?: string }[] {
  const out: { sleutel: string; waarde: unknown; bron: string; status: CrowStatus; notitie?: string }[] = [];
  for (const k of CROW96B.snelheidsklassen) {
    const label = k.totEnMet === Infinity ? '>80 km/u' : `≤${k.totEnMet} km/u`;
    for (const veld of ['veiligheidsruimteZijdelings', 'voorwaarschuwingAfstand', 'bakenAfstandLangs', 'bakenAfstandInvoeging', 'taperLengte'] as const) {
      out.push({ sleutel: `snelheid ${label}: ${veld}`, ...k[veld] });
    }
  }
  for (const [k, v] of Object.entries(CROW96B.breedtes)) out.push({ sleutel: `breedte: ${k}`, ...v });
  for (const [k, v] of Object.entries(CROW96B.wisselstrook)) out.push({ sleutel: `wisselstrook: ${k}`, ...v });
  for (const [k, v] of Object.entries(CROW96B.maatregelnummers)) out.push({ sleutel: `maatregelnummer ${k}`, ...v });
  return out;
}

export function crowStatusTelling() {
  const r = crowRegels();
  return {
    totaal: r.length,
    geverifieerd: r.filter((x) => x.status === 'geverifieerd').length,
    openbareBron: r.filter((x) => x.status === 'openbare bron').length,
    teVerifieren: r.filter((x) => x.status === 'nog te verifiëren').length,
    aanname: r.filter((x) => x.status === 'aanname').length,
  };
}

/** Tekst voor het CROW-nummer van een maatregel in toelichting en tekening. */
export function crowNummer(code: string): string {
  const w = CROW96B.maatregelnummers[code];
  if (!w) return '-';
  return w.waarde ? `${w.waarde} (${w.bron})` : 'CROW 96b-nummer nog in te vullen';
}
