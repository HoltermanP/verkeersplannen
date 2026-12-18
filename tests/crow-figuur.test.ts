import { describe, expect, it } from 'vitest';
import { aanloopMeldingen, CATALOGUS, legeIntake, maatvoering, Wegennet, naarRD, naarWGS, PLANEISEN, voorbeeldfiguur, voorbeeldfiguren, werkFaseUit, type Fase, type Symbool } from '../src/core';
import { standaardBeslistabel } from '../src/core/trace/beslistabel';
import { toetsTraceEisen, traceToelichting } from '../src/core/trace/toelichting';
import { standaardInvoer, type BeslistabelVersie, type Trace } from '../src/core/trace/types';
import { verwerkTrace } from '../src/core/trace/verwerk';
import { MIN_WERKVAK_VOORBEELD } from '../src/core/crowfiguur';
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
    // 100 m vóór het begin van de afzetting: invoeging 20 m en buffer 10 m aan de werkzijde, buffer 5 m en uitloop 10 m aan de overzijde
    expect(j16.sort((a, b) => a - b)).toEqual([-130, 155]);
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
  it('zet de bakens op afstand van het werkvak: 0,85 m opzij en met bufferruimte ervoor en erna', () => {
    for (const [snelheid, voor, na] of [[50, 10, 5], [80, 30, 15]] as const) {
      const f = voorbeeldfiguur('A2', snelheid)!;
      const [x0, y0] = naarRD(f.uitwerking.fase.werkvak[0]);
      const wb = f.uitwerking.fase.werkvakBreedte;
      const bakens = f.uitwerking.symbolen.filter((s) => s.type === 'baken').map((s) => { const [x, y] = naarRD(s.positie); return [x - x0, y - y0]; });
      // geen baken dichter dan 0,85 m bij de rand van het werkvak, ook niet in de invoeging
      const langs = bakens.filter(([x]) => x >= -0.01 && x <= 40.01);
      expect(langs.length).toBeGreaterThan(3);
      for (const [, y] of langs) expect(y - wb / 2).toBeCloseTo(0.85, 2);
      // de invoeging is klaar op de bufferlengte vóór het werkvak, de uitloop begint pas de bufferlengte erna
      const schuin = bakens.filter(([, y]) => y - wb / 2 > 0.86).map(([x]) => x);
      expect(Math.max(...schuin.filter((x) => x < 0))).toBeLessThan(-voor);
      expect(Math.min(...schuin.filter((x) => x > 40))).toBeGreaterThan(40 + na);
      // en alles staat binnen de veiligheidsruimte waarmee de resterende rijbaan is berekend
      expect(0.85).toBeLessThan(f.uitwerking.ruimte.veiligheidsruimte);
    }
  });
  it('geeft elk voorbeeld een werkvak waarin gewerkt kan worden, ook tussen hekken', () => {
    for (const f of voorbeeldfiguren(50)) expect(f.uitwerking.fase.werkvakBreedte, f.maatregel.id).toBeGreaterThanOrEqual(MIN_WERKVAK_VOORBEELD);
  });
});

