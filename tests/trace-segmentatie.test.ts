import { describe, expect, it } from 'vitest';
import { segmenteer } from '../src/core/trace/segmentatie';
import { hattemBrondata, hattemTrace, lijnX, rechteWeg, vlak, wegvak } from './trace-hulp';

describe('segmentatie met vaste geometrie', () => {
  it('meet een sleuf in de berm: positie, rijbaanbreedte en afstand tot de rijbaan', () => {
    // rijbaan 6 m (rand op y=-3), sleuf 0,6 m breed met hartlijn op y=-4: sleufrand op y=-3,7
    const s = segmenteer(lijnX(0, 1000, -4), 0.6, 'rechts', rechteWeg());
    expect(s.wegvakken).toHaveLength(1);
    const k = s.wegvakken[0].kenmerken;
    expect(k.sleufpositie.waarde).toBe('berm');
    expect(k.rijbaanBreedte.waarde).toBeCloseTo(6, 0);
    expect(k.afstandTotRijbaan.waarde).toBeCloseTo(0.7, 1);
    expect(k.diepteInRijbaan.waarde).toBe(0);
    expect(k.rijbaanZijde.waarde).toBe('links');
    expect(k.maxSnelheid.waarde).toBe(50);
    expect(k.binnenKom.waarde).toBe(true);
    expect(k.wegbeheerder.waarde).toEqual({ soort: 'G', naam: 'Testdorp' });
    expect(s.wegvakken[0].handmatig).toEqual([]);
  });

  it('meet een sleuf in de rijbaan: inname vanaf de rijbaankant', () => {
    // hartlijn 1 m binnen de rijbaankant: verste sleufrand op 1,3 m
    const k = segmenteer(lijnX(0, 500, -2), 0.6, 'rechts', rechteWeg({ lengte: 500 })).wegvakken[0].kenmerken;
    expect(k.sleufpositie.waarde).toBe('rijbaan');
    expect(k.afstandTotRijbaan.waarde).toBe(0);
    // meetnauwkeurigheid van de doorsnede is 0,1 m
    expect(Math.abs(k.diepteInRijbaan.waarde! - 1.3)).toBeLessThanOrEqual(0.1001);
  });

  it('knipt waar de maximumsnelheid wijzigt', () => {
    const d = rechteWeg();
    const w = d.nwb[0];
    d.snelheden = [{ wvk: w.id, lijn: lijnX(0, 600, 0), waarde: 50 }, { wvk: w.id, lijn: lijnX(600, 1000, 0), waarde: 80 }];
    const s = segmenteer(lijnX(0, 1000, -4), 0.6, 'rechts', d);
    expect(s.wegvakken.map((x) => x.kenmerken.maxSnelheid.waarde)).toEqual([50, 80]);
    expect(Math.abs(s.wegvakken[0].tot - 600)).toBeLessThanOrEqual(10);
    expect(s.wegvakken[1].van).toBe(s.wegvakken[0].tot);
  });

  it('knipt op wegbeheerder, bebouwde kom en fietspad', () => {
    const d = rechteWeg({ lengte: 400 });
    const p = wegvak(400, 1000, { beheerderSoort: 'P', beheerderNaam: 'Overijssel', gemeente: 'Buurdorp' });
    d.nwb.push(p);
    d.snelheden.push({ wvk: p.id, lijn: p.lijn, waarde: 50 });
    d.wegcategorie.push({ wvk: p.id, lijn: p.lijn, waarde: 'gebiedsontsluitingsweg' });
    d.bgt.push(vlak('rijbaan', 400, 1000, -3, 3), vlak('berm', 400, 1000, -5, -3), vlak('fietspad', 700, 1000, -7, -5));
    const s = segmenteer(lijnX(0, 1000, -4), 0.6, 'rechts', d);
    expect(s.wegvakken.map((x) => [x.kenmerken.wegbeheerder.waarde?.naam, x.kenmerken.binnenKom.waarde, x.kenmerken.fietspad.waarde])).toEqual([
      ['Testdorp', true, false], ['Overijssel', false, false], ['Overijssel', false, true],
    ]);
    expect(s.wegvakken[1].kenmerken.wegtype.waarde).toBe('gebiedsontsluitingsweg');
  });

  it('maakt geen los wegvak van een zijstraat of inrit die de sleuf kruist', () => {
    const d = rechteWeg();
    d.bgt.push(vlak('rijbaan', 490, 496, -40, -3, 'rijbaan lokale weg'), vlak('inrit', 700, 704, -5, -3));
    d.nwb.push({ ...wegvak(0, 1), lijn: [[200493, 499960], [200493, 500000]], straat: 'Zijstraat' });
    const s = segmenteer(lijnX(0, 1000, -4), 0.6, 'rechts', d);
    expect(s.wegvakken).toHaveLength(1);
    expect(s.wegvakken[0].kenmerken.sleufpositie.waarde).toBe('berm');
    expect(s.wegvakken[0].kenmerken.straat.waarde).toBe('Teststraat');
  });

  it('gokt niet als een bron uitvalt: kenmerk ontbreekt en het wegvak gaat naar handmatig', () => {
    const d = rechteWeg();
    d.uitval.push({ bron: 'snelheid', van: 0, tot: 1000, tekst: 'HTTP 503' });
    d.snelheden = [];
    const w = segmenteer(lijnX(0, 1000, -4), 0.6, 'rechts', d).wegvakken[0];
    expect(w.kenmerken.maxSnelheid).toMatchObject({ waarde: null, soort: 'ontbreekt' });
    expect(w.kenmerken.maxSnelheid.bron).toContain('niet bereikbaar: HTTP 503');
    expect(w.handmatig.join(' ')).toContain('Maximumsnelheid ontbreekt');
    // de andere kenmerken blijven gewoon gemeten
    expect(w.kenmerken.rijbaanBreedte.waarde).toBeCloseTo(6, 0);
  });

  it('zet alleen het getroffen deel op handmatig bij uitval van de BGT over een stuk tracé', () => {
    const d = rechteWeg();
    d.uitval.push({ bron: 'bgt', van: 0, tot: 400, tekst: 'geen antwoord binnen 30 s' });
    d.bgt = d.bgt.map((v) => vlak(v.strook, 400, 1000, v.ringen[0][0][1] - 500000, v.ringen[0][2][1] - 500000));
    const s = segmenteer(lijnX(0, 1000, -4), 0.6, 'rechts', d);
    expect(s.wegvakken).toHaveLength(2);
    expect(s.wegvakken[0].kenmerken.rijbaanBreedte.soort).toBe('ontbreekt');
    expect(s.wegvakken[0].handmatig.join(' ')).toContain('BGT (PDOK) niet bereikbaar');
    expect(s.wegvakken[1].handmatig).toEqual([]);
  });

  it('meldt een tracé dat niet langs een weg loopt en een verkeerd opgegeven zijde', () => {
    const geenWeg = segmenteer(lijnX(0, 300, -200), 0.6, 'rechts', rechteWeg()).wegvakken[0];
    expect(geenWeg.kenmerken.wegbeheerder.soort).toBe('ontbreekt');
    expect(geenWeg.handmatig.join(' ')).toContain('Geen weg gevonden');
    const zijde = segmenteer(lijnX(0, 300, -4), 0.6, 'links', rechteWeg()).wegvakken[0];
    expect(zijde.handmatig.join(' ')).toContain('komt niet overeen met de BGT');
  });
});

