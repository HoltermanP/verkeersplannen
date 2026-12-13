import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  beoordeelRoute, CROW96B, crc32, crowRegels, crowStandaard, dunUit, kopieerProject, legeIntake, legeOmgeving, maakXlsx, maakZip, materiaalBlad, materiaalKosten,
  pasCrowToe, planningstoets, projectVerschillen, routeSleutel, routeToetsQuery, volgendProjectnummer, vulSchattingenAan, waarden, losProfielOp, werkPlanUit, WISSELSTROOK,
  type AnderWerk, type Fase, type LngLat, type Project,
} from '../src/core';

const V = '2026-12-12';
const werkvak: LngLat[] = [[4.2200, 51.9900], [4.2210, 51.9903]];
const fase = (over: Partial<Fase> = {}): Fase => ({ id: 'f', naam: '1', werkvak, positie: 'rijbaan', zijde: 'rechts', werkvakBreedte: 1.5, keuze: {}, symbolenVergrendeld: false, symbolen: [], omleiding: [], ...over });
const project = (over: Partial<Project> = {}): Project => ({
  id: 'p', klantId: 'k', naam: 'Proef', projectnummer: 'VP2026-004', status: 'geleverd', aangemaakt: V, gewijzigd: V, opsteller: 'Ingenieur',
  intake: { ...legeIntake('sleuf-rijbaan', V), startdatum: '2027-03-01', adres: 'Dorpsstraat 1', klicMeldnummer: '26G123' },
  omgeving: vulSchattingenAan(legeOmgeving()), fasen: [fase()], versies: [{ nummer: 1, datum: V, omschrijving: 'Eerste opzet' }, { nummer: 2, datum: V, omschrijving: 'Revisie' }],
  reactieWegbeheerder: 'Akkoord', levering: { geleverdOp: V }, ...over,
});
const werk = (over: Partial<AnderWerk> = {}): AnderWerk => ({ id: 'w', soort: 'werk', omschrijving: 'Riolering Kerkstraat', bron: 'Gemeente X', van: '2027-02-20', tot: '2027-03-10', afstand: 40, afsluiting: true, positie: [4.22, 51.99], ...over });

describe('project kopiëren', () => {
  const opties = { naam: 'Nieuw', projectnummer: 'VP2026-005', nu: '2026-12-12T10:00:00.000Z', nieuweId: (() => { let i = 0; return () => `id${i++}`; })() };
  it('zonder locatie: intake en klant blijven, locatie, datums en status niet', () => {
    const k = kopieerProject(project(), { ...opties, metLocatie: false });
    expect(k.klantId).toBe('k');
    expect(k.intake.werktypeId).toBe('sleuf-rijbaan');
    expect([k.intake.startdatum, k.intake.adres, k.intake.klicMeldnummer]).toEqual(['', '', '']);
    expect(k.omgeving).toBeNull();
    expect(k.fasen[0].werkvak).toEqual([]);
    expect(k.fasen[0].id).not.toBe('f');
    expect([k.status, k.versies.length, k.levering, k.reactieWegbeheerder]).toEqual(['intake', 1, undefined, undefined]);
  });
  it('met locatie: werkvak en omgeving gaan mee, het origineel blijft ongemoeid', () => {
    const bron = project();
    const k = kopieerProject(bron, { ...opties, metLocatie: true });
    expect(k.fasen[0].werkvak).toEqual(werkvak);
    k.fasen[0].werkvak.push([0, 0]);
    expect(bron.fasen[0].werkvak).toHaveLength(2);
  });
  it('geeft het volgende vrije projectnummer, ook na verwijderen', () => {
    expect(volgendProjectnummer(['VP2026-001', 'VP2026-007', 'VP2025-030', 'SJABLOON'], 2026)).toBe('VP2026-008');
    expect(volgendProjectnummer([], 2027)).toBe('VP2027-001');
  });
});

