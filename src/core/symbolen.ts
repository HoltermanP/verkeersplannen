import type { SymboolType } from './types';

/**
 * Symbolenbibliotheek. Borden met een RVV-code volgen bijlage 1 van het RVV 1990;
 * codes die met WIU- beginnen zijn tijdelijke wegwerkzaamhedenborden zonder RVV-nummer
 * (tekst en uitvoering volgens CROW 96b, door de ingenieur te controleren).
 */
export interface BordDefinitie {
  code: string;
  naam: string;
  vorm: 'driehoek' | 'rond' | 'rond-blauw' | 'vierkant' | 'rechthoek-geel' | 'rechthoek-blauw';
  tekst?: string;
  rvv: boolean;
}

export const BORDEN: Record<string, BordDefinitie> = {
  J16: { code: 'J16', naam: 'Werk in uitvoering', vorm: 'driehoek', tekst: 'WIU', rvv: true },
  J17: { code: 'J17', naam: 'Rijbaanversmalling', vorm: 'driehoek', tekst: ')(', rvv: true },
  A1: { code: 'A1', naam: 'Maximumsnelheid', vorm: 'rond', tekst: '30', rvv: true },
  A2: { code: 'A2', naam: 'Einde maximumsnelheid', vorm: 'rond', tekst: '30', rvv: true },
  C1: { code: 'C1', naam: 'Gesloten voor voertuigen in beide richtingen', vorm: 'rond', tekst: '', rvv: true },
  C2: { code: 'C2', naam: 'Gesloten voor voertuigen in deze richting (inrijverbod)', vorm: 'rond', tekst: '—', rvv: true },
  F5: { code: 'F5', naam: 'Voorrang verlenen aan tegemoetkomend verkeer', vorm: 'rond', tekst: '⇅', rvv: true },
  F6: { code: 'F6', naam: 'Voorrang boven tegemoetkomend verkeer', vorm: 'vierkant', tekst: '⇅', rvv: true },
  E1: { code: 'E1', naam: 'Parkeerverbod', vorm: 'rond-blauw', tekst: 'P', rvv: true },
  G11: { code: 'G11', naam: 'Verplicht fietspad', vorm: 'rond-blauw', tekst: 'fiets', rvv: true },
  'WIU-OML': { code: 'WIU-OML', naam: 'Omleiding (route)', vorm: 'rechthoek-geel', tekst: 'OMLEIDING', rvv: false },
  'WIU-OML-F': { code: 'WIU-OML-F', naam: 'Omleiding fietsers', vorm: 'rechthoek-geel', tekst: 'OML. FIETS', rvv: false },
  'WIU-AFGESLOTEN': { code: 'WIU-AFGESLOTEN', naam: 'Weg afgesloten, vooraankondiging', vorm: 'rechthoek-geel', tekst: 'AFGESLOTEN', rvv: false },
  'WIU-TEKST': { code: 'WIU-TEKST', naam: 'Tekstbord afsluiting met routenummer', vorm: 'rechthoek-geel', tekst: 'TEKSTBORD', rvv: false },
  'WIU-ROUTE': { code: 'WIU-ROUTE', naam: 'Routebord omleiding (nummer en pijl)', vorm: 'rechthoek-geel', tekst: 'ROUTE', rvv: false },
  'WIU-EINDE': { code: 'WIU-EINDE', naam: 'Einde omleiding', vorm: 'rechthoek-geel', tekst: 'EINDE OML.', rvv: false },
  'WIU-FIETS-RIJBAAN': { code: 'WIU-FIETS-RIJBAAN', naam: 'Fietsers op de rijbaan', vorm: 'rechthoek-geel', tekst: 'FIETSERS RIJBAAN', rvv: false },
  'WIU-VOET-OVERSTEEK': { code: 'WIU-VOET-OVERSTEEK', naam: 'Voetgangers oversteken', vorm: 'rechthoek-geel', tekst: 'VOETGANGERS OVERSTEKEN', rvv: false },
  'WIU-BESTEMMING': { code: 'WIU-BESTEMMING', naam: 'Onderbord: uitgezonderd bestemmingsverkeer', vorm: 'rechthoek-blauw', tekst: 'UITGEZ. BESTEMMING', rvv: false },
  'WIU-WACHT': { code: 'WIU-WACHT', naam: 'Hier wachten bij rood licht', vorm: 'rechthoek-geel', tekst: 'WACHT HIER', rvv: false },
};

export const SYMBOOL_NAMEN: Record<SymboolType, string> = {
  bord: 'Bord',
  baken: 'Baken (verkeersbaken, klasse III)',
  schrikhek: 'Schrikhek',
  afzethek: 'Afzethek (bouwhek/dranghek, tastbaar)',
  barrier: 'Barrier (afschermend)',
  verkeerslicht: 'Tijdelijk verkeerslicht',
  verkeersregelaar: 'Verkeersregelaar',
  pijlwagen: 'Pijlwagen',
  flitslicht: 'Flitslicht',
  rijplaat: 'Rijplaat',
  loopplank: 'Loopplank met leuning',
  keet: 'Keet / opslag',
  tekst: 'Tekst met aanhaallijn',
};

export function symboolOmschrijving(type: SymboolType, code?: string): string {
  if (type === 'bord' && code) {
    const b = BORDEN[code];
    return b ? `Bord ${b.rvv ? 'RVV ' : ''}${b.code}: ${b.naam}` : `Bord ${code}`;
  }
  return SYMBOOL_NAMEN[type];
}
