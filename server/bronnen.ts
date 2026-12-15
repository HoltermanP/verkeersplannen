// Ophalen van brondata voor een tracé: NWB en BGT bij PDOK, snelheden, komgrenzen en wegcategorie uit de
// Wegkenmerkendatabase (WFS van Rijkswaterstaat), bushaltes, scholen en zorg uit OpenStreetMap.
// Valt een bron uit, dan wordt dat per stuk tracé vastgelegd (uitval); de verwerking zet die wegvakken op
// "handmatig beoordelen". Er wordt niets geschat.
import { bgtFunctieNaarStrook } from '../src/core/dwarsprofiel';
import { Lijn, naarRD, naarWGS, type XY } from '../src/core/geo';
import { BRON_NAAM, legeBrondata, type BgtVlak, type Brondata, type Bronsleutel, type NwbWegvak, type Poi, type WkdKenmerk } from '../src/core/trace/brondata';
import { bboxVan, deelLijn, type Bbox } from '../src/core/trace/ruimtelijk';
import type { Wegbeheerdersoort } from '../src/core/types';

// De adressen zijn instelbaar, bijvoorbeeld om uitval van een bron na te bootsen of een eigen kopie te gebruiken.
const PDOK_NWB = process.env.VP_BRON_NWB ?? 'https://api.pdok.nl/rws/nationaal-wegenbestand-wegen/ogc/v1/collections';
const PDOK_BGT = process.env.VP_BRON_BGT ?? 'https://api.pdok.nl/lv/bgt/ogc/v1/collections';
const RWS = process.env.VP_BRON_RWS ?? 'https://geo.rijkswaterstaat.nl/services/ogc/gdr';
const CRS_RD = 'http://www.opengis.net/def/crs/EPSG/0/28992';
const STUK = 400; // m tracé per bevraging
const MARGE = { nwb: 80, bgt: 30, wkd: 80 };

interface Feature { properties: Record<string, string | number | null>; geometry: { type: string; coordinates: unknown } | null }

async function haalJson(url: string, pogingen = 2): Promise<{ features?: Feature[]; links?: { rel: string; href: string }[]; numberMatched?: number }> {
  let laatste: Error = new Error('onbekende fout');
  for (let i = 0; i < pogingen; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = JSON.parse(await r.text());
      if (!Array.isArray(j.features)) throw new Error('antwoord zonder features');
      return j;
    } catch (e) {
      const m = (e as Error).message;
      laatste = new Error((e as Error).name === 'TimeoutError' ? 'geen antwoord binnen 30 s' : m.startsWith('Unexpected token') ? 'geen JSON (storing)' : m === 'fetch failed' ? 'geen verbinding' : m);
    }
  }
  throw laatste;
}

export async function ogc(basis: string, collectie: string, b: Bbox): Promise<Feature[]> {
  let url: string | null = `${basis}/${collectie}/items?f=json&limit=1000&bbox=${b.map((x) => x.toFixed(1)).join(',')}&bbox-crs=${encodeURIComponent(CRS_RD)}&crs=${encodeURIComponent(CRS_RD)}`;
  const uit: Feature[] = [];
  while (url && uit.length < 20_000) {
    const j = await haalJson(url);
    uit.push(...(j.features ?? []));
    url = (j.links ?? []).find((l) => l.rel === 'next')?.href ?? null;
  }
  return uit;
}

export async function wfs(dienst: string, laag: string, b: Bbox): Promise<Feature[]> {
  const uit: Feature[] = [];
  for (let start = 0; start < 50_000; start += 2000) {
    const j = await haalJson(`${RWS}/${dienst}/ows?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:28992&count=2000&startIndex=${start}&typeNames=${dienst}:${laag}&bbox=${b.map((x) => x.toFixed(1)).join(',')},EPSG:28992`);
    uit.push(...(j.features ?? []));
    if ((j.features ?? []).length < 2000) break;
  }
  return uit;
}

const r2 = (p: number[]): XY => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100];
function lijnen(g: Feature['geometry']): XY[][] {
  if (!g) return [];
  if (g.type === 'LineString') return [(g.coordinates as number[][]).map(r2)];
  if (g.type === 'MultiLineString') return (g.coordinates as number[][][]).map((l) => l.map(r2));
  return [];
}
function vlakken(g: Feature['geometry']): XY[][][] {
  if (!g) return [];
  if (g.type === 'Polygon') return [(g.coordinates as number[][][]).map((r) => r.map(r2))];
  if (g.type === 'MultiPolygon') return (g.coordinates as number[][][][]).map((p) => p.map((r) => r.map(r2)));
  return [];
}

