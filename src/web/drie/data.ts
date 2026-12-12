// Echte omgevingsdata voor de 3D-weergave, alles in RD (EPSG:28992) en NAP:
//  - gebouwen met dakvormen: 3DBAG (LoD 2.2, TU Delft/Kadaster)
//  - maaiveld en boomhoogtes: AHN (DTM en DSM, PDOK WCS)
//  - verharding, groen, water, bomen, lichtmasten: BGT (PDOK OGC API)
//  - luchtfoto: Beeldmateriaal Nederland (PDOK WMS)
import { fromArrayBuffer } from 'geotiff';
import { PDOK } from '../pdok';

export type XY = [number, number];
export interface Extent { minx: number; miny: number; maxx: number; maxy: number }

export interface BgtVlak {
  laag: string;
  functie: string;
  voorkomen: string;
  plus: string;
  ringen: XY[][]; // buitenring + gaten
}
export interface BgtPunt { soort: string; p: XY }
export interface BgtLijn { soort: string; pts: XY[] }

export interface PandVlak {
  type: 'muur' | 'dak';
  buitenmuur: boolean;
  helling: number; // graden, alleen dak
  ringen: [number, number, number][][]; // RD x, y, NAP z
}
export interface Pand {
  id: string;
  bouwjaar: number;
  maaiveld: number;
  goot: number; // NAP-hoogte onderkant dak
  vlakken: PandVlak[];
}

export class Hoogteraster {
  constructor(readonly e: Extent, readonly w: number, readonly h: number, readonly dtm: Float32Array, readonly dsm: Float32Array | null, readonly mediaan: number) {}
  private pak(a: Float32Array, x: number, y: number): number {
    const fx = Math.min(this.w - 1.001, Math.max(0, ((x - this.e.minx) / (this.e.maxx - this.e.minx)) * this.w - 0.5));
    const fy = Math.min(this.h - 1.001, Math.max(0, ((this.e.maxy - y) / (this.e.maxy - this.e.miny)) * this.h - 0.5));
    const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    const i = iy * this.w + ix;
    return (a[i] * (1 - tx) + a[i + 1] * tx) * (1 - ty) + (a[i + this.w] * (1 - tx) + a[i + this.w + 1] * tx) * ty;
  }
  /** Maaiveldhoogte (m NAP). */
  maaiveld(x: number, y: number): number { return this.pak(this.dtm, x, y); }
  /** Hoogte van wat er op het maaiveld staat (boomkruin), hoogste waarde binnen straal r. */
  objecthoogte(x: number, y: number, r = 2): number | null {
    if (!this.dsm) return null;
    let best = -Infinity;
    for (let dx = -r; dx <= r; dx += 0.5) for (let dy = -r; dy <= r; dy += 0.5) {
      if (dx * dx + dy * dy > r * r) continue;
      const v = this.pak(this.dsm, x + dx, y + dy) - this.pak(this.dtm, x + dx, y + dy);
      if (v > best && v < 60) best = v;
    }
    return best > 0 ? best : null;
  }
}

/** Tegel (i, j) van 2 x 2, geteld vanaf linksonder. */
export interface Luchtfototegel { i: number; j: number; w: number; h: number; url: string }

export interface Situatie {
  extent: Extent;
  hoogte: Hoogteraster;
  vlakken: BgtVlak[];
  punten: BgtPunt[];
  lijnen: BgtLijn[];
  panden: Pand[];
  luchtfoto: Luchtfototegel[];
  meldingen: string[];
}

const RD = 'http://www.opengis.net/def/crs/EPSG/0/28992';

