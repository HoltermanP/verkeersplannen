import {
  aanloopSleutel, afstandTotLijn, bbox, bgtFunctieNaarStrook, categorieUitNWB, gemetenWerkzijde, legeOmgeving, meetProfiel, middenpunt, normaliseerProvincie,
  gemeentenVanLijn, telGemeentenOp, vulSchattingenAan, type Bronwaarde, type FaseOmgeving, type GemeenteGebied, type GemeenteRef, type Geometrie, type LngLat, type Omgeving, type PuntObject, type Vlak, type Wegbeheerdersoort,
} from '../core';
import { api, type OsmElement } from './api';
import { PDOK, ogcItems, omgekeerd, type Feature } from './pdok';

const WKD = 'Wegkenmerkendatabase (RWS/NDW)';

export interface ScanVoortgang { stap: string; status: 'bezig' | 'klaar' | 'fout'; detail?: string }

const od = <T,>(waarde: T, toelichting: string): Bronwaarde<T> => ({ waarde, bron: 'open data', toelichting });

/** Behoud waarden die de ingenieur handmatig heeft ingevuld. */
function behoud<T>(oud: Bronwaarde<T> | undefined, nieuw: Bronwaarde<T>): Bronwaarde<T> {
  return oud && oud.bron === 'handmatig' && !isLeeg(oud.waarde) ? oud : nieuw;
}

/** Een nog niet ingevulde waarde: lege tekst, of een samengestelde waarde (gemeente, wegbeheerder) zonder naam. */
function isLeeg(w: unknown): boolean {
  if (w === '' || w == null) return true;
  return typeof w === 'object' && 'naam' in w && !(w as { naam: string }).naam;
}

/**
 * Omgevingsscan: haalt alle automatisch beschikbare gegevens op rond het werkvak.
 * Elke stap mag mislukken; de scan gaat dan door en meldt het.
 */
