import { describe, expect, it } from 'vitest';
import { genereerMaatregelen, legeIntake } from '../src/core';
import { beslis, standaardBeslistabel, type Invoer } from '../src/core/trace/beslistabel';
import { basisProfiel, classificeer, groepen, maakWegvakken, ruimteVanWegvak } from '../src/core/trace/classificatie';
import { segmenteer } from '../src/core/trace/segmentatie';
import { standaardInvoer, typeCode, werkvakBreedte, type Beslisregel, type TraceInvoer } from '../src/core/trace/types';
import { hattemBrondata, hattemTrace, lijnX, rechteWeg, vlak, type WegOpties } from './trace-hulp';

const regels = standaardBeslistabel();
const invoer = (over: Partial<TraceInvoer> = {}): TraceInvoer => ({ ...standaardInvoer('2027-01-11'), werkruimte: 0, ...over }); // werkvak = sleuf van 0,6 m, zoals gemeten in segmenteer hieronder
/** Eén wegvak op de rechte testweg, met de sleuf op y meter van de wegas (negatief = rechts). */
const wegvak = (y: number, weg: WegOpties = {}, lengte = 300) => segmenteer(lijnX(0, lengte, y), 0.6, 'rechts', rechteWeg({ lengte, ...weg })).wegvakken[0];
let teller = 0;
const id = () => `w${++teller}`;

describe('beslistabel', () => {
  it('bevat alleen maatregelen uit de catalogus van de app, met bron en status per regel', () => {
    expect(new Set(regels.map((r) => r.maatregel))).toEqual(new Set(['A0', 'A1', 'A2', 'A3', 'A5', 'A6', 'F0', 'F1', 'F2', 'F3', 'F4', 'V0', 'V1', 'V2', 'V3']));
    for (const r of regels) { expect(r.bron.length).toBeGreaterThan(5); expect(['openbare bron', 'nog te verifiëren', 'aanname', 'geverifieerd']).toContain(r.status); }
  });

  it('stopt bij ontbrekende invoer in plaats van door te lopen naar een latere regel', () => {
    const inv = { binnenKom: null, afsluitingToegestaan: true } as unknown as Invoer;
    const u = beslis(regels, 'auto', inv);
    expect(u.regel).toBeNull();
    expect(u.reden).toContain('Binnen bebouwde kom ontbreekt');
  });

  it('kiest de eerste passende regel op volgorde en meldt het als er geen past', () => {
    const eigen: Beslisregel[] = [
      { id: 'x1', modaliteit: 'auto', volgorde: 20, voorwaarden: [{ veld: 'snelheid', op: '<=', waarde: 80 }], maatregel: 'A1', bron: 'test', status: 'aanname', toelichting: '' },
      { id: 'x2', modaliteit: 'auto', volgorde: 10, voorwaarden: [{ veld: 'snelheid', op: '<=', waarde: 30 }], maatregel: 'A0', bron: 'test', status: 'aanname', toelichting: '' },
    ];
    expect(beslis(eigen, 'auto', { snelheid: 30 } as Invoer).regel?.id).toBe('x2');
    expect(beslis(eigen, 'auto', { snelheid: 50 } as Invoer).regel?.id).toBe('x1');
    expect(beslis(eigen, 'auto', { snelheid: 100 } as Invoer).reden).toContain('Geen regel');
  });
});

