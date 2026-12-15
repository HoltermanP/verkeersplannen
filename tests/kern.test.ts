import { describe, expect, it } from 'vitest';
import {
  berekenRuimte, binnenTijdvakken, eindNaWerkdagen, feestdagen, genereerMaatregelen, inTerugkerendInterval,
  legeIntake, legeOmgeving, losProfielOp, naarRD, naarWGS, pasen, schoolRegio, vulSchattingenAan, waarden,
  werkPlanUit, Lijn, naarDXF, analyseer, gemetenWerkzijde, bewonersbrief, bewonersbriefInhoud, type Omgeving, type Project, type Fase, type LngLat,
} from '../src/core';

const VANDAAG = '2026-12-11';

function omgeving(over: Partial<Omgeving> = {}, profiel: Partial<Record<string, number | string>> = {}): Omgeving {
  const o = legeOmgeving();
  const h = <T,>(w: T) => ({ waarde: w, bron: 'handmatig' as const });
  o.gemeente = h({ code: '1783', naam: 'Westland' });
  o.provincie = h('Zuid-Holland');
  o.wegbeheerder = h({ soort: 'G' as const, naam: 'Westland' });
  o.maxSnelheid = h(30);
  o.intensiteitMvtPerUur = h(150);
  o.profiel.rijbaanBreedte = h(Number(profiel.rijbaan ?? 6));
  o.profiel.trottoirBreedte = h(Number(profiel.trottoir ?? 2));
  o.profiel.parkeerstrookBreedte = h(Number(profiel.parkeer ?? 0));
  o.profiel.fietsvoorziening = h((profiel.fiets as 'geen') ?? 'geen');
  o.profiel.fietspadBreedte = h(Number(profiel.fietsbreedte ?? 0));
  return { ...o, ...over };
}

const pw = waarden(losProfielOp({ gemeentecode: '1783', provincie: 'Zuid-Holland', wegbeheerder: 'G' }));

describe('kalender', () => {
  it('berekent Pasen en feestdagen', () => {
    expect(pasen(2027)).toBe('2027-03-28');
    expect(pasen(2026)).toBe('2026-04-05');
    expect(feestdagen(2027).find((f) => f.naam === 'Hemelvaartsdag')?.datum).toBe('2027-05-06');
    expect(feestdagen(2027).find((f) => f.naam === 'Koningsdag')?.datum).toBe('2027-04-27');
  });
  it('telt werkdagen zonder weekend en feestdagen', () => {
    // vrijdag 2027-04-23, 3 werkdagen: vr, ma 26, (di 27 Koningsdag) wo 28
    expect(eindNaWerkdagen('2027-04-23', 3)).toBe('2027-04-28');
  });
  it('herkent terugkerende intervallen over de jaarwisseling', () => {
    expect(inTerugkerendInterval('2026-12-20', '11-15', '12-31')).toBe(true);
    expect(inTerugkerendInterval('2027-01-02', '12-20', '01-05')).toBe(true);
    expect(inTerugkerendInterval('2027-03-02', '12-20', '01-05')).toBe(false);
  });
  it('tijdvakken over middernacht', () => {
    expect(binnenTijdvakken('20:00', '06:00', [['09:00', '16:00'], ['19:00', '07:00']])).toBe(true);
    expect(binnenTijdvakken('08:00', '12:00', [['09:00', '16:00'], ['19:00', '07:00']])).toBe(false);
  });
  it('regio schoolvakantie', () => {
    expect(schoolRegio('Zuid-Holland', 'Westland').regio).toBe('midden');
    expect(schoolRegio('Gelderland', 'Nijmegen').regio).toBe('zuid');
    expect(schoolRegio('Gelderland', 'Hattem').regio).toBe('noord');
    expect(schoolRegio('Noord-Holland', 'Amsterdam').regio).toBe('noord');
  });
});

