// Hulpscript: toont de segmentatie van het testtracé op de opgenomen brondata.
import { readFileSync } from 'node:fs';
import { segmenteer } from '../src/core/trace/segmentatie';
const lees = (n: string) => JSON.parse(readFileSync(new URL(`../tests/fixtures/${n}`, import.meta.url), 'utf8'));
const trace = lees('testtrace-hattem.geojson').features[0].geometry.coordinates;
const t0 = Date.now();
const s = segmenteer(trace, 0.6, 'rechts', lees('brondata-hattem.json'));
console.log(`${s.wegvakken.length} wegvakken, ${Math.round(s.lengte)} m, ${Date.now() - t0} ms`);
for (const w of s.wegvakken) {
  const k = w.kenmerken;
  console.log([`${Math.round(w.van)}-${Math.round(w.tot)}`.padEnd(10), (k.wegbeheerder.waarde?.naam ?? '?').padEnd(10), (k.straat.waarde ?? '?').padEnd(20), String(k.wegtype.waarde ?? '?').slice(0, 14).padEnd(14), String(k.maxSnelheid.waarde ?? '?').padEnd(3), k.binnenKom.waarde === null ? '?  ' : k.binnenKom.waarde ? 'kom' : 'bui', String(k.sleufpositie.waarde).padEnd(8), `rb ${k.rijbaanBreedte.waarde ?? '?'}`.padEnd(8), `afst ${k.afstandTotRijbaan.waarde ?? '?'}`.padEnd(10), `diep ${k.diepteInRijbaan.waarde ?? '?'}`.padEnd(9), k.fietspad.waarde ? 'F' : '-', k.voetpad.waarde ? 'V' : '-', w.handmatig.join(' | ').slice(0, 90)].join(' '));
}