describe('logische plaats van borden', () => {
  /** Station langs het werkvak (m vanaf het begin) per symbool. */
  const station = (f: { uitwerking: { fase: Fase } }, s: Symbool) => Math.round(naarRD(s.positie)[0] - naarRD(f.uitwerking.fase.werkvak[0])[0]);
  const opnieuw = (id: string, snelheid: number, wijzig: (f: Fase) => Fase) => {
    const v = voorbeeldfiguur(id, snelheid)!;
    const u = v.uitwerking;
    const fase = wijzig({ ...u.fase, symbolen: [] });
    const intake = { ...legeIntake(), positie: fase.positie, werkvakBreedte: fase.werkvakBreedte, werkvakLengte: 40, zijde: 'rechts' as const, werktijden: 'dag' as const };
    return { uitwerking: werkFaseUit(fase, intake, u.omgeving, null, u.profiel) };
  };

  it('zet voorrangsborden en verkeerslichten vóór de invoeging en aan de overzijde vlak voor het werkvak', () => {
    for (const id of ['A2', 'A3']) {
      const f = voorbeeldfiguur(id, 50)!; // invoeging 20 m, buffer 10 m vóór en 5 m na, werkvak 0-40 m
      const wacht = f.uitwerking.symbolen.filter((s) => s.type === 'verkeerslicht' || s.code === 'F5' || s.code === 'F6').map((s) => station(f, s)).sort((a, b) => a - b);
      expect(wacht, id).toEqual([-32, 57]);
    }
  });
  it('beëindigt de snelheidsbeperking voorbij het werkvak, voor beide richtingen', () => {
    const f = voorbeeldfiguur('A1', 50)!;
    expect(f.uitwerking.symbolen.filter((s) => s.code === 'A1')).toHaveLength(2);
    expect(f.uitwerking.symbolen.filter((s) => s.code === 'A2').map((s) => station(f, s)).sort((a, b) => a - b)).toEqual([-40, 70]);
  });
  it('zet snelheidsbord en versmalling vóór het verkeerslicht, ook bij de lange invoeging van 80 km/u', () => {
    const f = voorbeeldfiguur('A3', 80)!;
    const L = Math.round(naarRD(f.uitwerking.fase.werkvak[1])[0] - naarRD(f.uitwerking.fase.werkvak[0])[0]);
    const op = (code: string | undefined, type = 'bord') => f.uitwerking.symbolen.filter((s) => s.type === type && s.code === code && s.zijweg === undefined).map((s) => station(f, s)).sort((a, b) => a - b);
    const licht = op(undefined, 'verkeerslicht');
    expect(licht).toHaveLength(2);
    // nadering aan de werkzijde (links van het werkvak) en aan de overzijde (rechts ervan)
    for (const code of ['J16', 'A1', 'J17']) { expect(op(code)[0]).toBeLessThan(licht[0]); expect(op(code)[1]).toBeGreaterThan(licht[1]); }
    expect(op('J16')[0]).toBeLessThan(op('A1')[0]);
    expect(op('A1')[0]).toBeLessThan(op('J17')[0]);
    // de snelheidsbeperking eindigt pas voorbij het licht van de tegenrichting
    expect(op('A2')[0]).toBeLessThan(licht[0]);
    expect(op('A2')[1]).toBeGreaterThan(licht[1]);
    expect(L).toBeGreaterThan(0);
  });
  it('waarschuwt fietsers op een versmald vrijliggend fietspad met een eigen J16 naast het pad', () => {
    const f = voorbeeldfiguur('F1', 60)!;
    expect(f.uitwerking.keuze.fiets).toBe('F1');
    const fiets = f.uitwerking.symbolen.filter((s) => s.code === 'J16' && /fietsers/.test(s.label ?? ''));
    const L = Math.round(naarRD(f.uitwerking.fase.werkvak[1])[0] - naarRD(f.uitwerking.fase.werkvak[0])[0]);
    expect(fiets.map((s) => station(f, s)).sort((a, b) => a - b)).toEqual([-25, L + 25]);
    expect(fiets[0].tekst).toBe('25 m');
  });
  it('stelt een parkeerverbod in als het tijdelijke voetpad op de parkeerstrook ligt', () => {
    const f = voorbeeldfiguur('V2', 30)!;
    expect(f.uitwerking.keuze.voet).toBe('V2');
    expect(f.uitwerking.ruimte.parkeer.rest).toBeGreaterThan(0);
    expect(f.uitwerking.ruimte.parkeer.inname).toBe(0);
    expect(f.uitwerking.pakket.extra.map((e) => e.code)).toContain('E1');
    expect(f.uitwerking.symbolen.filter((s) => s.code === 'E1').length).toBeGreaterThanOrEqual(2);
  });
  it('zet het inrijverbod bij de richting die wordt omgeleid', () => {
    const heen = voorbeeldfiguur('A5', 50)!;
    expect(heen.uitwerking.symbolen.filter((s) => s.code === 'C2').map((s) => station(heen, s))).toEqual([-32]);
    const terug = opnieuw('A5', 50, (f) => ({ ...f, omleidingRichting: 'terug' }));
    expect(terug.uitwerking.symbolen.filter((s) => s.code === 'C2').map((s) => station(terug, s))).toEqual([57]);
  });
  it('houdt de volgorde van de borden aan als de weg binnen de voorwaarschuwingsafstand ophoudt', () => {
    // de weg begint 31 m vóór het werkvak op een kruising; de voorwaarschuwing hoort op 100 m
    const kort = opnieuw('A1', 50, (f) => {
      const [x, y] = naarRD(f.werkvak[0]);
      return { ...f, aanloop: { ...f.aanloop!, voor: { lijn: [f.werkvak[0], naarWGS([x - 31, y])], einde: 'kruispunt', zijwegen: 0 } } };
    });
    const voor = (code: string) => kort.uitwerking.symbolen.filter((s) => s.code === code).map((s) => station(kort, s)).filter((s) => s < 0 && s > -40);
    expect(voor('J16')).toEqual([-30]);
    expect(voor('A1')).toEqual([-20]);
    expect(voor('J17')).toEqual([-10]);
    const j16 = kort.uitwerking.symbolen.find((s) => s.code === 'J16' && station(kort, s) < 0)!;
    expect(j16.tekst).toBe('30 m');
    expect(j16.label).toContain('per tak plaatsen');
  });

  describe('kruising en zijweg bij het werkvak', () => {
    // werkvak op x = 0..40. De weg eindigt 30 m ervoor op een T-kruising (Noordweg, en Zuidweg met eenrichtingsverkeer van de
    // kruising af); 40 m na het werkvak komt de Zijstraat op de weg uit.
    const X = 150000, Y = 460000;
    const net = new Wegennet([
      { lijn: [[X - 30, Y], [X, Y], [X + 80, Y], [X + 500, Y]], naam: 'Voorbeeldstraat' },
      { lijn: [[X - 30, Y], [X - 30, Y + 400]], naam: 'Noordweg' },
      { lijn: [[X - 30, Y], [X - 30, Y - 400]], naam: 'Zuidweg', richting: 'H' },
      { lijn: [[X + 80, Y], [X + 80, Y + 300]], naam: 'Zijstraat' },
    ]);
    const metNet = (id: string) => opnieuw(id, 50, (f) => ({ ...f, aanloop: net.aanloop(f.werkvak, 'test') }));
    const plek = (s: Symbool) => naarRD(s.positie).map((v, i) => Math.round(v - [X, Y][i]));

    it('vindt de takken van de kruising en de zijweg, zonder de weg waar niemand vandaan mag komen', () => {
      const a = metNet('A1').uitwerking.fase.aanloop!;
      expect(a.voor.einde).toBe('kruispunt');
      expect(a.voor.takken!.map((t) => [t.naam, t.eind, t.op])).toEqual([['Noordweg', true, 30]]);
      expect(a.na.takken!.map((t) => [t.naam, t.eind, t.op])).toEqual([['Zijstraat', false, 40]]);
      expect(aanloopMeldingen(metNet('A1').uitwerking.fase.werkvak, a).join(' ')).toContain('op de toeleidende wegen');
    });
    it('zet de borden die niet meer vóór de kruising passen op de tak, op de resterende afstand en rechts van de weg', () => {
      const u = metNet('A1').uitwerking;
      const opTak = u.symbolen.filter((s) => s.zijweg === 'Noordweg');
      // de afzetting begint 30 m vóór het werkvak, op de kruising: de hele voorwaarschuwing staat op de tak, J16 op 100 m, snelheidsbord op 66 m, J17 op 33 m
      expect(opTak.map((s) => [s.code, ...plek(s)])).toEqual([['J16', -33, 100], ['A1', -33, 66], ['J17', -33, 33]]);
      expect(opTak[0].tekst).toBe('100 m');
      expect(opTak[0].label).toContain('op tak Noordweg');
      // aan die kant staat er op de weg zelf geen voorwaarschuwing meer, en niets op de eenrichtingsweg
      expect(u.symbolen.filter((s) => s.code === 'J16' && s.zijweg === undefined && plek(s)[0] < 0)).toHaveLength(0);
      expect(u.symbolen.some((s) => s.zijweg === 'Zuidweg')).toBe(false);
    });
    it('geeft een zijweg tussen voorwaarschuwing en werkvak een eigen J16 met de afstand tot het werk', () => {
      const u = metNet('A1').uitwerking;
      const zij = u.symbolen.filter((s) => s.zijweg === 'Zijstraat');
      expect(zij.map((s) => [s.code, s.tekst, ...plek(s)])).toEqual([['J16', '40 m', 77, 15]]);
    });
    it('zet bij verkeerslichten een licht op de tak als de kruising binnen de invoeging ligt, en houdt de zijwegen buiten de maatketting', () => {
      const dicht = new Wegennet([
        { lijn: [[X - 15, Y], [X, Y], [X + 500, Y]], naam: 'Voorbeeldstraat' },
        { lijn: [[X - 15, Y], [X - 15, Y + 400]], naam: 'Noordweg' },
        { lijn: [[X - 15, Y], [X - 15, Y - 400]], naam: 'Zuidweg' },
      ]);
      const u = opnieuw('A3', 50, (f) => ({ ...f, aanloop: dicht.aanloop(f.werkvak, 'test') })).uitwerking;
      const lichten = u.symbolen.filter((s) => s.type === 'verkeerslicht');
      expect(lichten.filter((s) => s.zijweg !== undefined).map((s) => s.zijweg).sort()).toEqual(['Noordweg', 'Zuidweg']);
      expect(lichten).toHaveLength(3);
      const maten = maatvoering(u.fase.werkvak, u.symbolen, u.fase.aanloop);
      expect(maten.find((m) => m.soort === 'totaal')!.meter).toBeLessThan(40 + 15 + 15 + 100 + 5);
    });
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