async function bgt(collectie: string, e: Extent): Promise<{ properties: Record<string, unknown>; geometry: { type: string; coordinates: unknown } }[]> {
  let url: string | null = `${PDOK.bgt}/${collectie}/items?f=json&limit=1000&crs=${encodeURIComponent(RD)}&bbox-crs=${encodeURIComponent(RD)}&bbox=${e.minx},${e.miny},${e.maxx},${e.maxy}`;
  const out = [];
  while (url && out.length < 8000) {
    const r: Response = await fetch(url);
    if (!r.ok) throw new Error(`BGT ${collectie}: HTTP ${r.status}`);
    const j = await r.json();
    out.push(...(j.features ?? []));
    url = (j.links ?? []).find((l: { rel: string }) => l.rel === 'next')?.href ?? null;
  }
  // alleen de actuele, bestaande objecten op maaiveldniveau
  return out.filter((f) => !f.properties.eind_registratie && (f.properties.status ?? 'bestaand') === 'bestaand' && Number(f.properties.relatieve_hoogteligging ?? 0) === 0);
}

const tekst = (v: unknown) => (v == null ? '' : String(v));

async function ahn(coverage: string, e: Extent, w: number, h: number): Promise<Float32Array> {
  const url = `https://service.pdok.nl/rws/ahn/wcs/v1_0?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=${coverage}&FORMAT=image/tiff` +
    `&SUBSET=x(${e.minx},${e.maxx})&SUBSET=y(${e.miny},${e.maxy})&SCALESIZE=x(${w}),y(${h})`;
  const r = await fetch(url);
  if (!r.ok || !(r.headers.get('content-type') ?? '').includes('tiff')) throw new Error(`AHN ${coverage}: HTTP ${r.status}`);
  const tiff = await fromArrayBuffer(await r.arrayBuffer());
  const img = await tiff.getImage();
  if (img.getWidth() !== w || img.getHeight() !== h) throw new Error(`AHN ${coverage}: onverwachte rastergrootte`);
  const [band] = (await img.readRasters()) as unknown as [ArrayLike<number>];
  return Float32Array.from(band);
}

/** Vul gaten (gebouwen, water) vanuit de omgeving en strijk ruis glad. */
function vulEnGlad(a: Float32Array, w: number, h: number): { mediaan: number } {
  const geldig = (v: number) => v > -100 && v < 1000;
  const waarden = Array.from(a).filter(geldig).sort((x, y) => x - y);
  const mediaan = waarden.length ? waarden[Math.floor(waarden.length / 2)] : 0;
  let open = 0;
  for (let i = 0; i < a.length; i++) if (!geldig(a[i])) { a[i] = NaN; open++; }
  for (let ronde = 0; open > 0 && ronde < 400; ronde++) {
    const kopie = a.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!isNaN(kopie[i])) continue;
      let s = 0, n = 0;
      if (x > 0 && !isNaN(kopie[i - 1])) { s += kopie[i - 1]; n++; }
      if (x < w - 1 && !isNaN(kopie[i + 1])) { s += kopie[i + 1]; n++; }
      if (y > 0 && !isNaN(kopie[i - w])) { s += kopie[i - w]; n++; }
      if (y < h - 1 && !isNaN(kopie[i + w])) { s += kopie[i + w]; n++; }
      if (n) { a[i] = s / n; open--; }
    }
  }
  for (let i = 0; i < a.length; i++) if (isNaN(a[i])) a[i] = mediaan;
  for (let ronde = 0; ronde < 2; ronde++) {
    const k = a.slice();
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      a[i] = (k[i] * 4 + (k[i - 1] + k[i + 1] + k[i - w] + k[i + w]) * 2 + k[i - w - 1] + k[i - w + 1] + k[i + w - 1] + k[i + w + 1]) / 16;
    }
  }
  return { mediaan };
}

interface CityFeature {
  id: string;
  vertices: [number, number, number][];
  CityObjects: Record<string, {
    type: string;
    attributes?: Record<string, unknown>;
    geometry?: { lod: string; type: string; boundaries: number[][][][]; semantics?: { surfaces: { type: string; on_footprint_edge?: boolean; b3_hellingshoek?: number }[]; values: number[][] } }[];
  }>;
}