describe('geo', () => {
  it('RD heen en terug', () => {
    const p: LngLat = [4.20848063, 51.99439418];
    const rd = naarRD(p);
    expect(rd[0]).toBeCloseTo(74047, -1);
    expect(rd[1]).toBeCloseTo(445769, -1);
    const terug = naarWGS(rd);
    expect(terug[0]).toBeCloseTo(p[0], 6);
  });
  it('lijn offset en verlenging', () => {
    const l = new Lijn([[0, 0], [10, 0]]);
    expect(l.lengte).toBe(10);
    expect(l.punt(-5)).toEqual([-5, 0]);
    expect(l.offset(5, 2)).toEqual([5, 2]); // links van oost = noord
    expect(l.bearing(5)).toBeCloseTo(90);
  });
});

describe('gemeenteprofiel', () => {
  it('Westland overschrijft landelijke basis, andere gemeente valt terug', () => {
    const w = losProfielOp({ gemeentecode: '1783', provincie: 'Zuid-Holland', wegbeheerder: 'G', peildatum: VANDAAG });
    expect(w.spitstijden.waarde).toEqual([['07:00', '09:00'], ['16:00', '19:00']]);
    expect(w.spitstijden.laag).toBe('gemeente');
    expect(w.spitstijden.status).toBe('uitgelezen');
    expect(w.decemberstop.waarde?.van).toBe('11-15');
    const x = losProfielOp({ gemeentecode: '0363', provincie: 'Noord-Holland', wegbeheerder: 'G' });
    expect(x.spitstijden.laag).toBe('landelijk');
    expect(x.spitstijden.status).toBe('afgeleid');
    expect(x.decemberstop.waarde).toBeNull();
  });
  it('provinciale weg gebruikt geen gemeentelijke regels', () => {
    const p = losProfielOp({ gemeentecode: '1783', provincie: 'Zuid-Holland', wegbeheerder: 'P' });
    expect(p.decemberstop.laag).toBe('landelijk');
  });
  it('gebiedslaag wint binnen polygoon en markeert verouderde bronnen', () => {
    const p = losProfielOp(
      { gemeentecode: '9999', wegbeheerder: 'G', punt: [5, 52], peildatum: '2026-12-11' },
      {
        gemeenten: { '9999': { code: '9999', naam: 'Test', regels: { maxOpenSleuf: { waarde: 30, status: 'geverifieerd', bron: { titel: 'oud', datum: '2020-01-01' } } }, documenten: [] } },
        gebieden: [{ id: 'g', gemeentecode: '9999', naam: 'Centrum', polygoon: [[4.9, 51.9], [5.1, 51.9], [5.1, 52.1], [4.9, 52.1]], regels: { werkbareUrenWerkdag: { waarde: [['06:00', '10:00']], status: 'geverifieerd' } } }],
      },
    );
    expect(p.werkbareUrenWerkdag.laag).toBe('gebied');
    expect(p.maxOpenSleuf.status).toBe('verouderd');
  });
});

