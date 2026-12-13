// Opmaak van de maatketting op een plat vlak (mm op papier of pixels op het scherm, y naar beneden).
// De PDF en de kaart in de app gebruiken dezelfde opmaak, zodat de maten er gelijk uitzien.
import { maatTekst, type Maat } from './maatvoering';

export type P2 = [number, number];
export interface MaatVlak { x: number; y: number; w: number; h: number }
export interface MaatTekening {
  soort: Maat['soort'];
  hulplijnen: [P2, P2][];
  lijn: P2[];
  pijlen: [P2, P2, P2][];
  label: { x: number; y: number; hoek: number; w: number; h: number; tekst: string };
  /** Lijntje naar een uitgeschoven label als de maat te kort is voor de tekst. */
  verwijzing?: [P2, P2];
}
export interface MaatOpmaak {
  tekeningen: MaatTekening[];
  /** Vlakken die vrij moeten blijven van borden: de labels en de maatlijnen zelf. */
  vrij: MaatVlak[];
}
export interface MaatOpties {
  /** Eenheden per millimeter: 1 voor de PDF, ca. 3,8 voor het scherm. */
  u: number;
  /** 1 = rechts van de meetrichting, -1 = links. */
  kant: 1 | -1;
  tekstBreedte: (tekst: string, soort: Maat['soort']) => number;
  /** Plaatsen van borden en materieel: de maatlijn komt daar buiten. */
  mijd?: P2[];
}

const plus = (a: P2, b: P2, f = 1): P2 => [a[0] + b[0] * f, a[1] + b[1] * f];
const afstand = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const eenheid = (a: P2, b: P2): P2 => { const l = afstand(a, b) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const rechts = ([x, y]: P2): P2 => [-y, x];

/** Punten op gelijke onderlinge afstand langs de lijn. */
function verdeel(pts: P2[], stap: number): P2[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + afstand(pts[i - 1], pts[i]));
  const lengte = cum[cum.length - 1], n = Math.max(1, Math.ceil(lengte / stap));
  return Array.from({ length: n + 1 }, (_, k) => {
    const s = (lengte * k) / n;
    let i = 1;
    while (i < pts.length - 1 && cum[i] < s) i++;
    const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    return plus(pts[i - 1], [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]], t);
  });
}

/** Normaal per punt over een breed venster, zodat knikken in de weg geen lussen in de maatlijn geven. */
function normalen(pts: P2[], venster: number, kant: 1 | -1): P2[] {
  return pts.map((_, i) => {
    const r = rechts(eenheid(pts[Math.max(0, i - venster)], pts[Math.min(pts.length - 1, i + venster)]));
    return [r[0] * kant, r[1] * kant];
  });
}

