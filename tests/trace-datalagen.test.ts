// Datalagen die de maatregelkeuze sturen: rijrichting, rijstroken, parkeren, fietsstroken, telling, regels van de
// wegbeheerder, en de knelpunten uit hulpdienstposten, spoor, water en kunstwerken. Alles met vaste testgeometrie.
import { describe, expect, it } from 'vitest';
import type { XY } from '../src/core/geo';
import { metEenrichtingRegel, standaardBeslistabel } from '../src/core/trace/beslistabel';
import { maakWegvakken } from '../src/core/trace/classificatie';
import { faseer } from '../src/core/trace/fasering';
import { detecteerKnelpunten, stationTekst, vlakkenLangsTrace } from '../src/core/trace/knelpunten';
import { segmenteer } from '../src/core/trace/segmentatie';
import { geldendType, moetHandmatig, standaardInvoer, werkvakBreedte, type Telling, type TraceInvoer, type Wegvak } from '../src/core/trace/types';
import type { Brondata } from '../src/core/trace/brondata';
import type { ProfielBronnen } from '../src/core/profiel/resolve';
import { lijnX, rechteWeg, rechthoek, vlak, wegvak as nwbWegvak, X0, Y0, type WegOpties } from './trace-hulp';

const regels = standaardBeslistabel();
const invoer = (over: Partial<TraceInvoer> = {}): TraceInvoer => ({ ...standaardInvoer('2027-01-11'), werkruimte: 0, ...over });
let teller = 0;
const id = () => `d${++teller}`;
/** Eén wegvak: sleuf op y meter van de wegas (negatief = rechts van de weg). */
function wegvak(y: number, d: Brondata, vorige: Wegvak[] = [], bronnen: ProfielBronnen = {}, inv = invoer()): Wegvak {
  return maakWegvakken(segmenteer(lijnX(0, 300, y), werkvakBreedte(inv), 'rechts', d).wegvakken, inv, regels, vorige, id, bronnen)[0];
}
const weg = (o: WegOpties = {}) => rechteWeg({ lengte: 300, ...o });

describe('rijrichting en rijstroken', () => {
  // sleuf 0,6 m breed met de hartlijn 0,5 m binnen de rijbaankant van een rijbaan van 6 m: er blijft één strook over, geen twee
  it('toetst een eenrichtingsweg op één rijstrook in plaats van twee richtingen', () => {
    const twee = wegvak(-2.5, weg());
    const een = wegvak(-2.5, weg({ over: { rijrichting: 'H' } }));
    expect(twee.kenmerken.eenrichting?.waarde).toBe(false);
    expect(geldendType(twee)?.auto).not.toBe('A1');
    expect(een.kenmerken.eenrichting?.waarde).toBe(true);
    expect(een.classificatie.regels).toContain('A1-eenrichting');
    expect(geldendType(een)?.auto).toBe('A1');
  });
  it('gokt niet als de rijrichting in oude brondata ontbreekt', () => {
    const w = wegvak(-2.5, weg({ over: { rijrichting: undefined } }));
    expect(w.kenmerken.eenrichting?.soort).toBe('ontbreekt');
    expect(moetHandmatig(w)).toBe(true);
    expect(w.classificatie.handmatig.join(' ')).toContain('Rijrichting');
  });
  it('zet een rijbaan met meer rijstroken op handmatig beoordelen', () => {
    const d = weg();
    d.rijstroken = [{ wvk: d.nwb[0].id, lijn: d.nwb[0].lijn, waarde: 4 }];
    const w = wegvak(-2.5, d);
    expect(w.kenmerken.rijstroken?.waarde).toBe(4);
    expect(w.classificatie.handmatig.join(' ')).toContain('4 rijstroken');
  });
  it('voegt de eenrichtingsregel in een bestaande tabel in na de regels voor werk buiten de rijbaan', () => {
    const oud = regels.filter((r) => r.id !== 'A1-eenrichting');
    const nieuw = metEenrichtingRegel(oud);
    const auto = nieuw.filter((r) => r.modaliteit === 'auto').sort((a, b) => a.volgorde - b.volgorde).map((r) => r.id);
    expect(auto.indexOf('A1-eenrichting')).toBe(auto.findIndex((x) => !x.startsWith('A0')));
    expect(metEenrichtingRegel(nieuw)).toBe(nieuw);
  });
});

