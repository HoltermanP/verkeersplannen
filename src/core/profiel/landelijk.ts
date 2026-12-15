import { bijCrowWijziging, CROW96B, CROW96B_EDITIE, snelheidsKlasse, veiligheidsruimteZijdelings, type CrowBreedte } from '../crow96b';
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
const brandweer = { titel: 'Brandweer Nederland, Handreiking Bluswatervoorziening en Bereikbaarheid 2019, hoofdstuk 4', url: 'https://repository.officiele-overheidspublicaties.nl/externebijlagen/exb-2020-68458/1/bijlage/exb-2020-68458.pdf' };
const babw = { titel: 'BABW art. 34 t/m 37', url: 'https://wetten.overheid.nl/BWBR0004826' };

const CROW_BREEDTES: CrowBreedte[] = ['voetgangerMinBreedte', 'voetgangerDraaicirkel', 'hellingbaanVanafHoogteverschilCm', 'fietserMinBreedteEenrichting', 'fietserMinBreedteTweerichting', 'rijbaanMinTweerichting', 'rijbaanMinTweerichtingBus', 'rijbaanMinEenStrook'];
bijCrowWijziging(() => { for (const k of CROW_BREEDTES) Object.assign(LANDELIJKE_BASIS[k], uitCrow(k)); });

export const LANDELIJKE_BASIS: { [K in keyof ProfielRegels]: { waarde: ProfielRegels[K]; bron: { titel: string; url?: string }; notitie?: string } } = {
  aanvraagtermijnBuitenRijbaanDagen: { waarde: 14, bron: basis, notitie: 'Aanname: 2 weken, gangbaar bij gemeenten.' },
  aanvraagtermijnRijbaanDagen: { waarde: 28, bron: basis, notitie: 'Aanname: 4 weken, strenge kant.' },
  werkbareUrenWerkdag: { waarde: [['09:00', '16:00'], ['19:00', '07:00']], bron: basis, notitie: 'Aanname: buiten de spits.' },
  werkbareUrenWeekend: { waarde: [['00:00', '24:00']], bron: basis, notitie: 'Aanname: geen beperking in het weekend, behalve evenementen.' },
  spitstijden: { waarde: [['07:00', '09:00'], ['16:00', '18:30']], bron: basis, notitie: 'Aanname: gangbare spitstijden.' },
  hulpdienstVrijeBreedte: { waarde: 3.5, bron: brandweer, notitie: 'Vrije ruimte 3,50 m, waarvan minimaal 3,25 m verhard, voor één rijstrook of een eenrichtingsweg. Voor een tweerichtingsweg en erftoegangswegen noemt de handreiking 4,50 m. Gemeenten: Groningen 3,25 m, Nijmegen 4,00 m vrij.' },
  hulpdienstVrijeHoogte: { waarde: 4.2, bron: brandweer, notitie: 'Doorgangshoogte minimaal 4,20 m. Midden-Drenthe eist 4,50 m.' },
  maxOpenSleuf: { waarde: 40, bron: brandweer, notitie: '§4.3.4: 40 m als het wegdeel van één zijde bereikbaar is. Zelfde maat bij Zwijndrecht, Westland, Hoeksche Waard en Amersfoort.' },
  maxOpenSleufTweeKanten: { waarde: 80, bron: brandweer, notitie: '§4.3.4: 2 x 40 = 80 m bij bereikbaarheid van twee zijden. Zelfde maat bij Zwijndrecht, Westland, Hoeksche Waard, Amersfoort en Groningen.' },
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
  verkeersbesluitVanafMaanden: { waarde: 4, bron: babw, notitie: 'Art. 37: verkeersbesluit als de omstandigheden langer dan vier maanden duren of zich regelmatig voordoen. Korter: geen verkeersbesluit (art. 35), wel kennisgeving aan het bevoegd gezag (art. 36).' },
  ovAfstemmingTermijnDagen: { waarde: 42, bron: basis, notitie: 'Aanname: 6 weken vooraf afstemmen met de vervoerder.' },
  evenementenTermijnWeken: { waarde: 8, bron: basis },
  loket: { waarde: { naam: 'Melvin (NDW)', url: 'https://melvin.ndw.nu', viaMelvin: true }, bron: basis, notitie: 'Controleer per gemeente of Melvin of een eigen loket wordt gebruikt.' },
  verkeersregelaarsVerplichtBijVerkeerslichten: { waarde: false, bron: basis },
  tekeningformaat: { waarde: 'PDF, A3 liggend, met tekenhoofd en legenda', bron: basis },
  evenementen: { waarde: [], bron: basis },
  bijzonderheden: {
    waarde: [
      'Vanaf 1-1-2026 geen bakens en kegels met klasse II-reflectie meer in een wegafzetting; minimaal klasse III (CROW Specificaties 2020, volgens opgave van leveranciers; geen overheidsbron gevonden).',
      'Signaalkleding fluorescerend oranje-rood volgens NEN-EN-ISO 20471, klasse 2 of 3 (richtlijn, geldt via contract of wegbeheerder). Verkeersregelaars dragen de wettelijke geel/oranje hes (Regeling verkeersregelaars 2009, bijlage 2).',
      'Verkeersbesluit nodig als de omstandigheden langer dan vier maanden duren of zich regelmatig voordoen (BABW art. 37); bij kortere maatregelen kennisgeving aan het bevoegd gezag (art. 36).',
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
  bufferVoor: number; // m tussen invoeging en werkruimte
  bufferNa: number; // m tussen werkruimte en uitloop
}

/**
 * @param binnenBebouwdeKom bepaalt de obstakelvrees in de veiligheidsruimte (zo staat het in de bron);
 *   zonder opgave geldt de snelheidsklasse (≤50 km/u = binnen de kom).
 */
export function snelheidsParameters(snelheid: number, binnenBebouwdeKom?: boolean): SnelheidsParameters {
  const k = snelheidsKlasse(snelheid);
  return {
    veiligheidsruimteZijdelings: binnenBebouwdeKom === undefined ? k.veiligheidsruimteZijdelings.waarde : veiligheidsruimteZijdelings(binnenBebouwdeKom),
    voorwaarschuwingAfstand: k.voorwaarschuwingAfstand.waarde,
    bakenAfstandLangs: k.bakenAfstandLangs.waarde,
    bakenAfstandInvoeging: k.bakenAfstandInvoeging.waarde,
    taperLengte: k.taperLengte.waarde,
    bufferVoor: k.bufferVoor.waarde,
    bufferNa: k.bufferNa.waarde,
  };
}
export const SNELHEIDSPARAMETERS_NOTITIE =
  'Veiligheidsruimte, voorwaarschuwingsafstand en bakenafstanden komen uit de CROW 96b-regelset van de app. Zolang een waarde de status "nog te verifiëren" heeft, is het een plaatshouder die aan de publicatie moet worden getoetst.';