describe('verschillen tussen twee standen', () => {
  it('meldt niets bij gelijke standen', () => expect(projectVerschillen(project(), project())).toEqual([]));
  it('beschrijft wijzigingen in gewone taal', () => {
    const a = project(), b = project();
    b.intake.startdatum = '2027-03-08';
    b.fasen = [fase({ keuze: { auto: 'A6' }, werkvak: [...werkvak, [4.2220, 51.9906]] }), fase({ id: 'g', naam: '2' })];
    const v = projectVerschillen(a, b);
    expect(v).toContain('Startdatum: 2027-03-01 → 2027-03-08');
    expect(v.some((x) => x.startsWith('Fase 1: werkvak opnieuw getekend'))).toBe(true);
    expect(v.some((x) => x.includes('maatregel autoverkeer advies van de app → A6'))).toBe(true);
    expect(v).toContain('Fase 2 toegevoegd');
  });
});

describe('werk van anderen in de planning', () => {
  const pw = waarden(losProfielOp({ gemeentecode: '', provincie: '', wegbeheerder: 'G' }));
  const toets = (werken: AnderWerk[]) => planningstoets({ intake: { ...legeIntake('sleuf-rijbaan', V), startdatum: '2027-03-01', duurWerkdagen: 5 }, omgeving: { ...vulSchattingenAan(legeOmgeving()), werkenNdw: werken }, profiel: pw, werkInRijbaan: true, ovBetrokken: false, vandaag: V });
  it('waarschuwt bij werk dichtbij in dezelfde periode', () => {
    const c = toets([werk()]).conflicten.find((x) => x.soort === 'ander werk');
    expect(c?.ernst).toBe('waarschuwing');
    expect(c?.omschrijving).toContain('Riolering Kerkstraat');
  });
  it('meldt werk verder weg als informatie en negeert werk buiten de periode', () => {
    expect(toets([werk({ afstand: 400 })]).conflicten.find((x) => x.soort === 'ander werk')?.ernst).toBe('info');
    expect(toets([werk({ van: '2027-04-01', tot: '2027-04-05' })]).conflicten.some((x) => x.soort === 'ander werk')).toBe(false);
  });
});

describe('toets van de omleidingsroute', () => {
  const route: LngLat[] = [[4.2195, 51.9899], [4.2190, 51.9910], [4.2215, 51.9912], [4.2216, 51.9904]];
  const f = fase({ omleiding: route });
  it('meldt hulpdienst, buslijnen en werk van anderen, en bij een handgetekende route ook scholen en beperkingen', () => {
    const t = beoordeelRoute({
      fase: f, start: '2027-03-01', eind: '2027-03-05', nu: V, werken: [werk({ afstand: 3 }), werk({ id: 'x', van: '2028-01-01', tot: '2028-01-02' })],
      elementen: [
        { type: 'node', id: 1, lat: 51.991, lon: 4.219, tags: { amenity: 'fire_station', name: 'Dorp' } },
        { type: 'node', id: 2, lat: 51.991, lon: 4.22, tags: { amenity: 'school', name: 'De Regenboog' } },
        { type: 'way', id: 3, center: { lat: 51.991, lon: 4.221 }, tags: { highway: 'residential', maxheight: '3.2', name: 'Spoorlaan' } },
        { type: 'node', id: 4, lat: 51.991, lon: 4.2205, tags: { highway: 'bus_stop' } },
        { type: 'relation', id: 5, tags: { route: 'bus', ref: '31' } }, { type: 'relation', id: 6, tags: { route: 'bus', ref: '4' } },
      ],
    });
    expect(t.bevindingen.map((x) => x.soort)).toEqual(['ander werk', 'hulpdienst', 'school', 'beperking', 'openbaar vervoer']);
    expect(t.bevindingen[0].tekst).toContain('op de route');
    expect(t.bevindingen.at(-1)!.tekst).toContain('buslijnen 4, 31');
    expect(t.nietGetoetst).toEqual([]);
    expect(t.sleutel).toBe(routeSleutel(f, '2027-03-01', '2027-03-05'));
  });
  it('zegt wat niet is getoetst als een bron niet antwoordt', () => {
    const t = beoordeelRoute({ fase: f, start: '2027-03-01', eind: '2027-03-05', werken: null, elementen: null });
    expect(t.bevindingen).toEqual([]);
    expect(t.nietGetoetst).toHaveLength(2);
  });
  it('verandert de sleutel als de periode verschuift en dunt lange lijnen uit', () => {
    expect(routeSleutel(f, '2027-03-01', '2027-03-05')).not.toBe(routeSleutel(f, '2027-03-08', '2027-03-12'));
    const lang: LngLat[] = Array.from({ length: 2000 }, (_, i) => [4.2 + i * 0.0001, 51.99]);
    expect(dunUit(lang).length).toBeLessThanOrEqual(121);
    expect(routeToetsQuery([route], true)).toContain('maxheight');
    expect(routeToetsQuery([route], false)).not.toContain('maxheight');
  });
});

