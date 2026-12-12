// Import van een tracé als lijn uit GeoJSON, KML of DXF.
// Uitkomst is altijd één doorlopende lijn in WGS84. Losse stukken worden aan elkaar geregen als de
// einden dicht genoeg bij elkaar liggen; anders volgt een foutmelding in plaats van een gok.

import { naarWGS, type XY } from '../geo';
import type { LngLat } from '../types';

export interface ImportResultaat {
  lijn: LngLat[];
  formaat: 'geojson' | 'kml' | 'dxf';
  meldingen: string[];
}

export class ImportFout extends Error {}

/** Grootste gat (m) tussen twee losse stukken dat nog wordt overbrugd. */
export const MAX_GAT = 25;

const isRD = (x: number, y: number) => x > -7000 && x < 300000 && y > 289000 && y < 629000;
const isWGS = (x: number, y: number) => x > 3 && x < 7.5 && y > 50.5 && y < 53.8;

/** Zet ruwe coördinaten om naar WGS84; herkent RD aan de getalgrootte. */
function naarLngLat(stukken: number[][][], meldingen: string[], verwacht?: 'rd' | 'wgs'): LngLat[][] {
  const alle = stukken.flat();
  if (!alle.length) throw new ImportFout('Geen lijn gevonden in het bestand.');
  const rd = alle.every((p) => isRD(p[0], p[1]));
  const wgs = alle.every((p) => isWGS(p[0], p[1]));
  if (!rd && !wgs) {
    const [x, y] = alle[0];
    throw new ImportFout(`Coördinaten niet herkend als RD New (EPSG:28992) of WGS84 binnen Nederland (eerste punt: ${x}, ${y}).`);
  }
  if (verwacht === 'wgs' && rd) meldingen.push('Coördinaten staan in RD New in plaats van WGS84; omgerekend.');
  if (rd) meldingen.push('Coördinaten gelezen als RD New (EPSG:28992).');
  return stukken.map((s) => s.map((p) => (rd ? naarWGS([p[0], p[1]] as XY) : ([p[0], p[1]] as LngLat))));
}

const afstand = (a: LngLat, b: LngLat) => {
  // snelle benadering in meters, ruim voldoende voor het aaneenrijgen
  const dy = (a[1] - b[1]) * 111_200;
  const dx = (a[0] - b[0]) * 111_200 * Math.cos((a[1] * Math.PI) / 180);
  return Math.hypot(dx, dy);
};

/** Rijg losse stukken aan elkaar tot één lijn. Begint bij het eerste stuk en zoekt steeds het dichtstbijzijnde einde. */
export function rijgAaneen(stukken: LngLat[][], meldingen: string[] = []): LngLat[] {
  const rest = stukken.filter((s) => s.length >= 2).map((s) => [...s]);
  if (!rest.length) throw new ImportFout('Geen lijn met minstens twee punten gevonden.');
  if (rest.length === 1) return ontdubbel(rest[0]);
  let lijn = rest.shift()!;
  let gaten = 0;
  while (rest.length) {
    let best = { i: -1, d: Infinity, voor: false, om: false };
    rest.forEach((s, i) => {
      const opties = [
        { d: afstand(lijn[lijn.length - 1], s[0]), voor: false, om: false },
        { d: afstand(lijn[lijn.length - 1], s[s.length - 1]), voor: false, om: true },
        { d: afstand(lijn[0], s[s.length - 1]), voor: true, om: false },
        { d: afstand(lijn[0], s[0]), voor: true, om: true },
      ];
      for (const o of opties) if (o.d < best.d) best = { i, ...o };
    });
    if (best.d > MAX_GAT) {
      throw new ImportFout(`Het bestand bevat ${stukken.length} losse lijnen die niet op elkaar aansluiten (gat van ${Math.round(best.d)} m, maximaal ${MAX_GAT} m). Lever het tracé als één doorlopende lijn aan.`);
    }
    if (best.d > 0.5) gaten++;
    const s = rest.splice(best.i, 1)[0];
    if (best.om) s.reverse();
    lijn = best.voor ? [...s, ...lijn] : [...lijn, ...s];
  }
  meldingen.push(`${stukken.length} losse lijnen aan elkaar geregen${gaten ? `, waarvan ${gaten} met een gat tot ${MAX_GAT} m (rechte verbinding getrokken)` : ''}.`);
  return ontdubbel(lijn);
}

function ontdubbel(l: LngLat[]): LngLat[] {
  return l.filter((p, i) => i === 0 || afstand(p, l[i - 1]) > 0.01);
}

// ---------- GeoJSON ----------
function uitGeoJSON(tekst: string, meldingen: string[]): number[][][] {
  let j: unknown;
  try { j = JSON.parse(tekst); } catch { throw new ImportFout('Het bestand is geen geldige GeoJSON (JSON niet leesbaar).'); }
  const stukken: number[][][] = [];
  let overig = 0;
  const loop = (g: unknown) => {
    const o = g as { type?: string; coordinates?: unknown; geometry?: unknown; features?: unknown[]; geometries?: unknown[] };
    if (!o || typeof o !== 'object') return;
    if (o.type === 'FeatureCollection') (o.features ?? []).forEach(loop);
    else if (o.type === 'Feature') loop(o.geometry);
    else if (o.type === 'GeometryCollection') (o.geometries ?? []).forEach(loop);
    else if (o.type === 'LineString') stukken.push(o.coordinates as number[][]);
    else if (o.type === 'MultiLineString') stukken.push(...(o.coordinates as number[][][]));
    else if (o.type) overig++;
  };
  loop(j);
  if (overig) meldingen.push(`${overig} object(en) die geen lijn zijn (punten of vlakken) overgeslagen.`);
  return stukken;
}

