// De vrije ruimte tussen de werkruimte en de langsafzetting, als strook op de tekening.
// De bakens staan met hun hart op AFZETTING_HART uit de rand van het werkvak; de strook ertussen blijft leeg.
import { VEILIGHEIDSRUIMTE } from './crow96b';
import { Lijn, naarWGS } from './geo';
import type { Fase, LngLat } from './types';

export interface VrijeRuimteStrook {
  /** Gesloten vlak tussen de rand van het werkvak en de afzetting. */
  vlak: LngLat[];
  /** Maatlijn dwars op het werkvak, halverwege de lengte: van de rand van het werkvak naar de afzetting. */
  maat: [LngLat, LngLat];
  meter: number;
}

/**
 * Stroken vrije ruimte langs het werkvak, aan de kant(en) waar verkeer passeert.
 * Geen strook als het werk buiten de rijbaan ligt (hekken staan dan om het werkvak) of als de weg dicht is (A6: geen langsafzetting).
 */
export function vrijeRuimteStroken(fase: Pick<Fase, 'werkvak' | 'werkvakBreedte' | 'zijde'>, werkInRijbaan: boolean, auto: string): VrijeRuimteStrook[] {
  if (fase.werkvak.length < 2 || !werkInRijbaan || auto === 'A6') return [];
  const l = Lijn.vanWGS(fase.werkvak);
  const meter = VEILIGHEIDSRUIMTE.vrijeRuimte;
  const binnen = fase.werkvakBreedte / 2, buiten = binnen + meter;
  // positieve offset = links van de tekenrichting; bij 'rechts' ligt de rijbaan links van de lijn (zie plaatsing.ts)
  const zijden = fase.zijde === 'midden' ? [1, -1] : [fase.zijde === 'links' ? -1 : 1];
  return zijden.map((z) => {
    const a = l.cum.map((s) => naarWGS(l.offset(s, z * binnen)));
    const b = l.cum.map((s) => naarWGS(l.offset(s, z * buiten))).reverse();
    const m = l.lengte / 2;
    return { vlak: [...a, ...b, a[0]], maat: [naarWGS(l.offset(m, z * binnen)), naarWGS(l.offset(m, z * buiten))], meter };
  });
}