describe('eigen wegprofiel per fase', () => {
  it('rekent een fase met eigen profiel door met die waarden en laat de andere fase ongemoeid', () => {
    const o = vulSchattingenAan(legeOmgeving());
    const h = <T,>(w: T) => ({ waarde: w, bron: 'handmatig' as const });
    o.profiel.rijbaanBreedte = h(7); o.maxSnelheid = h(50); o.straatnaam = h('Hoofdweg');
    const smal = { gescandVoor: 'x', straatnaam: h('Zijstraat'), maxSnelheid: h(30), profiel: { ...o.profiel, rijbaanBreedte: h(4.5) } };
    const p = project({ omgeving: o, fasen: [fase(), fase({ id: 'g', naam: '2', eigen: smal })] });
    const plan = werkPlanUit(p, null, {}, V);
    expect(plan.fasen[0].omgeving.straatnaam.waarde).toBe('Hoofdweg');
    expect(plan.fasen[1].omgeving.straatnaam.waarde).toBe('Zijstraat');
    expect(plan.fasen[0].ruimte.rijbaan.origineel).toBe(7);
    expect(plan.fasen[1].ruimte.rijbaan.origineel).toBe(4.5);
    expect(plan.fasen[1].ruimte.restRijbaan).toBeLessThan(plan.fasen[0].ruimte.restRijbaan);
  });
});

describe('materiaalstaat met kosten', () => {
  it('rekent aantal x huurdagen x prijs en meldt wat geen prijs heeft', () => {
    const plan = werkPlanUit(project({ fasen: [fase({ keuze: { auto: 'A2' } })] }), null, {}, V);
    const dagen = plan.fasen[0].planning.kalenderdagen;
    const mk = materiaalKosten(plan, { 'Verkeersbord (alle typen)': 1.5 });
    const bord = mk.regels.find((r) => r.code === 'J16')!;
    expect(bord.kosten).toBe(Math.round(bord.aantal * dagen * 1.5 * 100) / 100);
    expect(mk.zonderPrijs).not.toContain('Verkeersbord (alle typen)');
    expect(mk.zonderPrijs.length).toBeGreaterThan(0);
    expect(mk.totaal).toBe(Math.round(mk.regels.reduce((s, r) => s + (r.kosten ?? 0), 0) * 100) / 100);
    const blad = materiaalBlad('Proef', mk);
    expect(blad[1][0]).toBe('Fase');
    expect(blad.at(-1)![0]).toBe('Totaal');
  });
});

describe('zip en Excel', () => {
  const lees = (zip: Uint8Array) => {
    // loop de lokale koppen af; opslag is zonder compressie, dus de inhoud staat er letterlijk in
    const dv = new DataView(zip.buffer), uit: Record<string, string> = {};
    for (let p = 0; dv.getUint32(p, true) === 0x04034b50;) {
      const n = dv.getUint16(p + 26, true), lengte = dv.getUint32(p + 18, true), methode = dv.getUint16(p + 8, true);
      const naam = new TextDecoder().decode(zip.subarray(p + 30, p + 30 + n));
      const data = zip.subarray(p + 30 + n, p + 30 + n + lengte);
      expect(crc32(data)).toBe(dv.getUint32(p + 14, true));
      uit[naam] = new TextDecoder().decode(methode === 8 ? inflateRawSync(data) : data);
      p += 30 + n + lengte;
    }
    return uit;
  };
  it('schrijft een leesbaar zipbestand met juiste controlesom', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    const zip = maakZip([{ naam: 'a.txt', inhoud: 'hallo' }, { naam: 'map/b.txt', inhoud: new Uint8Array([65, 66]) }]);
    expect(lees(zip)).toEqual({ 'a.txt': 'hallo', 'map/b.txt': 'AB' });
    const eind = new DataView(zip.buffer, zip.length - 22);
    expect([eind.getUint32(0, true), eind.getUint16(10, true)]).toEqual([0x06054b50, 2]);
  });
  it('schrijft een werkblad met tekst en getallen', () => {
    const delen = lees(maakXlsx('Blad', [['Naam', 'Aantal'], ['Baken & hek', 12.5], ['Leeg', null]]));
    const blad = delen['xl/worksheets/sheet1.xml'];
    expect(blad).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">Baken &amp; hek</t></is></c>');
    expect(blad).toContain('<c r="B2"><v>12.5</v></c>');
    expect(blad).not.toContain('B3');
    expect(Object.keys(delen)).toContain('[Content_Types].xml');
  });
});