export async function omgevingsscan(
  werkvak: LngLat[], vorige: Omgeving | null, melding: (v: ScanVoortgang) => void,
  /** Fasen waarvan de zijde en zo nodig een eigen wegprofiel worden gemeten; de uitkomst komt per id terug. */
  fasen: ScanFase[] = [], opZijde: (id: string, zijde: 'links' | 'rechts') => void = () => {},
  /** Eigen wegsituatie van een fase die langs een andere lijn ligt; null = gelijk aan het project. */
  opEigen: (id: string, eigen: FaseOmgeving | null) => void = () => {},
  /** Gemeente van een fase waarvan het werkvak in een andere gemeente ligt dan het project; null = gelijk aan het project. */
  opGemeente: (id: string, gemeente: GemeenteRef | null) => void = () => {},
): Promise<Omgeving> {
  const o: Omgeving = structuredClone(vorige ?? legeOmgeving());
  o.waarschuwingen = [];
  // Waarden die een eerdere scan uit de Wegkenmerkendatabase las, vervallen eerst: het werkvak kan verplaatst zijn.
  const uitWkd = (b: Bronwaarde<unknown>) => b.bron === 'open data' && (b.toelichting ?? '').startsWith(WKD);
  if (uitWkd(o.maxSnelheid)) o.maxSnelheid = { ...o.maxSnelheid, bron: 'geschat' };
  if (uitWkd(o.binnenBebouwdeKom)) o.binnenBebouwdeKom = { ...o.binnenBebouwdeKom, bron: 'geschat' };
  if (uitWkd(o.wegcategorie)) o.wegcategorie = { ...o.wegcategorie, bron: 'geschat' };
  let snelheidUitWkd = false;
  const midden = middenpunt(werkvak);
  const lijn = werkvak.length >= 2 ? werkvak : [werkvak[0], werkvak[0]];

  // 1. Adres, gemeente, provincie
  await stap('Adres en gemeente (PDOK Locatieserver)', async () => {
    const a = await omgekeerd(midden);
    if (!a) throw new Error('geen adres gevonden');
    o.gemeente = behoud(o.gemeente, od({ code: a.gemeentecode ?? '', naam: a.gemeentenaam ?? '' }, 'PDOK Locatieserver'));
    o.provincie = behoud(o.provincie, od(normaliseerProvincie(a.provincienaam) ?? '', 'PDOK Locatieserver'));
    o.woonplaats = behoud(o.woonplaats, od(a.woonplaatsnaam ?? '', 'PDOK Locatieserver'));
    o.straatnaam = behoud(o.straatnaam, od(a.straatnaam ?? '', 'PDOK Locatieserver'));
    return a.weergavenaam;
  });

  // 1b. Gemeente uit de gemeentegrenzen, voor het werkvak van elke fase.
  // Het dichtstbijzijnde adres kan bij een grens in de buurgemeente liggen; de grens zelf is leidend.
  await stap('Gemeente per werkvak (gemeentegrenzen Kadaster)', async () => {
    const lijnen = [lijn, ...fasen.filter((f) => f.werkvak.length).map((f) => f.werkvak)];
    const gebieden = await gemeenteGebieden(lijnen.flat());
    const basis = gemeentenVanLijn(lijn, gebieden);
    if (!basis.length) throw new Error('werkvak ligt buiten de gemeentegrenzen');
    const handmatig = o.gemeente.bron === 'handmatig' && !!o.gemeente.waarde.naam;
    if (!handmatig) {
      o.gemeente = od({ code: basis[0].code, naam: basis[0].naam }, 'Gemeentegrenzen (Kadaster)');
      if (basis[0].provincie) o.provincie = behoud(o.provincie, od(normaliseerProvincie(basis[0].provincie) ?? '', 'Gemeentegrenzen (Kadaster)'));
    }
    const alle = [basis];
    for (const f of fasen) {
      if (!f.werkvak.length) continue;
      const g = gemeentenVanLijn(f.werkvak, gebieden);
      alle.push(g);
      // heeft de gebruiker de gemeente zelf gekozen, dan geldt die voor het hele project
      const afwijkend = !handmatig && g.length > 0 && g[0].code !== o.gemeente.waarde.code;
      opGemeente(f.id, afwijkend ? { code: g[0].code, naam: g[0].naam, provincie: normaliseerProvincie(g[0].provincie) } : null);
    }
    o.gemeenten = telGemeentenOp(alle.map((l, i) => (i === 0 && fasen.some((f) => aanloopSleutel(f.werkvak) === aanloopSleutel(lijn)) ? [] : l)));
    // de gemeente van het project staat vooraan
    o.gemeenten.sort((a, b) => Number(b.code === o.gemeente.waarde.code) - Number(a.code === o.gemeente.waarde.code));
    if (o.gemeenten.length > 1) o.waarschuwingen.push(`Het werk ligt in ${o.gemeenten.length} gemeenten: ${o.gemeenten.map((g) => `${g.naam} (${g.lengte} m)`).join(', ')}. Elke fase rekent met de regels van zijn eigen gemeente; de aanvraag gaat naar elke wegbeheerder apart.`);
    return o.gemeenten.map((g) => `${g.naam}${o.gemeenten!.length > 1 ? ` ${g.lengte} m` : ''}`).join(', ');
  });

  // 2. Wegbeheerder en wegcategorie uit NWB
  await stap('Wegbeheerder en wegtype (NWB)', async () => {
    const f = await ogcItems<Record<string, string | number>>(PDOK.nwb, 'wegvakken', bbox(lijn, 25));
    if (!f.length) throw new Error('geen wegvak binnen 25 m');
    const best = f
      .map((x) => ({ x, d: afstandTotLijn(midden, lijnVan(x.geometry)) }))
      .sort((a, b) => a.d - b.d)[0].x.properties;
    const soort = (String(best.wegbehsrt || 'onbekend') as Wegbeheerdersoort);
    o.wegbeheerder = behoud(o.wegbeheerder, od({ soort, naam: String(best.wegbehnaam ?? '') }, `NWB wegvak ${best.wvk_id}`));
    if (o.wegcategorie.bron === 'geschat') o.wegcategorie = { waarde: categorieUitNWB(soort, best.frc), bron: 'geschat', toelichting: `Afgeleid uit NWB (beheerder ${soort}, frc ${best.frc}); bevestigen` };
    if (!o.straatnaam.waarde && best.stt_naam) o.straatnaam = od(String(best.stt_naam), 'NWB');
    return `${best.stt_naam ?? ''}, beheerder ${best.wegbehnaam ?? soort}`;
  });

  // 2b. Snelheid, bebouwde kom en wegcategorie uit de Wegkenmerkendatabase: dezelfde bron als bij het tracéplan.
  // Lukt dit niet, dan volgen hieronder de terugvalbronnen (OpenStreetMap voor de snelheid, adressen uit de BAG voor de kom).
  await stap('Snelheid, bebouwde kom en wegcategorie (Wegkenmerkendatabase)', async () => {
    const k = await api.wegkenmerken(lijn);
    if (!k.wegvak) throw new Error('geen weg voor autoverkeer binnen 30 m');
    if (k.snelheid && o.maxSnelheid.bron !== 'handmatig') { o.maxSnelheid = od(k.snelheid, `${WKD}, NWB-wegvak ${k.wegvak.id}`); snelheidUitWkd = true; }
    if (k.binnenKom !== null && o.binnenBebouwdeKom.bron !== 'handmatig') o.binnenBebouwdeKom = od(k.binnenKom, k.binnenKom ? `${WKD}: binnen de komgrens` : `${WKD}: wegvak ligt niet binnen een komgrens`);
    if (k.wegcategorie && o.wegcategorie.bron !== 'handmatig') o.wegcategorie = od(k.wegcategorie, `${WKD}: ${k.wegcategorieTekst}`);
    if (k.wegvak.eenrichting) o.waarschuwingen.push('Eenrichtingsverkeer volgens het NWB. De app toetst de resterende rijbaan op verkeer in twee richtingen; op deze weg volstaat één rijstrook.');
    if (k.uitval.length) o.waarschuwingen.push(`Niet bereikbaar: ${k.uitval.join(', ')}. Daarvoor is de terugvalbron gebruikt.`);
    return `${k.snelheid ? `${k.snelheid} km/u` : 'snelheid niet gevonden'}, ${k.binnenKom === null ? 'kom onbekend' : k.binnenKom ? 'binnen de kom' : 'buiten de kom'}${k.wegcategorieTekst ? `, ${k.wegcategorieTekst}` : ''}${k.wegvak.eenrichting ? ', eenrichtingsverkeer' : ''}`;
  });

  // 3. Wegprofiel uit BGT
  await stap('Wegprofiel (BGT wegdelen)', async () => {
    const vlakken = await bgtVlakken(lijn);
    if (werkvak.length < 2) throw new Error('teken eerst het werkvak als lijn');
    // de zijde hangt af van de tekenrichting: uit de BGT is te meten aan welke kant van de lijn de rijbaan ligt
    for (const f of fasen) {
      const z = gemetenWerkzijde(f.werkvak, vlakken);
      if (z) opZijde(f.id, z);
    }
    const dp = meetProfiel(werkvak, vlakken);
    if (!dp || !dp.rijbaanBreedte) throw new Error('geen rijbaan gevonden in de doorsnede');
    const p = o.profiel;
    const bgt = (w: number, t: string) => od(w, `BGT, gemeten in ${dp.aantalDoorsneden} doorsnede(n): ${t}`);
    p.rijbaanBreedte = behoud(p.rijbaanBreedte, bgt(dp.rijbaanBreedte, 'kleinste breedte'));
    p.trottoirBreedte = behoud(p.trottoirBreedte, bgt(dp.trottoirBreedte ?? 0, 'werkzijde'));
    p.parkeerstrookBreedte = behoud(p.parkeerstrookBreedte, bgt(dp.parkeerBreedte ?? 0, 'werkzijde'));
    p.bermBreedte = behoud(p.bermBreedte, bgt(dp.bermBreedte ?? 0, 'werkzijde'));
    if (dp.fietspadBreedte) {
      p.fietsvoorziening = behoud(p.fietsvoorziening, od('vrijliggend fietspad' as const, 'BGT fietspad'));
      p.fietspadBreedte = behoud(p.fietspadBreedte, bgt(dp.fietspadBreedte, 'werkzijde'));
    }
    p.rijstroken = behoud(p.rijstroken, { waarde: dp.rijbaanBreedte >= 5 ? 2 : 1, bron: 'geschat', toelichting: 'Uit rijbaanbreedte' });
    if (vlakken.some((v) => v.functie.toLowerCase().includes('woonerf'))) o.waarschuwingen.push('Woonerf in de omgeving (BGT).');
    if (vlakken.some((v) => v.strook === 'ovbaan')) o.waarschuwingen.push('OV-baan in de omgeving (BGT): afstemming vervoerder.');
    return `rijbaan ${dp.rijbaanBreedte} m, trottoir ${dp.trottoirBreedte ?? 0} m, fietspad ${dp.fietspadBreedte ?? 0} m, parkeren ${dp.parkeerBreedte ?? 0} m`;
  });

  // 4. Adressen en functies uit BAG
  await stap('Adressen en gebruiksfuncties (BAG)', async () => {
    const f = await ogcItems<BagProps>(PDOK.bag, 'verblijfsobject', bbox(lijn, 150), 3000);
    const metAfstand = f.map((x) => ({ p: x.properties, pos: puntVan(x.geometry), d: afstandTotLijn(puntVan(x.geometry), lijn) }));
    const binnen100 = metAfstand.filter((x) => x.d <= 100);
    o.adressenInWerkvak = metAfstand.filter((x) => x.d <= 15).length;
    if (o.binnenBebouwdeKom.bron === 'geschat') {
      o.binnenBebouwdeKom = { waarde: binnen100.length >= 15, bron: 'geschat', toelichting: `${binnen100.length} adressen binnen 100 m (BAG); bevestig met kombord` };
    }
    const winkels = binnen100.filter((x) => String(x.p.gebruiksdoel).includes('winkel')).length;
    if (o.winkelgebied.bron === 'geschat') o.winkelgebied = { waarde: winkels >= 6, bron: 'geschat', toelichting: `${winkels} winkelfuncties binnen 100 m (BAG)` };
    const adres = (p: BagProps) => `${p.openbare_ruimte_naam ?? ''} ${p.huisnummer ?? ''}${p.huisletter ?? ''}`.trim();
    const onderwijs = metAfstand.filter((x) => String(x.p.gebruiksdoel).includes('onderwijs') && x.d <= 300);
    const zorg = metAfstand.filter((x) => String(x.p.gebruiksdoel).includes('gezondheidszorg') && x.d <= 300);
    voegToe(o.scholen, onderwijs.map((x) => ({ naam: `Onderwijsfunctie ${adres(x.p)}`, soort: 'onderwijs (BAG)', afstand: x.d, positie: x.pos, bron: 'BAG' })));
    voegToe(o.gevoeligeObjecten, zorg.map((x) => ({ naam: `Zorgfunctie ${adres(x.p)}`, soort: 'gezondheidszorg (BAG)', afstand: x.d, positie: x.pos, bron: 'BAG' })));
    return `${o.adressenInWerkvak} adressen direct aan het werkvak, ${binnen100.length} binnen 100 m, ${winkels} winkels`;
  });

  // 5. OpenStreetMap: snelheid, bushaltes, busroutes, scholen, zorg en hulpdiensten
  await stap('Snelheid, OV, scholen en hulpdiensten (OpenStreetMap)', async () => {
    const [lon, lat] = midden;
    const straal = Math.max(15, Math.round(werkvak.length >= 2 ? afstandTotLijn(werkvak[0], [midden]) + 15 : 15));
    const q = `[out:json][timeout:25];
(
  way(around:${straal},${lat},${lon})["highway"];
  node(around:300,${lat},${lon})["highway"="bus_stop"];
  nwr(around:300,${lat},${lon})["amenity"~"^(school|kindergarten|childcare|college)$"];
  nwr(around:500,${lat},${lon})["amenity"~"^(hospital|clinic|nursing_home|fire_station|ambulance_station|police)$"];
  nwr(around:500,${lat},${lon})["social_facility"="nursing_home"];
)->.a;
.a out tags center;
way(around:${straal},${lat},${lon})["highway"]->.w;
rel(bw.w)["route"~"^(bus|trolleybus|tram|bicycle)$"];
out tags;`;
    const res = await api.osm(q);
    const els: OsmElement[] = res.elements ?? [];
    const pos = (e: OsmElement): LngLat => [e.lon ?? e.center?.lon ?? lon, e.lat ?? e.center?.lat ?? lat];
    const wegen = els.filter((e) => e.type === 'way' && e.tags?.highway && !['footway', 'cycleway', 'path', 'steps', 'service'].includes(e.tags.highway));
    const snelheden = wegen.map((w) => parseInt(w.tags?.maxspeed ?? '', 10)).filter((x) => !isNaN(x));
    if (snelheden.length && o.maxSnelheid.bron !== 'handmatig' && !snelheidUitWkd) {
      const v = Math.max(...snelheden);
      o.maxSnelheid = od(v, `OpenStreetMap maxspeed (${wegen.find((w) => w.tags?.maxspeed)?.tags?.name ?? 'weg'}); controleer met NDW Wegkenmerkendatabase`);
    }
    if (wegen.some((w) => w.tags?.highway === 'living_street')) o.waarschuwingen.push('Woonerf volgens OpenStreetMap.');
    const haltes = els.filter((e) => e.tags?.highway === 'bus_stop');
    voegToe(o.bushaltes, haltes.map((e) => ({ naam: e.tags?.name ?? 'Bushalte', soort: 'bushalte', afstand: afstandTotLijn(pos(e), lijn), positie: pos(e), bron: 'OpenStreetMap' })));
    const routes = els.filter((e) => e.type === 'relation');
    const bus = routes.filter((r) => ['bus', 'trolleybus', 'tram'].includes(r.tags?.route ?? ''));
    if (o.busroute.bron !== 'handmatig') o.busroute = { waarde: bus.length > 0, bron: 'open data', toelichting: bus.length ? `Lijnen: ${[...new Set(bus.map((b) => b.tags?.ref ?? b.tags?.name))].join(', ')} (OpenStreetMap)` : 'Geen buslijn op deze weg in OpenStreetMap' };
    const fietsroutes = routes.filter((r) => r.tags?.route === 'bicycle');
    if (o.hoofdfietsroute.bron !== 'handmatig') o.hoofdfietsroute = { waarde: fietsroutes.some((r) => ['ncn', 'rcn'].includes(r.tags?.network ?? '')), bron: 'geschat', toelichting: fietsroutes.length ? `Fietsroutes: ${fietsroutes.map((r) => r.tags?.name ?? r.tags?.ref).join(', ')}` : 'Geen fietsroute in OpenStreetMap' };
    const scholen = els.filter((e) => /school|kindergarten|childcare|college/.test(e.tags?.amenity ?? ''));
    voegToe(o.scholen, scholen.map((e) => ({ naam: e.tags?.name ?? e.tags?.amenity ?? 'School', soort: e.tags?.amenity === 'school' ? 'school' : 'kinderopvang/onderwijs', afstand: afstandTotLijn(pos(e), lijn), positie: pos(e), bron: 'OpenStreetMap' })));
    const zorg = els.filter((e) => /hospital|clinic|nursing_home|fire_station|ambulance_station|police/.test(e.tags?.amenity ?? '') || e.tags?.social_facility === 'nursing_home');
    const soortNaam: Record<string, string> = { hospital: 'ziekenhuis', clinic: 'kliniek (zorg)', nursing_home: 'verpleeghuis (zorg)', fire_station: 'brandweerkazerne', ambulance_station: 'ambulancepost', police: 'politiebureau' };
    voegToe(o.gevoeligeObjecten, zorg.map((e) => ({ naam: e.tags?.name ?? soortNaam[e.tags?.amenity ?? ''] ?? 'object', soort: soortNaam[e.tags?.amenity ?? ''] ?? 'verpleeghuis (zorg)', afstand: afstandTotLijn(pos(e), lijn), positie: pos(e), bron: 'OpenStreetMap' })));
    if (zorg.some((e) => /fire_station|ambulance_station/.test(e.tags?.amenity ?? '') && afstandTotLijn(pos(e), lijn) < 500) && o.aanrijrouteHulpdiensten.bron !== 'handmatig') {
      o.aanrijrouteHulpdiensten = { waarde: true, bron: 'geschat', toelichting: 'Kazerne of ambulancepost binnen 500 m' };
    }
    return `${snelheden.length ? 'max ' + Math.max(...snelheden) + ' km/u, ' : ''}${haltes.length} haltes, ${bus.length} OV-lijnen, ${scholen.length} scholen, ${zorg.length} zorg/hulpdienst`;
  });

  // 6. Werk en evenementen van anderen (NDW)
  await stap('Werk en evenementen van anderen (NDW)', async () => {
    const r = await api.werken([lijn], 500);
    o.werkenNdw = r.werken;
    o.werkenNdwOp = r.stand;
    const w = r.werken.filter((x) => x.soort === 'werk').length;
    return `${w} werk(en) en ${r.werken.length - w} evenement(en) binnen 500 m, stand ${new Date(r.stand).toLocaleDateString('nl-NL')}`;
  });

  // 7. Fasen langs een andere lijn: eigen wegprofiel, straat en snelheid
  for (const f of fasen) {
    if (f.werkvak.length < 2 || aanloopSleutel(f.werkvak) === aanloopSleutel(werkvak)) continue;
    await stap(`Wegprofiel fase ${f.naam}`, async () => {
      const e = await meetFase(f.werkvak, f.eigen, o, (z) => opZijde(f.id, z));
      const afwijkend = wijktAf(e, o);
      opEigen(f.id, afwijkend ? e : null);
      return afwijkend ? `eigen profiel: ${e.straatnaam.waarde || 'straat onbekend'}, rijbaan ${e.profiel.rijbaanBreedte.waarde} m, ${e.maxSnelheid.waarde} km/u` : 'gelijk aan het project';
    });
  }

  o.gescandOp = new Date().toISOString();
  o.gescandVoor = aanloopSleutel(werkvak);
  for (const l of [o.bushaltes, o.scholen, o.gevoeligeObjecten]) l.sort((a, b) => a.afstand - b.afstand);
  return vulSchattingenAan(o);

  async function stap(naam: string, f: () => Promise<string | void>) {
    melding({ stap: naam, status: 'bezig' });
    try {
      const detail = await f();
      melding({ stap: naam, status: 'klaar', detail: detail ?? undefined });
    } catch (e) {
      const msg = (e as Error).message;
      o.waarschuwingen.push(`${naam}: ${msg}`);
      melding({ stap: naam, status: 'fout', detail: msg });
    }
  }
}

