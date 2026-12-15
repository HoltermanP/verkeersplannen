import { describe, expect, it } from 'vitest';
import { naarWGS } from '../src/core/geo';
import { standaardBeslistabel } from '../src/core/trace/beslistabel';
import { dagplanning, faseer, isoWeek } from '../src/core/trace/fasering';
import { verwerkTrace } from '../src/core/trace/verwerk';
import { standaardInvoer, type BeslistabelVersie, type Knelpunt, type Trace, type TraceInvoer, type Wegvak } from '../src/core/trace/types';
import { hattemBrondata, hattemTrace, lijnX, rechteWeg, X0, Y0 } from './trace-hulp';

const invoer = (over: Partial<TraceInvoer> = {}): TraceInvoer => ({ ...standaardInvoer('2027-01-11'), ...over }); // maandag
const tabel: BeslistabelVersie = { versie: 1, aangemaakt: '', door: '', omschrijving: '', vergrendeld: false, regels: standaardBeslistabel() };
const kp = (over: Partial<Knelpunt>): Knelpunt => ({ id: 'k', sleutel: 's', soort: 'afsluiting', naam: 'Afsluiting', station: 0, van: 0, tot: 0, positie: [6, 52], wegvakId: null, wegbeheerder: 'x', toelichting: '', bron: '', werkvak: [], maatregel: null, symbolen: [], ...over });
const trace = (lijn: [number, number][], inv: TraceInvoer, methodes = {}): Trace => ({ id: 't', naam: 'Test', projectnummer: 'TP', klantId: null, aangemaakt: '', gewijzigd: '', opsteller: { id: 'u', naam: 'U' }, lijn: lijn.map(naarWGS), invoer: inv, methodes });

describe('fasering', () => {
  it('rekent ISO-weken, ook rond de jaarwisseling', () => {
    expect(isoWeek('2027-01-11')).toBe('2027-W02');
    expect(isoWeek('2027-01-03')).toBe('2026-W53');
    expect(isoWeek('2026-12-28')).toBe('2026-W53');
  });

  it('verdeelt het tracé over werkdagen en slaat weekend en feestdagen over', () => {
    // 1000 m bij 100 m/dag = 10 werkdagen vanaf maandag 11-1-2027: twee volle weken
    const d = dagplanning(1000, invoer(), []);
    expect(d).toHaveLength(10);
    expect(d[4]).toMatchObject({ datum: '2027-01-15', van: 400, tot: 500 });
    expect(d[5].datum).toBe('2027-01-18');
    // start op zaterdag schuift naar maandag; tweede paasdag (29-3-2027) wordt overgeslagen
    expect(dagplanning(100, invoer({ startdatum: '2027-01-09' }), [])[0].datum).toBe('2027-01-11');
    expect(dagplanning(300, invoer({ startdatum: '2027-03-26' }), []).map((x) => x.datum)).toEqual(['2027-03-26', '2027-03-30', '2027-03-31']);
  });

  it('telt extra werkdagen voor een open kruising en voor een boring', () => {
    const open = [kp({ id: 'a', soort: 'wegkruising open', kruising: 'kr1', methode: 'open', station: 250, van: 245, tot: 255 })];
    const d = dagplanning(500, invoer({ dagenPerKruising: 2 }), open);
    // 0-100, 100-200, 200-245, twee dagen kruising, 255-355, 355-455, 455-500
    expect(d.map((x) => [x.van, x.tot])).toEqual([[0, 100], [100, 200], [200, 245], [245, 255], [245, 255], [255, 355], [355, 455], [455, 500]]);
    expect(d.filter((x) => x.kruising === 'kr1')).toHaveLength(2);
    const boring = [kp({ id: 'p', soort: 'perskuip', kruising: 'kr1', methode: 'boring', station: 242, van: 239, tot: 245 }), kp({ id: 'o', soort: 'ontvangstkuip', kruising: 'kr1', methode: 'boring', station: 258, van: 255, tot: 261 })];
    const b = dagplanning(500, invoer({ dagenPerBoring: 3 }), boring);
    expect(b.filter((x) => x.kruising === 'kr1').map((x) => [x.van, x.tot])).toEqual([[239, 261], [239, 261], [239, 261]]);
  });

  it('maakt een fase per week met wegvakken, types, knelpunten en wegbeheerders', () => {
    const r = verwerkTrace(trace(lijnX(0, 1000, -5), invoer()), rechteWeg(), tabel);
    expect(r.fasen.map((f) => [f.week, f.van, f.tot, f.stationVan, f.stationTot, f.werkdagen])).toEqual([
      ['2027-W02', '2027-01-11', '2027-01-15', 0, 500, 5], ['2027-W03', '2027-01-18', '2027-01-22', 500, 1000, 5],
    ]);
    // sleuf 0,6 m met 1,4 m werkruimte: de rand van het werkvak ligt 1,0 m uit de rijbaan, minder dan de veiligheidsruimte
    expect(r.fasen[0].types).toEqual(['A1/F0/V0']);
    expect(r.fasen[0].wegbeheerders).toEqual(['Testdorp']);
    expect(r.fasen[0].wegvakken).toEqual([r.wegvakken[0].id]);
  });

  it('waarschuwt als de dagproductie groter is dan de maximale werkvaklengte', () => {
    const f = faseer(400, invoer({ dagproductie: 200, maxWerkvakLengte: 80 }), [], []);
    expect(f[0].conflicten.map((c) => c.tekst).join(' ')).toContain('groter dan de maximale werkvaklengte');
  });

  it('signaleert twee gelijktijdige afsluitingen waarvan de een op de omleidingsroute van de ander ligt', () => {
    const p = (x: number, y: number) => naarWGS([X0 + x, Y0 + y]);
    // afsluiting A op 0-200 m met omleiding via de parallelstraat op y=-200; afsluiting B (kruising) ligt op die straat
    const a = kp({ id: 'a', naam: 'Afsluiting Hoofdstraat', van: 0, tot: 200, station: 100, werkvak: [p(0, 0), p(200, 0)], omleidingLijn: [p(0, 0), p(0, -200), p(400, -200), p(400, 0)] });
    const b = kp({ id: 'b', naam: 'Afsluiting Parallelstraat', van: 200, tot: 300, station: 250, werkvak: [p(250, -190), p(250, -210)], omleidingLijn: [p(250, -300), p(600, -300)] });
    const f = faseer(600, invoer(), [], [a, b]);
    const blok = f.flatMap((x) => x.conflicten).filter((c) => c.ernst === 'blokkerend');
    expect(blok).toHaveLength(1);
    expect(blok[0].tekst).toContain('Afsluiting Parallelstraat');
    expect(blok[0].tekst).toContain('omleidingsroute van Afsluiting Hoofdstraat');
    expect(blok[0].betreft).toEqual(['a', 'b']);
    // liggen de afsluitingen weken uit elkaar, dan is er geen conflict
    const ver = faseer(3000, invoer(), [], [a, { ...b, van: 2500, tot: 2600, station: 2550 }]);
    expect(ver.flatMap((x) => x.conflicten).filter((c) => c.ernst === 'blokkerend')).toHaveLength(0);
  });

  it('meldt een afsluiting zonder omleidingsroute in plaats van de controle stil over te slaan', () => {
    const f = faseer(300, invoer(), [], [kp({ id: 'a', van: 0, tot: 100, station: 50 })]);
    expect(f[0].conflicten[0]).toMatchObject({ ernst: 'waarschuwing' });
    expect(f[0].conflicten[0].tekst).toContain('omleidingsroute nog niet bepaald');
  });

  it('zet wegvakken op handmatig in de week waarin ze vallen', () => {
    const d = rechteWeg();
    d.uitval.push({ bron: 'snelheid', van: 0, tot: 1000, tekst: 'HTTP 503' });
    d.snelheden = [];
    const r = verwerkTrace(trace(lijnX(0, 1000, -1.5), invoer()), d, tabel);
    expect(r.fasen[0].types).toEqual(['handmatig']);
    expect(r.fasen[0].conflicten.some((c) => c.tekst.includes('handmatig beoordelen'))).toBe(true);
    expect(r.verwerking.meldingen.find((m) => m.ernst === 'fout')!.tekst).toContain('Wegkenmerkendatabase, maximumsnelheden (RWS/NDW) was niet bereikbaar voor 0-1000 m (HTTP 503)');
  });
});

