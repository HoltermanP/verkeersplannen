import { describe, expect, it } from 'vitest';
import { bepaalOmleiding, naarWGS, omleidingLijnen, type Fase, type LngLat, type OmleidingInvoer, type OsmPunt, type OsmWeg } from '../src/core';

// Proefnet in RD-meters rond een vast punt:
//
//   6 ---- Woonstraat ---- 7        (y = 150, woonstraat)
//   |                      |
// 0-1------2----3----4------5-10    (y = 0, Hoofdweg, wijkontsluitingsweg; werkvak rond knoop 3)
//   |                      |
//   8 ------ Ringweg ------ 9       (y = -600, gebiedsontsluitingsweg)
const BASIS: [number, number] = [190000, 500000];
const KNOPEN: Record<number, [number, number]> = {
  0: [-300, 0], 1: [0, 0], 2: [250, 0], 3: [500, 0], 4: [750, 0], 5: [1000, 0], 10: [1300, 0],
  6: [250, 150], 7: [750, 150], 11: [500, 150], 8: [0, -600], 9: [1000, -600],
};
const wgs = (id: number): LngLat => naarWGS([BASIS[0] + KNOPEN[id][0], BASIS[1] + KNOPEN[id][1]]);
let wegId = 100;
const weg = (nodes: number[], tags: Record<string, string>): OsmWeg => ({ id: wegId++, nodes, geometry: nodes.map((n) => { const [lon, lat] = wgs(n); return { lat, lon }; }), tags });

function net(woonstraat: Record<string, string> = {}, metRing = true): OsmWeg[] {
  return [
    weg([0, 1, 2, 3, 4, 5, 10], { highway: 'tertiary', name: 'Hoofdweg' }),
    weg([2, 6], { highway: 'residential', name: 'Zijstraat A' }),
    weg([6, 11, 7], { highway: 'residential', name: 'Woonstraat', ...woonstraat }),
    weg([7, 4], { highway: 'residential', name: 'Zijstraat B' }),
    ...(metRing ? [weg([1, 8, 9, 5], { highway: 'secondary', name: 'Ringweg' })] : []),
  ];
}

const werkvak: LngLat[] = [naarWGS([BASIS[0] + 450, BASIS[1]]), naarWGS([BASIS[0] + 550, BASIS[1]])];
const invoer = (over: Partial<OmleidingInvoer> = {}): OmleidingInvoer => ({
  wegen: net(), werkvak, werkvakBreedte: 2, positie: 'rijbaan', zijde: 'rechts', maatregel: 'A6',
  intensiteit: 100, vrachtAandeel: 0.05, rijbaanBreedte: 6, nu: '2026-12-12T00:00:00Z', ...over,
});
const straten = (r: { stappen: { straat: string }[] }) => r.stappen.map((s) => s.straat);

