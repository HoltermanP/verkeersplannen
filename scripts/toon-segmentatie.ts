// Hulpscript: toont de segmentatie van het testtracé op de opgenomen brondata.
import { readFileSync } from 'node:fs';
import { segmenteer } from '../src/core/trace/segmentatie';
import { standaardBeslistabel } from '../src/core/trace/beslistabel';
import { groepen, maakWegvakken } from '../src/core/trace/classificatie';
import { standaardInvoer, typeCode } from '../src/core/trace/types';
const lees = (n: string) => JSON.parse(readFileSync(new URL(`../tests/fixtures/${n}`, import.meta.url), 'utf8'));
const trace = lees('testtrace-hattem.geojson').features[0].geometry.coordinates;
const t0 = Date.now();
const s = segmenteer(trace, 0.6, 'rechts', lees('brondata-hattem.json'));
console.log(`${s.wegvakken.length} wegvakken, ${Math.round(s.lengte)} m, ${Date.now() - t0} ms`);
for (const w of s.wegvakken) {
  const k = w.kenmerken;
  console.log([`${Math.round(w.van)}-${Math.round(w.tot)}`.padEnd(10), (k.wegbeheerder.waarde?.naam ?? '?').padEnd(10), (k.straat.waarde ?? '?').padEnd(20), String(k.wegtype.waarde ?? '?').slice(0, 14).padEnd(14), String(k.maxSnelheid.waarde ?? '?').padEnd(3), k.binnenKom.waarde === null ? '?  ' : k.binnenKom.waarde ? 'kom' : 'bui', String(k.sleufpositie.waarde).padEnd(8), `rb ${k.rijbaanBreedte.waarde ?? '?'}`.padEnd(8), `afst ${k.afstandTotRijbaan.waarde ?? '?'}`.padEnd(10), `diep ${k.diepteInRijbaan.waarde ?? '?'}`.padEnd(9), k.fietspad.waarde ? 'F' : '-', k.voetpad.waarde ? 'V' : '-', w.handmatig.join(' | ').slice(0, 90)].join(' '));
}

const wv = maakWegvakken(s.wegvakken, { ...standaardInvoer(), afsluitingToegestaan: process.argv[2] === 'dicht' }, standaardBeslistabel());
console.log('--- classificatie');
for (const w of wv) console.log(`${w.groep.padEnd(4)} ${Math.round(w.van)}-${Math.round(w.tot)}`.padEnd(16), (w.classificatie.voorstel ? typeCode(w.classificatie.voorstel) : '-').padEnd(9), `rest ${w.classificatie.invoer.restRijbaan} afst ${w.classificatie.invoer.afstandTotRijbaan} bus ${w.classificatie.invoer.busOfVracht}`.padEnd(30), w.classificatie.handmatig.join(' | ').slice(0, 120));
console.log('--- groepen');
for (const g of groepen(wv)) console.log(g.id.padEnd(4), `${Math.round(g.van)}-${Math.round(g.tot)}`.padEnd(10), g.wegbeheerder.padEnd(10), g.type, `(${g.wegvakken.length} wegvakken)`);
const { detecteerKnelpunten } = await import('../src/core/trace/knelpunten');
const kp = detecteerKnelpunten(trace, standaardInvoer(), {}, lees('brondata-hattem.json'), wv);
console.log('--- knelpunten', kp.length);
for (const k of kp) console.log(String(Math.round(k.station)).padEnd(5), k.soort.padEnd(16), k.naam.padEnd(48).slice(0, 48), `${Math.round(k.van)}-${Math.round(k.tot)}`.padEnd(10), k.wegbeheerder);
