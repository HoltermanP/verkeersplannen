import { describe, expect, it } from 'vitest';
import type { XY } from '../src/core/geo';
import { standaardBeslistabel } from '../src/core/trace/beslistabel';
import { maakWegvakken } from '../src/core/trace/classificatie';
import { detecteerKnelpunten, kruisingenVan } from '../src/core/trace/knelpunten';
import { segmenteer } from '../src/core/trace/segmentatie';
import { knelpuntSymbolen } from '../src/core/trace/tekening';
import { standaardInvoer, werkvakBreedte, type KruisingMethode, type TraceInvoer } from '../src/core/trace/types';
import type { Brondata } from '../src/core/trace/brondata';
import { hattemBrondata, hattemTrace, lijnX, rechteWeg, vlak, wegvak, X0, Y0 } from './trace-hulp';

const regels = standaardBeslistabel();
let teller = 0;
const id = () => `k${++teller}`;
function knelpunten(trace: XY[], d: Brondata, invoer: Partial<TraceInvoer> = {}, methodes: Record<string, KruisingMethode> = {}) {
  const inv = { ...standaardInvoer('2027-01-11'), ...invoer };
  const wv = maakWegvakken(segmenteer(trace, werkvakBreedte(inv), 'rechts', d).wegvakken, inv, regels, [], id);
  return { wv, inv, kp: detecteerKnelpunten(trace, inv, methodes, d, wv, [], id, regels) };
}
/** Rechte weg met een zijstraat naar het zuiden op x=500 (rijbaan 6 m breed), die de sleuf in de berm kruist. */
function metZijstraat(): { d: Brondata; sleutel: string } {
  const d = rechteWeg();
  d.bgt.push(vlak('rijbaan', 497, 503, -60, -3, 'rijbaan lokale weg'));
  const z = { ...wegvak(0, 1, { straat: 'Zijstraat' }), lijn: [[X0 + 500, Y0 - 60], [X0 + 500, Y0]] as XY[], jteBegin: 1, jteEind: 2 };
  d.nwb.push(z);
  return { d, sleutel: `kruising:${z.id}` };
}

