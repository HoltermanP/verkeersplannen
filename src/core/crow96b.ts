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
 * Nagerekend op 12-12-2026: alle openbare bronnen opnieuw geopend en elk getal met citaat en pagina gecontroleerd.
 * Uitkomst: voor voorwaarschuwing (deels), invoeglengte, rijbaanbreedte bij tweerichtingsverkeer, breedte van een
 * tijdelijk fietspad en fietsers mengen met autoverkeer publiceert geen enkele wegbeheerder een getal; ze verwijzen
 * door naar 96b. Die waarden blijven plaatshouder tot de publicatie er is.
 *
 * Invullen na ontvangst van de publicatie: zet waarde, bron en status per regel.
 * Deze inhoud valt onder de CROW-licentie en hoort alleen in de privérepository.
 */

export const CROW96B_EDITIE = 'CROW-publicatie 96b, Werk in uitvoering (2020)';
/** Stand van de editie volgens openbare berichten van CROW (geraadpleegd 12-12-2026). */
export const CROW96B_EDITIE_STATUS =
  'Editie 2020 is de geldende editie. CROW publiceerde op 9-10-2024 aanvullingen en correcties en werkt sinds mei 2025 aan een herziening van 96a/96b; een nieuwe editie is nog niet verschenen (stand 12-12-2026).';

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

/** Openbare handboeken die naar 96b verwijzen en waaruit waarden zijn overgenomen (geraadpleegd 11-12-2026, nagerekend 12-12-2026). */
export const OPENBARE_BRONNEN = {
  wijdemeren: { titel: 'Gemeente Wijdemeren, Veilig werken langs de weg, Handboek tijdelijke verkeersmaatregelen (dec. 2023)', url: 'https://www.wijdemeren.nl/nl/Leefomgeving/Handboek-veilig-werken-aan-de-weg/Handboek-veilig-werken-aan-de-weg.pdf' },
  amersfoort: { titel: 'Gemeente Amersfoort, Handboek inrichting openbare ruimte, bijlage 3 Verkeersmaatregelen (25-6-2019)', url: 'https://www.amersfoort.nl/sites/default/files/Bijlage%203%20Verkeersmaatregelen%20-%20handboek%20inrichting%20openbare%20ruimte%20gemeente%20Amersfoort%2025%20juni%202019%20(pdf%20426%20kB)_1.pdf' },
  zwijndrecht: { titel: 'Gemeente Zwijndrecht, Nadere regels tijdelijke verkeersmaatregelen 2025 (CVDR745799, 24-10-2025)', url: 'https://lokaleregelgeving.overheid.nl/CVDR745799/1' },
  aalsmeer: { titel: 'Gemeente Aalsmeer, Algemene Richtlijn Tijdelijke Verkeersmaatregelen (nov. 2024)', url: 'https://www.aalsmeer.nl/sites/aalsmeer/files/2024-09/ARTV_Algemene%20richtlijn%20tijdelijke%20verkeersmaatregelen-Aalsmeer.pdf' },
  groningen: { titel: 'Gemeente Groningen, Richtlijn tijdelijke verkeersmaatregelen bij wegwerkzaamheden en evenementen (2026)', url: 'https://gemeente.groningen.nl/file/richtlijn-tijdelijke-verkeersmaatregelen-bij-wegwerkzaamheden-en-evenementen' },
  westland: { titel: 'Gemeente Westland, Richtlijn voor verkeersmaatregelen bij wegwerkzaamheden en evenementen op gemeentelijke wegen 2.0 (gmb-2024-521755)', url: 'https://zoek.officielebekendmakingen.nl/gmb-2024-521755.pdf' },
  westbetuwe: { titel: 'Gemeente West Betuwe, Richtlijnen tijdelijke verkeersmaatregelen (CVDR719741, 16-5-2024)', url: 'https://lokaleregelgeving.overheid.nl/CVDR719741/1' },
  hoekschewaard: { titel: 'Gemeente Hoeksche Waard, Voorwaarden TVM bij wegwerkzaamheden (ongedateerd, online sinds 2024)', url: 'https://www.gemeentehw.nl/wp-content/uploads/2024/02/TVM-voorwaarden-wegwerkzaamheden.pdf' },
  middendrenthe: { titel: 'Gemeente Midden-Drenthe, Handboek kabels en leidingen (Gemeenteblad 2026, 3930)', url: 'https://zoek.officielebekendmakingen.nl/gmb-2026-3930.pdf' },
  lansingerland: { titel: 'Gemeente Lansingerland, Handleiding Tijdelijke verkeersmaatregelen (maart 2015, gebaseerd op 96b-editie 2014)', url: 'https://www.tenderned.nl/papi/tenderned-rs-tns/v2/publicaties/422013/documenten/14092907/content' },
  zuidhollandKeuzehulp: { titel: 'Provincie Zuid-Holland, Handleiding keuzehulp werkbare uren (19-7-2022)', url: 'https://keuzehulpverkeersmaatregelen.zuid-holland.nl/handleiding_pdf' },
  gorinchem: { titel: 'Gemeente Gorinchem, Handboek tijdelijke verkeersmaatregelen (Gemeenteblad 2024, 256963)', url: 'https://zoek.officielebekendmakingen.nl/gmb-2024-256963.pdf' },
  denhaag: { titel: 'Gemeente Den Haag, Haagse richtlijn voor tijdelijke verkeersmaatregelen (januari 2024)', url: 'https://bereikbarestad.denhaag.nl/wp-content//uploads/2024/01/231950_DSB_Haagse_Richtlijnen_Tijdelijke_Verkeersmaatregelen2024.pdf' },
  nijmegen: { titel: 'Gemeente Nijmegen, Richtlijn verkeersmaatregelen (v1.3, 17-2-2025)', url: 'https://www.tenderned.nl/papi/tenderned-rs-tns/v2/publicaties/424475/documenten/14193228/content' },
  limburg: { titel: 'Provincie Limburg, Algemene voorschriften werkzaamheden (augustus 2026)', url: 'https://www.limburg.nl/publish/pages/2483/algemene_voorschriften_werkzaamheden_provinicie_limburg_versie_augustus_2026.pdf' },
  brandweer: { titel: 'Brandweer Nederland, Handreiking Bluswatervoorziening en Bereikbaarheid 2019', url: 'https://repository.officiele-overheidspublicaties.nl/externebijlagen/exb-2020-68458/1/bijlage/exb-2020-68458.pdf' },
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
  bufferVoor: CrowWaarde<number>; // m langs de weg tussen het einde van de invoeging en de werkruimte
  bufferNa: CrowWaarde<number>; // m langs de weg tussen de werkruimte en het begin van de uitloop
}

