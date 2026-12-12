// Controle van het wegverloop op een echte plek: npx tsx scripts/toon-aanloop.ts "<straat plaats>" of "<x,y in RD>" <richting in graden> [lengte]
// Zoekt de plek op (PDOK Locatieserver), haalt het NWB op en toont waar de weg vóór en na een werkvak ophoudt.
import { AANLOOP_LENGTE, aanloopMeldingen, bbox, geleiding, Lijn, naarRD, naarWGS, Wegennet, type LngLat, type XY } from '../src/core';

const [zoek, graden = '0', lengte = '60'] = process.argv.slice(2);
let start: XY;
if (/^\d+(\.\d+)?,\d+(\.\d+)?$/.test(zoek)) { start = zoek.split(',').map(Number) as XY; console.log('Plek (RD):', start); } else {
  const loc = await (await fetch(`https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?rows=1&fl=weergavenaam,centroide_rd&q=${encodeURIComponent(zoek)}`)).json();
  const doc = loc.response.docs[0];
  start = doc.centroide_rd.match(/[\d.]+/g).map(Number) as XY;
  console.log('Plek:', doc.weergavenaam, start.map(Math.round));
}
const gebied = bbox([naarWGS(start)], AANLOOP_LENGTE + 100);
const nwb = await (await fetch(`https://api.pdok.nl/rws/nationaal-wegenbestand-wegen/ogc/v1/collections/wegvakken/items?f=json&limit=1000&bbox=${gebied.join(',')}`)).json();
const wegen: XY[][] = nwb.features.filter((f: any) => !['FP', 'VP', 'RP'].includes(f.properties.bst_code)).flatMap((f: any) => (f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates])).map((l: LngLat[]) => l.map((c) => naarRD([c[0], c[1]])));
// werkvak: begint op het dichtstbijzijnde kruispunt (knoop met drie of meer takken) en loopt in de opgegeven kompasrichting
const tel = new Map<string, { p: XY; n: number }>();
for (const w of wegen) for (const q of [w[0], w[w.length - 1]]) { const k = q.map(Math.round).join(); tel.set(k, { p: q, n: (tel.get(k)?.n ?? 0) + 1 }); }
const knoop = [...tel.values()].filter((x) => x.n >= 3).sort((a, b) => Math.hypot(a.p[0] - start[0], a.p[1] - start[1]) - Math.hypot(b.p[0] - start[0], b.p[1] - start[1]))[0];
const r = (Number(graden) * Math.PI) / 180, u: XY = [Math.sin(r), Math.cos(r)];
const werkvak = [[knoop.p[0] + u[0] * 4, knoop.p[1] + u[1] * 4], [knoop.p[0] + u[0] * (4 + Number(lengte)), knoop.p[1] + u[1] * (4 + Number(lengte))]].map((q) => naarWGS(q as XY)) as LngLat[];
console.log('Kruispunt op', Math.round(Math.hypot(knoop.p[0] - start[0], knoop.p[1] - start[1])), 'm van de plek,', knoop.n, 'takken; werkvak', lengte, 'm in richting', graden);
const a = new Wegennet(wegen).aanloop(werkvak, 'NWB (PDOK)');
for (const [naam, k] of [['voor', a.voor], ['na', a.na]] as const) console.log(naam + ':', k.einde, k.lijn.length >= 2 ? Math.round(Lijn.vanWGS(k.lijn).lengte) + ' m' : '0 m', 'zijwegen', k.zijwegen);
const oud = geleiding(werkvak), nieuw = geleiding(werkvak, a);
const totWeg = (q: XY) => Math.min(...wegen.flatMap((w) => w.slice(1).map((b, i) => { const a = w[i], ab = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * ab[0] + (q[1] - a[1]) * ab[1]) / (ab[0] ** 2 + ab[1] ** 2 || 1))); return Math.hypot(q[0] - a[0] - ab[0] * t, q[1] - a[1] - ab[1] * t); })));
for (const d of [10, 30, 60, 100]) {
  const o = oud(-d, 0).punt, n = nieuw(-d, 0);
  console.log(`  ${d} m vóór het werkvak: rechtdoor getekend ${Math.round(totWeg(o))} m naast de weg, nu ${Math.round(totWeg(n.punt))} m${n.voorbij ? ' (gemarkeerd: ' + n.voorbij + ')' : ''}`);
}
aanloopMeldingen(werkvak, a).forEach((m) => console.log('MELDING', m));