describe('knelpuntdetectie met vaste geometrie', () => {
  it('vindt een wegkruising in open ontgraving met de breedte van de gekruiste rijbaan', () => {
    const { d, sleutel } = metZijstraat();
    const { kp } = knelpunten(lijnX(0, 1000, -5), d);
    expect(kp.map((k) => k.soort)).toEqual(['wegkruising open']);
    expect(kp[0]).toMatchObject({ sleutel, methode: 'open', kruising: sleutel, naam: 'Kruising Zijstraat (open ontgraving)' });
    expect(kp[0].station).toBeCloseTo(500, 0);
    expect(kp[0].van).toBeGreaterThanOrEqual(496);
    expect(kp[0].tot).toBeLessThanOrEqual(504);
    expect(kp[0].maatregel).toBeNull(); // maatwerk: de app stelt hier zelf geen maatregel voor
    expect(kp[0].werkvak.length).toBeGreaterThanOrEqual(2);
  });

  it('maakt bij een boring een perskuip voor en een ontvangstkuip na de gekruiste weg', () => {
    const { d, sleutel } = metZijstraat();
    const { kp } = knelpunten(lijnX(0, 1000, -5), d, {}, { [sleutel]: 'boring' });
    expect(kp.map((k) => k.soort)).toEqual(['perskuip', 'ontvangstkuip']);
    expect(kp[0].station).toBeLessThan(497);
    expect(kp[0].station).toBeGreaterThan(490);
    expect(kp[1].station).toBeGreaterThan(503);
    expect(kp.every((k) => k.kruising === sleutel && k.methode === 'boring')).toBe(true);
    expect(kruisingenVan(kp)).toEqual([{ sleutel, naam: 'Zijstraat', methode: 'boring', station: kp[0].station }]);
    // standaardmethode uit de projectgegevens geldt als er niets per kruising is gekozen
    expect(knelpunten(lijnX(0, 1000, -5), d, { standaardMethode: 'boring' }).kp.map((k) => k.soort)).toEqual(['perskuip', 'ontvangstkuip']);
  });

  it('zet een kuip in de berm rondom af met hekken en beoordeelt hem met de maten van de kuip', () => {
    // berm van 6 m naast de rijbaan, sleuf op 5 m van de as: kuip van 2 m breed ligt 1 m uit de rijbaankant
    const { d, sleutel } = metZijstraat();
    d.bgt.push(vlak('berm', 0, 497, -9, -5), vlak('berm', 503, 1000, -9, -5));
    const { kp, wv, inv } = knelpunten(lijnX(0, 1000, -5), d, { werkruimte: 0.6 }, { [sleutel]: 'boring' });
    const [pers, ontvangst] = kp;
    // perskuip 4 m lang met de rand 3 m uit de kant van de gekruiste rijbaan (x = 497); alleen de kuip is het werkvak
    expect(pers.tot).toBeCloseTo(494, 0);
    expect(pers.van).toBeCloseTo(490, 0);
    expect(ontvangst.van).toBeGreaterThanOrEqual(505); // de rijbaankant wordt per meter gemeten
    expect(ontvangst.van).toBeLessThanOrEqual(506);
    expect(ontvangst.tot - ontvangst.van).toBeCloseTo(2.5, 5);
    expect(pers.kuip).toMatchObject({ lengte: 4, breedte: 2, handmatig: [] });
    expect(pers.kuip!.kenmerken!.afstandTotRijbaan.waarde).toBeCloseTo(1, 1);
    // 1 m tot de rijbaan is minder dan de veiligheidsruimte (1,35 m): de kuip vraagt een maatregel op de rijbaan,
    // het werkvak langs de sleuf (0,6 m sleuf + 0,6 m werkruimte, rand op 1,4 m) niet
    expect(wv[0].classificatie.voorstel?.auto).toBe('A0');
    expect(pers.maatregel?.auto).toBe('A1');
    expect(pers.toelichting).toContain('rondom aaneengesloten afgezet');
    const sym = knelpuntSymbolen(pers, wv.find((w) => w.id === pers.wegvakId), inv, pers.maatregel);
    const hekken = sym.filter((s) => s.type === 'afzethek');
    expect(hekken).toHaveLength(6); // 2 x 2 langs de lange zijden, 1 per kopse kant
    expect(hekken.every((s) => s.label?.includes('rondom de kuip'))).toBe(true);
    expect(sym.some((s) => s.type === 'baken')).toBe(true); // geleiding langs de rijbaan
    expect(sym.some((s) => s.type === 'bord' && s.code === 'J16')).toBe(true);
    // andere kuipmaten uit de projectgegevens
    const groot = knelpunten(lijnX(0, 1000, -5), d, { perskuipLengte: 8, kuipBreedte: 3 }, { [sleutel]: 'boring' }).kp[0];
    expect(groot.tot - groot.van).toBeCloseTo(8, 0);
    expect(groot.kuip!.breedte).toBe(3);
  });

  it('tekent alleen de hekken rondom de kuip als er geen dwarsprofiel van de weg is', () => {
    const { d, sleutel } = metZijstraat();
    d.bgt = d.bgt.filter((v) => v.functie !== 'rijbaan lokale weg' || v.ringen[0][0][0] === X0 + 497); // alleen de zijstraat houdt zijn rijbaan
    const { kp, wv, inv } = knelpunten(lijnX(0, 1000, -30), d, {}, { [sleutel]: 'boring' });
    const pers = kp.find((k) => k.soort === 'perskuip')!;
    expect(pers.maatregel).toBeNull();
    expect(pers.kuip!.handmatig.length).toBe(1);
    const sym = knelpuntSymbolen(pers, wv.find((w) => w.id === pers.wegvakId), inv, pers.maatregel);
    expect(sym.length).toBe(6);
    expect(sym.every((s) => s.type === 'afzethek')).toBe(true);
  });

  it('vindt een rotonde waar het tracé langs loopt', () => {
    const d = rechteWeg({ lengte: 480 });
    const c: XY = [X0 + 500, Y0], r = 15;
    const hoek = (g: number): XY => [c[0] + r * Math.cos((g * Math.PI) / 180), c[1] + r * Math.sin((g * Math.PI) / 180)];
    [0, 90, 180, 270].forEach((g, i) => d.nwb.push({ ...wegvak(0, 1, { bst: 'NRB', straat: 'Rotondeplein' }), lijn: [hoek(g), hoek(g + 45), hoek(g + 90)], jteBegin: 100 + i, jteEind: 100 + ((i + 1) % 4) }));
    d.nwb.push(wegvak(520, 1000));
    const { kp } = knelpunten([[X0, Y0 - 5], [X0 + 470, Y0 - 5], [X0 + 500, Y0 - 22], [X0 + 530, Y0 - 5], [X0 + 1000, Y0 - 5]], d);
    const rot = kp.filter((k) => k.soort === 'rotonde');
    expect(rot).toHaveLength(1);
    expect(rot[0].naam).toBe('Rotonde Rotondeplein');
    expect(rot[0].van).toBeGreaterThan(440);
    expect(rot[0].tot).toBeLessThan(560);
    // een rotonde ver van het tracé telt niet mee
    expect(knelpunten(lijnX(0, 400, -5), d).kp.filter((k) => k.soort === 'rotonde')).toHaveLength(0);
  });

  it('vindt een kruispunt aan de overzijde, een inrit, een bushalte, een school en een zorginstelling', () => {
    const d = rechteWeg();
    const [a, b] = [wegvak(0, 300), wegvak(300, 1000)];
    d.nwb = [{ ...a, jteBegin: 1, jteEind: 2 }, { ...b, jteBegin: 2, jteEind: 3 }, { ...wegvak(0, 1, { straat: 'Noordweg' }), lijn: [[X0 + 300, Y0], [X0 + 300, Y0 + 80]], jteBegin: 2, jteEind: 4 }];
    d.snelheden = d.nwb.map((w) => ({ wvk: w.id, lijn: w.lijn, waarde: 50 }));
    d.kommen = d.nwb.map((w) => ({ wvk: w.id, lijn: w.lijn, waarde: 'Testdorp' }));
    d.wegcategorie = [];
    d.bgt.push(vlak('inrit', 600, 604, -8, -5)); // sluit aan op de berm (y -5..-3), zoals in de BGT
    d.pois = [
      { soort: 'bushalte', naam: 'Dorpsplein', positie: [X0 + 100, Y0 - 30], bron: 'OpenStreetMap' },
      { soort: 'bushalte', naam: 'Ver weg', positie: [X0 + 150, Y0 - 90], bron: 'OpenStreetMap' },
      { soort: 'school', naam: 'De Regenboog', positie: [X0 + 800, Y0 - 150], bron: 'OpenStreetMap' },
      { soort: 'zorginstelling', naam: 'Huize Avondrood', positie: [X0 + 900, Y0 + 250], bron: 'OpenStreetMap' },
    ];
    const { kp } = knelpunten(lijnX(0, 1000, -6), d);
    expect(kp.map((k) => [k.soort, Math.round(k.station / 10) * 10])).toEqual([['bushalte', 100], ['kruispunt', 300], ['inrit', 600], ['school', 800]]);
    expect(kp.find((k) => k.soort === 'kruispunt')!.naam).toContain('Noordweg');
    // instelbare afstand: met 300 m telt ook de zorginstelling mee, met 20 m de bushalte niet meer
    expect(knelpunten(lijnX(0, 1000, -6), d, { afstandSchoolZorg: 300 }).kp.some((k) => k.soort === 'zorginstelling')).toBe(true);
    expect(knelpunten(lijnX(0, 1000, -6), d, { afstandBushalte: 20 }).kp.some((k) => k.soort === 'bushalte')).toBe(false);
  });

  it('markeert een wegvak waar de weg dicht moet als knelpunt met omleiding', () => {
    // 0-500 in de berm, 500-1000 in een rijbaan van 4,5 m: te weinig rest voor één rijstrook
    const d = rechteWeg({ lengte: 500 });
    const w = wegvak(500, 1000);
    d.nwb.push(w);
    d.snelheden.push({ wvk: w.id, lijn: w.lijn, waarde: 50 });
    d.kommen.push({ wvk: w.id, lijn: w.lijn, waarde: 'Testdorp' });
    d.bgt.push(vlak('rijbaan', 500, 1000, -2.25, 2.25), vlak('berm', 500, 1000, -9, -2.25));
    const trace: XY[] = [...lijnX(0, 495, -5), ...lijnX(505, 1000, -1)];
    const zonder = knelpunten(trace, d, { afsluitingToegestaan: false });
    expect(zonder.wv[zonder.wv.length - 1].classificatie.afsluiting).toBe(true);
    const k = zonder.kp.find((x) => x.soort === 'afsluiting')!;
    expect(k.van).toBeGreaterThan(480);
    expect(k.tot).toBeCloseTo(zonder.wv[zonder.wv.length - 1].tot, 3);
    expect(k.toelichting).toContain('Omleidingsroute nodig');
    expect(k.maatregel).toBeNull();
    // met afsluiting toegestaan krijgt het knelpunt het type van het wegvak mee
    expect(knelpunten(trace, d, { afsluitingToegestaan: true }).kp.find((x) => x.soort === 'afsluiting')!.maatregel?.auto).toBe('A6');
  });

  it('behoudt id en aanpassingen bij opnieuw verwerken', () => {
    const { d } = metZijstraat();
    const inv = standaardInvoer('2027-01-11');
    const eerst = knelpunten(lijnX(0, 1000, -5), d);
    eerst.kp[0].aangepast = { toelichting: 'in twee helften', door: 'u1', naam: 'Reviewer', op: '2027-01-01' };
    eerst.kp[0].maatregel = { auto: 'A3', fiets: 'F0', voet: 'V0' };
    const opnieuw = detecteerKnelpunten(lijnX(0, 1000, -5), inv, {}, d, eerst.wv, eerst.kp, id);
    expect(opnieuw[0].id).toBe(eerst.kp[0].id);
    expect(opnieuw[0].maatregel?.auto).toBe('A3');
    expect(opnieuw[0].aangepast?.toelichting).toBe('in twee helften');
  });
});