/*
 * Veiligheidsruimte zijdelings = vrije ruimte tussen afzetting en werkruimte (0,60 m, altijd)
 * + breedte langsafzetting (0,50 m) + obstakelvrees (0,25 m binnen de bebouwde kom, 0,50 m erbuiten).
 * Bron: Wijdemeren p. 5; dezelfde tekst staat in Lansingerland p. 5 (zelfde herkomst, dus geen onafhankelijke tweede bron).
 * De bron noemt alleen de 0,60 m "veiligheidsruimte"; de optelsom is een keuze van de app. De obstakelvrees hangt in de bron
 * aan de bebouwde kom, niet aan de snelheid: geef waar mogelijk binnen/buiten de kom mee aan snelheidsKlasse-gebruikers
 * (zie veiligheidsruimteZijdelings()). Zonder die informatie rekent de app ≤50 km/u als binnen de kom.
 * Bakenafstand langs het werkvak: de tabel (Wijdemeren p. 4, Lansingerland p. 5) gaat over verkeerskegels, is een indicatie
 * en hangt aan de snelheid van het passerende verkeer; de kleinste waarde van de bandbreedte is gekozen.
 * Bakenafstand in invoeging: Amersfoort p. 74, ca. 1,50 m. Dat is een Amersfoortse eis "aanvullend c.q. in afwijking van" 96b (2019).
 * Voorwaarschuwing: afgelezen uit de figuren 14 en 15 van Wijdemeren (zelf bekeken op 12-12-2026).
 * Plaats van de langsafzetting: het hart van de bakens staat op vrije ruimte + halve afzetting = 0,85 m uit de rand van de
 * werkruimte (AFZETTING_HART). De obstakelvrees ligt aan de verkeerszijde van de bakens.
 * Bufferruimte in de lengterichting: Wijdemeren geeft 10 m vóór en 5 m na de werkruimte, bij 80 km/u 30 m en 15 m.
 */
