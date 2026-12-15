import { describe, expect, it } from 'vitest';
import { AFZETTING_HART, Lijn, legeIntake, legeOmgeving, naarRD, VEILIGHEIDSRUIMTE, vrijeRuimteStroken, werkPlanUit, type Fase, type LngLat, type Project } from '../src/core';

const werkvak: LngLat[] = [[4.2200, 51.9900], [4.2204, 51.9902]];
const fase = (v: Partial<Fase> = {}): Fase => ({ id: 'f', naam: '1', werkvak, positie: 'rijbaan', zijde: 'rechts', werkvakBreedte: 1.5, keuze: {}, symbolenVergrendeld: false, symbolen: [], omleiding: [], ...v });
const afstandTotAs = (p: LngLat) => {
  const l = Lijn.vanWGS(werkvak), q = naarRD(p);
  let d = Infinity;
  for (let s = 0; s <= l.lengte; s += 0.1) { const c = l.punt(s); d = Math.min(d, Math.hypot(c[0] - q[0], c[1] - q[1])); }
  return d;
};

describe('vrije ruimte tussen werkruimte en langsafzetting', () => {
  it('strook van de rand van het werkvak tot 0,60 m ernaast, aan de verkeerszijde', () => {
    const [s, ...rest] = vrijeRuimteStroken(fase(), true, 'A3');
    expect(rest).toHaveLength(0);
    expect(s.meter).toBe(VEILIGHEIDSRUIMTE.vrijeRuimte);
    expect(afstandTotAs(s.maat[0])).toBeCloseTo(0.75, 1);
    expect(afstandTotAs(s.maat[1])).toBeCloseTo(0.75 + 0.6, 1);
  });
  it('werk in het midden: aan beide zijden; buiten de rijbaan of bij een afsluiting: geen strook', () => {
    expect(vrijeRuimteStroken(fase({ zijde: 'midden' }), true, 'A3')).toHaveLength(2);
    expect(vrijeRuimteStroken(fase(), false, 'A0')).toHaveLength(0);
    expect(vrijeRuimteStroken(fase(), true, 'A6')).toHaveLength(0);
  });
  it('bakens staan met hun hart voorbij de strook; bij een volledige afsluiting staan er geen langsbakens', () => {
    const o = legeOmgeving();
    o.profiel.rijbaanBreedte = { waarde: 7, bron: 'handmatig' };
    const project = (auto: string): Project => ({ id: 'p', klantId: null, naam: 't', projectnummer: 'T', status: 'intake', aangemaakt: '', gewijzigd: '', opsteller: '', intake: { ...legeIntake('sleuf-rijbaan', '2027-01-04'), positie: 'rijbaan' }, omgeving: o, fasen: [fase({ keuze: { auto } })], versies: [] });
    const bakens = (auto: string) => werkPlanUit(project(auto), null, {}, '2027-01-04').fasen[0].symbolen.filter((s) => s.type === 'baken');
    const langs = bakens('A3').map((b) => afstandTotAs(b.positie)).filter((d) => Math.abs(d - (0.75 + AFZETTING_HART)) < 0.05);
    expect(langs.length).toBeGreaterThan(2);
    expect(bakens('A6')).toHaveLength(0);
  });
});
