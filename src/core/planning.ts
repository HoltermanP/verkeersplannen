import {
  dagenTussen, eindNaWerkdagen, feestdagen, inTerugkerendInterval, isFeestdag, isWeekend, overlapt, plusDagen,
  schoolRegio, schoolvakanties, SCHOOLVAKANTIES_TOT,
} from './kalender';
import type { ProfielWaarden } from './profiel/resolve';
import type { Intake, Omgeving } from './types';

export type Ernst = 'blokkerend' | 'waarschuwing' | 'info';

export interface Conflict {
  soort: string;
  omschrijving: string;
  ernst: Ernst;
  van?: string;
  tot?: string;
}

export interface Planningstoets {
  vandaag: string;
  aanvraagtermijnDagen: number;
  vroegsteStart: string;
  start: string;
  eind: string;
  kalenderdagen: number;
  conflicten: Conflict[];
  voorstellen: { start: string; eind: string; score: number; toelichting: string[] }[];
  werkbareUren: string;
}

export interface PlanningInvoer {
  intake: Intake;
  omgeving: Omgeving;
  profiel: ProfielWaarden;
  werkInRijbaan: boolean;
  ovBetrokken: boolean;
  vandaag?: string;
}

const tv = (v: [string, string][]) => v.map(([a, b]) => `${a}-${b}`).join(' en ');

function toetsPeriode(start: string, eind: string, inv: PlanningInvoer): Conflict[] {
  const { intake, omgeving: o, profiel: p } = inv;
  const c: Conflict[] = [];
  // feestdagen
  for (let jaar = Number(start.slice(0, 4)); jaar <= Number(eind.slice(0, 4)); jaar++) {
    for (const f of feestdagen(jaar)) {
      if (f.datum >= start && f.datum <= eind && f.naam !== 'Goede Vrijdag' && !isWeekend(f.datum)) {
        c.push({ soort: 'feestdag', ernst: 'info', van: f.datum, tot: f.datum, omschrijving: `${f.naam} (${f.datum}) valt in de periode; geen werkdag gerekend.` });
      }
    }
  }
  // decemberstop
  const ds = p.decemberstop;
  if (ds && (!ds.alleenWinkelgebied || o.winkelgebied.waarde)) {
    for (let d = start; d <= eind; d = plusDagen(d, 1)) {
      if (inTerugkerendInterval(d, ds.van, ds.tot)) {
        c.push({ soort: 'decemberstop', ernst: 'blokkerend', van: start, tot: eind, omschrijving: `Periode valt in de decemberstop (${ds.van} t/m ${ds.tot}${ds.alleenWinkelgebied ? ', winkelgebied' : ''}).` });
        break;
      }
    }
  } else if (ds && ds.alleenWinkelgebied && !o.winkelgebied.waarde) {
    for (let d = start; d <= eind; d = plusDagen(d, 1)) {
      if (inTerugkerendInterval(d, ds.van, ds.tot)) {
        c.push({ soort: 'decemberstop', ernst: 'info', omschrijving: 'Decemberstop geldt alleen in winkelgebieden; locatie is niet als winkelgebied aangemerkt. Controleer.' });
        break;
      }
    }
  }
  // evenementen uit profiel (terugkerend MM-DD of datum) en uit omgeving
  for (const e of p.evenementen) {
    let raak = false;
    if (e.terugkerend) {
      for (let d = start; d <= eind && !raak; d = plusDagen(d, 1)) raak = inTerugkerendInterval(d, e.van, e.tot);
    } else raak = overlapt(start, eind, e.van, e.tot);
    if (raak) c.push({ soort: 'evenement', ernst: 'waarschuwing', omschrijving: `Evenement "${e.naam}"${e.gebied ? ` (${e.gebied})` : ''} valt in de periode.` });
  }
  for (const e of o.evenementen) {
    if (overlapt(start, eind, e.van, e.tot)) c.push({ soort: 'evenement', ernst: 'waarschuwing', van: e.van, tot: e.tot, omschrijving: `Evenement "${e.naam}" (${e.van} t/m ${e.tot}) valt in de periode.` });
  }
  // werk en evenementen van anderen (NDW): dichtbij weegt als waarschuwing, verder weg als informatie
  for (const w of o.werkenNdw ?? []) {
    if (!overlapt(start, eind, w.van, w.tot)) continue;
    const nl = (d: string) => (d.startsWith('9999') ? 'onbepaald' : d.split('-').reverse().join('-'));
    const waar = w.viaOmleiding ? 'de omleiding ervan loopt langs het werkvak' : `op ${w.afstand} m`;
    c.push({
      soort: w.soort === 'evenement' ? 'evenement' : 'ander werk', ernst: w.afstand <= 150 || w.viaOmleiding ? 'waarschuwing' : 'info', van: w.van, tot: w.tot,
      omschrijving: `${w.soort === 'evenement' ? 'Evenement' : 'Werk van een andere partij'} in dezelfde periode, ${waar}: ${w.omschrijving || 'geen omschrijving'} (${nl(w.van)} t/m ${nl(w.tot)}${w.bron ? ', ' + w.bron : ''})${w.afsluiting ? '; afsluiting gemeld' : ''}. Bron: NDW.`,
    });
  }
  // schoolvakanties
  if (o.scholen.some((s) => s.afstand <= 300)) {
    const { regio } = schoolRegio(o.provincie.waarde, o.gemeente.waarde.naam);
    const v = schoolvakanties(regio).filter((x) => overlapt(start, eind, x.van, x.tot));
    if (v.length) c.push({ soort: 'schoolvakantie', ernst: 'info', omschrijving: `School in de buurt; periode valt (deels) in ${v.map((x) => x.naam).join(', ')} (regio ${regio}): gunstig.` });
    else c.push({ soort: 'schoolvakantie', ernst: 'waarschuwing', omschrijving: `School in de buurt en periode valt buiten de schoolvakanties (regio ${regio}): schooltijden mijden en bereikbaarheid school regelen.` });
    if (eind > SCHOOLVAKANTIES_TOT) c.push({ soort: 'schoolvakantie', ernst: 'info', omschrijving: `Schoolvakanties zijn bekend tot ${SCHOOLVAKANTIES_TOT}; daarna niet getoetst.` });
  }
  // vorst
  const vorstmaanden = ['12', '01', '02'];
  if ((intake.werktypeId === 'asfalt' || intake.werktypeId === 'sleuf-rijbaan') && [start, eind].some((d) => vorstmaanden.includes(d.slice(5, 7)))) {
    c.push({ soort: 'vorst', ernst: 'waarschuwing', omschrijving: 'Periode valt in de vorstgevoelige maanden (dec-feb); asfalt- en herstelwerk kan uitvallen. Reserveer uitwijkdagen.' });
  }
  // verkeersbesluit
  const maanden = dagenTussen(start, eind) / 30.44;
  if (maanden > p.verkeersbesluitVanafMaanden) {
    c.push({ soort: 'verkeersbesluit', ernst: 'waarschuwing', omschrijving: `Maatregel duurt ca. ${maanden.toFixed(1)} maanden (> ${p.verkeersbesluitVanafMaanden}): verkeersbesluit nodig, met publicatietermijn.` });
  }
  return c;
}

