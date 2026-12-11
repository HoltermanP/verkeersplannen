import { CROW96B, CROW96B_EDITIE, snelheidsKlasse, type CrowBreedte } from '../crow96b';
import type { ProfielLaagData, ProfielRegels } from './types';

/**
 * Landelijke basis. Waarden komen uit landelijke regels of zijn veilige standaardwaarden
 * aan de strenge kant waar CROW 96b of de wet geen getal noemt. Elke waarde die niet direct
 * uit een landelijke bron komt, staat gemarkeerd met een notitie "aanname".
 */
const crow = { titel: 'CROW 96b Werk in Uitvoering (2020)', url: 'https://www.crow.nl/werkinuitvoering' };
/** Waarde uit de CROW 96b-regelset, met bron en status in de notitie. */
function uitCrow<K extends CrowBreedte>(k: K) {
  const w = CROW96B.breedtes[k];
  return {
    waarde: w.waarde,
    bron: { titel: w.status === 'openbare bron' ? `${w.bron} (verwijst naar CROW 96b)` : `${CROW96B_EDITIE}, ${w.bron}` },
    notitie: `CROW 96b-regelset, status: ${w.status}.${w.notitie ? ' ' + w.notitie + '.' : ''}`,
  };
}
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
  voetgangerMinBreedte: uitCrow('voetgangerMinBreedte'),
  voetgangerDraaicirkel: uitCrow('voetgangerDraaicirkel'),
  hellingbaanVanafHoogteverschilCm: uitCrow('hellingbaanVanafHoogteverschilCm'),
  fietserMinBreedteEenrichting: uitCrow('fietserMinBreedteEenrichting'),
  fietserMinBreedteTweerichting: uitCrow('fietserMinBreedteTweerichting'),
  rijbaanMinTweerichting: uitCrow('rijbaanMinTweerichting'),
  rijbaanMinTweerichtingBus: uitCrow('rijbaanMinTweerichtingBus'),
  rijbaanMinEenStrook: uitCrow('rijbaanMinEenStrook'),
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

/** Veiligheidsruimte, voorwaarschuwing en bakenafstanden per snelheid, uit de CROW 96b-regelset. */
export interface SnelheidsParameters {
  veiligheidsruimteZijdelings: number; // m
  voorwaarschuwingAfstand: number; // m eerste bord voor werkvak
  bakenAfstandLangs: number; // m tussen bakens langs werkvak
  bakenAfstandInvoeging: number; // m in de invoegtaper
  taperLengte: number; // m
}

export function snelheidsParameters(snelheid: number): SnelheidsParameters {
  const k = snelheidsKlasse(snelheid);
  return {
    veiligheidsruimteZijdelings: k.veiligheidsruimteZijdelings.waarde,
    voorwaarschuwingAfstand: k.voorwaarschuwingAfstand.waarde,
    bakenAfstandLangs: k.bakenAfstandLangs.waarde,
    bakenAfstandInvoeging: k.bakenAfstandInvoeging.waarde,
    taperLengte: k.taperLengte.waarde,
  };
}
export const SNELHEIDSPARAMETERS_NOTITIE =
  'Veiligheidsruimte, voorwaarschuwingsafstand en bakenafstanden komen uit de CROW 96b-regelset van de app. Zolang een waarde de status "nog te verifiëren" heeft, is het een plaatshouder die aan de publicatie moet worden getoetst.';
