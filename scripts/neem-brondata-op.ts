// Neemt de brondata voor het testtracé eenmalig op als testbestand, zodat de tests geen live aanroepen doen.
// Gebruik: npx tsx scripts/neem-brondata-op.ts [poort van de draaiende server, voor de Overpass-proxy]
import { readFileSync, writeFileSync } from 'node:fs';
import { haalBrondata } from '../server/bronnen';
import type { XY } from '../src/core/geo';
import type { Brondata } from '../src/core/trace/brondata';
import { dichtstOpLijn } from '../src/core/trace/ruimtelijk';

// Met --aanvullen blijft de bestaande opname staan en komen alleen de lagen erbij die er nog niet in zaten
// (rijrichting, rijstroken, fietsstroken, spoor/water/kunstwerken, hulpdienstposten); zo blijven de verwachtingen in de tests geldig.
const aanvullen = process.argv.includes('--aanvullen');
const poort = process.argv.slice(2).find((x) => /^\d+$/.test(x)) ?? '5174';
const trace = JSON.parse(readFileSync(new URL('../tests/fixtures/testtrace-hattem.geojson', import.meta.url), 'utf8')).features[0].geometry.coordinates as XY[];
const data = await haalBrondata(trace, async (query) => {
  let r: Response;
  try {
    r = await fetch(`http://127.0.0.1:${poort}/api/osm`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) });
  } catch {
    // geen draaiende server: rechtstreeks naar Overpass
    r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'verkeersplannen-app/0.1 (testopname)' }, body: 'data=' + encodeURIComponent(query) });
  }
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
data.rijstroken = (data.rijstroken ?? []).filter((k) => ids.has(k.wvk));
data.fietsstroken = (data.fietsstroken ?? []).filter((k) => ids.has(k.wvk));
data.obstakels = (data.obstakels ?? []).filter((o) => nabij(o.lijn ?? o.ringen![0], 30));
if (aanvullen) {
  const pad = new URL('../tests/fixtures/brondata-hattem.json', import.meta.url);
  const oud = JSON.parse(readFileSync(pad, 'utf8')) as Brondata;
  const vers = new Map(data.nwb.map((w) => [w.id, w]));
  let onbekend = 0;
  for (const w of oud.nwb) {
    const v = vers.get(w.id);
    if (!v) onbekend++;
    // een wegvak dat intussen uit het NWB is verdwenen krijgt de gewone waarde: verkeer in beide richtingen
    w.rijrichting = v?.rijrichting ?? 'B';
    w.gemeentecode = v?.gemeentecode ?? oud.nwb.find((x) => x.gemeente === w.gemeente && vers.get(x.id))?.gemeentecode ?? vers.get([...vers.keys()].find((id) => vers.get(id)!.gemeente === w.gemeente) ?? -1)?.gemeentecode ?? '';
  }
  const oudeIds = new Set(oud.nwb.map((w) => w.id));
  oud.rijstroken = data.rijstroken.filter((k) => oudeIds.has(k.wvk));
  oud.fietsstroken = data.fietsstroken.filter((k) => oudeIds.has(k.wvk));
  oud.obstakels = data.obstakels;
  oud.pois = [...oud.pois.filter((p) => p.soort !== 'hulpdienst'), ...data.pois.filter((p) => p.soort === 'hulpdienst')];
  oud.versie = data.versie;
  writeFileSync(pad, JSON.stringify(oud));
  console.log(`aangevuld: ${oud.nwb.length} wegvakken (${onbekend} niet meer in het NWB), eenrichting ${oud.nwb.filter((w) => w.rijrichting === 'H' || w.rijrichting === 'T').length}, rijstroken ${oud.rijstroken.length}, fietsstroken ${oud.fietsstroken.length}, obstakels ${oud.obstakels.length} (${['spoor', 'water', 'brug', 'tunnel'].map((x) => `${x} ${oud.obstakels!.filter((o) => o.soort === x).length}`).join(', ')}), hulpdienstposten ${oud.pois.filter((p) => p.soort === 'hulpdienst').length}`);
  process.exit(0);
}
const tekst = JSON.stringify(data);
writeFileSync(new URL('../tests/fixtures/brondata-hattem.json', import.meta.url), tekst);
console.log(`opgeslagen: ${(tekst.length / 1e6).toFixed(2)} MB; nwb ${data.nwb.length}, bgt ${data.bgt.length}, snelheid ${data.snelheden.length}, kom ${data.kommen.length}, categorie ${data.wegcategorie.length}, pois ${data.pois.length}`);