describe('knelpunten op het testtracé Hattemerbroek - Hattem (opgenomen brondata)', () => {
  const { kp, wv } = knelpunten(hattemTrace(), hattemBrondata());
  const aantal = (s: string) => kp.filter((k) => k.soort === s).length;
  it('vindt de drie rotondes, in beide gemeenten', () => {
    const rot = kp.filter((k) => k.soort === 'rotonde');
    expect(rot).toHaveLength(3);
    expect(rot.map((k) => k.wegbeheerder)).toEqual(['Oldebroek', 'Oldebroek', 'Hattem']);
  });
  it('vindt wegkruisingen, inritten, bushaltes en een school', () => {
    expect(aantal('wegkruising open')).toBeGreaterThanOrEqual(5);
    expect(aantal('inrit')).toBeGreaterThanOrEqual(5);
    expect(aantal('bushalte')).toBeGreaterThanOrEqual(2);
    expect(aantal('school')).toBeGreaterThanOrEqual(1);
    expect(kp.some((k) => k.naam.includes('Voskuilersteeg'))).toBe(true);
  });
  it('koppelt elk knelpunt aan een wegvak en staat op volgorde van het tracé', () => {
    for (const k of kp) expect(wv.some((w) => w.id === k.wegvakId)).toBe(true);
    kp.slice(1).forEach((k, i) => expect(k.station).toBeGreaterThanOrEqual(kp[i].station));
  });
});
