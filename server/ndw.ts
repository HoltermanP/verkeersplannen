// Werkzaamheden en evenementen van andere partijen, uit de open planningsfeed van NDW (de meldingen uit Melvin).
// De feed is één groot bestand voor heel Nederland (ca. 13 MB gecomprimeerd). Het wordt hooguit twee keer per dag
// opgehaald en teruggebracht tot een compacte index op schijf, zodat zoeken rond een werkvak direct antwoord geeft.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { AnderWerk, LngLat } from '../src/core';
import { naarRD, type XY } from '../src/core/geo';
import { dichtstOpLijn } from '../src/core/trace/ruimtelijk';
import type { WerkLangsTrace } from '../src/core/trace/types';
import { DB_PAD } from './db';

export const NDW_FEED = 'https://opendata.ndw.nu/planningsfeed_wegwerkzaamheden_en_evenementen.xml.gz';
const CACHE = join(dirname(DB_PAD), 'cache', 'ndw-werken.json');
const VERVERSEN_MS = 12 * 3600_000;

export interface NdwSituatie {
  id: string;
  soort: 'werk' | 'evenement';
  omschrijving: string;
  bron: string;
  van: string; // ISO date
  tot: string;
  afsluiting: boolean;
  /** Lijnen en punten van het werk zelf, elk als [lon, lat, lon, lat, ...]. */
  werk: number[][];
  /** Omleidingsroutes die bij dit werk horen. */
  omleiding: number[][];
  bbox: [number, number, number, number];
}

interface Index { stand: string; opgehaald: string; situaties: NdwSituatie[] }

const ontsnap = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const r5 = (x: number) => Math.round(x * 1e5) / 1e5;

/** Lees de DATEX II-feed. Tekstueel in plaats van met een XML-parser: het bestand is 170 MB en de opbouw is vast. */
export function leesNdw(xml: string): { stand: string; situaties: NdwSituatie[] } {
  const stand = /<com:publicationTime>([^<]+)/.exec(xml)?.[1] ?? '';
  const situaties: NdwSituatie[] = [];
  const START = '<sit:situation ';
  for (let i = xml.indexOf(START); i >= 0;) {
    const j = xml.indexOf(START, i + START.length);
    const s = lees(xml.slice(i, j < 0 ? xml.length : j));
    if (s) situaties.push(s);
    i = j;
  }
  return { stand, situaties };
}

function lees(blok: string): NdwSituatie | null {
  const id = /^<sit:situation id="([^"]+)"/.exec(blok)?.[1];
  if (!id) return null;
  const evenement = blok.includes('xsi:type="sit:PublicEvent"');
  if (!evenement && !/xsi:type="sit:(MaintenanceWorks|ConstructionWorks|RoadOrCarriagewayOrLaneManagement)"/.test(blok)) return null;
  const tijden = (tag: string) => [...blok.matchAll(new RegExp(`<com:${tag}>([^<]+)`, 'g'))].map((m) => m[1].slice(0, 10)).sort();
  const van = tijden('overallStartTime')[0];
  if (!van) return null;
  const tot = tijden('overallEndTime').at(-1) ?? '9999-12-31';
  const notitie = /<com:value lang="nl">([^<]*)<\/com:value><\/com:values><\/sit:comment>(?:<sit:commentDateTime>[^<]*<\/sit:commentDateTime>)?<sit:commentType>internalNote/.exec(blok)?.[1]
    ?? /<sit:(?:causeDescription|comment)><com:values><com:value lang="nl">([^<]*)/.exec(blok)?.[1] ?? '';
  const bron = /<com:sourceName><com:values><com:value lang="nl">([^<]*)/.exec(blok)?.[1] ?? '';
  const werk: number[][] = [], omleiding: number[][] = [];
  const bbox: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const rec of blok.split('<sit:situationRecord ').slice(1)) {
    const doel = rec.startsWith('xsi:type="sit:ReroutingManagement"') ? omleiding : werk;
    const voegToe = (lijn: number[]) => {
      if (lijn.length < 2 || lijn.some((x) => !isFinite(x))) return;
      doel.push(lijn);
      if (doel === werk) for (let k = 0; k < lijn.length; k += 2) { bbox[0] = Math.min(bbox[0], lijn[k]); bbox[1] = Math.min(bbox[1], lijn[k + 1]); bbox[2] = Math.max(bbox[2], lijn[k]); bbox[3] = Math.max(bbox[3], lijn[k + 1]); }
    };
    for (const m of rec.matchAll(/<loc:posList>([^<]+)/g)) {
      const g = m[1].trim().split(/\s+/).map(Number);
      const lijn: number[] = [];
      for (let k = 0; k + 1 < g.length; k += 2) lijn.push(r5(g[k + 1]), r5(g[k])); // posList staat als lat lon
      voegToe(lijn);
    }
    for (const m of rec.matchAll(/<loc:latitude>([^<]+)<\/loc:latitude><loc:longitude>([^<]+)/g)) voegToe([r5(Number(m[2])), r5(Number(m[1]))]);
  }
  if (!werk.length) return null;
  return { id, soort: evenement ? 'evenement' : 'werk', omschrijving: ontsnap(notitie), bron: ontsnap(bron), van, tot, afsluiting: /ManagementType>(roadClosed|carriagewayClosures)</.test(blok), werk, omleiding, bbox };
}