export const VEILIGHEIDSRUIMTE = { vrijeRuimte: 0.6, afzetting: 0.5, obstakelvreesBinnenKom: 0.25, obstakelvreesBuitenKom: 0.5 };
/** Zijdelingse afstand (m) van de rand van de werkruimte tot het hart van de langsafzetting (bakens). */
export const AFZETTING_HART = VEILIGHEIDSRUIMTE.vrijeRuimte + VEILIGHEIDSRUIMTE.afzetting / 2;
const VR_BINNEN = VEILIGHEIDSRUIMTE.vrijeRuimte + VEILIGHEIDSRUIMTE.afzetting + VEILIGHEIDSRUIMTE.obstakelvreesBinnenKom;
const VR_BUITEN = VEILIGHEIDSRUIMTE.vrijeRuimte + VEILIGHEIDSRUIMTE.afzetting + VEILIGHEIDSRUIMTE.obstakelvreesBuitenKom;
/** Veiligheidsruimte naar ligging binnen of buiten de bebouwde kom (zo staat het in de bron). */
export const veiligheidsruimteZijdelings = (binnenBebouwdeKom: boolean) => (binnenBebouwdeKom ? VR_BINNEN : VR_BUITEN);
const vrNotitie = (kom: string) => `0,60 m vrije ruimte (altijd) + 0,50 m afzetting + ${kom} obstakelvrees. De optelsom is een keuze van de app; de bron koppelt de obstakelvrees aan de bebouwde kom, niet aan de snelheid.`;
const BUFFER_NOTITIE = 'Bufferruimte in de lengterichting tussen afzetting en werkruimte: 10 m vóór en 5 m na, bij 80 km/u 30 m en 15 m. De bron noemt geen aparte waarde voor 60 km/u; de app houdt daar 10 m en 5 m aan. Paginanummer niet vastgelegd: controleren.';
const klasse = (totEnMet: number, vr: number, binnen: boolean, vw: CrowWaarde<number>, bl: number, blBand: string, tl: number): SnelheidsKlasse => ({
  totEnMet,
  veiligheidsruimteZijdelings: ob(vr, `${B.wijdemeren.titel}, p. 5`, vrNotitie(binnen ? '0,25 m (binnen de kom)' : '0,50 m (buiten de kom)')),
  voorwaarschuwingAfstand: vw,
  bakenAfstandLangs: ob(bl, `${B.wijdemeren.titel}, p. 4`, `Bandbreedte ${blBand} m; kleinste waarde gekozen. De tabel is een indicatie voor verkeerskegels bij de snelheid van het passerende verkeer (fietsers 2-3 m). Amersfoort p. 74 noemt max. ca. 5 à 6 m voor overige langsafzettingen.`),
  bakenAfstandInvoeging: ob(1.5, `${B.amersfoort.titel}, p. 74`, 'Ca. 1,50 m bij rijstrookverleggingen, versmallingen en verbredingen. Amersfoortse eis, aanvullend op of afwijkend van 96b.'),
  taperLengte: tv(tl, IN_TE_VULLEN, 'Geen openbare bron gevonden (ook niet na de tweede zoekronde van 12-12-2026); plaatshouder van de app. Wijdemeren geeft wel een bufferlengte vóór/na de werkruimte: 10 m/5 m, bij 80 km/u 30 m/15 m.'),
  bufferVoor: ob(totEnMet >= 80 ? 30 : 10, B.wijdemeren.titel, BUFFER_NOTITIE),
  bufferNa: ob(totEnMet >= 80 ? 15 : 5, B.wijdemeren.titel, BUFFER_NOTITIE),
});
const VW_GEEN = 'Geen openbare bron met een afstand per snelheid. De Uitvoeringsvoorschriften BABW geven voor J16 geen afstand, alleen de afronding van onderborden (10 m onder 100 m, 50 m tot 300 m, daarboven 100 m).';

