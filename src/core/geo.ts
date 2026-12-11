import proj4 from 'proj4';
import type { LngLat } from './types';

// Rijksdriehoekstelsel (EPSG:28992) met 7-parameter datumtransformatie (gangbare benadering, ±1 m).
proj4.defs(
  'EPSG:28992',
  '+proj=sterea +lat_0=52.15616055555555 +lon_0=5.38763888888889 +k=0.9999079 +x_0=155000 +y_0=463000 +ellps=bessel ' +
    '+towgs84=565.417,50.3319,465.552,-0.398957,0.343988,-1.8774,4.0725 +units=m +no_defs',
);

export type XY = [number, number];

export const naarRD = (p: LngLat): XY => proj4('EPSG:4326', 'EPSG:28992', p) as XY;
export const naarWGS = (p: XY): LngLat => proj4('EPSG:28992', 'EPSG:4326', p) as LngLat;

const sub = (a: XY, b: XY): XY => [a[0] - b[0], a[1] - b[1]];
const add = (a: XY, b: XY): XY => [a[0] + b[0], a[1] + b[1]];
const mul = (a: XY, s: number): XY => [a[0] * s, a[1] * s];
const len = (a: XY) => Math.hypot(a[0], a[1]);
const unit = (a: XY): XY => {
  const l = len(a);
  return l === 0 ? [1, 0] : [a[0] / l, a[1] / l];
};

/** Polylijn in RD-meters met hulpfuncties voor station (afstand langs de lijn) en offset. */
export class Lijn {
  readonly pts: XY[];
  readonly cum: number[];
  constructor(pts: XY[]) {
    // dubbele punten verwijderen
    this.pts = pts.filter((p, i) => i === 0 || len(sub(p, pts[i - 1])) > 1e-6);
    if (this.pts.length === 1) this.pts.push(add(this.pts[0], [1, 0]));
    this.cum = [0];
    for (let i = 1; i < this.pts.length; i++) this.cum.push(this.cum[i - 1] + len(sub(this.pts[i], this.pts[i - 1])));
  }
  static vanWGS(pts: LngLat[]) {
    return new Lijn(pts.map(naarRD));
  }
  get lengte() {
    return this.cum[this.cum.length - 1];
  }
  /** Richting (eenheidsvector) op station s; buiten de lijn de richting van het eerste/laatste segment. */
  richting(s: number): XY {
    const n = this.pts.length;
    if (s <= 0) return unit(sub(this.pts[1], this.pts[0]));
    if (s >= this.lengte) return unit(sub(this.pts[n - 1], this.pts[n - 2]));
    let i = 1;
    while (i < n - 1 && this.cum[i] < s) i++;
    return unit(sub(this.pts[i], this.pts[i - 1]));
  }
  /** Punt op station s (negatief of voorbij het eind = lineaire verlenging). */
  punt(s: number): XY {
    const n = this.pts.length;
    if (s <= 0) return add(this.pts[0], mul(this.richting(0), s));
    if (s >= this.lengte) return add(this.pts[n - 1], mul(this.richting(this.lengte), s - this.lengte));
    let i = 1;
    while (i < n - 1 && this.cum[i] < s) i++;
    const t = (s - this.cum[i - 1]) / (this.cum[i] - this.cum[i - 1]);
    return add(this.pts[i - 1], mul(sub(this.pts[i], this.pts[i - 1]), t));
  }
  /** Punt op station s met zijdelingse offset (positief = links van de tekenrichting). */
  offset(s: number, o: number): XY {
    const r = this.richting(s);
    const links: XY = [-r[1], r[0]];
    return add(this.punt(s), mul(links, o));
  }
  /** Kompasrichting (graden, 0 = noord, met de klok mee) op station s. */
  bearing(s: number): number {
    const r = this.richting(s);
    return ((Math.atan2(r[0], r[1]) * 180) / Math.PI + 360) % 360;
  }
}

export function lengteWGS(pts: LngLat[]): number {
  if (pts.length < 2) return 0;
  return Lijn.vanWGS(pts).lengte;
}

export function afstandWGS(a: LngLat, b: LngLat): number {
  return len(sub(naarRD(a), naarRD(b)));
}

/** Kortste afstand van punt tot polylijn (meter). */
export function afstandTotLijn(p: LngLat, lijn: LngLat[]): number {
  if (lijn.length === 0) return Infinity;
  if (lijn.length === 1) return afstandWGS(p, lijn[0]);
  const q = naarRD(p);
  const pts = lijn.map(naarRD);
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const ab = sub(b, a);
    const l2 = ab[0] ** 2 + ab[1] ** 2;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((q[0] - a[0]) * ab[0] + (q[1] - a[1]) * ab[1]) / l2));
    best = Math.min(best, len(sub(q, add(a, mul(ab, t)))));
  }
  return best;
}

export function middenpunt(lijn: LngLat[]): LngLat {
  if (lijn.length === 1) return lijn[0];
  const l = Lijn.vanWGS(lijn);
  return naarWGS(l.punt(l.lengte / 2));
}

export function bbox(pts: LngLat[], margeMeter = 0): [number, number, number, number] {
  const rd = pts.map(naarRD);
  const xs = rd.map((p) => p[0]), ys = rd.map((p) => p[1]);
  const lo = naarWGS([Math.min(...xs) - margeMeter, Math.min(...ys) - margeMeter]);
  const hi = naarWGS([Math.max(...xs) + margeMeter, Math.max(...ys) + margeMeter]);
  return [lo[0], lo[1], hi[0], hi[1]];
}

/** Punt-in-polygoon (even-odd) in WGS84; voldoende nauwkeurig op straatniveau. */
export function puntInPolygoon(p: LngLat, ring: LngLat[]): boolean {
  let binnen = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) binnen = !binnen;
  }
  return binnen;
}

export type Geometrie =
  | { type: 'Polygon'; coordinates: LngLat[][] }
  | { type: 'MultiPolygon'; coordinates: LngLat[][][] };

export function puntInGeometrie(p: LngLat, g: Geometrie): boolean {
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  return polys.some((poly) => puntInPolygoon(p, poly[0]) && !poly.slice(1).some((gat) => puntInPolygoon(p, gat)));
}