// ---------- Afstand ----------
const M_PER_GRAAD = 111_320;
type V = [number, number];

/** Kleinste afstand (m) tussen twee lijnenverzamelingen; lijnen als [lon, lat, ...]. */
export function afstandLijnen(a: number[][], b: number[][], lat0: number): number {
  const kx = M_PER_GRAAD * Math.cos((lat0 * Math.PI) / 180);
  const naar = (l: number[]): V[] => { const o: V[] = []; for (let i = 0; i < l.length; i += 2) o.push([l[i] * kx, l[i + 1] * M_PER_GRAAD]); return o; };
  const A = a.map(naar), B = b.map(naar);
  const puntSeg = (p: V, s: V, e: V) => {
    const dx = e[0] - s[0], dy = e[1] - s[1], l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - s[0]) * dx + (p[1] - s[1]) * dy) / l2)) : 0;
    return Math.hypot(p[0] - s[0] - t * dx, p[1] - s[1] - t * dy);
  };
  const puntLijn = (p: V, l: V[]) => { let d = Infinity; if (l.length === 1) return Math.hypot(p[0] - l[0][0], p[1] - l[0][1]); for (let i = 1; i < l.length; i++) d = Math.min(d, puntSeg(p, l[i - 1], l[i])); return d; };
  let d = Infinity;
  for (const x of A) for (const y of B) {
    for (const p of x) d = Math.min(d, puntLijn(p, y));
    for (const p of y) d = Math.min(d, puntLijn(p, x));
  }
  return d;
}

/** Werken en evenementen binnen de straal (m) van de opgegeven lijnen die op of na de peildatum nog lopen. */
export function zoekWerken(situaties: NdwSituatie[], lijnen: LngLat[][], straal: number, vanaf: string): AnderWerk[] {
  const q = lijnen.filter((l) => l.length).map((l) => l.flat());
  if (!q.length) return [];
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
  for (const l of q) for (let i = 0; i < l.length; i += 2) { minLon = Math.min(minLon, l[i]); maxLon = Math.max(maxLon, l[i]); minLat = Math.min(minLat, l[i + 1]); maxLat = Math.max(maxLat, l[i + 1]); }
  const lat0 = (minLat + maxLat) / 2;
  const dLat = straal / M_PER_GRAAD, dLon = straal / (M_PER_GRAAD * Math.cos((lat0 * Math.PI) / 180));
  const binnen = (l: number[]) => { for (let i = 0; i < l.length; i += 2) if (l[i] >= minLon - dLon && l[i] <= maxLon + dLon && l[i + 1] >= minLat - dLat && l[i + 1] <= maxLat + dLat) return true; return false; };
  const uit: AnderWerk[] = [];
  for (const s of situaties) {
    if (s.tot < vanaf) continue;
    const raaktBbox = !(s.bbox[0] > maxLon + dLon || s.bbox[2] < minLon - dLon || s.bbox[1] > maxLat + dLat || s.bbox[3] < minLat - dLat);
    let afstand = raaktBbox ? afstandLijnen(s.werk, q, lat0) : Infinity;
    let viaOmleiding = false;
    if (afstand > straal) {
      // het werk zelf ligt verder weg, maar de omleiding ervan kan hier langs lopen
      const routes = s.omleiding.filter(binnen);
      const d = routes.length ? afstandLijnen(routes, q, lat0) : Infinity;
      if (d > Math.min(straal, 30)) continue;
      afstand = d; viaOmleiding = true;
    }
    uit.push({ id: s.id, soort: s.soort, omschrijving: s.omschrijving, bron: s.bron, van: s.van, tot: s.tot, afstand: Math.round(afstand), afsluiting: s.afsluiting, positie: [s.werk[0][0], s.werk[0][1]], viaOmleiding });
  }
  return uit.sort((a, b) => a.afstand - b.afstand).slice(0, 60);
}

