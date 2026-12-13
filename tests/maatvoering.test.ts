import { describe, expect, it } from 'vitest';
import { maatTekst, maatvoering, naarWGS, type Symbool } from '../src/core';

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
    expect(maten.slice(1).map((m) => Math.round(m.meter))).toEqual([10, 10, 40, 60]);
  });

  it('schrijft korte maten met een decimaal', () => {
    expect(maatTekst(3.25)).toBe('3,3 m');
    expect(maatTekst(39.6)).toBe('40 m');
  });
});
