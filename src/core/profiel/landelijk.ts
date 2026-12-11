import type { ProfielLaagData, ProfielRegels } from './types';

/**
 * Landelijke basis. Waarden komen uit landelijke regels of zijn veilige standaardwaarden
 * aan de strenge kant waar CROW 96b of de wet geen getal noemt. Elke waarde die niet direct
 * uit een landelijke bron komt, staat gemarkeerd met een notitie "aanname".
 */
const crow = { titel: 'CROW 96b Werk in Uitvoering (2020)', url: 'https://www.crow.nl/werkinuitvoering' };
const basis = { titel: 'Landelijke basis verkeersplannen-app (veilige standaardwaarde)' };

export const LANDELIJKE_BASIS: { [K in keyof ProfielRegels]: { waarde: ProfielRegels[K]; bron: { titel: string; url?: string }; notitie?: string } } = {
  aanvraagtermijnBuitenRijbaanDagen: { waarde: 14, bron: basis, notitie: 'Aanname: 2 weken, gangbaar bij gemeenten.' },
  aanvraagtermijnRijbaanDagen: { waarde: 28, bron: basis, notitie: 'Aanname: 4 weken, strenge kant.' },
  werkbareUrenWerkdag: { waarde: [['09:00', '16:00'], ['19:00', '07:00']], bron: basis, notitie: 'Aanname: buiten de spits.' },
  werkbareUrenWeekend: { waarde: [['00:00', '24:00']], bron: basis, notitie: 'Aanname: geen beperking in het weekend, behalve evenementen.' },
  spitstijden: { waarde: [['07:00', '09:00'], ['16:00', '18:30']], bron: basis, notitie: 'Aanname: gangbare spitstijden.' },
  hulpdienstVrijeBreedte: { waarde: 3.5, bron: basis, notitie: 'Aanname: 3,50 m, gangbare eis van veiligheidsregio’s.' },
  hulpdienstVrijeHoogte: { waarde: 4.2, bron: basis, notitie: 'Aanname: 4,20 m.' },
  maxOpenSleuf: { waarde: 40, bron: basis, notitie: 'Aanname: 40 m open sleuf voor een adres dat van één kant bereikbaar is.' },
  maxOpenSleufTweeKanten: { waarde: 80, bron: basis, notitie: 'Aanname: 80 m als het adres van twee kanten bereikbaar is.' },
  voetgangerMinBreedte: { waarde: 1.0, bron: basis, notitie: 'Aanname: 1,00 m vrije doorgang (minimum; 1,50 m gewenst).' },
  voetgangerDraaicirkel: { waarde: 1.5, bron: basis },
  hellingbaanVanafHoogteverschilCm: { waarde: 2, bron: basis },
  fietserMinBreedteEenrichting: { waarde: 1.5, bron: basis, notitie: 'Aanname: te verifiëren aan CROW 96b / Ontwerpwijzer fietsverkeer.' },
  fietserMinBreedteTweerichting: { waarde: 2.5, bron: basis, notitie: 'Aanname: te verifiëren aan CROW 96b.' },
  rijbaanMinTweerichting: { waarde: 5.5, bron: basis, notitie: 'Aanname: 2 x 2,75 m, te verifiëren aan CROW 96b.' },
  rijbaanMinTweerichtingBus: { waarde: 6.0, bron: basis, notitie: 'Aanname: 2 x 3,00 m bij bus- of veel vrachtverkeer.' },
  rijbaanMinEenStrook: { waarde: 3.0, bron: basis, notitie: 'Aanname: 3,00 m rijstrook; hulpdiensten vragen 3,50 m.' },
  bordenMaxDagenVooraf: { waarde: 3, bron: basis },
  decemberstop: { waarde: null, bron: basis, notitie: 'Geen landelijke decemberstop; per gemeente.' },
  verkeersbesluitVanafMaanden: { waarde: 4, bron: { titel: 'BABW (tijdelijke maatregelen langer dan 4 maanden vragen een verkeersbesluit)' } },
  ovAfstemmingTermijnDagen: { waarde: 42, bron: basis, notitie: 'Aanname: 6 weken vooraf afstemmen met de vervoerder.' },
  evenementenTermijnWeken: { waarde: 8, bron: basis },
  loket: { waarde: { naam: 'Melvin (NDW)', url: 'https://melvin.ndw.nu', viaMelvin: true }, bron: basis, notitie: 'Controleer per gemeente of Melvin of een eigen loket wordt gebruikt.' },
  verkeersregelaarsVerplichtBijVerkeerslichten: { waarde: false, bron: basis },
  tekeningformaat: { waarde: 'PDF, A3 liggend, met tekenhoofd en legenda', bron: basis },
  evenementen: { waarde: [], bron: basis },
  bijzonderheden: {
    waarde: [
      'Vanaf 1-1-2026 geen klasse II-reflectie op bakens en kegels; alleen oranjerode signaalkleding (CROW WIU 2020).',
      'Maatregelen langer dan 4 maanden vragen een verkeersbesluit (BABW).',
    ],
    bron: crow,
  },
};

export function landelijkeLaag(): ProfielLaagData {
  const out: ProfielLaagData = {};
  for (const [k, v] of Object.entries(LANDELIJKE_BASIS)) {
    (out as Record<string, unknown>)[k] = { waarde: v.waarde, status: 'afgeleid', bron: v.bron, notitie: v.notitie };
  }
  return out;
}

/** Veiligheidsruimte en voorwaarschuwing per snelheid (aannames, te verifiëren aan CROW 96b). */
export interface SnelheidsParameters {
  veiligheidsruimteZijdelings: number; // m
  voorwaarschuwingAfstand: number; // m eerste bord voor werkvak
  bakenAfstandLangs: number; // m tussen bakens langs werkvak
  bakenAfstandInvoeging: number; // m in de invoegtaper
  taperLengte: number; // m
}

export function snelheidsParameters(snelheid: number): SnelheidsParameters {
  if (snelheid <= 30) return { veiligheidsruimteZijdelings: 0.3, voorwaarschuwingAfstand: 30, bakenAfstandLangs: 5, bakenAfstandInvoeging: 2, taperLengte: 10 };
  if (snelheid <= 50) return { veiligheidsruimteZijdelings: 0.5, voorwaarschuwingAfstand: 50, bakenAfstandLangs: 9, bakenAfstandInvoeging: 3, taperLengte: 20 };
  if (snelheid <= 60) return { veiligheidsruimteZijdelings: 0.6, voorwaarschuwingAfstand: 100, bakenAfstandLangs: 12, bakenAfstandInvoeging: 4, taperLengte: 40 };
  if (snelheid <= 80) return { veiligheidsruimteZijdelings: 1.0, voorwaarschuwingAfstand: 150, bakenAfstandLangs: 18, bakenAfstandInvoeging: 6, taperLengte: 80 };
  return { veiligheidsruimteZijdelings: 1.5, voorwaarschuwingAfstand: 300, bakenAfstandLangs: 25, bakenAfstandInvoeging: 9, taperLengte: 150 };
}
export const SNELHEIDSPARAMETERS_NOTITIE =
  'Veiligheidsruimte, voorwaarschuwingsafstand en bakenafstanden zijn aannames van de app en moeten worden gecontroleerd aan de maatvoering in CROW 96b.';
