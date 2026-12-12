import { Lijn, naarWGS, puntInGeometrie, type Geometrie } from './geo';
import type { LngLat } from './types';

/** Vereenvoudigde BGT-wegdeelfunctie. */
export type Strook = 'rijbaan' | 'fietspad' | 'voetpad' | 'parkeervlak' | 'inrit' | 'berm' | 'ovbaan' | 'overig' | 'leeg';

export function bgtFunctieNaarStrook(functie: string | null | undefined, collectie: 'wegdeel' | 'ondersteunendwegdeel' = 'wegdeel'): Strook {
  const f = (functie ?? '').toLowerCase();
  if (collectie === 'ondersteunendwegdeel') return f.includes('berm') || f.includes('verkeerseiland') ? 'berm' : 'overig';
  if (f.startsWith('rijbaan') || f === 'woonerf' || f.includes('verbindingsweg') || f.includes('calamiteiten') || f === 'overweg' || f.includes('verkeersdrempel')) return 'rijbaan';
  if (f.includes('ov-baan')) return 'ovbaan';
  if (f.includes('fietspad') || f.includes('ruiterpad')) return 'fietspad';
  if (f.includes('voetpad') || f.includes('voetgangersgebied') || f.includes('voetgangergebied')) return 'voetpad';
  if (f.includes('parkeervlak')) return 'parkeervlak';
  if (f.includes('inrit')) return 'inrit';
  return 'overig';
}

export interface Vlak {
  strook: Strook;
  functie: string;
  geometrie: Geometrie;
}

export interface Segment {
  strook: Strook;
  van: number; // m, negatief = rechts van werkvaklijn
  tot: number;
}

export interface Dwarsprofiel {
  segmenten: Segment[];
  rijbaanBreedte?: number;
  trottoirBreedte?: number; // aan de werkzijde
  fietspadBreedte?: number; // aan de werkzijde
  parkeerBreedte?: number; // aan de werkzijde
  bermBreedte?: number; // aan de werkzijde
  rijbaanZijde?: 'links' | 'rechts'; // waar de rijbaan ligt t.o.v. de werkvaklijn (tekenrichting)
  /** Ligging van het midden van de rijbaan t.o.v. de werkvaklijn in m (positief = links van de tekenrichting). */
  rijbaanMidden?: number;
  werkInRijbaan: boolean;
  /** Gemiddeld over meerdere doorsneden */
  aantalDoorsneden: number;
}

const STAP = 0.1;

/** Bepaal strookindeling langs een dwarslijn op station s van de werkvaklijn. */
export function doorsnede(werkvak: LngLat[], s: number, vlakken: Vlak[], halveBreedte = 25): Segment[] {
  const lijn = Lijn.vanWGS(werkvak);
  const labels: Strook[] = [];
  for (let o = -halveBreedte; o <= halveBreedte + 1e-9; o += STAP) {
    const p = naarWGS(lijn.offset(s, o));
    const v = vlakken.find((x) => puntInGeometrie(p, x.geometrie));
    labels.push(v ? v.strook : 'leeg');
  }
  const segs: Segment[] = [];
  labels.forEach((l, i) => {
    const o = -halveBreedte + i * STAP;
    const last = segs[segs.length - 1];
    if (last && last.strook === l) last.tot = o + STAP;
    else segs.push({ strook: l, van: o, tot: o + STAP });
  });
  return segs;
}

function breedteRond(segs: Segment[], strook: Strook, vanaf: number, richting: 1 | -1, tot?: number): number | undefined {
  // zoek eerste segment van type 'strook' vanaf 'vanaf' in richting, stoppend bij 'tot'
  const lijst = richting === 1 ? segs.filter((x) => x.tot > vanaf) : segs.filter((x) => x.van < vanaf).reverse();
  for (const sg of lijst) {
    if (tot !== undefined && (richting === 1 ? sg.van >= tot : sg.tot <= tot)) break;
    if (sg.strook === strook) {
      // aaneengesloten segmenten van hetzelfde type samenvoegen
      return Math.round((sg.tot - sg.van) * 10) / 10;
    }
  }
  return undefined;
}

