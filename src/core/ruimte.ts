import { snelheidsParameters } from './profiel/landelijk';
import type { ProfielWaarden } from './profiel/resolve';
import type { Omgeving, Werkpositie } from './types';

/**
 * Ruimteberekening per doorsnede.
 * Model van het profiel, van buiten (gevel/berm) naar binnen (rijbaan):
 *   berm | trottoir | fietspad (vrijliggend) | parkeerstrook | rijbaan
 * Een werkvak begint in de opgegeven positie en loopt bij grotere breedte door naar binnen.
 * Tussen werkvak en rijdend autoverkeer is een veiligheidsruimte nodig (afhankelijk van de snelheid).
 */

export interface StrookRuimte {
  origineel: number;
  inname: number;
  rest: number;
}

export interface RuimteResultaat {
  veiligheidsruimte: number;
  berm: StrookRuimte;
  voet: StrookRuimte;
  fiets: StrookRuimte & { voorziening: 'geen' | 'fietsstrook' | 'vrijliggend fietspad' };
  parkeer: StrookRuimte;
  rijbaan: StrookRuimte;
  /** Resterende rijbaan als één aaneengesloten strook langs het werkvak */
  restRijbaan: number;
  werkInRijbaan: boolean;
  /** Is werk op een kruispunt (vraagt handmatige fasering)? */
  kruispunt: boolean;
  stappen: string[];
}

const r1 = (x: number) => Math.round(x * 100) / 100;

export function berekenRuimte(
  omg: Omgeving,
  fase: { positie: Werkpositie; werkvakBreedte: number; zijde: 'links' | 'rechts' | 'midden' },
  _profiel?: ProfielWaarden,
): RuimteResultaat {
  const p = omg.profiel;
  const snelheid = omg.maxSnelheid.waarde;
  const binnenKom = omg.binnenBebouwdeKom.waarde;
  const vr = snelheidsParameters(snelheid, binnenKom).veiligheidsruimteZijdelings;
  const stappen: string[] = [];
  const voorziening = p.fietsvoorziening.waarde;
  const vrijliggend = voorziening === 'vrijliggend fietspad';
  const fietsstrook = voorziening === 'fietsstrook';

  const stroken = {
    berm: p.bermBreedte.waarde,
    trottoir: p.trottoirBreedte.waarde,
    fietspad: vrijliggend ? p.fietspadBreedte.waarde : 0,
    parkeer: p.parkeerstrookBreedte.waarde,
    rijbaan: p.rijbaanBreedte.waarde,
  };
  const volgorde: (keyof typeof stroken)[] = ['berm', 'trottoir', 'fietspad', 'parkeer', 'rijbaan'];
  const startIndex: Record<Werkpositie, number> = { berm: 0, trottoir: 1, fietspad: 2, parkeerstrook: 3, rijbaan: 4, kruispunt: 4 };
  let start = startIndex[fase.positie];
  if (fase.positie === 'fietspad' && !vrijliggend) start = 4; // fietsstrook ligt op de rijbaan
  const inname = { berm: 0, trottoir: 0, fietspad: 0, parkeer: 0, rijbaan: 0 };

  let rest = fase.werkvakBreedte;
  stappen.push(`Werkvak ${r1(fase.werkvakBreedte)} m breed, start in ${fase.positie}.`);
  for (let i = start; i < volgorde.length && rest > 1e-9; i++) {
    const k = volgorde[i];
    const neem = k === 'rijbaan' ? rest : Math.min(rest, stroken[k]);
    inname[k] += neem;
    rest -= neem;
    if (neem > 0) stappen.push(`Inname ${k}: ${r1(neem)} m.`);
  }

  // Veiligheidsruimte richting rijdend verkeer
  let werkInRijbaan = inname.rijbaan > 0;
  if (werkInRijbaan) {
    const extra = fase.zijde === 'midden' ? 2 * vr : vr;
    inname.rijbaan += extra;
    stappen.push(`Veiligheidsruimte ${r1(vr)} m (${binnenKom ? 'binnen' : 'buiten'} de bebouwde kom)${fase.zijde === 'midden' ? ' aan beide zijden' : ''} op de rijbaan.`);
  } else {
    // afstand van werkvakrand tot rijbaanrand = resterende breedte van de stroken tussen werkvak en rijbaan
    let afstand = 0;
    let laatste = start;
    volgorde.forEach((k, i) => { if (inname[k] > 0) laatste = Math.max(laatste, i); });
    for (let i = laatste; i < 4; i++) afstand += stroken[volgorde[i]] - inname[volgorde[i]];
    // Parkeerstrook en fietspad met verkeer tellen niet als veiligheidsruimte voor autoverkeer als het werk ernaast ligt;
    // vereenvoudiging: alle resterende breedte telt mee.
    if (afstand < vr) {
      const tekort = vr - afstand;
      inname.rijbaan += tekort;
      werkInRijbaan = true;
      stappen.push(`Afstand werkvak tot rijbaan ${r1(afstand)} m < veiligheidsruimte ${r1(vr)} m: ${r1(tekort)} m inname rijbaan.`);
    } else {
      stappen.push(`Afstand werkvak tot rijbaan ${r1(afstand)} m ≥ veiligheidsruimte ${r1(vr)} m: rijbaan blijft vrij.`);
    }
  }
  // Een fietsstrook ligt op de rijbaan: inname van de rijbaan aan de werkzijde raakt eerst de fietsstrook.
  const fietsOrigineel = vrijliggend ? stroken.fietspad : fietsstrook ? p.fietspadBreedte.waarde : 0;
  const fietsInname = vrijliggend ? inname.fietspad : fietsstrook ? Math.min(inname.rijbaan, fietsOrigineel) : 0;

  const restRijbaan = Math.max(0, stroken.rijbaan - inname.rijbaan);
  stappen.push(`Resterende rijbaan: ${r1(restRijbaan)} m (van ${r1(stroken.rijbaan)} m).`);
  if (fase.zijde === 'midden' && werkInRijbaan) stappen.push('Werk in het midden: resterende ruimte ligt aan twee kanten; per kant de helft gerekend.');

  const s = (o: number, i: number): StrookRuimte => ({ origineel: r1(o), inname: r1(Math.min(o, i)), rest: r1(Math.max(0, o - i)) });
  return {
    veiligheidsruimte: vr,
    berm: s(stroken.berm, inname.berm),
    voet: s(stroken.trottoir, inname.trottoir),
    fiets: { ...s(fietsOrigineel, fietsInname), voorziening },
    parkeer: s(stroken.parkeer, inname.parkeer),
    rijbaan: s(stroken.rijbaan, inname.rijbaan),
    restRijbaan: r1(fase.zijde === 'midden' && werkInRijbaan ? restRijbaan / 2 : restRijbaan),
    werkInRijbaan,
    kruispunt: fase.positie === 'kruispunt',
    stappen,
  };
}
