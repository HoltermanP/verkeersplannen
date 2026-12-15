import { describe, expect, it } from 'vitest';
import { CATALOGUS, naarRD, naarWGS, PLANEISEN, voorbeeldfiguur, voorbeeldfiguren } from '../src/core';
import { standaardBeslistabel } from '../src/core/trace/beslistabel';
import { toetsTraceEisen, traceToelichting } from '../src/core/trace/toelichting';
import { standaardInvoer, type BeslistabelVersie, type Trace } from '../src/core/trace/types';
import { verwerkTrace } from '../src/core/trace/verwerk';
import { figuurSvg } from '../src/web/crowfiguursvg';
import { symboolSvg } from '../src/web/symboolgrafiek';
import { hattemBrondata, hattemTrace } from './trace-hulp';

describe('voorbeeldfiguren per maatregel', () => {
  it('geeft voor elke maatregel uit de catalogus een figuur waarin die maatregel ook echt is toegepast', () => {
    for (const snelheid of [30, 50, 80]) {
      const figuren = voorbeeldfiguren(snelheid);
      expect(figuren.map((f) => f.maatregel.id)).toEqual(CATALOGUS.map((m) => m.id));
      for (const f of figuren) {
        expect(f.keuze[f.maatregel.modaliteit]).toBe(f.maatregel.id);
        expect(f.uitwerking.symbolen.length).toBeGreaterThan(0);
        expect(figuurSvg(f)).toContain('<svg');
      }
    }
  });
  it('zet de voorwaarschuwing op de afstand uit de regelset en toont die als eis met bron en status', () => {
    const f = voorbeeldfiguur('A2', 50)!;
    const x0 = naarRD(f.uitwerking.fase.werkvak[0])[0];
    const j16 = f.uitwerking.symbolen.filter((s) => s.code === 'J16').map((s) => Math.round(naarRD(s.positie)[0] - x0));
    expect(j16.sort((a, b) => a - b)).toEqual([-100, 140]);
    const eis = f.eisen.find((e) => e.eis.startsWith('Voorwaarschuwing'))!;
    expect(eis.waarde).toBe('100 m');
    expect(eis.bron).not.toBe('');
    expect(f.eisen.some((e) => e.eis.startsWith('Figuurnummer'))).toBe(true);
    expect(f.borden.map((b) => b.code)).toEqual(expect.arrayContaining(['J16', 'F5', 'F6']));
  });
  it('legt het tijdelijke fietspad op de parkeerstrook als die er is', () => {
    const f = voorbeeldfiguur('F3', 30)!;
    const y0 = naarRD(f.uitwerking.fase.werkvak[0])[1];
    const barriers = f.uitwerking.symbolen.filter((s) => s.type === 'barrier').map((s) => naarRD(s.positie)[1] - y0);
    expect(barriers.length).toBeGreaterThan(5);
    expect(Math.max(...barriers)).toBeLessThanOrEqual(f.randen.werkzijde + 0.01);
  });
});

describe('tekstborden', () => {
  it('zet lange tekst op twee regels binnen het bord', () => {
    const svg = symboolSvg('bord', 'WIU-VOET-OVERSTEEK');
    expect(svg).toContain('>VOETGANGERS<');
    expect(svg).toContain('>OVERSTEKEN<');
    const breedte = Number(/width="([\d.]+)"/.exec(svg)![1]);
    expect(breedte).toBeGreaterThan('VOETGANGERS'.length * 28 * 0.2 * 0.7);
  });
});

describe('toelichting en indieningseisen van het tracéplan', () => {
  const tabel: BeslistabelVersie = { versie: 1, aangemaakt: '', door: '', omschrijving: '', vergrendeld: false, regels: standaardBeslistabel() };
  const trace: Trace = { id: 't', naam: 'Test', projectnummer: 'TP', klantId: null, aangemaakt: '', gewijzigd: '', opsteller: { id: 'u', naam: 'U' }, lijn: hattemTrace().map(naarWGS), invoer: standaardInvoer('2027-03-01'), methodes: {} };
  const verwerkt = verwerkTrace(trace, hattemBrondata(), tabel);
  const plan = { trace, wegvakken: verwerkt.wegvakken, knelpunten: verwerkt.knelpunten, fasen: [] };
  const klant = { id: 'k', bedrijf: 'Aannemer BV', contactpersoon: 'J. Jansen', telefoon: '010-1234567', calamiteitennummer: '06-12345678', email: 'info@voorbeeld.nl', brl9101: true };

  it('toetst alle indieningseisen en meldt wat ontbreekt zonder opdrachtgever en omschrijving', () => {
    const toets = toetsTraceEisen(plan, null, '2026-12-15');
    expect(toets).toHaveLength(PLANEISEN.length);
    const status = (id: string) => toets.find((t) => t.eis.id === id)!.status;
    expect(status('a-247')).toBe('ontbreekt');
    expect(status('a-contact')).toBe('ontbreekt');
    expect(status('a-onderbouwing')).toBe('ontbreekt');
    expect(status('t-tekenhoofd')).toBe('ontbreekt');
  });
  it('is voldaan zodra opdrachtgever en omschrijving zijn ingevuld', () => {
    const toets = toetsTraceEisen({ ...plan, trace: { ...trace, omschrijving: 'Aanleg middenspanningskabel.' } }, klant, '2026-12-15');
    const status = (id: string) => toets.find((t) => t.eis.id === id)!.status;
    for (const id of ['a-247', 'a-contact', 'a-onderbouwing', 't-tekenhoofd', 'a-brl', 'a-termijn']) expect(status(id)).toBe('voldaan');
  });
  it('noemt in de toelichting uitvoerder, 24/7-nummer en de maatregeltypes', () => {
    const tekst = JSON.stringify(traceToelichting({ ...plan, trace: { ...trace, omschrijving: 'Aanleg middenspanningskabel.' } }, klant));
    expect(tekst).toContain('Aannemer BV');
    expect(tekst).toContain('06-12345678');
    expect(tekst).toContain('Aanleg middenspanningskabel.');
    expect(tekst).toMatch(/A\d\/F\d\/V\d/);
  });
});