describe('segmentatie van het testtracé Hattemerbroek - Hattem (opgenomen brondata)', () => {
  const s = segmenteer(hattemTrace(), 0.6, 'rechts', hattemBrondata());
  it('dekt het hele tracé aaneensluitend', () => {
    expect(s.lengte).toBeGreaterThan(3000);
    expect(s.wegvakken[0].van).toBe(0);
    expect(s.wegvakken[s.wegvakken.length - 1].tot).toBeCloseTo(s.lengte, 3);
    s.wegvakken.slice(1).forEach((w, i) => expect(w.van).toBeCloseTo(s.wegvakken[i].tot, 6));
  });
  it('vindt twee wegbeheerders en de gemeentegrens', () => {
    const beheerders = s.wegvakken.map((w) => w.kenmerken.wegbeheerder.waarde?.naam);
    expect([...new Set(beheerders)]).toEqual(['Oldebroek', 'Hattem']);
    const grens = s.wegvakken.find((w) => w.kenmerken.wegbeheerder.waarde?.naam === 'Hattem')!.van;
    expect(grens).toBeGreaterThan(1900);
    expect(grens).toBeLessThan(2200);
  });
  it('leest snelheid, kom en rijbaanbreedte uit de bronnen', () => {
    expect(new Set(s.wegvakken.map((w) => w.kenmerken.maxSnelheid.waarde))).toEqual(new Set([30, 50, 60]));
    expect(s.wegvakken.some((w) => w.kenmerken.binnenKom.waarde === false)).toBe(true);
    expect(s.wegvakken.every((w) => w.kenmerken.maxSnelheid.soort === 'open data')).toBe(true);
    for (const w of s.wegvakken) expect(w.kenmerken.rijbaanBreedte.waarde).toBeGreaterThan(2.5);
  });
});
