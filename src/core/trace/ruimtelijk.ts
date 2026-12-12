// Ruimtelijke hulpfuncties in RD-meters: rasterindex, punt-in-vlak, afstand tot lijn, snijpunten.
import type { XY } from '../geo';

export type Bbox = [number, number, number, number];

export const bboxVan = (pts: XY[]): Bbox => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  return [x0, y0, x1, y1];
};

/** Rasterindex: vindt snel de objecten in de buurt van een punt of vak. */
export class Raster<T> {
  private cellen = new Map<string, T[]>();
  constructor(private cel = 25) {}
  voegToe(item: T, b: Bbox) {
    for (let i = Math.floor(b[0] / this.cel); i <= Math.floor(b[2] / this.cel); i++) {
      for (let j = Math.floor(b[1] / this.cel); j <= Math.floor(b[3] / this.cel); j++) {
        const k = `${i},${j}`;
        const l = this.cellen.get(k);
        if (l) l.push(item); else this.cellen.set(k, [item]);
      }
    }
  }
  /** Alle objecten waarvan de bbox het vak [x±r, y±r] kan raken (zonder dubbelen). */
  rond(p: XY, r = 0): T[] {
    const uit = new Set<T>();
    for (let i = Math.floor((p[0] - r) / this.cel); i <= Math.floor((p[0] + r) / this.cel); i++) {
      for (let j = Math.floor((p[1] - r) / this.cel); j <= Math.floor((p[1] + r) / this.cel); j++) {
        for (const x of this.cellen.get(`${i},${j}`) ?? []) uit.add(x);
      }
    }
    return [...uit];
  }
}

export function puntInRing(p: XY, ring: XY[]): boolean {
  let binnen = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) binnen = !binnen;
  }
  return binnen;
}
/** Punt in vlak met gaten (eerste ring is de buitenring). */
export const puntInVlak = (p: XY, ringen: XY[][]) => puntInRing(p, ringen[0]) && !ringen.slice(1).some((g) => puntInRing(p, g));

/** Dichtstbijzijnde punt op een polylijn: afstand, station langs de lijn, richting van het segment. */
export function dichtstOpLijn(p: XY, lijn: XY[]): { afstand: number; station: number; richting: XY; punt: XY } {
  let best = { afstand: Infinity, station: 0, richting: [1, 0] as XY, punt: lijn[0] };
  let cum = 0;
  for (let i = 1; i < lijn.length; i++) {
    const a = lijn[i - 1], b = lijn[i];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy;
    const l = Math.sqrt(l2);
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
    const q: XY = [a[0] + dx * t, a[1] + dy * t];
    const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (d < best.afstand) best = { afstand: d, station: cum + l * t, richting: l === 0 ? [1, 0] : [dx / l, dy / l], punt: q };
    cum += l;
  }
  return best;
}

/** Hoek (0-90°) tussen twee richtingen, ongeacht de zin. */
export const hoekTussen = (a: XY, b: XY) => (Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1]))) * 180) / Math.PI;

/** Snijpunten van twee polylijnen, met het station op lijn a en de richting van b ter plaatse. */
export function snijpunten(a: XY[], b: XY[]): { punt: XY; stationA: number; richtingB: XY }[] {
  const uit: { punt: XY; stationA: number; richtingB: XY }[] = [];
  let cum = 0;
  for (let i = 1; i < a.length; i++) {
    const p = a[i - 1], r: XY = [a[i][0] - p[0], a[i][1] - p[1]];
    const la = Math.hypot(r[0], r[1]);
    for (let j = 1; j < b.length; j++) {
      const q = b[j - 1], s: XY = [b[j][0] - q[0], b[j][1] - q[1]];
      const kruis = r[0] * s[1] - r[1] * s[0];
      if (Math.abs(kruis) < 1e-12) continue;
      const t = ((q[0] - p[0]) * s[1] - (q[1] - p[1]) * s[0]) / kruis;
      const u = ((q[0] - p[0]) * r[1] - (q[1] - p[1]) * r[0]) / kruis;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
        const ls = Math.hypot(s[0], s[1]);
        uit.push({ punt: [p[0] + r[0] * t, p[1] + r[1] * t], stationA: cum + la * t, richtingB: ls === 0 ? [1, 0] : [s[0] / ls, s[1] / ls] });
      }
    }
    cum += la;
  }
  return uit;
}

/** Deel van een polylijn tussen twee stations. */
export function deelLijn(lijn: XY[], van: number, tot: number): XY[] {
  const uit: XY[] = [];
  let cum = 0;
  const punt = (a: XY, b: XY, t: number): XY => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  for (let i = 1; i < lijn.length; i++) {
    const a = lijn[i - 1], b = lijn[i];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const s0 = cum, s1 = cum + l;
    if (s1 >= van && s0 <= tot && l > 0) {
      if (!uit.length) uit.push(punt(a, b, Math.max(0, (van - s0) / l)));
      uit.push(punt(a, b, Math.min(1, (tot - s0) / l)));
    }
    cum = s1;
  }
  return uit.filter((p, i) => i === 0 || Math.hypot(p[0] - uit[i - 1][0], p[1] - uit[i - 1][1]) > 1e-6);
}