describe('telling in plaats van kental', () => {
  it('rekent met de ingevoerde intensiteit en houdt die vast bij opnieuw verwerken', () => {
    const kort = invoer({ maxWerkvakLengte: 25 });
    const kental = wegvak(-2.5, weg(), [], {}, kort);
    expect(kental.kenmerken.intensiteit.soort).toBe('kental');
    const telling: Telling = { intensiteit: 1800, vrachtAandeel: 0.12, bron: 'Telling gemeente 2026', door: 'u', naam: 'Test', op: '2026-12-15' };
    const met = wegvak(-2.5, weg(), [{ ...kental, telling }], {}, kort);
    expect(met.telling).toEqual(telling);
    expect(met.kenmerken.intensiteit).toMatchObject({ waarde: 1800, soort: 'handmatig' });
    expect(met.kenmerken.vrachtAandeel.waarde).toBe(0.12);
    expect(Number(met.classificatie.invoer.pae)).toBeGreaterThan(Number(kental.classificatie.invoer.pae));
    // bij 100 mvt/u volstaat een voorrangsregeling of verkeerslicht, bij 1800 mvt/u niet meer
    expect(['A2', 'A3']).toContain(geldendType(kental)?.auto);
    expect(['A2', 'A3']).not.toContain(geldendType(met)?.auto ?? 'geen');
  });
});

describe('parkeerstrook en fietsstrook', () => {
  /** Rijbaan 6 m; rechts ervan een strook van 2 m (berm of parkeervakken) en een voetpad van 2 m. */
  function profiel(strook: 'berm' | 'parkeervlak'): Brondata {
    const d = weg();
    d.bgt = d.bgt.filter((v) => v.strook === 'rijbaan');
    d.bgt.push(vlak(strook, 0, 300, -5, -3), vlak('voetpad', 0, 300, -7, -5));
    return d;
  }
  it('meet de parkeerstrook aan de werkzijde en telt de rest mee voor een tijdelijk voetpad', () => {
    const zonder = wegvak(-6, profiel('berm'));
    const met = wegvak(-6, profiel('parkeervlak'));
    expect(zonder.kenmerken.parkeerBreedte?.waarde).toBe(0);
    expect(met.kenmerken.parkeerBreedte?.waarde).toBe(2);
    expect(Number(met.classificatie.invoer.ruimteTijdelijkVoet)).toBeGreaterThan(Number(zonder.classificatie.invoer.ruimteTijdelijkVoet));
    expect(geldendType(met)?.voet).toBe('V2');
    expect((met.classificatie.opmerkingen ?? []).join(' ')).toContain('parkeerverbod (RVV E1)');
    expect((zonder.classificatie.opmerkingen ?? []).join(' ')).not.toContain('parkeerverbod');
  });
  it('meldt het parkeerverbod als de sleuf in de parkeerstrook ligt', () => {
    const w = wegvak(-4, profiel('parkeervlak'));
    expect(w.kenmerken.sleufpositie.waarde).toBe('parkeervlak');
    expect((w.classificatie.opmerkingen ?? []).join(' ')).toContain('parkeerverbod (RVV E1)');
  });
  it('ziet fietsers als geraakt wanneer de rijbaan met een fietsstrook wordt ingenomen', () => {
    const zonder = wegvak(-2.5, weg());
    const d = weg();
    d.fietsstroken = [{ wvk: d.nwb[0].id, lijn: d.nwb[0].lijn, waarde: true }];
    const met = wegvak(-2.5, d);
    expect(zonder.classificatie.invoer.fietsvoorziening).toBe('geen');
    expect(zonder.classificatie.invoer.fietsGeraakt).toBe(false);
    expect(met.classificatie.invoer.fietsvoorziening).toBe('fietsstrook');
    expect(met.classificatie.invoer.fietsGeraakt).toBe(true);
    expect(geldendType(met)?.fiets).not.toBe('F0');
    expect((met.classificatie.opmerkingen ?? []).join(' ')).toContain('suggestiestrook');
  });
  it('laat de fietsstrook met rust als het werk buiten de rijbaan blijft', () => {
    const d = weg();
    d.fietsstroken = [{ wvk: d.nwb[0].id, lijn: d.nwb[0].lijn, waarde: true }];
    const w = wegvak(-8, d);
    expect(geldendType(w)).toMatchObject({ auto: 'A0', fiets: 'F0' });
  });
});