describe('eigen invulling van de CROW-regelset', () => {
  it('neemt een getoetste waarde over in de regelset en in wat ervan is afgeleid, en zet hem weer terug', () => {
    const sleutel = 'wisselstrook: voorrangMaxLengte';
    const std = crowStandaard().find((r) => r.sleutel === sleutel)!;
    pasCrowToe({ [sleutel]: { waarde: 31, bron: '§ proef', status: 'geverifieerd' }, 'breedte: voetgangerMinBreedte': { waarde: 1.2, bron: '§ proef', status: 'geverifieerd' }, 'bestaat niet': { waarde: 1, bron: '', status: 'geverifieerd' } });
    expect(CROW96B.wisselstrook.voorrangMaxLengte.waarde).toBe(31);
    expect(WISSELSTROOK.voorrangMaxLengte).toBe(31);
    expect(crowRegels().find((r) => r.sleutel === sleutel)).toMatchObject({ waarde: 31, bron: '§ proef', status: 'geverifieerd' });
    expect(waarden(losProfielOp({ gemeentecode: '', provincie: '', wegbeheerder: 'G' })).voetgangerMinBreedte).toBe(1.2);
    // een ongeldige waarde (tekst waar een getal hoort) wordt genegeerd
    pasCrowToe({ [sleutel]: { waarde: 'veel', bron: '', status: 'geverifieerd' } });
    expect(CROW96B.wisselstrook.voorrangMaxLengte.waarde).toBe(std.waarde);
    pasCrowToe({});
    expect(WISSELSTROOK.voorrangMaxLengte).toBe(std.waarde);
    expect(crowRegels()).toEqual(crowStandaard());
  });
});