describe('ruimteberekening en maatregelkeuze', () => {
  it('huisaansluiting in breed trottoir raakt de rijbaan niet', () => {
    const o = omgeving({}, { rijbaan: 6, trottoir: 3.0 });
    const r = berekenRuimte(o, { positie: 'trottoir', werkvakBreedte: 1.2, zijde: 'rechts' });
    expect(r.voet.rest).toBeCloseTo(1.8); // ≥ 1,35 m veiligheidsruimte en ≥ 1,50 m voetganger
    expect(r.werkInRijbaan).toBe(false);
    const m = genereerMaatregelen({ omgeving: o, intake: legeIntake(), ruimte: r, profiel: pw, werkvakLengte: 8 });
    expect(m.keuze.auto).toBe('A0');
    expect(m.keuze.voet).toBe('V1');
  });
  it('werkvak breder dan trottoir loopt de rijbaan in met veiligheidsruimte', () => {
    const o = omgeving({}, { rijbaan: 6, trottoir: 1.5 });
    const r = berekenRuimte(o, { positie: 'trottoir', werkvakBreedte: 2.0, zijde: 'rechts' });
    expect(r.rijbaan.inname).toBeCloseTo(0.5 + 1.35); // 0,5 overloop + 1,35 veiligheidsruimte binnen de kom
    expect(r.restRijbaan).toBeCloseTo(4.15);
    const m = genereerMaatregelen({ omgeving: o, intake: legeIntake(), ruimte: r, profiel: pw, werkvakLengte: 20 });
    expect(m.keuze.auto).toBe('A2'); // 4,15 < 5,5: geen tweerichting; ≥ 3,5 en ≤ 25 m: voorrang
    expect(m.keuze.voet).not.toBe('V0');
  });
  it('sleuf in smalle rijbaan leidt tot afsluiting', () => {
    const o = omgeving({}, { rijbaan: 5 });
    const r = berekenRuimte(o, { positie: 'rijbaan', werkvakBreedte: 2.5, zijde: 'rechts' });
    expect(r.restRijbaan).toBeCloseTo(1.15);
    const m = genereerMaatregelen({ omgeving: o, intake: legeIntake('sleuf-rijbaan'), ruimte: r, profiel: pw, werkvakLengte: 50 });
    expect(m.keuze.auto).toBe('A6');
    expect(m.auto.find((k) => k.maatregel.id === 'A3')?.haalbaar).toBe(false);
  });
  it('lang werkvak met druk verkeer kiest verkeerslichten', () => {
    const o = omgeving({ intensiteitMvtPerUur: { waarde: 600, bron: 'handmatig' }, maxSnelheid: { waarde: 50, bron: 'handmatig' } }, { rijbaan: 8 });
    const r = berekenRuimte(o, { positie: 'rijbaan', werkvakBreedte: 2.5, zijde: 'rechts' });
    expect(r.restRijbaan).toBeCloseTo(4.15);
    const m = genereerMaatregelen({ omgeving: o, intake: legeIntake('sleuf-rijbaan'), ruimte: r, profiel: pw, werkvakLengte: 70 });
    expect(m.keuze.auto).toBe('A3');
    expect(m.extra.some((e) => e.code === 'A1-30')).toBe(true);
  });
  it('vrijliggend fietspad geraakt: fietsers mengen bij 30 km/u', () => {
    const o = omgeving({}, { rijbaan: 6, trottoir: 0, fiets: 'vrijliggend fietspad', fietsbreedte: 2 });
    const r = berekenRuimte(o, { positie: 'fietspad', werkvakBreedte: 1.5, zijde: 'rechts' });
    expect(r.fiets.inname).toBeCloseTo(1.5);
    const m = genereerMaatregelen({ omgeving: o, intake: legeIntake(), ruimte: r, profiel: pw, werkvakLengte: 30 });
    expect(['F2', 'F3']).toContain(m.keuze.fiets);
  });
});

describe('dwarsprofiel', () => {
  it('leest rijbaan- en trottoirbreedte uit een doorsnede', () => {
    const segs = [
      { strook: 'leeg' as const, van: -25, tot: -1 },
      { strook: 'voetpad' as const, van: -1, tot: 1 },
      { strook: 'rijbaan' as const, van: 1, tot: 6.5 },
      { strook: 'voetpad' as const, van: 6.5, tot: 8.5 },
      { strook: 'leeg' as const, van: 8.5, tot: 25 },
    ];
    const a = analyseer(segs);
    expect(a.rijbaanBreedte).toBe(5.5);
    expect(a.trottoirBreedte).toBe(2);
    expect(a.rijbaanZijde).toBe('links');
    expect(a.werkInRijbaan).toBe(false);
  });
});

describe('dwarsprofiel met echte BGT-data', () => {
  // Havenstraat Naaldwijk, doorsnede op 25 m (PDOK BGT, opgehaald 11-12-2026), werkvaklijn in het rechter trottoir (offset -3,3 m)
  it('meet rijbaan 4,8 m en trottoir 2,0 m', () => {
    const ruw: [string, number, number][] = [['leeg', -20, -4.3], ['voetpad', -4.3, -2.3], ['rijbaan', -2.3, 2.5], ['voetpad', 2.5, 4.1], ['leeg', 4.1, 20]];
    const segs = ruw.map(([strook, van, tot]) => ({ strook: strook as 'leeg', van: van + 3.3, tot: tot + 3.3 }));
    const a = analyseer(segs);
    expect(a.rijbaanBreedte).toBe(4.8);
    expect(a.trottoirBreedte).toBe(2);
    expect(a.rijbaanZijde).toBe('links');
    expect(a.werkInRijbaan).toBe(false);
  });
});