describe('classificatie met vaste geometrie', () => {
  it('sleuf ver genoeg van de rijbaan: geen maatregel voor autoverkeer (A0)', () => {
    // rijbaankant op y=-3; hartlijn op y=-5: sleufrand op 1,7 m, veiligheidsruimte binnen de kom 1,35 m
    const c = classificeer(wegvak(-5), invoer(), regels);
    expect(c.voorstel).toEqual({ auto: 'A0', fiets: 'F0', voet: 'V0' });
    expect(c.handmatig).toEqual([]);
    expect(c.afsluiting).toBe(false);
  });

  it('dezelfde sleuf buiten de kom valt binnen de grotere veiligheidsruimte: versmalling (A1)', () => {
    // buiten de kom 1,60 m nodig, afstand 1,5 m: 0,1 m inname van de 8 m brede rijbaan
    const c = classificeer(wegvak(-5.8, { kom: false, rijbaan: 8, snelheid: 60 }), invoer(), regels);
    expect(c.invoer.afstandTotRijbaan).toBeCloseTo(1.5, 1);
    expect(c.voorstel?.auto).toBe('A1');
  });

  it('sleuf in een smalle rijbaan: geen regel past, de weg moet dicht en het wegvak gaat naar handmatig', () => {
    const c = classificeer(wegvak(-1.5, { rijbaan: 4.5 }), invoer({ afsluitingToegestaan: false }), regels);
    expect(c.voorstel).toBeNull();
    expect(c.afsluiting).toBe(true);
    expect(c.handmatig.join(' ')).toContain('de weg moet dicht');
  });

  it('dezelfde situatie met afsluiting toegestaan: volledige afsluiting (A6) met omleiding', () => {
    const c = classificeer(wegvak(-1.5, { rijbaan: 4.5 }), invoer({ afsluitingToegestaan: true }), regels);
    expect(c.voorstel?.auto).toBe('A6');
    expect(c.afsluiting).toBe(true);
  });

  it('werkvaklengte bepaalt de wisselstrook: kort met verkeerslichten (A3), lang eenrichting met omleiding (A5)', () => {
    // rijbaan 6,5 m, hartlijn 0,5 m binnen de kant: inname 0,8 + 1,35 = 2,15, rest 4,35 m
    const w = wegvak(-2.75, { rijbaan: 6.5 });
    expect(classificeer(w, invoer({ maxWerkvakLengte: 80 }), regels).voorstel?.auto).toBe('A3');
    expect(classificeer(w, invoer({ maxWerkvakLengte: 100 }), regels).voorstel?.auto).toBe('A5');
    expect(classificeer(w, invoer({ maxWerkvakLengte: 100 }), regels).afsluiting).toBe(true);
  });

  it('sleuf in het voetpad: voetgangers langs het werk of naar de overzijde', () => {
    // voetpad van 2 m (y -9..-7): sleuf aan de rand laat 1,5 m over, in het midden 0,7 m
    expect(classificeer(wegvak(-8.8, { fietspad: true, voetpad: true }), invoer(), regels).voorstel).toEqual({ auto: 'A0', fiets: 'F0', voet: 'V1' });
    expect(classificeer(wegvak(-8, { fietspad: true, voetpad: true }), invoer(), regels).voorstel?.voet).toBe('V2');
  });

  it('markeert regels die op een plaatshouder uit de regelset leunen', () => {
    const c = classificeer(wegvak(-5.8, { kom: false, rijbaan: 8, snelheid: 60 }), invoer(), regels);
    expect(c.plaatshouders.join(' ')).toMatch(/^A1-/);
    expect(classificeer(wegvak(-5), invoer(), regels).plaatshouders).toEqual([]);
  });

  it('neemt de handmatig-redenen uit de segmentatie over (bron uitgevallen)', () => {
    const d = rechteWeg({ lengte: 300 });
    d.uitval.push({ bron: 'snelheid', van: 0, tot: 300, tekst: 'HTTP 503' });
    d.snelheden = [];
    const c = classificeer(segmenteer(lijnX(0, 300, -1.5), 0.6, 'rechts', d).wegvakken[0], invoer(), regels);
    expect(c.voorstel).toBeNull();
    expect(c.handmatig.join(' ')).toContain('Maximumsnelheid ontbreekt');
  });
});

describe('de beslistabel geeft dezelfde keuze als de bestaande regels in de app', () => {
  // Zelfde omgeving en ruimte door genereerMaatregelen (bestaande code) en door de tabel.
  const gevallen: [string, number, WegOpties, Partial<TraceInvoer>][] = [
    ['berm, binnen de kom', -5, {}, {}],
    ['berm, buiten de kom, brede weg', -5.8, { kom: false, rijbaan: 8, snelheid: 60 }, {}],
    ['berm dicht bij smalle weg', -3.5, { rijbaan: 5 }, {}],
    ['rijbaan, kort werkvak, 30 km/u', -2.75, { rijbaan: 6.5, snelheid: 30 }, { maxWerkvakLengte: 25 }],
    ['rijbaan, werkvak 80 m', -2.75, { rijbaan: 6.5 }, { maxWerkvakLengte: 80 }],
    ['rijbaan, werkvak 100 m', -2.75, { rijbaan: 6.5 }, { maxWerkvakLengte: 100 }],
    ['rijbaan, brede weg', -3.6, { rijbaan: 8 }, {}],
    ['smalle rijbaan, afsluiting toegestaan', -1.5, { rijbaan: 4.5 }, { afsluitingToegestaan: true }],
    ['voetpad', -8, { fietspad: true, voetpad: true }, {}],
    ['fietspad', -6, { fietspad: true, voetpad: true }, {}],
  ];
  it.each(gevallen)('%s', (_naam, y, weg, extra) => {
    const w = wegvak(y, weg);
    const inv = invoer(extra);
    const r = ruimteVanWegvak(w.kenmerken, werkvakBreedte(inv))!;
    const intake = legeIntake();
    intake.duurWerkdagen = 5; // een tracé is altijd meerdaags werk
    intake.flexibiliteit.volledigeAfsluitingToegestaan = inv.afsluitingToegestaan;
    const bestaand = genereerMaatregelen({ omgeving: r.omgeving, intake, ruimte: r.ruimte, profiel: basisProfiel(), werkvakLengte: Math.min(inv.maxWerkvakLengte, w.tot - w.van) });
    const tabel = classificeer(w, inv, regels).voorstel;
    expect(tabel).toEqual(bestaand.keuze);
  });
});

