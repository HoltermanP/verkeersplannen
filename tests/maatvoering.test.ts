import { describe, expect, it } from 'vitest';
import { maakMaatOpmaak, maatTekst, maatvoering, naarWGS, type P2, type Symbool } from '../src/core';

const punt = (x: number, y = 0) => naarWGS([200000 + x, 500000 + y]);
const sym = (x: number, type: Symbool['type'], code?: string, y = -3): Symbool => ({ id: `${type}${x}${y}`, type, code, positie: punt(x, y), automatisch: true });

describe('maatvoering', () => {
  const werkvak = [punt(0), punt(40)];
  const maten = maatvoering(werkvak, [
    sym(-60, 'bord', 'J16'), sym(-20, 'bord', 'J17'), sym(-10, 'baken'), sym(20, 'baken'),
    sym(100, 'bord', 'J16', 3), sym(10, 'bord', 'E1'), sym(-200, 'bord', 'C2', 300),
  ]);

  it('geeft de lengte van het werkvak', () => {
    expect(maten[0].soort).toBe('werkvak');
    expect(maten[0].meter).toBeCloseTo(40, 0);
  });

  it('meet de ketting vanaf het werkvak naar beide kanten en negeert borden op een andere weg', () => {
    expect(maten.filter((m) => m.soort === 'afstand').map((m) => Math.round(m.meter))).toEqual([10, 10, 40, 60]);
    expect(Math.round(maten.at(-1)!.meter)).toBe(160);
    expect(maten.at(-1)!.soort).toBe('totaal');
  });

  it('schrijft korte maten met een decimaal', () => {
    expect(maatTekst(3.25)).toBe('3,3 m');
    expect(maatTekst(39.6)).toBe('40 m');
  });
});

describe('opmaak van de maatketting', () => {
  const lijn = (van: number, tot: number): P2[] => [[van, 0], [tot, 0]];
  const { tekeningen } = maakMaatOpmaak(
    [{ lijn: lijn(0, 40), meter: 40, soort: 'werkvak' }, { lijn: lijn(40, 43), meter: 3, soort: 'afstand' }, { lijn: lijn(0, 43), meter: 43, soort: 'totaal' }],
    { u: 1, kant: 1, tekstBreedte: (t) => t.length * 1.4, mijd: [[20, 12]] },
  );

  it('legt de lijn buiten de symbolen en de totaalmaat daar weer buiten', () => {
    expect(tekeningen[0].lijn[0][1]).toBeGreaterThan(12);
    expect(tekeningen[2].lijn[0][1]).toBeGreaterThan(tekeningen[0].lijn[0][1]);
  });

  it('schuift het label van een korte maat uit en laat labels niet overlappen', () => {
    expect(tekeningen[1].verwijzing).toBeDefined();
    const vak = (l: (typeof tekeningen)[number]['label']) => [l.x - l.w / 2, l.x + l.w / 2, l.y - l.h / 2, l.y + l.h / 2];
    for (const a of tekeningen) for (const b of tekeningen) if (a !== b) {
      const [x1, x2, y1, y2] = vak(a.label), [u1, u2, v1, v2] = vak(b.label);
      expect(x1 < u2 && u1 < x2 && y1 < v2 && v1 < y2).toBe(false);
    }
  });
});