/** Werk en evenementen binnen de straal (m) van een tracé die op of na de peildatum nog lopen, met het stuk tracé waar ze aan raken. */
export function werkenLangsTrace(situaties: NdwSituatie[], lijn: LngLat[], straal: number, vanaf: string): WerkLangsTrace[] {
  if (lijn.length < 2) return [];
  const q = [lijn.flat()], rd = lijn.map(naarRD);
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
  for (const [lon, lat] of lijn) { minLon = Math.min(minLon, lon); maxLon = Math.max(maxLon, lon); minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat); }
  const lat0 = (minLat + maxLat) / 2;
  const dLat = straal / M_PER_GRAAD, dLon = straal / (M_PER_GRAAD * Math.cos((lat0 * Math.PI) / 180));
  const uit: WerkLangsTrace[] = [];
  for (const s of situaties) {
    if (s.tot < vanaf) continue;
    if (s.bbox[0] > maxLon + dLon || s.bbox[2] < minLon - dLon || s.bbox[1] > maxLat + dLat || s.bbox[3] < minLat - dLat) continue;
    const afstand = afstandLijnen(s.werk, q, lat0);
    if (afstand > straal) continue;
    // het stuk tracé waar het werk langs ligt: de punten van het werk binnen bereik, geprojecteerd op het tracé
    let a = Infinity, b = -Infinity;
    for (const l of s.werk) for (let i = 0; i < l.length; i += 2) {
      const d = dichtstOpLijn(naarRD([l[i], l[i + 1]]) as XY, rd);
      if (d.afstand <= straal + 50) { a = Math.min(a, d.station); b = Math.max(b, d.station); }
    }
    if (a > b) {
      // het werk kruist het tracé tussen twee van zijn punten: neem het punt van het tracé dat er het dichtst bij ligt
      const eigen = s.werk.flatMap((l) => { const o: XY[] = []; for (let i = 0; i < l.length; i += 2) o.push(naarRD([l[i], l[i + 1]]) as XY); return o; });
      let best = { d: Infinity, st: 0 }, cum = 0;
      for (let i = 0; i < rd.length; i++) {
        if (i) cum += Math.hypot(rd[i][0] - rd[i - 1][0], rd[i][1] - rd[i - 1][1]);
        const d = eigen.length > 1 ? dichtstOpLijn(rd[i], eigen).afstand : Math.hypot(rd[i][0] - eigen[0][0], rd[i][1] - eigen[0][1]);
        if (d < best.d) best = { d, st: cum };
      }
      a = b = best.st;
    }
    uit.push({ id: s.id, soort: s.soort, omschrijving: s.omschrijving, bron: s.bron, van: s.van, tot: s.tot, afsluiting: s.afsluiting, afstand: Math.round(afstand), stationVan: Math.round(a), stationTot: Math.round(b) });
  }
  return uit.sort((x, y) => x.stationVan - y.stationVan).slice(0, 60);
}

// ---------- Ophalen en bewaren ----------
let index: Index | null = null;
let bezig: Promise<Index> | null = null;

async function ververs(): Promise<Index> {
  const res = await fetch(NDW_FEED, { headers: { 'User-Agent': 'verkeersplannen-app/0.1' }, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`NDW antwoordt met HTTP ${res.status}`);
  const xml = gunzipSync(Buffer.from(await res.arrayBuffer())).toString('utf8');
  const nieuw: Index = { ...leesNdw(xml), opgehaald: new Date().toISOString() };
  if (!nieuw.situaties.length) throw new Error('NDW-feed bevat geen werkzaamheden');
  mkdirSync(dirname(CACHE), { recursive: true });
  writeFileSync(CACHE, JSON.stringify(nieuw));
  return nieuw;
}

/** De index, zo nodig eerst opgehaald. Is NDW niet bereikbaar, dan de laatst bewaarde stand. */
export async function ndwIndex(): Promise<Index> {
  if (!index && existsSync(CACHE)) {
    try { index = JSON.parse(readFileSync(CACHE, 'utf8')) as Index; } catch { index = null; }
  }
  if (index && Date.now() - new Date(index.opgehaald).getTime() < VERVERSEN_MS) return index;
  bezig ??= ververs().finally(() => { bezig = null; });
  try {
    index = await bezig;
  } catch (e) {
    if (!index) throw e;
  }
  return index!;
}