/** Gemeentegrenzen rond de opgegeven punten. */
export async function gemeenteGebieden(punten: LngLat[]): Promise<GemeenteGebied[]> {
  const f = await ogcItems<{ code?: string; naam?: string; ligt_in_provincie_naam?: string }>(PDOK.bestuurlijk, 'gemeentegebied', bbox(punten, 50));
  return f.filter((x) => /Polygon/.test(x.geometry.type) && x.properties.code)
    .map((x) => ({ code: String(x.properties.code), naam: String(x.properties.naam ?? ''), provincie: x.properties.ligt_in_provincie_naam, geometrie: x.geometry as unknown as Geometrie }));
}

export interface ScanFase { id: string; naam: string; werkvak: LngLat[]; eigen?: FaseOmgeving }

async function bgtVlakken(lijn: LngLat[]): Promise<Vlak[]> {
  const bb = bbox(lijn, 30);
  const [wd, owd] = await Promise.all([ogcItems<BgtProps>(PDOK.bgt, 'wegdeel', bb), ogcItems<BgtProps>(PDOK.bgt, 'ondersteunendwegdeel', bb).catch(() => [])]);
  const actueel = (x: Feature<BgtProps>) => !x.properties.eind_registratie && (x.properties.status ?? 'bestaand') === 'bestaand' && /Polygon/.test(x.geometry.type);
  return [
    ...wd.filter(actueel).map((x) => ({ strook: bgtFunctieNaarStrook(x.properties.functie), functie: String(x.properties.functie), geometrie: x.geometry as unknown as Geometrie })),
    ...owd.filter(actueel).map((x) => ({ strook: bgtFunctieNaarStrook(x.properties.functie, 'ondersteunendwegdeel'), functie: String(x.properties.functie), geometrie: x.geometry as unknown as Geometrie })),
  ];
}