// ---------- KML ----------
function uitKML(tekst: string): number[][][] {
  const stukken: number[][][] = [];
  const re = /<LineString[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tekst))) {
    const pts = m[1].trim().split(/\s+/).map((t) => t.split(',').map(Number)).filter((p) => p.length >= 2 && p.every((n) => !isNaN(n)));
    if (pts.length >= 2) stukken.push(pts);
  }
  return stukken;
}

// ---------- DXF (ASCII) ----------
function uitDXF(tekst: string, meldingen: string[]): number[][][] {
  const regels = tekst.split(/\r?\n/);
  if (regels.length < 4) throw new ImportFout('DXF-bestand is leeg of binair. Sla het op als ASCII-DXF.');
  const paren: [number, string][] = [];
  for (let i = 0; i + 1 < regels.length; i += 2) {
    const code = parseInt(regels[i].trim(), 10);
    if (isNaN(code)) throw new ImportFout('DXF-bestand niet leesbaar (geen ASCII-DXF). Sla het op als ASCII-DXF.');
    paren.push([code, regels[i + 1].trim()]);
  }
  const stukken: number[][][] = [];
  let i = paren.findIndex(([c, v], k) => c === 2 && v === 'ENTITIES' && paren[k - 1]?.[1] === 'SECTION');
  if (i < 0) throw new ImportFout('DXF-bestand bevat geen ENTITIES-sectie.');
  let poly: number[][] | null = null; // lopende POLYLINE met VERTEX-en
  let overgeslagen = 0;
  for (i++; i < paren.length; i++) {
    const [c, v] = paren[i];
    if (c !== 0) continue;
    if (v === 'ENDSEC') break;
    // verzamel de groepcodes van deze entiteit
    const eigen: [number, string][] = [];
    for (let k = i + 1; k < paren.length && paren[k][0] !== 0; k++) eigen.push(paren[k]);
    const nums = (code: number) => eigen.filter(([cc]) => cc === code).map(([, vv]) => Number(vv));
    if (v === 'LWPOLYLINE') {
      const xs = nums(10), ys = nums(20);
      const pts = xs.map((x, k) => [x, ys[k]]);
      if ((nums(70)[0] ?? 0) & 1 && pts.length) pts.push(pts[0]);
      if (pts.length >= 2) stukken.push(pts);
    } else if (v === 'LINE') {
      stukken.push([[nums(10)[0], nums(20)[0]], [nums(11)[0], nums(21)[0]]]);
    } else if (v === 'POLYLINE') {
      poly = [];
    } else if (v === 'VERTEX' && poly) {
      poly.push([nums(10)[0], nums(20)[0]]);
    } else if (v === 'SEQEND' && poly) {
      if (poly.length >= 2) stukken.push(poly);
      poly = null;
    } else if (['ARC', 'SPLINE', 'CIRCLE', 'ELLIPSE'].includes(v)) {
      overgeslagen++;
    }
  }
  if (overgeslagen) meldingen.push(`${overgeslagen} boog/spline-object(en) overgeslagen; alleen LINE, POLYLINE en LWPOLYLINE worden gelezen. Controleer of het tracé compleet is.`);
  return stukken.filter((s) => s.every((p) => p.every((n) => typeof n === 'number' && !isNaN(n))));
}

/** Lees een tracé uit de tekst van een bestand. Het formaat volgt uit de bestandsnaam, anders uit de inhoud. */
export function importeerTrace(tekst: string, bestandsnaam = ''): ImportResultaat {
  const naam = bestandsnaam.toLowerCase();
  const t = tekst.replace(/^﻿/, '').trimStart();
  const formaat: ImportResultaat['formaat'] | null =
    naam.endsWith('.dxf') ? 'dxf' : naam.endsWith('.kml') ? 'kml' : /\.(geo)?json$/.test(naam) ? 'geojson'
      : t.startsWith('{') ? 'geojson' : /<kml|<LineString/i.test(t.slice(0, 2000)) ? 'kml' : /^\s*0\s*\r?\n\s*SECTION/.test(t) ? 'dxf' : null;
  if (!formaat) throw new ImportFout('Bestandstype niet herkend. Ondersteund: GeoJSON, KML en DXF (ASCII).');
  if (naam.endsWith('.kmz')) throw new ImportFout('KMZ is een gezipt bestand; pak het uit en upload de KML.');
  const meldingen: string[] = [];
  const ruw = formaat === 'geojson' ? uitGeoJSON(t, meldingen) : formaat === 'kml' ? uitKML(t) : uitDXF(t, meldingen);
  if (!ruw.length) throw new ImportFout(`Geen lijn gevonden in het ${formaat.toUpperCase()}-bestand.`);
  const stukken = naarLngLat(ruw, meldingen, formaat === 'kml' ? 'wgs' : undefined);
  const lijn = rijgAaneen(stukken, meldingen);
  return { lijn, formaat, meldingen };
}