export const CROW96B = {
  snelheidsklassen: [
    klasse(30, VR_BINNEN, true, ob(50, `${B.wijdemeren.titel}, figuur 14 (p. 37)`, 'Toegangswegen: J16 met snelheidsbord op 50 m vóór het werkvak; einde-bord 30-50 m erna. Afgelezen uit de figuur. Afwijking: de app had 30 m.'), 3, '3-5', 10),
    klasse(50, VR_BINNEN, true, ob(100, `${B.wijdemeren.titel}, figuur 15 (p. 38)`, '50 km/u-wegen: twee bordposities van elk 50 m (vooraankondiging op 100 m, J16 met snelheidsbord op 50 m). Afgelezen uit de figuur. Afwijking: de app had 50 m.'), 5, '5-8', 20),
    klasse(60, VR_BUITEN, false, ob(100, `${B.wijdemeren.titel}, figuur 14 (p. 37)`, 'De figuur toont voor 60 km/u-wegen 50 m. De app houdt 100 m aan, niet korter dan de 50 km/u-klasse.'), 8, '8-10', 40),
    klasse(80, VR_BUITEN, false, tv(150, IN_TE_VULLEN, `${VW_GEEN} Wijdemeren figuur 4 (bermwerk langs 80 km/u) toont 100 m.`), 10, '10-12', 80),
    klasse(Infinity, VR_BUITEN, false, tv(300, IN_TE_VULLEN, VW_GEEN), 10, '10-12 (80 km/u, hoogste klasse in de bron)', 150),
  ] as SnelheidsKlasse[],

  breedtes: {
    rijbaanMinTweerichting: tv(5.5, IN_TE_VULLEN, '2 x 2,75 m. Geen openbare bron gevonden; de Handreiking Bluswatervoorziening en Bereikbaarheid noemt 4,50 m vrije wegbreedte voor hulpdiensten op een tweerichtingsweg, de plaatshouder is ruimer.'),
    rijbaanMinTweerichtingBus: tv(6.0, IN_TE_VULLEN, '2 x 3,00 m bij bus- of veel vrachtverkeer. Geen openbare bron gevonden.'),
    rijbaanMinEenStrook: ob(3.5, `${B.zwijndrecht.titel}, voorwaarden wegafzetting, punt 10`, 'Overblijvende rijstrook min. 3,50 m, in bochten 4,50 m. Gelijk aan de hulpdienstbreedte 3,50 m bij Hoeksche Waard, Gorinchem (§5.6), Den Haag (§3.5), Midden-Drenthe (art. 3.1), Aalsmeer (§4.4) en Westland (§4.16), en aan de Handreiking Bluswatervoorziening en Bereikbaarheid (3,50 m vrij, waarvan 3,25 m verhard, bij een eenrichtingsweg). Afwijkingen: Groningen 3,25 m; Nijmegen 4,00 m vrij waarvan 3,25 m verhard. Het is een hulpdiensteneis, geen 96b-waarde.'),
    fietserMinBreedteEenrichting: tv(1.5, IN_TE_VULLEN, 'Geen openbare bron voor de breedte van een tijdelijk fietspad. Wijdemeren (fig. 22) en Lansingerland (fig. 23) noemen alleen 0,75 m passeerruimte langs een werkvak op een bestaand eenrichtingsfietspad; de plaatshouder is strenger.'),
    fietserMinBreedteTweerichting: tv(2.5, IN_TE_VULLEN, 'Geen openbare bron voor de breedte van een tijdelijk fietspad. Wijdemeren (fig. 23) en Lansingerland noemen alleen 1,75 m passeerruimte op een bestaand tweerichtingsfietspad; de plaatshouder is strenger.'),
    voetgangerMinBreedte: ob(1.5, `${B.aalsmeer.titel}, §4.3; ${B.groningen.titel}`, 'Strengste: 1,50 m (Aalsmeer tijdelijk voetpad, Groningen voor mindervaliden). Afwijkingen: Amersfoort p. 72/75 en Zwijndrecht 1,20 m; Westland §8.5 en West Betuwe §8.1 1,00 m; Groningen staat bij dwangpunten 1,20 m toe over max. 10 m en 0,90 m over max. 0,5 m; Wijdemeren p. 48 minimaal 0,90 m passeerruimte. Gemeentelijke laag gaat voor.'),
    voetgangerDraaicirkel: ob(1.5, `${B.westland.titel}, §8.5`),
    hellingbaanVanafHoogteverschilCm: ob(2, `${B.westland.titel}, §8.6`, 'Bij voorkeur niet steiler dan 1:25 (4%); Zwijndrecht max. 7%.'),
  },

  wisselstrook: {
    voorrangMaxLengte: ob(25, `${B.zwijndrecht.titel}, voorwaarden wegafzetting, punt 12`, 'Verkeerslichten of verkeersregelaars verplicht bij werkvak langer dan 25 m bij één rijstrook per richting. Zuid-Holland rekent in de keuzehulp met 100 m, maar noemt dat geen maximum. Afwijking: de app had 50 m.'),
    voorrangMaxIntensiteit: ob(200, `${B.zuidhollandKeuzehulp.titel}, p. 5`, 'pae/u, beide richtingen samen. De bron: 300 pae/u bij 50 km/u langs het werkvak, daaronder 200 pae/u; er mag geen wachtrij ontstaan. De app verlaagt de snelheid langs het werkvak naar 30 km/u en rekent dus met 200. Afwijking: de app had 300 mvt/u.'),
    voorrangMaxSnelheid: tv(50, IN_TE_VULLEN, 'km/u. Geen openbare bron met een grens; Zuid-Holland rekent de voorrangsregeling door tot 50 km/u langs het werkvak.'),
    verkeerslichtenMaxLengte: ob(80, `${B.zwijndrecht.titel}, voorwaarden wegafzetting, punt 13`, 'VRI-werkvak max. 80 m, waarbij begin en eind zichtbaar zijn. Afwijkende gevallen beoordeelt de wegbeheerder. Zuid-Holland rekent tot 305 m. Afwijking: de app had 300 m.'),
    verkeerslichtenMaxIntensiteitTot30m: ob(1100, `${B.zuidhollandKeuzehulp.titel}, p. 6`, 'pae/u, beide richtingen samen, bij een werkruimte tot 30 m. Afwijking: de app had één grens van 1000 mvt/u.'),
    verkeerslichtenMaxIntensiteitTot80m: ob(900, `${B.zuidhollandKeuzehulp.titel}, p. 6`, 'pae/u, beide richtingen samen, bij een werkruimte van 31 tot 80 m. Daarboven (81 tot 130 m) noemt de bron 700 pae/u; de categorie 131 tot 305 m bevat een kennelijke tikfout en is niet overgenomen.'),
    paeFactorVracht: { waarde: 2, bron: `${B.zuidhollandKeuzehulp.titel}, p. 5`, status: 'aanname', notitie: 'Omrekening van mvt/u naar pae/u: vrachtverkeer telt in de bron 1,5 tot 2 keer; de app rekent met 2.' } as CrowWaarde<number>,
    fietsMengenMaxSnelheid: tv(50, IN_TE_VULLEN, 'km/u. Geen openbare bron met een grens gevonden.'),
    fietsMengenMaxIntensiteit: tv(500, IN_TE_VULLEN, 'mvt/u. Geen openbare bron met een grens gevonden.'),
  },

  /**
   * Standaardmaatregel in 96b per app-code. Nummer vullen na ontvangst van de publicatie.
   * Wijdemeren (h. 4, p. 47) koppelt eigen figuren aan 96b-figuren (o.a. 96b-02b/c bermwerk, 96b-16 verkeerslichten,
   * 96b-19 halve rijbaanafzetting met voorrangsregeling), maar noemt de editie niet. Limburg (2026) verwijst naar
   * "CROW figuur 1323a/b", een andere nummering. De Wijdemeren-nummers zijn daarom niet ingevuld.
   */
  maatregelnummers: Object.fromEntries(
    ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'F1', 'F2', 'F3', 'F4', 'V1', 'V2', 'V3'].map((c) => [c, tv<string | null>(null, '96b, maatregelnummer in te vullen', 'Openbare bronnen gebruiken verschillende nummeringen (Wijdemeren 96b-19, Limburg 1323a/b); invullen uit editie 2020.')]),
  ) as Record<string, CrowWaarde<string | null>>,
};