describe('werk van anderen uit de NDW-feed', () => {
  let ndw: typeof import('../server/ndw');
  beforeAll(async () => {
    process.env.VP_DATABASE = join(mkdtempSync(join(tmpdir(), 'vp-ndw-')), 'test.db');
    ndw = await import('../server/ndw');
  });
  const rec = (type: string, inhoud: string) => `<sit:situationRecord xsi:type="sit:${type}" id="r" version="1"><sit:source><com:sourceName><com:values><com:value lang="nl">Gemeente Proef</com:value></com:values></com:sourceName></sit:source><sit:validity><com:validityTimeSpecification><com:overallStartTime>2027-03-02T06:00:00Z</com:overallStartTime><com:overallEndTime>2027-03-20T15:00:00Z</com:overallEndTime></com:validityTimeSpecification></sit:validity>${inhoud}</sit:situationRecord>`;
  const xml = `<mc:payload><com:publicationTime>2026-12-12T15:45:00Z</com:publicationTime>`
    + `<sit:situation id="S1">${rec('MaintenanceWorks', '<sit:generalPublicComment><sit:comment><com:values><com:value lang="nl">Kerkstraat riool &amp; bestrating</com:value></com:values></sit:comment><sit:commentDateTime>x</sit:commentDateTime><sit:commentType>internalNote</sit:commentType></sit:generalPublicComment><loc:pointCoordinates><loc:latitude>51.9902</loc:latitude><loc:longitude>4.2206</loc:longitude></loc:pointCoordinates>')}`
    + `${rec('RoadOrCarriagewayOrLaneManagement', '<loc:posList>51.9901 4.2203 51.9903 4.2209</loc:posList><sit:roadOrCarriagewayOrLaneManagementType>roadClosed</sit:roadOrCarriagewayOrLaneManagementType>')}`
    + `${rec('ReroutingManagement', '<loc:posList>52.0500 4.3000 52.0600 4.3100</loc:posList>')}</sit:situation>`
    + `<sit:situation id="S2">${rec('PublicEvent', '<loc:posList>51.9990 4.2400 51.9995 4.2410</loc:posList>')}</sit:situation>`
    + `<sit:situation id="S3">${rec('AbnormalTraffic', '<loc:posList>51.9901 4.2203 51.9903 4.2209</loc:posList>')}</sit:situation></mc:payload>`;
  it('leest werk, periode, afsluiting en ligging; laat andere meldingen weg', () => {
    const { stand, situaties } = ndw.leesNdw(xml);
    expect(stand).toBe('2026-12-12T15:45:00Z');
    expect(situaties.map((s) => s.id)).toEqual(['S1', 'S2']);
    expect(situaties[0]).toMatchObject({ soort: 'werk', omschrijving: 'Kerkstraat riool & bestrating', bron: 'Gemeente Proef', van: '2027-03-02', tot: '2027-03-20', afsluiting: true });
    expect(situaties[0].werk).toEqual([[4.2206, 51.9902], [4.2203, 51.9901, 4.2209, 51.9903]]);
    expect(situaties[0].omleiding).toHaveLength(1);
    expect(situaties[1].soort).toBe('evenement');
  });
  it('vindt werk bij het werkvak, de omleiding van een werk elders, en niets wat voorbij is', () => {
    const { situaties } = ndw.leesNdw(xml);
    const bij = ndw.zoekWerken(situaties, [werkvak], 500, '2026-12-12');
    expect(bij.map((w) => w.id)).toEqual(['S1']);
    expect(bij[0].afstand).toBeLessThan(15);
    expect(bij[0].viaOmleiding).toBe(false);
    const viaRoute = ndw.zoekWerken(situaties, [[[4.3000, 52.0500], [4.3050, 52.0550]]], 30, '2026-12-12');
    expect(viaRoute).toMatchObject([{ id: 'S1', viaOmleiding: true }]);
    expect(ndw.zoekWerken(situaties, [werkvak], 500, '2027-04-01')).toEqual([]);
    expect(ndw.afstandLijnen([[4.22, 51.99]], [[4.22, 51.99, 4.221, 51.99]], 51.99)).toBeCloseTo(0, 5);
  });
});

describe('back-up terugzetten', () => {
  it('vervangt de inhoud door die van de back-up en bewaart eerst de huidige stand', async () => {
    const map = mkdtempSync(join(tmpdir(), 'vp-backup-'));
    process.env.VP_DATABASE = join(map, 'test.db');
    process.env.VP_BACKUP_DIR = join(map, 'backups');
    const { vi } = await import('vitest');
    vi.resetModules();
    const { tabel, db } = await import('../server/db');
    const { maakBackup, backups, zetBackupTerug } = await import('../server/backup');
    const projecten = tabel<Project>('projecten');
    projecten.bewaar(project({ id: 'een', naam: 'Eerste' }));
    expect(maakBackup()).toBeTruthy();
    projecten.bewaar(project({ id: 'een', naam: 'Gewijzigd' }));
    projecten.bewaar(project({ id: 'twee', naam: 'Later toegevoegd' }));
    const bestand = backups().find((b) => b.soort === 'back-up')!.bestand;
    const { veiligheidskopie } = zetBackupTerug(bestand);
    expect(projecten.alle().map((p) => p.naam)).toEqual(['Eerste']);
    expect(backups().map((b) => b.bestand)).toContain(veiligheidskopie);
    // en weer terug naar de stand van vlak voor het herstel
    zetBackupTerug(veiligheidskopie);
    expect(projecten.alle().map((p) => p.naam).sort()).toEqual(['Gewijzigd', 'Later toegevoegd']);
    expect(() => zetBackupTerug('../../etc/passwd')).toThrow('Onbekende back-up');
    db.close();
  });
});