export function planningstoets(inv: PlanningInvoer): Planningstoets {
  const { intake, profiel: p } = inv;
  const vandaag = inv.vandaag ?? new Date().toISOString().slice(0, 10);
  const termijn = inv.werkInRijbaan ? p.aanvraagtermijnRijbaanDagen : p.aanvraagtermijnBuitenRijbaanDagen;
  const vroegsteStart = plusDagen(vandaag, termijn);
  const metWeekend = intake.werktijden === 'weekend' || intake.flexibiliteit.weekendwerk;
  const start = intake.startdatum || vroegsteStart;
  const eind = eindNaWerkdagen(start, Math.max(1, intake.duurWerkdagen), metWeekend);
  const conflicten = toetsPeriode(start, eind, inv);
  if (start < vroegsteStart) {
    conflicten.unshift({ soort: 'aanvraagtermijn', ernst: 'blokkerend', omschrijving: `Gewenste start ${start} ligt vóór de vroegst mogelijke start ${vroegsteStart} (aanvraagtermijn ${termijn} dagen).` });
  }
  if (inv.ovBetrokken && start < plusDagen(vandaag, p.ovAfstemmingTermijnDagen)) {
    conflicten.push({ soort: 'openbaar vervoer', ernst: 'waarschuwing', omschrijving: `OV geraakt: de vervoerder vraagt tot ${p.ovAfstemmingTermijnDagen} dagen voorbereiding; gewenste start ligt eerder (${plusDagen(vandaag, p.ovAfstemmingTermijnDagen)}). Direct afstemmen.` });
  }
  if (isWeekend(start) && !metWeekend) conflicten.push({ soort: 'start', ernst: 'info', omschrijving: 'Startdatum valt in het weekend; eerste werkdag is de maandag erna.' });
  if (isFeestdag(start)) conflicten.push({ soort: 'start', ernst: 'waarschuwing', omschrijving: 'Startdatum valt op een feestdag.' });

  // Voorstellen: zoek de eerste geschikte startdata vanaf de vroegste start.
  const voorstellen: Planningstoets['voorstellen'] = [];
  const begin = vroegsteStart;
  for (let i = 0, d = begin; i < 500 && voorstellen.length < 3; i++, d = plusDagen(d, 1)) {
    if ((!metWeekend && isWeekend(d)) || isFeestdag(d)) continue;
    const e = eindNaWerkdagen(d, Math.max(1, intake.duurWerkdagen), metWeekend);
    const cc = toetsPeriode(d, e, inv);
    if (cc.some((x) => x.ernst === 'blokkerend')) continue;
    const w = cc.filter((x) => x.ernst === 'waarschuwing').length;
    const gunstig = cc.some((x) => x.soort === 'schoolvakantie' && x.ernst === 'info');
    const score = 100 - w * 20 - dagenTussen(vroegsteStart, d) * 0.1 + (gunstig ? 10 : 0);
    if (w > 0 && i < 120) continue; // eerst zoeken naar een periode zonder waarschuwingen
    voorstellen.push({ start: d, eind: e, score: Math.round(score), toelichting: cc.filter((x) => x.ernst !== 'info' || x.soort === 'schoolvakantie').map((x) => x.omschrijving) });
    d = plusDagen(e, 1); // volgende voorstel na dit blok
  }

  const werkbareUren = `Werkdagen ${tv(p.werkbareUrenWerkdag)}; weekend ${tv(p.werkbareUrenWeekend)}; spits ${tv(p.spitstijden)}.`;
  return { vandaag, aanvraagtermijnDagen: termijn, vroegsteStart, start, eind, kalenderdagen: dagenTussen(start, eind) + 1, conflicten, voorstellen, werkbareUren };
}