export type CrowBreedte = keyof typeof CROW96B.breedtes;

export function snelheidsKlasse(snelheid: number): SnelheidsKlasse {
  return CROW96B.snelheidsklassen.find((k) => snelheid <= k.totEnMet) ?? CROW96B.snelheidsklassen[CROW96B.snelheidsklassen.length - 1];
}

/** Alle waarden van de regelset met hun sleutel; de verwijzing wijst naar de waarde in CROW96B zelf. */
function crowVelden(): { sleutel: string; ref: CrowWaarde<unknown> }[] {
  const out: { sleutel: string; ref: CrowWaarde<unknown> }[] = [];
  for (const k of CROW96B.snelheidsklassen) {
    const label = k.totEnMet === Infinity ? '>80 km/u' : `≤${k.totEnMet} km/u`;
    for (const veld of ['veiligheidsruimteZijdelings', 'voorwaarschuwingAfstand', 'bakenAfstandLangs', 'bakenAfstandInvoeging', 'taperLengte', 'bufferVoor', 'bufferNa'] as const) {
      out.push({ sleutel: `snelheid ${label}: ${veld}`, ref: k[veld] });
    }
  }
  for (const [k, v] of Object.entries(CROW96B.breedtes)) out.push({ sleutel: `breedte: ${k}`, ref: v });
  for (const [k, v] of Object.entries(CROW96B.wisselstrook)) out.push({ sleutel: `wisselstrook: ${k}`, ref: v });
  for (const [k, v] of Object.entries(CROW96B.maatregelnummers)) out.push({ sleutel: `maatregelnummer ${k}`, ref: v });
  return out;
}