describe('volledige verwerking van het testtracé Hattemerbroek - Hattem', () => {
  const lijn = hattemTrace();
  // de Voskuilersteeg als boring, de rest in open ontgraving
  const eerst = verwerkTrace(trace(lijn, invoer()), hattemBrondata(), tabel);
  const voskuil = eerst.knelpunten.find((k) => k.naam.includes('Voskuilersteeg'))!.kruising!;
  const r = verwerkTrace(trace(lijn, invoer(), { [voskuil]: 'boring' }), hattemBrondata(), tabel, eerst);
  it('voldoet aan de eisen van het testtracé: 3 km, twee gemeenten, rotonde, open kruising en boring', () => {
    expect(r.verwerking.lengte).toBeGreaterThan(3000);
    expect(new Set(r.wegvakken.map((w: Wegvak) => w.kenmerken.gemeente.waarde))).toEqual(new Set(['Oldebroek', 'Hattem']));
    expect(r.knelpunten.filter((k) => k.soort === 'rotonde').length).toBeGreaterThanOrEqual(1);
    expect(r.knelpunten.filter((k) => k.soort === 'wegkruising open').length).toBeGreaterThanOrEqual(1);
    expect(r.knelpunten.filter((k) => k.soort === 'perskuip')).toHaveLength(1);
    expect(r.knelpunten.filter((k) => k.soort === 'ontvangstkuip')).toHaveLength(1);
    expect(r.verwerking.meldingen.filter((m) => m.ernst === 'fout')).toEqual([]);
  });
  it('faseert het hele tracé aaneensluitend over meerdere weken', () => {
    expect(r.fasen.length).toBeGreaterThanOrEqual(7);
    expect(r.fasen[0].stationVan).toBe(0);
    expect(r.fasen[r.fasen.length - 1].stationTot).toBeCloseTo(r.verwerking.lengte, 3);
    r.fasen.slice(1).forEach((f, i) => expect(f.stationVan).toBeCloseTo(r.fasen[i].stationTot, 6));
    expect(r.fasen.flatMap((f) => f.knelpunten)).toHaveLength(r.knelpunten.length);
  });
  it('houdt de id\'s van wegvakken en knelpunten vast bij opnieuw verwerken', () => {
    expect(r.wegvakken.map((w) => w.id)).toEqual(eerst.wegvakken.map((w) => w.id));
    const rot = (x: typeof r) => x.knelpunten.filter((k) => k.soort === 'rotonde').map((k) => k.id);
    expect(rot(r)).toEqual(rot(eerst));
  });
});
