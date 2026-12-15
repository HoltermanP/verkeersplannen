// Vaste testgeometrie voor het tracéplan: een rechte weg langs de x-as in RD-meters, zonder live bronnen.
import { readFileSync } from 'node:fs';
import type { XY } from '../src/core/geo';
import { legeBrondata, type BgtVlak, type Brondata, type NwbWegvak } from '../src/core/trace/brondata';
import type { Strook } from '../src/core/dwarsprofiel';

export const X0 = 200000, Y0 = 500000;
export const rechthoek = (x0: number, x1: number, y0: number, y1: number): XY[] => [[X0 + x0, Y0 + y0], [X0 + x1, Y0 + y0], [X0 + x1, Y0 + y1], [X0 + x0, Y0 + y1], [X0 + x0, Y0 + y0]];
export const vlak = (strook: Strook, x0: number, x1: number, y0: number, y1: number, functie = strook as string): BgtVlak => ({ strook, functie, ringen: [rechthoek(x0, x1, y0, y1)] });
export const lijnX = (x0: number, x1: number, y: number): XY[] => [[X0 + x0, Y0 + y], [X0 + x1, Y0 + y]];

let volgnr = 1000;
export function wegvak(x0: number, x1: number, over: Partial<NwbWegvak> = {}, y = 0): NwbWegvak {
  const id = volgnr++;
  return { id, lijn: lijnX(x0, x1, y), straat: 'Teststraat', gemeente: 'Testdorp', beheerderSoort: 'G', beheerderNaam: 'Testdorp', bst: 'RB', frc: '6', jteBegin: id * 10, jteEind: id * 10 + 1, rijrichting: 'B', gemeentecode: '9999', ...over };
}

export interface WegOpties { lengte?: number; rijbaan?: number; snelheid?: number; kom?: boolean; fietspad?: boolean; voetpad?: boolean; over?: Partial<NwbWegvak> }
/**
 * Rechte weg van x=0 tot x=lengte met de as op y=0. Rijbaan symmetrisch om de as; aan de zuidkant (rechts in de
 * tekenrichting) achtereenvolgens een berm van 2 m, eventueel een fietspad van 2 m en een voetpad van 2 m.
 */
export function rechteWeg(o: WegOpties = {}): Brondata {
  const L = o.lengte ?? 1000, half = (o.rijbaan ?? 6) / 2, d = legeBrondata();
  const w = wegvak(0, L, o.over);
  d.nwb.push(w);
  d.snelheden.push({ wvk: w.id, lijn: w.lijn, waarde: o.snelheid ?? 50 });
  if (o.kom ?? true) d.kommen.push({ wvk: w.id, lijn: w.lijn, waarde: 'Testdorp' });
  d.wegcategorie.push({ wvk: w.id, lijn: w.lijn, waarde: 'erftoegangsweg' });
  d.bgt.push(vlak('rijbaan', 0, L, -half, half, 'rijbaan lokale weg'));
  d.bgt.push(vlak('berm', 0, L, -half - 2, -half));
  if (o.fietspad) d.bgt.push(vlak('fietspad', 0, L, -half - 4, -half - 2));
  if (o.voetpad) d.bgt.push(vlak('voetpad', 0, L, -half - 6, -half - 4));
  return d;
}

const lees = (naam: string) => JSON.parse(readFileSync(new URL(`./fixtures/${naam}`, import.meta.url), 'utf8'));
/** Opgenomen brondata (PDOK, RWS, OSM) voor het testtracé Hattemerbroek - Hattem; zie scripts/neem-brondata-op.ts. */
export const hattemBrondata = (): Brondata => lees('brondata-hattem.json');
export const hattemTrace = (): XY[] => lees('testtrace-hattem.geojson').features[0].geometry.coordinates;
