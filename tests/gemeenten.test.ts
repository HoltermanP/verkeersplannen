import { describe, expect, it } from 'vitest';
import {
  GEMEENTEN, GEMEENTE_OP_CODE, gemeenteProfiel, gemeentenVanLijn, legeOmgeving, losProfielOp, profielStand, telGemeentenOp, werkPlanUit,
  type GemeenteGebied, type LngLat, type Project,
} from '../src/core';
import { legeIntake } from '../src/core';

// twee verzonnen gemeenten naast elkaar, grens op lengtegraad 6.10
const vierkant = (w: number, o: number): LngLat[] => [[w, 52.5], [o, 52.5], [o, 52.6], [w, 52.6], [w, 52.5]];
const gebieden: GemeenteGebied[] = [
  { code: '0193', naam: 'Zwolle', provincie: 'Overijssel', geometrie: { type: 'Polygon', coordinates: [vierkant(6.0, 6.1)] } },
  { code: '1783', naam: 'Westland', provincie: 'Zuid-Holland', geometrie: { type: 'MultiPolygon', coordinates: [[vierkant(6.1, 6.2)]] } },
];

describe('gemeentelijst', () => {
  it('bevat alle gemeenten, elk met code, naam en provincie', () => {
    expect(GEMEENTEN.length).toBeGreaterThanOrEqual(340);
    expect(new Set(GEMEENTEN.map((g) => g.code)).size).toBe(GEMEENTEN.length);
    for (const g of GEMEENTEN) {
      expect(g.code).toMatch(/^\d{4}$/);
      expect(g.naam && g.provincie).toBeTruthy();
      for (const d of g.documenten) expect(d.url).toMatch(/^https:\/\/lokaleregelgeving\.overheid\.nl\/CVDR\d+\/\d+$/);
    }
  });

  it('geeft elke gemeente een profiel, ook zonder vastgelegde eisen', () => {
    const zwolle = gemeenteProfiel('0193');
    expect(zwolle?.naam).toBe('Zwolle');
    expect(profielStand('0193').eigenRegels).toBe(0);
    const p = losProfielOp({ gemeentecode: '0193', wegbeheerder: 'G' });
    expect(p.maxOpenSleuf.laag).toBe('landelijk');
    expect(profielStand('1783').eigenRegels).toBeGreaterThan(5);
    expect(GEMEENTE_OP_CODE['1783'].naam).toBe('Westland');
  });
});

describe('gemeente uit de ligging van het werkvak', () => {
  it('kiest de gemeente waarin de lijn ligt', () => {
    const g = gemeentenVanLijn([[6.05, 52.55], [6.051, 52.55]], gebieden);
    expect(g.map((x) => x.naam)).toEqual(['Zwolle']);
    expect(g[0].lengte).toBeGreaterThan(60);
  });

  it('verdeelt een lijn over de grens naar lengte, grootste eerst', () => {
    const g = gemeentenVanLijn([[6.099, 52.55], [6.103, 52.55]], gebieden);
    expect(g.map((x) => x.naam)).toEqual(['Westland', 'Zwolle']);
    expect(g[0].lengte / g[1].lengte).toBeGreaterThan(2);
    expect(g[0].lengte / g[1].lengte).toBeLessThan(4);
  });

  it('geeft niets terug buiten de grenzen en telt lijsten op', () => {
    expect(gemeentenVanLijn([[5.0, 52.55], [5.001, 52.55]], gebieden)).toEqual([]);
    const som = telGemeentenOp([[{ code: 'a', naam: 'A', lengte: 10 }], [{ code: 'b', naam: 'B', lengte: 5 }, { code: 'a', naam: 'A', lengte: 2 }]]);
    expect(som).toEqual([{ code: 'a', naam: 'A', lengte: 12 }, { code: 'b', naam: 'B', lengte: 5 }]);
  });
});

describe('profiel per fase', () => {
  it('rekent een fase in een andere gemeente met de regels van die gemeente', () => {
    const omgeving = legeOmgeving();
    omgeving.gemeente = { waarde: { code: '0193', naam: 'Zwolle' }, bron: 'open data' };
    omgeving.wegbeheerder = { waarde: { soort: 'G', naam: 'Zwolle' }, bron: 'open data' };
    const fase = (id: string, extra: object) => ({ id, naam: id, werkvak: [[6.05, 52.55], [6.051, 52.55]] as LngLat[], werkvakBreedte: 1, positie: 'trottoir', zijde: 'rechts', keuze: {}, symbolenVergrendeld: false, symbolen: [], omleiding: [], ...extra });
    const project = { id: 'p', naam: 'proef', projectnummer: '1', klantId: null, status: 'concept', intake: legeIntake(), omgeving, fasen: [fase('1', {}), fase('2', { gemeente: { code: '1783', naam: 'Westland', provincie: 'Zuid-Holland' } })], versies: [] } as unknown as Project;
    const plan = werkPlanUit(project, null, {}, '2026-12-12');
    expect(plan.fasen[0].profiel.maxOpenSleuf.laag).toBe('landelijk');
    expect(plan.fasen[1].profiel.maxOpenSleuf.laagNaam).toBe('Gemeente Westland');
    expect(plan.fasen[1].profiel.maxOpenSleuf.waarde).toBe(40);
    expect(plan.fasen[1].omgeving.gemeente.waarde.naam).toBe('Westland');
    expect(plan.fasen[0].omgeving.gemeente.waarde.naam).toBe('Zwolle');
  });
});
