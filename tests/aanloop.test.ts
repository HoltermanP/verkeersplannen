import { describe, expect, it } from 'vitest';
import { aanloopMeldingen, aanloopSleutel, geleiding, Wegennet } from '../src/core/aanloop';
import { Lijn, naarRD, naarWGS, type XY } from '../src/core/geo';
import { standaardBeslistabel } from '../src/core/trace/beslistabel';
import { isAutoweg } from '../src/core/trace/segmentatie';
import { knelpuntSymbolen, principetypes, tekenbasis } from '../src/core/trace/tekening';
import { geldendType, standaardInvoer, type BeslistabelVersie, type Trace } from '../src/core/trace/types';
import { verwerkTrace } from '../src/core/trace/verwerk';
import type { LngLat } from '../src/core/types';
import { hattemBrondata, hattemTrace, X0, Y0 } from './trace-hulp';

const p = (x: number, y: number): XY => [X0 + x, Y0 + y];
const wgs = (pts: XY[]) => pts.map(naarWGS) as LngLat[];

// T-kruising: de weg waar gewerkt wordt loopt van zuid naar noord en eindigt op een dwarsweg (y = 0). Ten noorden daarvan ligt water.
const dwarsweg = [p(-200, 0), p(0, 0), p(200, 0)];
const zijtak = [p(0, 0), p(0, -300)];
// werkvak 3 m naast de wegas, begint 5 m onder de kruising en loopt naar het zuiden
const werkvak = wgs([p(3, -5), p(3, -65)]);

describe('wegverloop rond het werkvak', () => {
  it('stopt op een T-kruising: niets komt voorbij de dwarsweg te staan', () => {
    const a = new Wegennet([dwarsweg, zijtak]).aanloop(werkvak, 'test');
    expect(a.voor.einde).toBe('kruispunt');
    expect(Lijn.vanWGS(a.voor.lijn).lengte).toBeCloseTo(5, 0);
    const plek = geleiding(werkvak, a);
    // een bord op 100 m vóór het werkvak: bij de kruising, gemarkeerd; zonder wegverloop zou het op y = +95 in het water staan
    const bord = plek(-100, 2);
    expect(bord.voorbij).toBe('kruispunt');
    expect(bord.punt[1] - Y0).toBeLessThanOrEqual(0.5);
    expect(geleiding(werkvak)(-100, 2).punt[1] - Y0).toBeCloseTo(95, 0);
    // binnen de 5 m tot de kruising gewoon op afstand
    expect(plek(-3, 0).voorbij).toBeNull();
    expect(plek(-3, 0).punt[1] - Y0).toBeCloseTo(-2, 1);
    expect(aanloopMeldingen(werkvak, a).join(' ')).toMatch(/eindigt de weg na 5 m op een kruising/);
  });

  it('volgt een doorgaande weg langs een zijstraat en telt de zijweg', () => {
    // het NWB knipt wegvakken op kruispunten: de hoofdweg bestaat uit twee delen die bij de zijstraat samenkomen
    const hoofdweg = [p(0, 300), p(0, 40)], vervolg = [p(0, 40), p(0, -300)];
    const zijstraat = [p(0, 40), p(150, 40)];
    const a = new Wegennet([hoofdweg, vervolg, zijstraat]).aanloop(werkvak, 'test', 200);
    expect(a.voor.einde).toBe('lengte');
    expect(a.voor.zijwegen).toBe(1);
    expect(geleiding(werkvak, a)(-150, 0).voorbij).toBeNull();
    expect(aanloopMeldingen(werkvak, a).join(' ')).toMatch(/1 zijweg/);
  });

  it('volgt een bocht in plaats van rechtdoor te gaan, met behoud van de afstand tot de wegas', () => {
    // de weg buigt 30 m vóór het werkvak 30 graden af
    const bocht = [p(0, -300), p(0, 25), p(100, 25 + 173.2)];
    const a = new Wegennet([bocht]).aanloop(werkvak, 'test', 200);
    const plek = geleiding(werkvak, a);
    const q = plek(-130, 0).punt;
    const as = new Lijn(bocht);
    let d = Infinity;
    for (let s = 0; s <= as.lengte; s += 1) d = Math.min(d, Math.hypot(as.punt(s)[0] - q[0], as.punt(s)[1] - q[1]));
    expect(d).toBeGreaterThan(2);
    expect(d).toBeLessThan(4); // 3 m naast de as, ook na de bocht
    expect(q[0] - X0).toBeGreaterThan(30); // rechtdoor zou x = 3 zijn
  });

  it('meldt een doodlopende weg en negeert verouderd wegverloop na een gewijzigd werkvak', () => {
    const a = new Wegennet([[p(0, 20), p(0, -300)]]).aanloop(werkvak, 'test');
    expect(a.voor.einde).toBe('doodlopend');
    const verlegd = wgs([p(3, -10), p(3, -65)]);
    expect(a.sleutel).not.toBe(aanloopSleutel(verlegd));
    expect(geleiding(verlegd, a)(-100, 0).voorbij).toBeNull(); // rechtdoor, zoals zonder wegverloop
    expect(aanloopMeldingen(verlegd, a)).toEqual([]);
  });

  it('geeft "onbekend" als er geen evenwijdige weg in de buurt is', () => {
    const a = new Wegennet([dwarsweg.map(([x, y]) => [x, y + 500] as XY)]).aanloop(werkvak, 'test');
    expect(a.voor.einde).toBe('onbekend');
    expect(a.na.einde).toBe('onbekend');
  });
});