describe('volledige uitwerking', () => {
  it('werkt een project met één fase uit tot symbolen, controles en DXF', () => {
    const intake = { ...legeIntake('sleuf-rijbaan', VANDAAG), startdatum: '2027-03-01', klicMeldnummer: '26G123456' };
    const fase: Fase = {
      id: 'f1', naam: '1', werkvak: [[4.2080, 51.9944], [4.2088, 51.9944]], positie: 'rijbaan', zijde: 'rechts', werkvakBreedte: 2.5,
      keuze: {}, symbolenVergrendeld: false, symbolen: [], omleiding: [],
    };
    const project: Project = {
      id: 'p', klantId: null, naam: 'Test', projectnummer: 'VP-1', status: 'in uitwerking', aangemaakt: VANDAAG, gewijzigd: VANDAAG, opsteller: 'PV',
      intake, omgeving: omgeving({ maxSnelheid: { waarde: 50, bron: 'handmatig' }, intensiteitMvtPerUur: { waarde: 600, bron: 'handmatig' } }, { rijbaan: 8 }), fasen: [fase], versies: [],
    };
    const plan = werkPlanUit(project, null, {}, VANDAAG);
    const f = plan.fasen[0];
    expect(f.keuze.auto).toBe('A3');
    expect(f.symbolen.filter((s) => s.code === 'J16')).toHaveLength(2);
    expect(f.symbolen.filter((s) => s.type === 'verkeerslicht')).toHaveLength(2);
    expect(f.controles.find((c) => c.id === 'bord-j16')?.status).toBe('ok');
    expect(f.planning.vroegsteStart).toBe('2027-01-08');
    expect(f.planning.conflicten.some((c) => c.soort === 'aanvraagtermijn')).toBe(false);
    expect(f.materiaal.some((m) => m.omschrijving.startsWith('Verkeerslichtinstallatie'))).toBe(true);
    const brief = bewonersbriefInhoud(project, plan, f, null, VANDAAG);
    expect(brief.kern.map((k) => k.label)).toEqual(['Wat', 'Waar', 'Wanneer', 'Werktijden']);
    expect(brief.gevolgen[0]).toMatchObject({ label: 'Met de auto' });
    expect(brief.gevolgen[0].tekst).toContain('verkeerslichten');
    expect(brief.gevolgen.at(-1)?.label).toBe('Hulpdiensten');
    expect(brief.kaart.legenda.map((l) => l.soort)).toEqual(['werkvak']);
    expect(bewonersbrief(project, plan, f, null, VANDAAG)).toContain('Wat merkt u ervan?');
    const dxf = naarDXF(plan.fasen);
    expect(dxf).toContain('WERKVAK');
    expect(dxf.trim().endsWith('EOF')).toBe(true);
  });
  it('signaleert decemberstop in winkelgebied Westland', () => {
    const o = omgeving({ winkelgebied: { waarde: true, bron: 'handmatig' } });
    const intake = { ...legeIntake('huisaansluiting-trottoir', VANDAAG), startdatum: '2027-11-20' };
    const project: Project = {
      id: 'p', klantId: null, naam: 'T', projectnummer: '', status: 'intake', aangemaakt: VANDAAG, gewijzigd: VANDAAG, opsteller: '',
      intake, omgeving: vulSchattingenAan(o),
      fasen: [{ id: 'f', naam: '1', werkvak: [[4.208, 51.9944], [4.2081, 51.9944]], positie: 'trottoir', zijde: 'rechts', werkvakBreedte: 1.2, keuze: {}, symbolenVergrendeld: false, symbolen: [], omleiding: [] }],
      versies: [],
    };
    const f = werkPlanUit(project, null, {}, VANDAAG).fasen[0];
    expect(f.planning.conflicten.find((c) => c.soort === 'decemberstop')?.ernst).toBe('blokkerend');
    expect(f.planning.voorstellen.length).toBeGreaterThan(0);
  });
});