/** Voer taken uit met een beperkt aantal tegelijk. */
async function metLimiet<T>(taken: (() => Promise<T>)[], tegelijk = 6): Promise<T[]> {
  const uit: T[] = new Array(taken.length);
  let volgende = 0;
  await Promise.all(Array.from({ length: Math.min(tegelijk, taken.length) }, async () => {
    while (volgende < taken.length) { const i = volgende++; uit[i] = await taken[i](); }
  }));
  return uit;
}

const tekst = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
function nwbUitFeature(f: Feature): NwbWegvak[] {
  const p = f.properties;
  const l = lijnen(f.geometry).flat();
  return l.length < 2 ? [] : [{
    id: Number(p.wvk_id), lijn: l, straat: tekst(p.stt_naam), gemeente: tekst(p.gme_naam), beheerderSoort: (tekst(p.wegbehsrt) || 'onbekend') as Wegbeheerdersoort,
    beheerderNaam: tekst(p.wegbehnaam), bst: tekst(p.bst_code), frc: tekst(p.frc), jteBegin: Number(p.jte_id_beg), jteEind: Number(p.jte_id_end),
  }];
}
/** Alle NWB-wegvakken binnen een rechthoek (RD), bijvoorbeeld om een route langs de weg te zoeken. */
export async function haalNwb(b: Bbox): Promise<NwbWegvak[]> {
  const uit = new Map<number, NwbWegvak>();
  for (const f of await ogc(PDOK_NWB, 'wegvakken', b)) for (const w of nwbUitFeature(f)) uit.set(w.id, w);
  return [...uit.values()];
}

/** Voert een Overpass-query uit en geeft de elementen terug (in de server: de bestaande proxy /api/osm). */
export type OsmVraag = (query: string) => Promise<{ type?: string; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] }[]>;

export async function haalBrondata(traceRD: XY[], osm: OsmVraag, voortgang: (tekst: string) => void = () => {}): Promise<Brondata> {
  const data = legeBrondata();
  data.opgehaald = new Date().toISOString();
  const lijn = new Lijn(traceRD);
  const L = lijn.lengte;
  const n = Math.max(1, Math.ceil(L / STUK));
  const stukken = Array.from({ length: n }, (_, i) => {
    const van = (L * i) / n, tot = (L * (i + 1)) / n;
    return { van, tot, bbox: bboxVan(deelLijn(lijn.pts, van, tot)) };
  });
  const ruim = (b: Bbox, m: number): Bbox => [b[0] - m, b[1] - m, b[2] + m, b[3] + m];

  // Per bron en per stuk: ophalen, bij een fout de uitval voor dat stuk vastleggen.
  async function perStuk<T>(bron: Bronsleutel, marge: number, haal: (b: Bbox) => Promise<Feature[]>, verwerk: (f: Feature) => T[], sleutel: (x: T) => string): Promise<T[]> {
    const gezien = new Map<string, T>();
    const resultaten = await metLimiet(stukken.map((s) => async () => {
      try { return { s, fs: await haal(ruim(s.bbox, marge)) }; } catch (e) { return { s, fout: (e as Error).message }; }
    }));
    for (const r of resultaten) {
      if ('fout' in r) {
        const vorige = data.uitval.find((u) => u.bron === bron && Math.abs(u.tot - r.s.van) < 1 && u.tekst === r.fout);
        if (vorige) vorige.tot = r.s.tot; else data.uitval.push({ bron, van: r.s.van, tot: r.s.tot, tekst: r.fout! });
      } else for (const f of r.fs) for (const x of verwerk(f)) gezien.set(sleutel(x), x);
    }
    voortgang(`${BRON_NAAM[bron]}: ${gezien.size} objecten${data.uitval.some((u) => u.bron === bron) ? ' (deels niet bereikbaar)' : ''}`);
    return [...gezien.values()];
  }

  const str = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
  const wkd = <T,>(veld: string, lees: (v: string) => T | null) => (f: Feature): WkdKenmerk<T>[] => {
    const w = lees(str(f.properties[veld]));
    return w === null ? [] : lijnen(f.geometry).map((l) => ({ wvk: Number(f.properties.wvk_id), lijn: l, waarde: w }));
  };
  const wkdSleutel = (k: WkdKenmerk<unknown>) => `${k.wvk}|${k.lijn[0]}|${k.lijn[k.lijn.length - 1]}|${k.waarde}`;

  [data.nwb, data.bgt, data.snelheden, data.kommen, data.wegcategorie, data.pois] = await Promise.all([
    perStuk<NwbWegvak>('nwb', MARGE.nwb, (b) => ogc(PDOK_NWB, 'wegvakken', b), nwbUitFeature, (w) => String(w.id)),
    perStuk<BgtVlak>('bgt', MARGE.bgt, async (b) => {
      const [wd, owd] = await Promise.all([ogc(PDOK_BGT, 'wegdeel', b), ogc(PDOK_BGT, 'ondersteunendwegdeel', b)]);
      return [...wd.map((f) => ({ ...f, properties: { ...f.properties, _c: 'wegdeel' } })), ...owd.map((f) => ({ ...f, properties: { ...f.properties, _c: 'ondersteunendwegdeel' } }))];
    }, (f) => {
      const p = f.properties;
      if (p.eind_registratie || (p.status ?? 'bestaand') !== 'bestaand') return [];
      const strook = bgtFunctieNaarStrook(str(p.functie), p._c as 'wegdeel' | 'ondersteunendwegdeel');
      return vlakken(f.geometry).map((ringen) => ({ strook, functie: str(p.functie), ringen }));
    }, (v) => `${v.functie}|${v.ringen[0][0]}|${v.ringen[0].length}|${v.ringen[0][Math.floor(v.ringen[0].length / 2)]}`),
    perStuk<WkdKenmerk<number>>('snelheid', MARGE.wkd, (b) => wfs('maximum_snelheden_wegen', 'maximum_snelheden_per_wegvak', b), wkd('maxshd', (v) => { const x = parseInt(v, 10); return isNaN(x) || x <= 0 ? null : x; }), wkdSleutel),
    perStuk<WkdKenmerk<string>>('kom', MARGE.wkd, (b) => wfs('wkd_wegkenmerkendatabase', 'komgrenzen', b), wkd('kom_plaats', (v) => v || 'kom'), wkdSleutel),
    perStuk<WkdKenmerk<string>>('wegcategorie', MARGE.wkd, (b) => wfs('wkd_wegkenmerkendatabase', 'wegcategorisering', b), wkd('weg_cat', (v) => v || null), wkdSleutel),
    haalPois(traceRD, L, osm, data, voortgang),
  ]);
  return data;
}

