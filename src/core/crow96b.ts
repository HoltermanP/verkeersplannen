/**
 * CROW 96b-regelset: alle rekenwaarden die de app uit CROW-publicatie 96b
 * "Werk in uitvoering" (editie 2020) hoort te halen, op één plek.
 *
 * Elke waarde heeft een bron (paragraaf, tabel of maatregelnummer in 96b) en een status:
 *  - 'nog te verifiëren': plaatshouder van de app; de waarde is nog niet aan de publicatie getoetst.
 *  - 'geverifieerd':      overgenomen uit 96b, met de bron ingevuld.
 *  - 'aanname':           96b geeft hiervoor geen getal; waarde blijft een keuze van de app of de gemeente.
 *
 * Invullen na ontvangst van de publicatie: zet waarde, bron en status per regel.
 * Deze inhoud valt onder de CROW-licentie en hoort alleen in de privérepository.
 */

export const CROW96B_EDITIE = 'CROW-publicatie 96b, Werk in uitvoering (2020)';

export type CrowStatus = 'nog te verifiëren' | 'geverifieerd' | 'aanname';

export interface CrowWaarde<T> {
  waarde: T;
  bron: string; // bijv. "96b §4.3, tabel 4.2"
  status: CrowStatus;
  notitie?: string;
}

const tv = <T>(waarde: T, bron: string, notitie?: string): CrowWaarde<T> => ({ waarde, bron, status: 'nog te verifiëren', notitie });
const IN_TE_VULLEN = '96b, paragraaf/tabel in te vullen';

/** Parameters per snelheidsklasse (maximumsnelheid ter plaatse, km/u). */
export interface SnelheidsKlasse {
  totEnMet: number; // bovengrens klasse in km/u (Infinity voor de hoogste)
  veiligheidsruimteZijdelings: CrowWaarde<number>; // m
  voorwaarschuwingAfstand: CrowWaarde<number>; // m eerste bord vóór werkvak
  bakenAfstandLangs: CrowWaarde<number>; // m tussen bakens langs werkvak
  bakenAfstandInvoeging: CrowWaarde<number>; // m tussen bakens in de invoeging
  taperLengte: CrowWaarde<number>; // m lengte invoeging/uitbuiging
}

const klasse = (totEnMet: number, vr: number, vw: number, bl: number, bi: number, tl: number): SnelheidsKlasse => ({
  totEnMet,
  veiligheidsruimteZijdelings: tv(vr, IN_TE_VULLEN),
  voorwaarschuwingAfstand: tv(vw, IN_TE_VULLEN),
  bakenAfstandLangs: tv(bl, IN_TE_VULLEN),
  bakenAfstandInvoeging: tv(bi, IN_TE_VULLEN),
  taperLengte: tv(tl, IN_TE_VULLEN),
});

export const CROW96B = {
  snelheidsklassen: [
    klasse(30, 0.3, 30, 5, 2, 10),
    klasse(50, 0.5, 50, 9, 3, 20),
    klasse(60, 0.6, 100, 12, 4, 40),
    klasse(80, 1.0, 150, 18, 6, 80),
    klasse(Infinity, 1.5, 300, 25, 9, 150),
  ] as SnelheidsKlasse[],

  breedtes: {
    rijbaanMinTweerichting: tv(5.5, IN_TE_VULLEN, '2 x 2,75 m'),
    rijbaanMinTweerichtingBus: tv(6.0, IN_TE_VULLEN, '2 x 3,00 m bij bus- of veel vrachtverkeer'),
    rijbaanMinEenStrook: tv(3.0, IN_TE_VULLEN, 'Hulpdiensten vragen vaak 3,50 m'),
    fietserMinBreedteEenrichting: tv(1.5, IN_TE_VULLEN),
    fietserMinBreedteTweerichting: tv(2.5, IN_TE_VULLEN),
    voetgangerMinBreedte: tv(1.0, IN_TE_VULLEN, '1,50 m gewenst'),
    voetgangerDraaicirkel: tv(1.5, IN_TE_VULLEN),
    hellingbaanVanafHoogteverschilCm: tv(2, IN_TE_VULLEN),
  },

  wisselstrook: {
    voorrangMaxLengte: tv(50, IN_TE_VULLEN, 'm werkvak waarbij overzicht voldoende is'),
    voorrangMaxIntensiteit: tv(300, IN_TE_VULLEN, 'mvt/u beide richtingen'),
    voorrangMaxSnelheid: tv(50, IN_TE_VULLEN, 'km/u'),
    verkeerslichtenMaxLengte: tv(300, IN_TE_VULLEN, 'm'),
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