/** Meet wegprofiel, straat en snelheid langs het werkvak van één fase. Handmatige waarden van een eerdere meting blijven staan. */
async function meetFase(werkvak: LngLat[], vorige: FaseOmgeving | undefined, o: Omgeving, opZijde: (z: 'links' | 'rechts') => void): Promise<FaseOmgeving> {
  const midden = middenpunt(werkvak);
  const vlakken = await bgtVlakken(werkvak);
  const z = gemetenWerkzijde(werkvak, vlakken);
  if (z) opZijde(z);
  const dp = meetProfiel(werkvak, vlakken);
  if (!dp || !dp.rijbaanBreedte) throw new Error('geen rijbaan gevonden in de doorsnede');
  const bgt = (w: number, t: string) => od(w, `BGT, gemeten in ${dp.aantalDoorsneden} doorsnede(n): ${t}`);
  const v = vorige?.profiel;
  const profiel = {
    rijbaanBreedte: behoud(v?.rijbaanBreedte, bgt(dp.rijbaanBreedte, 'kleinste breedte')),
    rijstroken: behoud(v?.rijstroken, { waarde: dp.rijbaanBreedte >= 5 ? 2 : 1, bron: 'geschat' as const, toelichting: 'Uit rijbaanbreedte' }),
    fietsvoorziening: behoud(v?.fietsvoorziening, dp.fietspadBreedte ? od('vrijliggend fietspad' as const, 'BGT fietspad') : od('geen' as const, 'Geen fietspad in de BGT-doorsnede')),
    fietspadBreedte: behoud(v?.fietspadBreedte, bgt(dp.fietspadBreedte ?? 0, 'werkzijde')),
    trottoirBreedte: behoud(v?.trottoirBreedte, bgt(dp.trottoirBreedte ?? 0, 'werkzijde')),
    parkeerstrookBreedte: behoud(v?.parkeerstrookBreedte, bgt(dp.parkeerBreedte ?? 0, 'werkzijde')),
    bermBreedte: behoud(v?.bermBreedte, bgt(dp.bermBreedte ?? 0, 'werkzijde')),
  };
  // straat uit het dichtstbijzijnde NWB-wegvak; lukt dat niet, dan de straat van het project
  let straatnaam = o.straatnaam;
  try {
    const f = await ogcItems<Record<string, string | number>>(PDOK.nwb, 'wegvakken', bbox(werkvak, 25));
    const best = f.map((x) => ({ x, d: afstandTotLijn(midden, lijnVan(x.geometry)) })).sort((a, b) => a.d - b.d)[0]?.x.properties;
    if (best?.stt_naam) straatnaam = od(String(best.stt_naam), `NWB wegvak ${best.wvk_id}`);
  } catch { /* straat van het project blijft staan */ }
  // snelheid uit de Wegkenmerkendatabase, anders uit OpenStreetMap; lukt geen van beide, dan de snelheid van het project
  let maxSnelheid = o.maxSnelheid;
  let uitWkd = false;
  try {
    const k = await api.wegkenmerken(werkvak);
    if (k.snelheid) { maxSnelheid = od(k.snelheid, `${WKD}, NWB-wegvak ${k.wegvak?.id}`); uitWkd = true; }
  } catch { /* terugval hieronder */ }
  if (!uitWkd) try {
    const res = await api.osm(`[out:json][timeout:15];way(around:15,${midden[1]},${midden[0]})["highway"]["maxspeed"];out tags;`);
    const snelheden = (res.elements ?? []).filter((e) => !['footway', 'cycleway', 'path', 'steps', 'service'].includes(e.tags?.highway ?? '')).map((e) => parseInt(e.tags?.maxspeed ?? '', 10)).filter((x) => !isNaN(x));
    if (snelheden.length) maxSnelheid = od(Math.max(...snelheden), 'OpenStreetMap maxspeed bij het werkvak van deze fase');
  } catch { /* snelheid van het project blijft staan */ }
  return { gescandVoor: aanloopSleutel(werkvak), profiel, straatnaam: behoud(vorige?.straatnaam, straatnaam), maxSnelheid: behoud(vorige?.maxSnelheid, maxSnelheid) };
}