describe('regels van de wegbeheerder', () => {
  const gemeente = (waarde: number): ProfielBronnen => ({ gemeenten: { '9999': { code: '9999', naam: 'Testdorp', regels: { rijbaanMinEenStrook: { waarde, status: 'uitgelezen' } }, documenten: [] } } });
  it('zet het wegvak op handmatig als de drempel van de gemeente de toets laat omslaan', () => {
    const landelijk = wegvak(-2.5, weg());
    const rest = Number(landelijk.classificatie.invoer.restRijbaan);
    expect(moetHandmatig(landelijk)).toBe(false);
    const streng = wegvak(-2.5, weg(), [], gemeente(rest + 0.2));
    expect(moetHandmatig(streng)).toBe(true);
    expect(streng.classificatie.handmatig.join(' ')).toContain('Gemeente Testdorp');
  });
  it('meldt een afwijkende drempel zonder gevolg alleen als opmerking', () => {
    const w = wegvak(-2.5, weg(), [], gemeente(1));
    expect(moetHandmatig(w)).toBe(false);
    expect((w.classificatie.opmerkingen ?? []).join(' ')).toContain('geen verschil');
  });
});

describe('knelpunten uit hulpdiensten, spoor, water en kunstwerken', () => {
  const trace = lijnX(0, 1000, -8); // rechts van de weg, ruim buiten de rijbaan: het wegvak zelf vraagt geen maatregel
  function kp(d: Brondata) {
    const inv = invoer();
    const wv = maakWegvakken(segmenteer(trace, werkvakBreedte(inv), 'rechts', d).wegvakken, inv, regels, [], id);
    return { wv, k: detecteerKnelpunten(trace, inv, {}, d, wv, [], id, regels) };
  }
  const dwars = (x: number): XY[] => [[X0 + x, Y0 - 40], [X0 + x, Y0 + 40]];
  it('vindt een spoorkruising en een hulpdienstpost binnen 300 m', () => {
    const d = rechteWeg();
    d.obstakels = [{ soort: 'spoor', type: 'trein', lijn: dwars(400) }, { soort: 'spoor', type: 'trein', lijn: dwars(404) }];
    d.pois.push({ soort: 'hulpdienst', naam: 'Brandweerkazerne', positie: [X0 + 700, Y0 - 250], bron: 'OpenStreetMap' }, { soort: 'hulpdienst', naam: 'Ambulancepost', positie: [X0 + 100, Y0 - 500], bron: 'OpenStreetMap' });
    const { k } = kp(d);
    expect(k.map((x) => x.soort)).toEqual(['spoorkruising', 'hulpdienst']);
    expect(k[0].station).toBeCloseTo(402, 0);
    expect(k[1].naam).toBe('Brandweerkazerne');
    expect(k.every((x) => x.maatregel === null)).toBe(true);
  });
  it('telt water vanaf 5 m als kruising, en rekent water onder een brug tot het kunstwerk', () => {
    const d = rechteWeg();
    d.obstakels = [
      { soort: 'water', type: 'waterloop', ringen: [rechthoek(200, 203, -30, 30)] }, // sloot van 3 m: geen knelpunt
      { soort: 'water', type: 'waterloop', ringen: [rechthoek(500, 512, -30, 30)] },
      { soort: 'water', type: 'watervlakte', ringen: [rechthoek(800, 830, -30, 30)] },
      { soort: 'brug', type: 'brug', ringen: [rechthoek(798, 832, -12, 6)] },
    ];
    const { k } = kp(d);
    expect(k.map((x) => x.soort)).toEqual(['waterkruising', 'kunstwerk']);
    expect(k[0].tot - k[0].van).toBeGreaterThanOrEqual(10); // bemonsterd per meter
    expect(k[1].naam).toBe('Kunstwerk (brug)');
  });
  it('ziet een sloot die met het tracé meeloopt niet als waterkruising', () => {
    const d = rechteWeg();
    d.obstakels = [
      { soort: 'water', type: 'waterloop', ringen: [rechthoek(300, 700, -9.5, -6.5)] }, // sloot van 3 m breed, 400 m onder de lijn
      { soort: 'water', type: 'watervlakte', ringen: [rechthoek(850, 890, -200, 200)] }, // vaart van 40 m haaks op het tracé
    ];
    const { k } = kp(d);
    expect(k.map((x) => [x.soort, Math.round(x.station)])).toEqual([['waterkruising', 870]]);
    const water = vlakkenLangsTrace(trace, d).water;
    expect(water.map((w) => w.langs)).toEqual([true, false]);
    expect(water[0].dwars).toBeLessThanOrEqual(4);
  });
  it('rekent een weg die het tracé op een viaduct of in een tunnel kruist tot het kunstwerk, niet tot de wegkruisingen', () => {
    const snelweg = () => ({ ...nwbWegvak(0, 1, { straat: 'Rijksweg A99', beheerderSoort: 'R', beheerderNaam: 'Rijkswaterstaat' }), lijn: dwars(500) });
    const gelijk = rechteWeg();
    gelijk.nwb.push(snelweg());
    expect(kp(gelijk).k.map((x) => x.soort)).toEqual(['wegkruising open']);
    const viaduct = rechteWeg();
    viaduct.nwb.push(snelweg());
    viaduct.obstakels = [{ soort: 'brug', type: 'viaduct', ringen: [rechthoek(480, 520, -40, 40)] }];
    const { k } = kp(viaduct);
    expect(k.map((x) => x.soort)).toEqual(['kunstwerk']);
    expect(k[0].toelichting).toContain('Rijksweg A99 op een ander niveau');
  });
  it('schrijft een station op de kilometergrens goed', () => {
    expect(stationTekst(5999.6)).toBe('6+000');
    expect(stationTekst(5298.2)).toBe('5+298');
  });
  it('meldt een overweg in de weg waar het tracé langs loopt', () => {
    const d = rechteWeg();
    d.bgt.push(vlak('rijbaan', 600, 606, -3, 3, 'overweg'));
    const { k } = kp(d);
    expect(k.map((x) => x.naam)).toEqual(['Overweg']);
    expect(k[0].toelichting).toContain('controleer of de overweg nog in gebruik is');
  });
  it('meldt werk van anderen in de week dat het tracé daar aan de beurt is', () => {
    const d = rechteWeg();
    const { wv, k } = kp(d);
    const werk = { id: 'n1', soort: 'werk' as const, omschrijving: 'Rioolvervanging', bron: 'Gemeente Testdorp', afsluiting: true, afstand: 12, stationVan: 850, stationTot: 900 };
    const fasen = faseer(1000, invoer(), wv, k, [{ ...werk, van: '2027-01-18', tot: '2027-01-29' }, { ...werk, id: 'n2', van: '2027-03-01', tot: '2027-03-05' }]);
    const geraakt = fasen.filter((f) => f.conflicten.some((c) => c.tekst.includes('Rioolvervanging')));
    // 100 m per dag vanaf 11 januari: week 2 loopt van 500 tot 1000 m
    expect(geraakt.map((f) => f.week)).toEqual(['2027-W03']);
    expect(geraakt[0].conflicten.find((c) => c.tekst.includes('Rioolvervanging'))?.tekst).toContain('met afsluiting');
  });
});