async function panden3dbag(e: Extent, voortgang: (t: string) => void): Promise<Pand[]> {
  let url: string | null = `https://api.3dbag.nl/collections/pand/items?bbox=${e.minx},${e.miny},${e.maxx},${e.maxy}&limit=100`;
  const out: Pand[] = [];
  const gezien = new Set<string>();
  for (let pagina = 0; url && pagina < 60; pagina++) {
    const r: Response = await fetch(url);
    if (!r.ok) throw new Error(`3DBAG: HTTP ${r.status}`);
    const j: { features: CityFeature[]; metadata: { transform: { scale: number[]; translate: number[] } }; links: { rel: string; href: string }[]; numberMatched?: number } = await r.json();
    const { scale: s, translate: t } = j.metadata.transform;
    for (const f of j.features ?? []) {
      if (gezien.has(f.id)) continue;
      gezien.add(f.id);
      const hoofd = f.CityObjects[f.id];
      const at = hoofd?.attributes ?? {};
      if (at.b3_kas_warenhuis) continue;
      const punt = (i: number): [number, number, number] => { const v = f.vertices[i]; return [v[0] * s[0] + t[0], v[1] * s[1] + t[1], v[2] * s[2] + t[2]]; };
      const vlakken: PandVlak[] = [];
      for (const [naam, deel] of Object.entries(f.CityObjects)) {
        if (naam === f.id || !deel.geometry?.length) continue;
        const g = deel.geometry.find((x) => x.lod === '2.2') ?? deel.geometry[deel.geometry.length - 1];
        if (g.type !== 'Solid') continue;
        g.boundaries.forEach((schil, si) => schil.forEach((vlak, vi) => {
          const sem = g.semantics?.surfaces[g.semantics.values[si]?.[vi]];
          if (!sem || sem.type === 'GroundSurface') return;
          vlakken.push({ type: sem.type === 'RoofSurface' ? 'dak' : 'muur', buitenmuur: sem.on_footprint_edge !== false, helling: sem.b3_hellingshoek ?? 0, ringen: vlak.map((ring) => ring.map(punt)) });
        }));
      }
      if (!vlakken.length) continue;
      const maaiveld = Number(at.b3_h_maaiveld ?? 0);
      out.push({ id: f.id, bouwjaar: Number(at.oorspronkelijkbouwjaar ?? 1970), maaiveld, goot: Number(at.b3_h_dak_min ?? maaiveld + 3), vlakken });
    }
    voortgang(`Gebouwen (3DBAG): ${out.length}${j.numberMatched ? ' van ' + j.numberMatched : ''}`);
    url = j.links?.find((l) => l.rel === 'next')?.href ?? null;
    if (!j.features?.length) break;
  }
  return out;
}

const cache = new Map<string, Promise<Situatie>>();

export function laadSituatie(e: Extent, voortgang: (t: string) => void): Promise<Situatie> {
  const sleutel = [e.minx, e.miny, e.maxx, e.maxy].join(',');
  if (!cache.has(sleutel)) {
    const p = laad(e, voortgang);
    p.catch(() => cache.delete(sleutel));
    cache.set(sleutel, p);
  }
  return cache.get(sleutel)!;
}