/** Wijkt de fase zo veel af van het project dat een eigen profiel zin heeft? */
function wijktAf(e: FaseOmgeving, o: Omgeving): boolean {
  const p = o.profiel, q = e.profiel;
  const anders = (a: number, b: number) => Math.abs(a - b) > 0.3;
  return (!!e.straatnaam.waarde && !!o.straatnaam.waarde && e.straatnaam.waarde !== o.straatnaam.waarde)
    || e.maxSnelheid.waarde !== o.maxSnelheid.waarde || q.fietsvoorziening.waarde !== p.fietsvoorziening.waarde
    || anders(q.rijbaanBreedte.waarde, p.rijbaanBreedte.waarde) || anders(q.trottoirBreedte.waarde, p.trottoirBreedte.waarde)
    || anders(q.fietspadBreedte.waarde, p.fietspadBreedte.waarde) || anders(q.parkeerstrookBreedte.waarde, p.parkeerstrookBreedte.waarde);
}

interface BgtProps { functie?: string; eind_registratie?: string | null; status?: string }
interface BagProps { gebruiksdoel?: string; openbare_ruimte_naam?: string; huisnummer?: number; huisletter?: string }

function voegToe(lijst: PuntObject[], nieuw: PuntObject[]) {
  for (const n of nieuw) {
    if (!lijst.some((x) => x.naam === n.naam && Math.abs(x.afstand - n.afstand) < 5)) lijst.push(n);
  }
}

function puntVan(g: Feature['geometry']): LngLat {
  if (g.type === 'Point') return g.coordinates as LngLat;
  if (g.type === 'MultiPoint') return (g.coordinates as LngLat[])[0];
  return [0, 0];
}

function lijnVan(g: Feature['geometry']): LngLat[] {
  if (g.type === 'LineString') return g.coordinates as LngLat[];
  if (g.type === 'MultiLineString') return (g.coordinates as LngLat[][]).flat();
  return [];
}