/** Analyseer één doorsnede ten opzichte van de werkvaklijn (offset 0). */
export function analyseer(segs: Segment[]): Omit<Dwarsprofiel, 'aantalDoorsneden'> {
  const hier = segs.find((x) => x.van <= 0 && x.tot > 0);
  const rijbanen = segs.filter((x) => x.strook === 'rijbaan' && x.tot - x.van >= 2);
  if (!rijbanen.length) return { segmenten: segs, werkInRijbaan: false };
  const dichtst = rijbanen.reduce((a, b) => (Math.min(Math.abs(a.van), Math.abs(a.tot)) <= Math.min(Math.abs(b.van), Math.abs(b.tot)) ? a : b));
  const werkInRijbaan = hier?.strook === 'rijbaan';
  const rijbaanZijde: 'links' | 'rechts' = dichtst.van + dichtst.tot > 0 ? 'links' : 'rechts';
  const r = Math.round((dichtst.tot - dichtst.van) * 10) / 10;
  // Stroken tussen werkvaklijn en rijbaan (of rond de werkvaklijn als het werk naast de rijbaan ligt)
  let trottoir: number | undefined, fiets: number | undefined, parkeer: number | undefined, berm: number | undefined;
  if (!werkInRijbaan) {
    const richting: 1 | -1 = rijbaanZijde === 'links' ? 1 : -1;
    const rand = rijbaanZijde === 'links' ? dichtst.van : dichtst.tot;
    // zoek vanaf de buitenkant (2 m achter de werkvaklijn) richting rijbaan
    const start = -richting * 3;
    trottoir = breedteRond(segs, 'voetpad', start, richting, rand);
    fiets = breedteRond(segs, 'fietspad', start, richting, rand);
    parkeer = breedteRond(segs, 'parkeervlak', start, richting, rand);
    berm = breedteRond(segs, 'berm', start, richting, rand);
  } else {
    // werk in rijbaan: stroken aan de buitenkant van de rijbaan, aan de kant die het dichtst bij de lijn ligt
    const naarLinks = Math.abs(dichtst.tot) < Math.abs(dichtst.van);
    const rand = naarLinks ? dichtst.tot : dichtst.van;
    const richting: 1 | -1 = naarLinks ? 1 : -1;
    trottoir = breedteRond(segs, 'voetpad', rand, richting);
    fiets = breedteRond(segs, 'fietspad', rand, richting);
    parkeer = breedteRond(segs, 'parkeervlak', rand, richting);
    berm = breedteRond(segs, 'berm', rand, richting);
  }
  return { segmenten: segs, rijbaanBreedte: r, trottoirBreedte: trottoir, fietspadBreedte: fiets, parkeerBreedte: parkeer, bermBreedte: berm, rijbaanZijde, rijbaanMidden: Math.round((dichtst.van + dichtst.tot) * 50) / 100, werkInRijbaan };
}

/** Meet het profiel op enkele doorsneden langs het werkvak en neem de kleinste rijbaanbreedte (maatgevend). */
export function meetProfiel(werkvak: LngLat[], vlakken: Vlak[]): Dwarsprofiel | null {
  if (werkvak.length < 2 || !vlakken.length) return null;
  const L = Lijn.vanWGS(werkvak).lengte;
  const stations = L < 10 ? [L / 2] : [L * 0.2, L * 0.5, L * 0.8];
  const resultaten = stations.map((s) => analyseer(doorsnede(werkvak, s, vlakken))).filter((r) => r.rijbaanBreedte);
  if (!resultaten.length) return { segmenten: [], werkInRijbaan: false, aantalDoorsneden: 0 };
  const maatgevend = resultaten.reduce((a, b) => ((a.rijbaanBreedte ?? 99) <= (b.rijbaanBreedte ?? 99) ? a : b));
  return { ...maatgevend, aantalDoorsneden: resultaten.length };
}

/** Ligt het midden van de rijbaan dichter dan dit bij de werkvaklijn (m), dan is geen zijde aan te wijzen. */
export const ZIJDE_MARGE = 0.5;

/**
 * Zijde van de weg waar het werk ligt (Fase.zijde), gemeten uit de BGT: het omgekeerde van de kant waar de rijbaan ligt.
 * De afzetting komt aan de kant van de rijbaan. Null als er geen rijbaan is gevonden, de doorsneden elkaar tegenspreken
 * of de lijn in het midden van de rijbaan ligt.
 */
export function gemetenWerkzijde(werkvak: LngLat[], vlakken: Vlak[]): 'links' | 'rechts' | null {
  if (werkvak.length < 2 || !vlakken.length) return null;
  const L = Lijn.vanWGS(werkvak).lengte;
  const stations = L < 10 ? [L / 2] : [L * 0.2, L * 0.5, L * 0.8];
  const middens = stations.map((s) => analyseer(doorsnede(werkvak, s, vlakken)).rijbaanMidden).filter((x): x is number => x !== undefined);
  if (!middens.length) return null;
  if (middens.every((x) => x > ZIJDE_MARGE)) return 'rechts';
  if (middens.every((x) => x < -ZIJDE_MARGE)) return 'links';
  return null;
}
