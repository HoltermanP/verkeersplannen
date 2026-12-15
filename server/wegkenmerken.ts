// Wegkenmerken voor een los verkeersplan: maximumsnelheid, bebouwde kom en wegcategorie uit de Wegkenmerkendatabase,
// gekoppeld aan het NWB-wegvak waar het werkvak langs ligt. Dezelfde bronnen en koppeling als bij het tracéplan.
import { Lijn, naarRD, type XY } from '../src/core/geo';
import { legeBrondata, BRON_NAAM, type NwbWegvak } from '../src/core/trace/brondata';
import { bboxVan, dichtstOpLijn, hoekTussen, type Bbox } from '../src/core/trace/ruimtelijk';
import { Bronindex, categorieUitWKD, isAutoweg } from '../src/core/trace/segmentatie';
import type { LngLat, Wegcategorie } from '../src/core/types';
import { haalNwb, wfs, WKD_LAAG } from './bronnen';

export interface Wegkenmerken {
  wegvak: { id: number; straat: string; eenrichting: boolean } | null;
  /** null = niet in de bron gevonden of bron niet bereikbaar (zie uitval). */
  snelheid: number | null;
  binnenKom: boolean | null;
  wegcategorie: Wegcategorie | null;
  /** Tekst van de wegcategorie in de bron, bijv. "erftoegangsweg binnen bebouwde kom". */
  wegcategorieTekst: string;
  /** Lagen die niet bereikbaar waren. */
  uitval: string[];
}

const ZOEK = 30;
const meest = <T,>(l: T[]): T | null => {
  const tel = new Map<T, number>();
  for (const x of l) tel.set(x, (tel.get(x) ?? 0) + 1);
  return [...tel.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};

export async function wegkenmerkenLangs(werkvak: LngLat[]): Promise<Wegkenmerken> {
  const rd = werkvak.map(naarRD) as XY[];
  const lijn = new Lijn(rd), L = rd.length >= 2 ? lijn.lengte : 0;
  const b = bboxVan(rd), ruim: Bbox = [b[0] - 80, b[1] - 80, b[2] + 80, b[3] + 80];
  const data = legeBrondata();
  data.nwb = await haalNwb(ruim);
  const uitval: string[] = [];
  const laag = async <T,>(sleutel: 'snelheid' | 'kom' | 'wegcategorie', l: { dienst: string; laag: string; lees: (f: never) => T[] }): Promise<T[]> => {
    try { return (await wfs(l.dienst, l.laag, ruim)).flatMap((f) => l.lees(f as never)); } catch { uitval.push(BRON_NAAM[sleutel]); return []; }
  };
  [data.snelheden, data.kommen, data.wegcategorie] = await Promise.all([laag('snelheid', WKD_LAAG.snelheid), laag('kom', WKD_LAAG.kom), laag('wegcategorie', WKD_LAAG.wegcategorie)]);
  const index = new Bronindex(data);

  // Het wegvak waar het werkvak langs ligt: per meetpunt het dichtstbijzijnde wegvak voor autoverkeer, bij een lijn ook ongeveer evenwijdig.
  const stations = L < 10 ? [L / 2] : Array.from({ length: 9 }, (_, i) => (L * (i + 1)) / 10);
  const treffers: { w: NwbWegvak; punt: XY }[] = [];
  for (const s of stations) {
    const p = lijn.punt(s);
    const kandidaten = index.nwb.rond(p, ZOEK).filter(isAutoweg).map((w) => ({ w, d: dichtstOpLijn(p, w.lijn) })).filter((x) => x.d.afstand <= ZOEK).sort((x, y) => x.d.afstand - y.d.afstand);
    const langs = L < 10 ? kandidaten : kandidaten.filter((x) => hoekTussen(lijn.richting(s), x.d.richting) <= 35);
    const k = langs[0] ?? kandidaten[0];
    if (k) treffers.push({ w: k.w, punt: k.d.punt });
  }
  if (!treffers.length) return { wegvak: null, snelheid: null, binnenKom: null, wegcategorie: null, wegcategorieTekst: '', uitval };
  const snelheden = treffers.map((t) => index.wkd(index.snelheid, t.w.id, t.punt)?.waarde).filter((x): x is number => typeof x === 'number');
  const cat = meest(treffers.map((t) => index.wkd(index.categorie, t.w.id, t.punt)?.waarde).filter((x): x is string => Boolean(x)));
  const hoofd = meest(treffers.map((t) => t.w))!;
  return {
    wegvak: { id: hoofd.id, straat: hoofd.straat, eenrichting: hoofd.rijrichting === 'H' || hoofd.rijrichting === 'T' },
    // langs het werkvak geldt de laagste snelheid niet zonder meer: neem de meest voorkomende
    snelheid: meest(snelheden),
    binnenKom: uitval.includes(BRON_NAAM.kom) ? null : meest(treffers.map((t) => index.wkd(index.kom, t.w.id, t.punt) !== null)),
    wegcategorie: cat ? categorieUitWKD(cat) : null,
    wegcategorieTekst: cat ?? '',
    uitval,
  };
}