/** Bushaltes, scholen en zorginstellingen uit OpenStreetMap, via de bestaande Overpass-proxy van de server. */
async function haalPois(traceRD: XY[], L: number, osm: OsmVraag, data: Brondata, voortgang: (t: string) => void): Promise<Poi[]> {
  const b = bboxVan(traceRD);
  const [w, z] = naarWGS([b[0] - 350, b[1] - 350]), [o, nrd] = naarWGS([b[2] + 350, b[3] + 350]);
  const vak = `${z.toFixed(5)},${w.toFixed(5)},${nrd.toFixed(5)},${o.toFixed(5)}`;
  const query = `[out:json][timeout:40];(node["highway"="bus_stop"](${vak});nwr["amenity"~"^(school|kindergarten|childcare|college)$"](${vak});nwr["amenity"~"^(hospital|clinic|nursing_home)$"](${vak});nwr["social_facility"="nursing_home"](${vak}););out tags center;rel["route"~"^(bus|trolleybus)$"](${vak});way(r)["highway"](${vak});out geom;`;
  try {
    const elementen = await osm(query);
    const pois: Poi[] = [];
    for (const e of elementen) {
      if (e.type === 'way' && e.geometry && e.tags?.highway) { data.busroutes.push(e.geometry.map((g) => naarRD([g.lon, g.lat]).map((x) => Math.round(x * 10) / 10) as XY)); continue; }
      const lon = e.lon ?? e.center?.lon, lat = e.lat ?? e.center?.lat, t = e.tags ?? {};
      if (lon === undefined || lat === undefined) continue;
      const soort = t.highway === 'bus_stop' ? 'bushalte' as const : /school|kindergarten|childcare|college/.test(t.amenity ?? '') ? 'school' as const : 'zorginstelling' as const;
      const naam = t.name ?? { bushalte: 'Bushalte', school: t.amenity === 'school' ? 'School' : 'Kinderopvang/onderwijs', zorginstelling: 'Zorginstelling' }[soort];
      pois.push({ soort, naam, positie: naarRD([lon, lat]).map((x) => Math.round(x * 10) / 10) as XY, bron: 'OpenStreetMap' });
    }
    voortgang(`${BRON_NAAM.osm}: ${pois.length} haltes, scholen en zorginstellingen, ${data.busroutes.length} wegen met een buslijn`);
    return pois;
  } catch (e) {
    data.uitval.push({ bron: 'osm', van: 0, tot: L, tekst: (e as Error).message });
    voortgang(`${BRON_NAAM.osm}: niet bereikbaar`);
    return [];
  }
}
