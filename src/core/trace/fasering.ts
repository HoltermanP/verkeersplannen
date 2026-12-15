// Fasering: welke wegvakken in welke week, op basis van dagproductie en startdatum.
// Het werk schrijdt voort van het begin naar het eind van het tracé. Een wegkruising in open ontgraving en een
// boring kosten een instelbaar aantal werkdagen. Werkdagen zijn maandag tot en met vrijdag, zonder feestdagen.

import { naarRD } from '../geo';
import { isFeestdag, isWeekend, plusDagen, s2d } from '../kalender';
import { dichtstOpLijn } from './ruimtelijk';
import { geldendType, moetHandmatig, typeCode, type Faseconflict, type Knelpunt, type TraceFase, type TraceInvoer, type Wegvak, type WerkLangsTrace } from './types';

export interface Werkdag {
  datum: string;
  van: number;
  tot: number;
  /** Knelpunt waar die dag aan gewerkt wordt (kruising of boring), anders sleufwerk. */
  kruising?: string;
}

/** ISO-weeknummer als "2027-W03". */
export function isoWeek(datum: string): string {
  const d = s2d(datum);
  const dag = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dag); // donderdag van deze week bepaalt het jaar
  const jaarStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - jaarStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

const isWerkdag = (d: string) => !isWeekend(d) && !isFeestdag(d);
const volgendeWerkdag = (d: string) => { let x = d; while (!isWerkdag(x)) x = plusDagen(x, 1); return x; };

/** Dagplanning: per werkdag het stuk tracé waar gewerkt wordt. */
export function dagplanning(lengte: number, invoer: TraceInvoer, knelpunten: Knelpunt[]): Werkdag[] {
  // Kruisingen op volgorde: open ontgraving (één knelpunt) of boring (perskuip tot ontvangstkuip).
  const stops: { sleutel: string; van: number; tot: number; dagen: number }[] = [];
  for (const k of knelpunten) {
    if (!k.kruising) continue;
    const s = stops.find((x) => x.sleutel === k.kruising);
    if (s) { s.van = Math.min(s.van, k.van); s.tot = Math.max(s.tot, k.tot); }
    else stops.push({ sleutel: k.kruising, van: k.van, tot: k.tot, dagen: Math.max(0, Math.round(k.methode === 'boring' ? invoer.dagenPerBoring : invoer.dagenPerKruising)) });
  }
  stops.sort((a, b) => a.van - b.van);
  const dagen: Werkdag[] = [];
  let datum = volgendeWerkdag(invoer.startdatum), s = 0;
  const volgende = () => { datum = volgendeWerkdag(plusDagen(datum, 1)); };
  const productie = Math.max(1, invoer.dagproductie);
  while (s < lengte - 0.01 && dagen.length < 5000) {
    const stop = stops.find((x) => x.tot > s + 0.01 && x.dagen > 0);
    if (stop && stop.van <= s + 0.01) {
      // de kruising zelf: het hele aantal dagen op dezelfde plek
      for (let i = 0; i < stop.dagen; i++) { dagen.push({ datum, van: s, tot: Math.min(lengte, stop.tot), kruising: stop.sleutel }); volgende(); }
      s = Math.min(lengte, stop.tot);
      continue;
    }
    const tot = Math.min(lengte, s + productie, stop ? stop.van : Infinity);
    dagen.push({ datum, van: s, tot });
    s = tot;
    volgende();
  }
  return dagen;
}

/** Sluit dit knelpunt of wegvak een weg af (omleiding nodig)? */
const isAfsluiting = (k: Knelpunt) => k.soort === 'afsluiting' || (k.maatregel ? ['A5', 'A6'].includes(k.maatregel.auto) : false);

