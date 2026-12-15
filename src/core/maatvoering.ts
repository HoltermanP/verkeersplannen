// Maatlijnen voor op de tekening: lengte van het werkvak en de onderlinge afstanden van borden en afzetting,
// gemeten langs de weg. De maten volgen uit de getekende plaatsen, dus ook na het verslepen van een bord.
import { aanloopSleutel, type Aanloop } from './aanloop';
import { Lijn, naarRD, naarWGS, type XY } from './geo';
import type { LngLat, Symbool } from './types';

export interface Maat {
  /** Meetlijn langs de weg, van het ene meetpunt naar het andere. */
  lijn: LngLat[];
  meter: number;
  soort: 'werkvak' | 'afstand' | 'totaal';
}

/** Borden die langs het werkvak of op een route staan en dus niet in de maatketting van de nadering horen. */
const NIET_METEN = new Set<string>(['WIU-TEKST', 'WIU-ROUTE', 'WIU-EINDE', 'WIU-OML', 'WIU-OML-F', 'E1', 'E4', 'WIU-VOET-OVERSTEEK', 'WIU-FIETS-RIJBAAN']);
/** Verder dan dit (m) van de meetlijn staat een bord op een andere weg (omleidingsroute, zijweg). */
const NAAST_DE_WEG = 25;
/** Meetpunten die dichter dan dit (m) bij elkaar liggen, tellen als één punt. */
const SAMEN = 4.5;

/** Het werkvak met het wegverloop ervoor en erna als één lijn; 'begin' is het station van de start van het werkvak. */
function meetlijn(werkvak: LngLat[], aanloop?: Aanloop) {
  const geldig = aanloop && aanloop.sleutel === aanloopSleutel(werkvak) ? aanloop : undefined;
  const voor = geldig?.voor.lijn.length && geldig.voor.lijn.length >= 2 ? [...geldig.voor.lijn].reverse() : [];
  const na = geldig?.na.lijn.length && geldig.na.lijn.length >= 2 ? geldig.na.lijn : [];
  const lijn = new Lijn([...voor, ...werkvak, ...na].map(naarRD));
  const lengte = Lijn.vanWGS(werkvak).lengte;
  const begin = stationOp(lijn, naarRD(werkvak[0]));
  return { lijn, begin, eind: begin + lengte };
}

/** Station van de loodrechte projectie; voorbij de uiteinden wordt de lijn rechtdoor verlengd. */
function stationOp(l: Lijn, p: XY): number {
  let best = Infinity, s = 0;
  const n = l.pts.length;
  for (let i = 1; i < n; i++) {
    const a = l.pts[i - 1], b = l.pts[i];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (len * len);
    if (i > 1) t = Math.max(t, 0);
    if (i < n - 1) t = Math.min(t, 1);
    const d = Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
    if (d < best) { best = d; s = l.cum[i - 1] + t * len; }
  }
  return s;
}

function deel(l: Lijn, van: number, tot: number): LngLat[] {
  const tussen = l.pts.filter((_, i) => l.cum[i] > van + 0.1 && l.cum[i] < tot - 0.1);
  return [l.punt(van), ...tussen, l.punt(tot)].map(naarWGS);
}

export function maatvoering(werkvak: LngLat[], symbolen: Symbool[], aanloop?: Aanloop): Maat[] {
  if (werkvak.length < 2) return [];
  const { lijn, begin, eind } = meetlijn(werkvak, aanloop);
  const stations = symbolen
    .filter((s) => s.zijweg === undefined && ((s.type === 'bord' && !NIET_METEN.has(s.code ?? '')) || s.type === 'verkeerslicht' || s.type === 'verkeersregelaar'))
    .map((s) => naarRD(s.positie))
    .map((p) => ({ p, s: stationOp(lijn, p) }))
    .filter(({ p, s }) => { const q = lijn.punt(s); return Math.hypot(p[0] - q[0], p[1] - q[1]) <= NAAST_DE_WEG; })
    .map(({ s }) => s);
  // het begin van de invoeging en het einde van de uitloop zijn de buitenste bakens
  const bakens = symbolen.filter((s) => s.type === 'baken').map((s) => stationOp(lijn, naarRD(s.positie)));
  if (bakens.length) stations.push(Math.min(...bakens), Math.max(...bakens));

  const uit: Maat[] = [{ lijn: deel(lijn, begin, eind), meter: eind - begin, soort: 'werkvak' }];
  // ketting vanaf het werkvak naar buiten, aan beide kanten
  const uiterste = [begin, eind];
  for (const [rand, richting] of [[begin, -1], [eind, 1]] as const) {
    let vorige: number = rand;
    for (const s of stations.filter((x) => (x - rand) * richting > SAMEN).sort((a, b) => (a - b) * richting)) {
      if (Math.abs(s - vorige) <= SAMEN) continue;
      const [van, tot] = richting === 1 ? [vorige, s] : [s, vorige];
      uit.push({ lijn: deel(lijn, van, tot), meter: tot - van, soort: 'afstand' });
      vorige = s;
    }
    uiterste[richting === 1 ? 1 : 0] = vorige;
  }
  // totaalmaat van het eerste tot het laatste meetpunt, als de ketting uit meer dan het werkvak bestaat
  if (uit.length > 1) uit.push({ lijn: deel(lijn, uiterste[0], uiterste[1]), meter: uiterste[1] - uiterste[0], soort: 'totaal' });
  return uit;
}

export const maatTekst = (m: number) => `${m < 10 ? m.toLocaleString('nl-NL', { maximumFractionDigits: 1 }) : Math.round(m)} m`;
