import type { LngLat } from '../core';

/** PDOK-diensten (open data, CORS toegestaan). */
export const PDOK = {
  locatieserver: 'https://api.pdok.nl/bzk/locatieserver/search/v3_1',
  bgt: 'https://api.pdok.nl/lv/bgt/ogc/v1/collections',
  nwb: 'https://api.pdok.nl/rws/nationaal-wegenbestand-wegen/ogc/v1/collections',
  bag: 'https://api.pdok.nl/kadaster/bag/ogc/v2/collections',
  bestuurlijk: 'https://api.pdok.nl/kadaster/bestuurlijkegebieden/ogc/v1/collections',
};

export const ONDERGRONDEN = {
  brt: { naam: 'Kaart (BRT)', url: 'https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/standaard/EPSG:3857/{z}/{x}/{y}.png', max: 19, attributie: 'Kaartgegevens © Kadaster (BRT), CC BY 4.0' },
  grijs: { naam: 'Kaart grijs', url: 'https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/grijs/EPSG:3857/{z}/{x}/{y}.png', max: 19, attributie: 'Kaartgegevens © Kadaster (BRT), CC BY 4.0' },
  luchtfoto: { naam: 'Luchtfoto', url: 'https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg', max: 21, attributie: 'Luchtfoto © Beeldmateriaal Nederland, CC BY 4.0' },
  bgt: { naam: 'BGT', url: 'https://service.pdok.nl/lv/bgt/wmts/v1_0/standaardvisualisatie/EPSG:3857/{z}/{x}/{y}.png', max: 22, attributie: 'BGT © Kadaster/bronhouders, CC BY 4.0' },
} as const;
export type Ondergrond = keyof typeof ONDERGRONDEN;

export interface LocatieResultaat {
  id: string;
  weergavenaam: string;
  type: string;
  centroide: LngLat;
  gemeentenaam?: string;
  gemeentecode?: string;
  provincienaam?: string;
  woonplaatsnaam?: string;
  straatnaam?: string;
}

function parsePunt(wkt?: string): LngLat | null {
  const m = wkt?.match(/POINT\(([-\d.]+) ([-\d.]+)\)/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

type LsDoc = Record<string, string>;
const naarResultaat = (d: LsDoc): LocatieResultaat => ({
  id: d.id, weergavenaam: d.weergavenaam, type: d.type, centroide: parsePunt(d.centroide_ll) ?? [5.3, 52.1],
  gemeentenaam: d.gemeentenaam, gemeentecode: d.gemeentecode, provincienaam: d.provincienaam, woonplaatsnaam: d.woonplaatsnaam, straatnaam: d.straatnaam,
});

export async function zoekLocatie(q: string, filter?: string): Promise<LocatieResultaat[]> {
  if (q.trim().length < 2) return [];
  const u = new URL(`${PDOK.locatieserver}/free`);
  u.searchParams.set('q', q);
  u.searchParams.set('rows', '8');
  u.searchParams.set('fl', 'id,weergavenaam,type,centroide_ll,gemeentenaam,gemeentecode,provincienaam,woonplaatsnaam,straatnaam');
  if (filter) u.searchParams.set('fq', filter);
  const r = await fetch(u);
  if (!r.ok) throw new Error('PDOK Locatieserver niet bereikbaar');
  const j = await r.json();
  return (j.response?.docs ?? []).map(naarResultaat);
}

export async function omgekeerd(p: LngLat): Promise<LocatieResultaat | null> {
  const u = new URL(`${PDOK.locatieserver}/reverse`);
  u.searchParams.set('lat', String(p[1]));
  u.searchParams.set('lon', String(p[0]));
  u.searchParams.set('rows', '1');
  u.searchParams.set('type', 'adres');
  u.searchParams.set('fl', '*');
  const r = await fetch(u);
  if (!r.ok) return null;
  const d = (await r.json()).response?.docs?.[0];
  if (!d) return null;
  // reverse geeft niet altijd alle velden: haal het object op via lookup
  const l = new URL(`${PDOK.locatieserver}/lookup`);
  l.searchParams.set('id', d.id);
  l.searchParams.set('fl', '*');
  const r2 = await fetch(l);
  const d2 = r2.ok ? (await r2.json()).response?.docs?.[0] : null;
  return naarResultaat({ ...d, ...(d2 ?? {}) });
}

export interface Feature<P = Record<string, unknown>> {
  type: 'Feature';
  id?: string | number;
  properties: P;
  geometry: { type: string; coordinates: unknown };
}

export async function ogcItems<P = Record<string, unknown>>(basis: string, collectie: string, bbox: [number, number, number, number], max = 3000): Promise<Feature<P>[]> {
  let url: string | null = `${basis}/${collectie}/items?f=json&limit=1000&bbox=${bbox.map((x) => x.toFixed(7)).join(',')}`;
  const out: Feature<P>[] = [];
  while (url && out.length < max) {
    const r: Response = await fetch(url);
    if (!r.ok) throw new Error(`${collectie}: HTTP ${r.status}`);
    const j: { features?: Feature<P>[]; links?: { rel: string; href: string }[] } = await r.json();
    out.push(...(j.features ?? []));
    url = (j.links ?? []).find((l) => l.rel === 'next')?.href ?? null;
  }
  return out;
}