describe('symbolen blijven bij de weg (opgenomen brongegevens Hattem)', () => {
  const tabel: BeslistabelVersie = { versie: 1, aangemaakt: '', door: '', omschrijving: '', vergrendeld: false, regels: standaardBeslistabel() };
  const trace: Trace = { id: 't', naam: 'Test', projectnummer: 'TP', klantId: null, status: 'concept', aangemaakt: '', gewijzigd: '', opsteller: { id: 'u', naam: 'U' }, lijn: hattemTrace().map(naarWGS), invoer: standaardInvoer('2027-01-11'), methodes: {} };
  const data = hattemBrondata();
  const plan = verwerkTrace(trace, data, tabel);
  const wegen = data.nwb.filter(isAutoweg).map((w) => new Lijn(w.lijn));
  const totWeg = (q: LngLat) => {
    const r = naarRD(q);
    let d = Infinity;
    for (const l of wegen) for (let i = 1; i < l.pts.length; i++) {
      const a = l.pts[i - 1], b = l.pts[i], ab = [b[0] - a[0], b[1] - a[1]], len2 = ab[0] ** 2 + ab[1] ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((r[0] - a[0]) * ab[0] + (r[1] - a[1]) * ab[1]) / len2));
      d = Math.min(d, Math.hypot(r[0] - a[0] - ab[0] * t, r[1] - a[1] - ab[1] * t));
    }
    return d;
  };

  it('elk knelpunt heeft wegverloop uit het NWB', () => {
    expect(plan.knelpunten.every((k) => k.aanloop && k.aanloop.sleutel === aanloopSleutel(k.werkvak))).toBe(true);
  });

  it('geen automatisch symbool bij een knelpunt staat verder dan 25 m van een rijbaan', () => {
    // het zwaarste geval voor de nadering: wisselstrook met verkeerslichten (lange voorwaarschuwing en invoeging)
    let aantal = 0;
    for (const k of plan.knelpunten) {
      const w = plan.wegvakken.find((x) => x.id === k.wegvakId);
      if (!w) continue;
      for (const s of knelpuntSymbolen(k, w, trace.invoer, { auto: 'A3', fiets: 'F0', voet: 'V0' })) {
        aantal++;
        expect(totWeg(s.positie), `${k.naam}: ${s.label}`).toBeLessThan(25);
      }
    }
    expect(aantal).toBeGreaterThan(500);
  });

  it('principetekeningen volgen het tracé vóór en na het werkvak', () => {
    for (const t of principetypes(plan.wegvakken, trace.invoer, trace.lijn)) {
      const b = tekenbasis(t.wegvak, trace.invoer, t.werkvak, geldendType(t.wegvak)!, t.sleutel, t.aanloop)!;
      for (const s of b.symbolen) expect(totWeg(s.positie), `${t.sleutel}: ${s.label}`).toBeLessThan(25);
    }
  });
});