function omvat(x: number, y: number, hoek: number, w: number, h: number): MaatVlak {
  const bw = Math.abs(Math.cos(hoek)) * w + Math.abs(Math.sin(hoek)) * h;
  const bh = Math.abs(Math.sin(hoek)) * w + Math.abs(Math.cos(hoek)) * h;
  return { x: x - bw / 2, y: y - bh / 2, w: bw, h: bh };
}
const overlapt = (a: MaatVlak, b: MaatVlak) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function maakMaatOpmaak(maten: { lijn: P2[]; meter: number; soort: Maat['soort'] }[], opties: MaatOpties): MaatOpmaak {
  const { u, kant, mijd = [] } = opties;
  // zover opschuiven dat de maatlijn buiten alle borden en materieel aan die kant valt
  const meetpunten = maten.filter((m) => m.soort !== 'totaal' && m.lijn.length >= 2).flatMap((m) => verdeel(m.lijn, 2 * u).map((p, i, a) => ({ p, r: rechts(eenheid(a[Math.max(0, i - 1)], a[Math.min(a.length - 1, i + 1)])) })));
  let basis = 8 * u;
  for (const q of mijd) {
    let best: { d: number; zij: number } | null = null;
    for (const m of meetpunten) {
      const d = afstand(q, m.p);
      if (!best || d < best.d) best = { d, zij: ((q[0] - m.p[0]) * m.r[0] + (q[1] - m.p[1]) * m.r[1]) * kant };
    }
    if (best && best.zij > 0 && best.d < 20 * u) basis = Math.max(basis, best.d + 4 * u);
  }

  const tekeningen: MaatTekening[] = [], vrij: MaatVlak[] = [], labels: MaatVlak[] = [];
  const hoogte = 3.2 * u;
  // eerst de ketting, dan de totaalmaat op de tweede lijn
  for (const m of [...maten].sort((a, b) => Number(a.soort === 'totaal') - Number(b.soort === 'totaal'))) {
    if (m.lijn.length < 2) continue;
    const pts = verdeel(m.lijn, 1.5 * u);
    const n = normalen(pts, 5, kant);
    const o = basis + (m.soort === 'totaal' ? 7.5 * u : 0);
    const lijn = pts.map((p, i) => plus(p, n[i], o));
    const eind = lijn.length - 1;
    const tekst = m.soort === 'werkvak' ? `werkvak ${maatTekst(m.meter)}` : m.soort === 'totaal' ? `totaal ${maatTekst(m.meter)}` : maatTekst(m.meter);
    const hulplijnen = [0, eind].map((i): [P2, P2] => [plus(pts[i], n[i], 1.2 * u), plus(lijn[i], n[i], 1.4 * u)]);
    const cum = [0];
    for (let i = 1; i < lijn.length; i++) cum.push(cum[i - 1] + afstand(lijn[i - 1], lijn[i]));
    const lengte = cum[eind];
    const lang = Math.min(1.8 * u, lengte / 2.5);
    const pijl = (punt: P2, richting: P2): [P2, P2, P2] => [punt, plus(plus(punt, richting, -lang), rechts(richting), lang * 0.32), plus(plus(punt, richting, -lang), rechts(richting), -lang * 0.32)];
    const pijlen = [pijl(lijn[0], eenheid(lijn[Math.min(2, eind)], lijn[0])), pijl(lijn[eind], eenheid(lijn[Math.max(0, eind - 2)], lijn[eind]))];
    // label in het midden, leesbaar van links naar rechts of van onder naar boven
    let i = 0;
    while (i < eind - 1 && cum[i + 1] < lengte / 2) i++;
    let r = eenheid(lijn[Math.max(0, i - 2)], lijn[Math.min(eind, i + 3)]);
    if (r[0] < -1e-9 || (Math.abs(r[0]) <= 1e-9 && r[1] > 0)) r = [-r[0], -r[1]];
    const hoek = Math.atan2(r[1], r[0]);
    const midden: P2 = [(lijn[i][0] + lijn[i + 1][0]) / 2, (lijn[i][1] + lijn[i + 1][1]) / 2];
    const w = opties.tekstBreedte(tekst, m.soort) + 1.6 * u;
    // te kort voor de tekst: label naar buiten schuiven; botst het met een ander label, dan nog een stap verder
    const past = w <= lengte - 2 * lang;
    let uit = past ? 0 : hoogte + 1.2 * u;
    let p = plus(midden, n[i], uit);
    for (let k = 0; k < 5 && labels.some((l) => overlapt(l, omvat(p[0], p[1], hoek, w, hoogte))); k++) {
      uit += hoogte + 0.6 * u;
      p = plus(midden, n[i], uit);
    }
    const vlak = omvat(p[0], p[1], hoek, w, hoogte);
    labels.push(vlak);
    vrij.push(vlak);
    for (let k = 0; k <= eind; k++) vrij.push({ x: lijn[k][0] - u, y: lijn[k][1] - u, w: 2 * u, h: 2 * u });
    tekeningen.push({ soort: m.soort, hulplijnen, lijn, pijlen, label: { x: p[0], y: p[1], hoek, w, h: hoogte, tekst }, ...(uit > 0 ? { verwijzing: [midden, p] as [P2, P2] } : {}) });
  }
  return { tekeningen, vrij };
}
