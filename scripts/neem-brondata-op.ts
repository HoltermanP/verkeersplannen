// Neemt de brondata voor het testtracé eenmalig op als testbestand, zodat de tests geen live aanroepen doen.
// Gebruik: npx tsx scripts/neem-brondata-op.ts [poort van de draaiende server, voor de Overpass-proxy]
import { readFileSync, writeFileSync } from 'node:fs';
import { haalBrondata } from '../server/bronnen';
import type { XY } from '../src/core/geo';
import { dichtstOpLijn } from '../src/core/trace/ruimtelijk';

const poort = process.argv[2] ?? '5174';
const trace = JSON.parse(readFileSync(new URL('../tests/fixtures/testtrace-hattem.geojson', import.meta.url), 'utf8')).features[0].geometry.coordinates as XY[];
const data = await haalBrondata(trace, async (query) => {
  const r = await fetch(`http://127.0.0.1:${poort}/api/osm`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.fout ?? `HTTP ${r.status}`);
  return j.elements;
}, console.log);
if (data.uitval.length) { console.error('Bron niet bereikbaar, niets opgeslagen:', data.uitval); process.exit(1); }
// Alleen bewaren wat dicht bij het tracé ligt: houdt het testbestand klein.
const nabij = (pts: XY[], m: number) => pts.some((p) => dichtstOpLijn(p, trace).afstand <= m);
data.bgt = data.bgt.filter((v) => nabij(v.ringen[0], 26));
data.nwb = data.nwb.filter((w) => nabij(w.lijn, 80));
const ids = new Set(data.nwb.map((w) => w.id));
data.snelheden = data.snelheden.filter((k) => ids.has(k.wvk));
data.kommen = data.kommen.filter((k) => ids.has(k.wvk));
data.wegcategorie = data.wegcategorie.filter((k) => ids.has(k.wvk));
data.busroutes = data.busroutes.filter((l) => nabij(l, 60));
data.pois = data.pois.filter((p) => dichtstOpLijn(p.positie, trace).afstand <= 400);
const tekst = JSON.stringify(data);
writeFileSync(new URL('../tests/fixtures/brondata-hattem.json', import.meta.url), tekst);
console.log(`opgeslagen: ${(tekst.length / 1e6).toFixed(2)} MB; nwb ${data.nwb.length}, bgt ${data.bgt.length}, snelheid ${data.snelheden.length}, kom ${data.kommen.length}, categorie ${data.wegcategorie.length}, pois ${data.pois.length}`);