describe('automatische omleiding', () => {
  it('leidt weinig verkeer over de kortste route en vracht apart over de hoofdweg', () => {
    const { advies } = bepaalOmleiding(invoer());
    expect(advies).not.toBeNull();
    const overig = advies!.routes.find((r) => r.doelgroep === 'overig')!;
    const vracht = advies!.routes.find((r) => r.doelgroep === 'vracht')!;
    expect(advies!.vrachtApart).toBe(true);
    expect(straten(overig)).toEqual(['Zijstraat A', 'Woonstraat', 'Zijstraat B']);
    expect(overig.lengte).toBe(800);
    expect(overig.omrijden).toBe(300);
    expect(overig.richting).toBe('beide');
    expect(straten(vracht)).toEqual(['Ringweg']);
    expect(vracht.lengte).toBe(2200);
    expect(vracht.omrijden).toBe(1200);
    expect(advies!.vrachtReden).toContain('woonstraten');
  });

  it('leidt veel verkeer over de hoofdweg, met één route voor alle verkeer', () => {
    const { advies } = bepaalOmleiding(invoer({ intensiteit: 900 }));
    expect(advies!.vrachtApart).toBe(false);
    expect(advies!.routes).toHaveLength(1);
    expect(advies!.routes[0].doelgroep).toBe('alle');
    expect(advies!.routes[0].richting).toBe('beide');
    expect(straten(advies!.routes[0])).toEqual(['Ringweg']);
  });

  it('geeft vracht een eigen route bij een gewichtsbeperking', () => {
    const { advies } = bepaalOmleiding(invoer({ wegen: net({ maxweight: '10' }) }));
    expect(advies!.vrachtApart).toBe(true);
    expect(advies!.vrachtReden).toContain('Woonstraat: maximaal 10 t');
    expect(straten(advies!.routes.find((r) => r.doelgroep === 'vracht')!)).toEqual(['Ringweg']);
  });

  it('meldt het als een vrachtroute nodig is maar niet bestaat', () => {
    const uit = bepaalOmleiding(invoer({ wegen: net({ maxheight: '3.2' }, false) }));
    expect(uit.advies!.vrachtApart).toBe(false);
    expect(uit.uitbreiden).toBe(true);
    expect(uit.advies!.waarschuwingen.join(' ')).toContain('doorrijhoogte 3.2 m');
  });

  it('respecteert eenrichtingsverkeer: terug een andere route dan heen', () => {
    const { advies } = bepaalOmleiding(invoer({ wegen: net({ oneway: 'yes' }) }));
    const heen = advies!.routes.find((r) => r.richting === 'heen' && r.doelgroep !== 'vracht')!;
    const terug = advies!.routes.find((r) => r.richting === 'terug')!;
    expect(straten(heen)).toContain('Woonstraat');
    expect(straten(terug)).toEqual(['Ringweg']);
  });

  it('rijdt niet door een paaltje', () => {
    const paal: OsmPunt = { id: 11, positie: wgs(11), tags: { barrier: 'bollard' } };
    const { advies } = bepaalOmleiding(invoer({ punten: [paal] }));
    expect(advies!.routes.every((r) => !straten(r).includes('Woonstraat'))).toBe(true);
  });

  it('mijdt een school waar dat kan en noemt hem anders', () => {
    const school: OsmPunt = { id: 9001, positie: wgs(11), tags: { amenity: 'school', name: 'De Wegwijzer' } };
    const { advies } = bepaalOmleiding(invoer({ punten: [school], wegen: net({}, false) }));
    expect(advies!.routes[0].aandacht.join(' ')).toContain('De Wegwijzer');
  });

  it('leidt bij afsluiting van één richting alleen die richting om', () => {
    const rechts = bepaalOmleiding(invoer({ maatregel: 'A5' })).advies!;
    expect(rechts.routes.every((r) => r.richting === 'heen')).toBe(true);
    expect(rechts.routes[0].richtingTekst).toBe('richting oost');
    const links = bepaalOmleiding(invoer({ maatregel: 'A5', zijde: 'links' })).advies!;
    expect(links.routes[0].richtingTekst).toBe('richting west');
    const gedraaid = bepaalOmleiding(invoer({ maatregel: 'A5', richting: 'terug' })).advies!;
    expect(gedraaid.routes[0].richtingTekst).toBe('richting west');
  });

  it('meldt een doodlopende situatie en vraagt om een groter zoekgebied', () => {
    const uit = bepaalOmleiding(invoer({ wegen: [weg([0, 1, 2, 3, 4, 5, 10], { highway: 'tertiary', name: 'Hoofdweg' })] }));
    expect(uit.advies).toBeNull();
    expect(uit.uitbreiden).toBe(true);
  });

  it('meldt het als er geen rijbaan bij het werkvak ligt', () => {
    const ver: LngLat[] = [naarWGS([BASIS[0] + 450, BASIS[1] + 400]), naarWGS([BASIS[0] + 550, BASIS[1] + 400])];
    expect(bepaalOmleiding(invoer({ werkvak: ver })).fout).toContain('Geen rijbaan');
  });

  it('geeft de lijnen per doelgroep terug, ook voor een handgetekende route', () => {
    const basis = { omleiding: [wgs(2), wgs(6)] } as Fase;
    expect(omleidingLijnen(basis)).toEqual({ alle: [[wgs(2), wgs(6)]], vracht: [] });
    const advies = bepaalOmleiding(invoer()).advies!;
    const lijnen = omleidingLijnen({ ...basis, omleidingAdvies: advies });
    expect(lijnen.alle).toHaveLength(1);
    expect(lijnen.vracht).toHaveLength(1);
  });
});

import { afslagen, bordDatum, Lijn, omleidingsBorden, routeNummer } from '../src/core';

describe('bebording van de omleiding', () => {
  const rd = (x: number, y: number) => naarWGS([180000 + x, 560000 + y]);
  // 200 m naar het oosten, linksaf 300 m naar het noorden, rechtsaf 200 m naar het oosten
  const route = [rd(0, 0), rd(200, 0), rd(200, 300), rd(400, 300)];
  const fase = { naam: '2', omleiding: route } as Fase;

  it('herkent afslagen en hun richting, en negeert flauwe bochten', () => {
    const a = afslagen(Lijn.vanWGS(route));
    expect(a.map((x) => Math.round(x.station))).toEqual([200, 500]);
    expect(a[0].hoek).toBeGreaterThan(80);
    expect(a[1].hoek).toBeLessThan(-80);
    expect(afslagen(Lijn.vanWGS([rd(0, 0), rd(100, 0), rd(200, 20), rd(300, 60)]))).toHaveLength(0);
  });

  it('zet tekstbord, routeborden met pijl en einde omleiding met het routenummer', () => {
    const b = omleidingsBorden({ fase, straat: 'Ljouwerterdyk', volledig: false });
    expect(b.map((s) => s.code)).toEqual(['WIU-TEKST', 'WIU-ROUTE', 'WIU-ROUTE', 'WIU-EINDE']);
    expect(b.map((s) => s.pijl)).toEqual([undefined, 'links', 'rechts', undefined]);
    expect(b.every((s) => s.nummer === '2')).toBe(true);
    expect(b[0].tekst).toContain('Ljouwerterdyk');
  });

  it('bebordt beide richtingen bij een volledige afsluiting en volgt het gekozen routenummer', () => {
    const b = omleidingsBorden({ fase: { ...fase, omleidingNummer: 'B' }, straat: '', volledig: true });
    expect(b).toHaveLength(8);
    expect(b.every((s) => s.nummer === 'B')).toBe(true);
    expect(routeNummer({ naam: 'Fase oost' })).toBe('1');
  });

  it('herhaalt het routebord op lange rechte stukken', () => {
    const b = omleidingsBorden({ fase: { naam: '1', omleiding: [rd(0, 0), rd(1600, 0)] } as Fase, straat: 'A', volledig: false });
    expect(b.filter((s) => s.code === 'WIU-ROUTE' && s.pijl === 'rechtdoor')).toHaveLength(2);
  });

  it('schrijft datums zoals op een tekstbord', () => {
    expect(bordDatum('2026-01-12')).toBe('ma 12 jan.');
  });
});