import { CROW96B, crowRegels, crowStatusTelling, snelheidsParameters as sp96 } from '../src/core';
describe('CROW 96b-regelset', () => {
  it('elke regel heeft bron en status', () => {
    for (const r of crowRegels()) { expect(r.bron.length).toBeGreaterThan(0); expect(['nog te verifiëren', 'openbare bron', 'geverifieerd', 'aanname']).toContain(r.status); }
    const t = crowStatusTelling();
    expect(t.geverifieerd + t.openbareBron + t.teVerifieren + t.aanname).toBe(t.totaal);
  });
  it('snelheidsparameters komen uit de regelset', () => {
    expect(sp96(50).veiligheidsruimteZijdelings).toBe(CROW96B.snelheidsklassen[1].veiligheidsruimteZijdelings.waarde);
    expect(sp96(120).taperLengte).toBe(CROW96B.snelheidsklassen[4].taperLengte.waarde);
  });
});

import { paePerUur, verkeerslichtenMaxPae, toetsPlaneisen, planeisenTelling, PLANEISEN, PLANEISEN_BRONNEN, tekeningOpmerkingen, maatvoeringLangs, toelichting as toel } from '../src/core';
describe('nagerekende regelset (12-12-2026)', () => {
  it('veiligheidsruimte volgt de bebouwde kom, niet de snelheid', () => {
    expect(sp96(60, true).veiligheidsruimteZijdelings).toBeCloseTo(1.35);
    expect(sp96(50, false).veiligheidsruimteZijdelings).toBeCloseTo(1.6);
    expect(sp96(50).veiligheidsruimteZijdelings).toBeCloseTo(1.35);
  });
  it('voorwaarschuwing uit Wijdemeren fig. 14 en 15', () => {
    expect(sp96(30).voorwaarschuwingAfstand).toBe(50);
    expect(sp96(50).voorwaarschuwingAfstand).toBe(100);
  });
  it('intensiteit in pae: vracht telt dubbel; capaciteit verkeerslichten daalt met de lengte', () => {
    expect(paePerUur(400, 0)).toBe(400);
    expect(paePerUur(400, 0.25)).toBe(500);
    expect(verkeerslichtenMaxPae(25)).toBe(1100);
    expect(verkeerslichtenMaxPae(60)).toBe(900);
  });
});