describe('groeperen', () => {
  it('voegt aangrenzende wegvakken met hetzelfde type samen en splitst op wegbeheerder', () => {
    // 0-300 berm met fietspad, 300-600 zonder (zelfde type A0/F0/V0), 600-900 sleuf in de rijbaan
    const d = rechteWeg({ lengte: 900 });
    d.bgt.push(vlak('fietspad', 0, 300, -7, -5));
    const trace = [...lijnX(0, 590, -5), ...lijnX(610, 900, -2.75)];
    const wv = maakWegvakken(segmenteer(trace, 0.6, 'rechts', d).wegvakken, invoer(), regels, [], id);
    expect(wv.length).toBeGreaterThanOrEqual(3);
    const g = groepen(wv);
    expect(g.map((x) => x.type)).toEqual(['A0/F0/V0', 'A5/F0/V0']);
    expect(g[0].wegvakken.length).toBeGreaterThanOrEqual(2);
    expect(g[0].van).toBe(0);
    expect(g[1].tot).toBeCloseTo(wv[wv.length - 1].tot, 6);
  });

  it('brengt het testtracé Hattemerbroek - Hattem terug tot een handvol types, per wegbeheerder', () => {
    const wv = maakWegvakken(segmenteer(hattemTrace(), 0.6, 'rechts', hattemBrondata()).wegvakken, invoer(), regels, [], id);
    const types = new Set(wv.map((w) => (w.classificatie.voorstel && !w.classificatie.handmatig.length ? typeCode(w.classificatie.voorstel) : 'handmatig')));
    expect(types.size).toBeLessThanOrEqual(10);
    expect(types.has('A0/F0/V0')).toBe(true);
    expect(types.has('handmatig')).toBe(true);
    for (const g of groepen(wv)) expect(new Set(g.wegvakken.map((w) => w.kenmerken.wegbeheerder.waarde?.naam)).size).toBe(1);
  });

  it('behoudt een override bij opnieuw verwerken', () => {
    const ruw = segmenteer(lijnX(0, 300, -5), 0.6, 'rechts', rechteWeg({ lengte: 300 })).wegvakken;
    const eerst = maakWegvakken(ruw, invoer(), regels, [], id);
    eerst[0].override = { type: { auto: 'A1', fiets: 'F0', voet: 'V0' }, toelichting: 'bus', door: 'u1', naam: 'Reviewer', op: '2027-01-01' };
    const opnieuw = maakWegvakken(ruw, invoer(), regels, eerst, id);
    expect(opnieuw[0].id).toBe(eerst[0].id);
    expect(opnieuw[0].override?.type.auto).toBe('A1');
  });
});

describe('werkruimte naast de sleuf', () => {
  it('rekent het werkvak als sleuf plus werkruimte en schuift daarmee dichter naar de rijbaan', () => {
    expect(werkvakBreedte({ sleufBreedte: 0.6 })).toBe(2); // ouder plan zonder werkruimte: standaard 1,4 m
    expect(werkvakBreedte({ sleufBreedte: 0.6, werkruimte: 0 })).toBe(0.6);
    // sleuf 2 m uit de rijbaankant (as op y = -5, rijbaan tot y = -3)
    const meet = (inv: TraceInvoer) => classificeer(segmenteer(lijnX(0, 300, -5), werkvakBreedte(inv), 'rechts', rechteWeg({ lengte: 300 })).wegvakken[0], inv, regels);
    expect(meet(invoer({ werkruimte: 0 })).voorstel?.auto).toBe('A0'); // rand op 1,7 m: buiten de veiligheidsruimte van 1,35 m
    expect(meet(invoer({ werkruimte: 1.4 })).voorstel?.auto).toBe('A1'); // rand op 1,0 m: 0,35 m inname van de rijbaan
  });
});