async function laad(e: Extent, voortgang: (t: string) => void): Promise<Situatie> {
  const meldingen: string[] = [];
  const probeer = async <T,>(naam: string, f: () => Promise<T>, terugval: T): Promise<T> => {
    try { return await f(); } catch (err) { meldingen.push(`${naam} niet geladen (${(err as Error).message})`); return terugval; }
  };
  voortgang('Hoogtebestand (AHN), BGT en gebouwen ophalen...');
  const w = Math.round(e.maxx - e.minx), h = Math.round(e.maxy - e.miny); // raster van 1 m

  const hoogteP = (async () => {
    const [dtm, dsm] = await Promise.all([
      probeer('AHN maaiveld', () => ahn('dtm_05m', e, w, h), null as Float32Array | null),
      probeer('AHN oppervlak', () => ahn('dsm_05m', e, w, h), null as Float32Array | null),
    ]);
    const d = dtm ?? new Float32Array(w * h);
    const { mediaan } = dtm ? vulEnGlad(d, w, h) : { mediaan: 0 };
    if (dsm) for (let i = 0; i < dsm.length; i++) if (!(dsm[i] > -100 && dsm[i] < 1000)) dsm[i] = d[i];
    return new Hoogteraster(e, w, h, d, dsm, mediaan);
  })();

  const vlakLagen = ['wegdeel', 'ondersteunendwegdeel', 'begroeidterreindeel', 'onbegroeidterreindeel', 'waterdeel', 'ondersteunendwaterdeel', 'scheiding_vlak'];
  const vlakkenP = Promise.all(vlakLagen.map((laag) => probeer(`BGT ${laag}`, async () => {
    const out: BgtVlak[] = [];
    for (const f of await bgt(laag, e)) {
      const p = f.properties;
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates as XY[][]] : f.geometry.type === 'MultiPolygon' ? (f.geometry.coordinates as XY[][][]) : [];
      for (const ringen of polys) out.push({ laag, functie: tekst(p.functie ?? p.type), voorkomen: tekst(p.fysiek_voorkomen), plus: tekst(p.plus_fysiek_voorkomen), ringen });
    }
    return out;
  }, [] as BgtVlak[]))).then((x) => x.flat());

  const puntLagen = ['vegetatieobject_punt', 'paal', 'bak'];
  const puntenP = Promise.all(puntLagen.map((laag) => probeer(`BGT ${laag}`, async () =>
    (await bgt(laag, e)).filter((f) => f.geometry.type === 'Point').map((f): BgtPunt => ({ soort: tekst(f.properties.plus_type) || tekst(f.properties.type), p: f.geometry.coordinates as XY })),
  [] as BgtPunt[]))).then((x) => x.flat());

  const lijnenP = probeer('BGT scheiding', async () => {
    const out: BgtLijn[] = [];
    for (const f of await bgt('scheiding_lijn', e)) {
      const lijnen = f.geometry.type === 'LineString' ? [f.geometry.coordinates as XY[]] : f.geometry.type === 'MultiLineString' ? (f.geometry.coordinates as XY[][]) : [];
      for (const pts of lijnen) out.push({ soort: tekst(f.properties.type), pts });
    }
    return out;
  }, [] as BgtLijn[]);

  const pandenP = probeer('Gebouwen (3DBAG)', () => panden3dbag(e, voortgang), [] as Pand[]);

  const [hoogte, vlakken, punten, lijnen, panden] = await Promise.all([hoogteP, vlakkenP, puntenP, lijnenP, pandenP]);
  // luchtfoto in 2 x 2 tegels (de WMS levert maximaal 2048 pixels per zijde)
  const luchtfoto: Luchtfototegel[] = [];
  // vierkante pixels en niet fijner dan 8 cm, anders levert de WMS een leeg beeld
  const pix = Math.max(0.08, w / 2 / 2048, h / 2 / 2048);
  const tw = Math.round(w / 2 / pix), th = Math.round(h / 2 / pix);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const x0 = e.minx + (i * w) / 2, y0 = e.miny + (j * h) / 2;
    luchtfoto.push({ i, j, w: tw, h: th, url: `https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Actueel_orthoHR&STYLES=&CRS=EPSG:28992` +
      `&BBOX=${x0},${y0},${x0 + w / 2},${y0 + h / 2}&WIDTH=${tw}&HEIGHT=${th}&FORMAT=image/jpeg` });
  }
  return { extent: e, hoogte, vlakken, punten, lijnen, panden, luchtfoto, meldingen };
}