describe('indieningseisen verkeersplan', () => {
  const project = (naam: string, nummer: string, opsteller: string): Project => ({
    id: 'p', klantId: null, naam, projectnummer: nummer, status: 'intake', aangemaakt: VANDAAG, gewijzigd: VANDAAG, opsteller,
    intake: { ...legeIntake('huisaansluiting-trottoir', VANDAAG), startdatum: '2027-03-01', omschrijving: 'Aansluiting leggen.' },
    omgeving: vulSchattingenAan({ ...legeOmgeving(), straatnaam: { waarde: 'Dorpsstraat', bron: 'open data' } }),
    fasen: [{ id: 'f', naam: '1', werkvak: [[5.9, 52.9], [5.9003, 52.9]], positie: 'rijbaan', zijde: 'rechts', werkvakBreedte: 1.5, keuze: {}, symbolenVergrendeld: false, symbolen: [], omleiding: [] }],
    versies: [],
  });
  it('elke eis heeft bronnen die bestaan en een oordeel', () => {
    for (const x of PLANEISEN) { expect(x.bronnen.length).toBeGreaterThan(0); for (const b of x.bronnen) expect(PLANEISEN_BRONNEN[b]).toBeTruthy(); }
    const p = project('Test', 'P-1', 'Ingenieur');
    const plan = werkPlanUit(p, null, {}, VANDAAG);
    const toets = toetsPlaneisen(p, null, plan, plan.fasen[0], { ondergrond: 'bgt' });
    expect(toets.length).toBe(PLANEISEN.length);
    expect(toets.every((x) => x.toelichting.length > 0)).toBe(true);
  });
  it('meldt ontbrekende gegevens en keurt een compleet plan niet af', () => {
    const leeg = project('Test', '', '');
    const planLeeg = werkPlanUit(leeg, null, {}, VANDAAG);
    const t1 = toetsPlaneisen(leeg, null, planLeeg, planLeeg.fasen[0]);
    expect(t1.find((x) => x.eis.id === 't-tekenhoofd')?.status).toBe('ontbreekt');
    expect(t1.find((x) => x.eis.id === 'a-247')?.status).toBe('ontbreekt');
    const klant = { id: 'k', bedrijf: 'Aannemer BV', contactpersoon: 'J. Jansen', telefoon: '010-1234567', calamiteitennummer: '06-12345678', email: 'info@example.nl', brl9101: true };
    const zonderRoute = project('Test', 'P-1', 'Ingenieur');
    const planZonder = werkPlanUit(zonderRoute, klant, {}, VANDAAG);
    // deze situatie vraagt een omleiding: zonder getekende route is alleen dát een ontbrekende eis
    expect(toetsPlaneisen(zonderRoute, klant, planZonder, planZonder.fasen[0]).filter((x) => x.status === 'ontbreekt').map((x) => x.eis.id)).toEqual(['t-omleiding']);
    const vol = { ...zonderRoute, fasen: [{ ...zonderRoute.fasen[0], omleiding: [[5.9, 52.9], [5.9, 52.901], [5.9003, 52.901]] as LngLat[] }] };
    const plan = werkPlanUit(vol, klant, {}, VANDAAG);
    const t2 = toetsPlaneisen(vol, klant, plan, plan.fasen[0], { ondergrond: 'bgt' });
    expect(t2.filter((x) => x.status === 'ontbreekt').map((x) => x.eis.id)).toEqual([]);
    expect(t2.find((x) => x.eis.id === 't-tekenhoofd')?.status).toBe('voldaan');
    expect(toetsPlaneisen(vol, klant, plan, plan.fasen[0], { ondergrond: 'luchtfoto' }).find((x) => x.eis.id === 't-ondergrond')?.status).toBe('handmatig');
    expect(planeisenTelling(t2).totaal).toBe(PLANEISEN.length);
    expect(tekeningOpmerkingen(plan, plan.fasen[0]).join(' ')).toContain('afdekken');
    expect(maatvoeringLangs(plan, plan.fasen[0])[0]).toContain('Lengte werkvak');
    expect(toel(vol, plan, plan.fasen[0], klant).map((s) => s.kop)).toEqual(expect.arrayContaining(['Contact, communicatie en afstemming', 'Uitvoering, toezicht en wijzigingen']));
  });
});

describe('zijde van het werk uit de BGT', () => {
  // rijbaan van 6 m breed langs de x-as (y 0..6), werkvak 1 m uit de zuidrand
  const rd = (x: number, y: number): LngLat => naarWGS([200000 + x, 500000 + y]);
  const rijbaan = { strook: 'rijbaan' as const, functie: 'rijbaan lokale weg', geometrie: { type: 'Polygon' as const, coordinates: [[rd(-50, 0), rd(150, 0), rd(150, 6), rd(-50, 6), rd(-50, 0)]] } };
  it('volgt de tekenrichting: de rijbaan links van de lijn is zijde rechts, andersom links', () => {
    expect(gemetenWerkzijde([rd(0, 1), rd(100, 1)], [rijbaan])).toBe('rechts');
    expect(gemetenWerkzijde([rd(100, 1), rd(0, 1)], [rijbaan])).toBe('links');
  });
  it('wijst geen zijde aan in het midden van de rijbaan of zonder rijbaan', () => {
    expect(gemetenWerkzijde([rd(0, 3), rd(100, 3)], [rijbaan])).toBeNull();
    expect(gemetenWerkzijde([rd(0, 60), rd(100, 60)], [rijbaan])).toBeNull();
  });
});

describe('rijplaten', () => {
  it('kiest de kortste plaat die de sleuf met oplegging aan beide kanten overbrugt', async () => {
    const { rijplaatLengte } = await import('../src/core/plaatsing');
    expect(rijplaatLengte(0.6)).toBe(3);
    expect(rijplaatLengte(2)).toBe(3);
    expect(rijplaatLengte(2.5)).toBe(6);
    expect(rijplaatLengte(5)).toBe(6);
    expect(rijplaatLengte(5.5)).toBe(0);
  });
});
