// Maakt het testtracé: een sleuf langs de Zuiderzeestraatweg van Hattemerbroek (gemeente Oldebroek) naar Hattem,
// 3,6 km, langs drie rotondes. De route volgt het NWB; de sleuf ligt een vaste afstand rechts van de wegas.
// Gebruik: npx tsx scripts/maak-testtrace.ts   (schrijft tests/fixtures/testtrace-hattem.geojson, RD New)
import { writeFileSync } from 'node:fs';
import { ogc } from '../server/bronnen';
import { Lijn, type XY } from '../src/core/geo';

const VAN: XY = [197150, 498110], NAAR: XY = [200700, 499590];
const OFFSET = Number(process.argv[2] ?? 6); // m rechts van de wegas
const fs = await ogc('https://api.pdok.nl/rws/nationaal-wegenbestand-wegen/ogc/v1/collections', 'wegvakken', [196800, 497700, 201100, 500400]);
interface Kant { naar: number; lijn: XY[]; l: number; naam: string }
const graaf = new Map<number, Kant[]>();
const knoop = new Map<number, XY>();
for (const f of fs) {
  const p = f.properties as Record<string, string | number>;
  if (['FP', 'VP', 'RP'].includes(String(p.bst_code))) continue;
  const g = f.geometry as { type: string; coordinates: number[][] | number[][][] };
  const lijn = (g.type === 'MultiLineString' ? (g.coordinates as number[][][]).flat() : g.coordinates) as XY[];
  const l = new Lijn(lijn).lengte, a = Number(p.jte_id_beg), b = Number(p.jte_id_end);
  knoop.set(a, lijn[0]); knoop.set(b, lijn[lijn.length - 1]);
  const voeg = (van: number, naar: number, ln: XY[]) => graaf.set(van, [...(graaf.get(van) ?? []), { naar, lijn: ln, l, naam: String(p.stt_naam) }]);
  if (p.rijrichtng !== 'T') voeg(a, b, lijn);
  if (p.rijrichtng !== 'H') voeg(b, a, [...lijn].reverse());
}
const dichtst = (q: XY) => [...knoop].reduce((x, y) => (Math.hypot(x[1][0] - q[0], x[1][1] - q[1]) <= Math.hypot(y[1][0] - q[0], y[1][1] - q[1]) ? x : y))[0];
const start = dichtst(VAN), eind = dichtst(NAAR);
const afstand = new Map<number, number>([[start, 0]]), vorige = new Map<number, { van: number; kant: Kant }>();
const open = new Set([start]);
while (open.size) {
  const u = [...open].reduce((a, b) => (afstand.get(a)! <= afstand.get(b)! ? a : b));
  open.delete(u);
  if (u === eind) break;
  for (const k of graaf.get(u) ?? []) {
    // alleen de doorgaande route: Zuiderzeestraatweg, de rotondes en de Geldersedijk
    const d = afstand.get(u)! + k.l * (/Zuiderzeestraatweg|Geldersedijk|Hilsdijk|Oostersedijk|Burg Bijleveldsingel/.test(k.naam) ? 1 : 1.6);
    if (d < (afstand.get(k.naar) ?? Infinity)) { afstand.set(k.naar, d); vorige.set(k.naar, { van: u, kant: k }); open.add(k.naar); }
  }
}
const kanten: Kant[] = [];
for (let u = eind; u !== start;) { const v = vorige.get(u); if (!v) throw new Error('geen route'); kanten.unshift(v.kant); u = v.van; }
const as = new Lijn(kanten.flatMap((k) => k.lijn));
console.log('route:', [...new Set(kanten.map((k) => k.naam))].join(' > '), Math.round(as.lengte), 'm');
// sleuf: elke 5 m een punt, OFFSET m rechts van de as; lussen bij scherpe bochten eruit
const ruw: XY[] = [];
const LENGTE = 3600; // m: tot ruim 700 m voorbij de rotonde in Hattem
for (let s = 0; s <= Math.min(LENGTE, as.lengte); s += 5) ruw.push(as.offset(s, -OFFSET));
const sleuf: XY[] = [];
for (const p of ruw) {
  // sla punten over die teruglopen ten opzichte van de vorige richting (lus aan de binnenkant van een bocht)
  const n = sleuf.length;
  if (n >= 2) { const a = sleuf[n - 2], b = sleuf[n - 1]; if ((b[0] - a[0]) * (p[0] - b[0]) + (b[1] - a[1]) * (p[1] - b[1]) <= 0) continue; }
  sleuf.push([Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]);
}
const uit = { type: 'FeatureCollection', name: 'Testtracé Hattemerbroek - Hattem', crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::28992' } }, features: [{ type: 'Feature', properties: { naam: 'Sleuf langs Zuiderzeestraatweg', offset: OFFSET }, geometry: { type: 'LineString', coordinates: sleuf } }] };
writeFileSync(new URL('../tests/fixtures/testtrace-hattem.geojson', import.meta.url), JSON.stringify(uit));
console.log('sleuf:', sleuf.length, 'punten,', Math.round(new Lijn(sleuf).lengte), 'm');