export function faseer(lengte: number, invoer: TraceInvoer, wegvakken: Wegvak[], knelpunten: Knelpunt[], anderWerk: WerkLangsTrace[] = []): TraceFase[] {
  const dagen = dagplanning(lengte, invoer, knelpunten);
  const weken = new Map<string, Werkdag[]>();
  for (const d of dagen) weken.set(isoWeek(d.datum), [...(weken.get(isoWeek(d.datum)) ?? []), d]);

  // Periode waarin elke afsluiting van kracht is: de dagen dat het werk binnen het knelpunt ligt.
  const afsluitingen = knelpunten.filter(isAfsluiting).map((k) => {
    const actief = dagen.filter((d) => d.tot > k.van && d.van < k.tot);
    return { k, van: actief[0]?.datum ?? '', tot: actief[actief.length - 1]?.datum ?? '' };
  }).filter((a) => a.van);

  const fasen: TraceFase[] = [];
  let nummer = 0;
  for (const [week, wd] of weken) {
    const van = wd[0].van, tot = wd[wd.length - 1].tot;
    const eersteDag = wd[0].datum, laatsteDag = wd[wd.length - 1].datum;
    const wv = wegvakken.filter((w) => w.tot > van + 0.01 && w.van < tot - 0.01);
    const kp = knelpunten.filter((k) => (k.station >= van && k.station < tot) || (tot >= lengte - 0.01 && k.station >= tot));
    const conflicten: Faseconflict[] = [];

    // Gelijktijdige afsluitingen waarvan de een op de omleidingsroute van de ander ligt.
    // "Gelijktijdig" is ruim genomen: de perioden overlappen of sluiten binnen één werkdag op elkaar aan.
    const inWeek = afsluitingen.filter((a) => a.van <= laatsteDag && a.tot >= eersteDag);
    for (const a of inWeek) {
      if (!a.k.omleidingLijn || a.k.omleidingLijn.length < 2) {
        conflicten.push({ ernst: 'waarschuwing', tekst: `${a.k.naam}: omleidingsroute nog niet bepaald; de controle op conflicten met andere afsluitingen is voor dit knelpunt niet uitgevoerd.`, betreft: [a.k.id] });
        continue;
      }
      const route = a.k.omleidingLijn.map(naarRD);
      for (const b of afsluitingen) {
        if (b.k.id === a.k.id) continue;
        const overlapt = b.van <= volgendeWerkdag(plusDagen(a.tot, 1)) && volgendeWerkdag(plusDagen(b.tot, 1)) >= a.van;
        if (!overlapt) continue;
        const opRoute = b.k.werkvak.map(naarRD).some((p) => dichtstOpLijn(p, route).afstand <= 20);
        if (opRoute) conflicten.push({ ernst: 'blokkerend', tekst: `${b.k.naam} (${b.van} t/m ${b.tot}) ligt op de omleidingsroute van ${a.k.naam} (${a.van} t/m ${a.tot}). Afsluitingen niet tegelijk uitvoeren of de omleiding verleggen.`, betreft: [a.k.id, b.k.id] });
      }
    }
    if (nummer === 0 && invoer.dagproductie > invoer.maxWerkvakLengte) {
      conflicten.push({ ernst: 'waarschuwing', tekst: `De dagproductie (${invoer.dagproductie} m) is groter dan de maximale werkvaklengte (${invoer.maxWerkvakLengte} m): het werkvak schuift per dag meer dan één keer op. De afzetting moet dan binnen de dag worden verplaatst.`, betreft: [] });
    }
    // Werk of evenementen van anderen (NDW) die in deze week bij dit stuk tracé liggen.
    for (const a of anderWerk) {
      if (a.van > laatsteDag || a.tot < eersteDag || a.stationVan > tot + 100 || a.stationTot < van - 100) continue;
      const periode = a.tot.startsWith('9999') ? `vanaf ${a.van}` : `${a.van} t/m ${a.tot}`;
      conflicten.push({ ernst: 'waarschuwing', tekst: `${a.soort === 'evenement' ? 'Evenement' : 'Werk van een andere partij'}${a.bron ? ` (${a.bron})` : ''} op ${a.afstand} m van het tracé rond ${Math.round((a.stationVan + a.stationTot) / 2)} m, ${periode}${a.afsluiting ? ', met afsluiting' : ''}: ${a.omschrijving || 'geen omschrijving'}. Afstemmen met de wegbeheerder; de maatregelen en omleidingen mogen elkaar niet kruisen.`, betreft: [] });
    }
    const handmatig = wv.filter(moetHandmatig);
    if (handmatig.length) conflicten.push({ ernst: 'waarschuwing', tekst: `${handmatig.length} wegvak(ken) in deze week staan op handmatig beoordelen (wegvak ${handmatig.map((w) => w.volgorde).join(', ')}).`, betreft: handmatig.map((w) => w.id) });

    fasen.push({
      id: `fase-${week}`, nummer: ++nummer, week, van: eersteDag, tot: laatsteDag, stationVan: van, stationTot: tot,
      wegvakken: wv.map((w) => w.id), knelpunten: kp.map((k) => k.id),
      types: [...new Set(wv.map((w) => { const t = geldendType(w); return t && !moetHandmatig(w) ? typeCode(t) : 'handmatig'; }))],
      wegbeheerders: [...new Set(wv.map((w) => w.kenmerken.wegbeheerder.waarde?.naam ?? 'onbekend'))],
      werkdagen: wd.length, conflicten,
    });
  }
  return fasen;
}