export interface CrowRegel { sleutel: string; waarde: unknown; bron: string; status: CrowStatus; notitie?: string }

/** Platte lijst van alle regels, voor overzicht en controle. */
export function crowRegels(): CrowRegel[] {
  return crowVelden().map(({ sleutel, ref }) => ({ sleutel, ...ref }));
}

/** Waarden zoals ze in de code staan, vóór eigen invulling. */
const STANDAARD = new Map(crowVelden().map(({ sleutel, ref }) => [sleutel, { ...ref }]));
export const crowStandaard = (): CrowRegel[] => [...STANDAARD].map(([sleutel, v]) => ({ sleutel, ...v }));

/** Eigen invulling per regel, bijvoorbeeld na toetsing aan de publicatie. Wordt buiten de code bewaard (database). */
export type CrowInvulling = Record<string, { waarde: unknown; bron: string; status: CrowStatus; notitie?: string }>;

const luisteraars: (() => void)[] = [];
/** Voor onderdelen die waarden uit de regelset bij het laden overnemen: opnieuw overnemen na een wijziging. */
export const bijCrowWijziging = (f: () => void) => { luisteraars.push(f); };

/** Zet de regelset op de standaard en leg daar de eigen invulling overheen. Een getal blijft een getal; onbekende sleutels vervallen. */
export function pasCrowToe(invulling: CrowInvulling | null | undefined): void {
  for (const { sleutel, ref } of crowVelden()) {
    const std = STANDAARD.get(sleutel)!;
    const eigen = invulling?.[sleutel];
    const getal = typeof std.waarde === 'number';
    const geldig = eigen && (getal ? typeof eigen.waarde === 'number' && isFinite(eigen.waarde) && eigen.waarde >= 0 : eigen.waarde === null || typeof eigen.waarde === 'string');
    Object.assign(ref, geldig ? { waarde: eigen.waarde, bron: eigen.bron || std.bron, status: eigen.status, notitie: eigen.notitie ?? std.notitie } : std);
  }
  for (const f of luisteraars) f();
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
