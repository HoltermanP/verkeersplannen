// Toets van de omleidingsroute op bereikbaarheid en op werk van anderen.
// De omleidingsberekening weegt al scholen en beperkingen voor vrachtverkeer mee; deze toets voegt toe wat
// daar niet in zit: openbaar vervoer, hulpdiensten en zorg aan de route, en werk of evenementen van anderen
// die in dezelfde periode op de route liggen. Bij een handgetekende route komen scholen en beperkingen erbij.
import { afstandWGS, lengteWGS } from './geo';
import { overlapt } from './kalender';
import { omleidingLijnen } from './omleiding';
import type { AnderWerk, Fase, LngLat, RouteBevinding, RouteToets } from './types';

const nl = (iso: string) => (iso.startsWith('9999') ? 'onbepaald' : iso.slice(0, 10).split('-').reverse().join('-'));
export const werkPeriode = (w: Pick<AnderWerk, 'van' | 'tot'>) => (w.van === w.tot ? nl(w.van) : `${nl(w.van)} t/m ${nl(w.tot)}`);

/** Alle routes van een fase als één lijst lijnen. */
export const routeLijnen = (fase: Fase): LngLat[][] => { const l = omleidingLijnen(fase); return [...l.alle, ...l.vracht]; };

/** Kenmerk van route en periode; verandert een van beide, dan is de toets verouderd. */
export function routeSleutel(fase: Fase, start: string, eind: string): string {
  const lijnen = routeLijnen(fase);
  return [start, eind, ...lijnen.map((l) => `${l.length}:${Math.round(lengteWGS(l))}:${l[0].map((x) => x.toFixed(5)).join(',')}:${l[l.length - 1].map((x) => x.toFixed(5)).join(',')}`)].join('|');
}

/** Dun een lijn uit tot punten op minstens `stap` meter van elkaar (Overpass rekent trager met veel punten). */
export function dunUit(lijn: LngLat[], stap = 60, max = 120): LngLat[] {
  const uit: LngLat[] = [];
  for (const p of lijn) if (!uit.length || afstandWGS(uit[uit.length - 1], p) >= stap) uit.push(p);
  if (uit[uit.length - 1] !== lijn[lijn.length - 1]) uit.push(lijn[lijn.length - 1]);
  if (uit.length <= max) return uit;
  const k = Math.ceil(uit.length / max);
  return uit.filter((_, i) => i % k === 0 || i === uit.length - 1);
}

/** Overpass-query voor alles wat aan de route ligt. */
export function routeToetsQuery(lijnen: LngLat[][], metBeperkingen: boolean): string {
  const langs = (straal: number) => lijnen.map((l) => `(around:${straal},${dunUit(l).map((p) => `${p[1].toFixed(5)},${p[0].toFixed(5)}`).join(',')})`);
  const elk = (straal: number, selectie: string) => langs(straal).map((a) => `  ${selectie.replace('@', a)};`).join('\n');
  return `[out:json][timeout:40];
(
${elk(60, 'nwr@["amenity"~"^(school|kindergarten|hospital|fire_station|ambulance_station|police|nursing_home)$"]')}
${elk(25, 'node@["highway"="bus_stop"]')}
${metBeperkingen ? elk(6, 'way@["highway"]["maxheight"]') + '\n' + elk(6, 'way@["highway"]["maxweight"]') + '\n' + elk(6, 'way@["highway"]["maxwidth"]') : ''}
)->.a;
.a out tags center;
(
${elk(5, 'way@["highway"~"^(primary|secondary|tertiary|unclassified|residential|living_street)$"]')}
)->.w;
rel(bw.w)["route"~"^(bus|trolleybus)$"];
out tags;`;
}

export interface RouteElement { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }

export interface RouteToetsInvoer {
  fase: Fase;
  start: string;
  eind: string;
  /** Antwoord van OpenStreetMap; null = niet bereikbaar. */
  elementen: RouteElement[] | null;
  /** Werk en evenementen bij de route uit de NDW-feed; null = niet bereikbaar. */
  werken: AnderWerk[] | null;
  nu?: string;
}

const HULPDIENST: Record<string, string> = { fire_station: 'Brandweerkazerne', ambulance_station: 'Ambulancepost', police: 'Politiebureau' };
const ZORG: Record<string, string> = { hospital: 'Ziekenhuis', nursing_home: 'Verpleeghuis' };

export function beoordeelRoute(inv: RouteToetsInvoer): RouteToets {
  const b: RouteBevinding[] = [];
  const nietGetoetst: string[] = [];
  const handgetekend = !inv.fase.omleidingAdvies;

  if (inv.werken === null) nietGetoetst.push('werk en evenementen van anderen (NDW niet bereikbaar)');
  else {
    for (const w of inv.werken) {
      if (!overlapt(inv.start, inv.eind, w.van, w.tot)) continue;
      const wat = w.soort === 'evenement' ? 'Evenement' : 'Werk van een andere partij';
      const waar = w.viaOmleiding ? 'de omleiding ervan loopt over deze route' : w.afstand <= 5 ? 'op de route' : `op ${w.afstand} m van de route`;
      b.push({
        soort: w.soort === 'evenement' ? 'evenement' : 'ander werk', ernst: 'waarschuwing', positie: w.positie,
        tekst: `${wat} in dezelfde periode, ${waar}: ${w.omschrijving || 'geen omschrijving'} (${werkPeriode(w)}${w.bron ? ', ' + w.bron : ''})${w.afsluiting && !w.viaOmleiding ? '; er is een afsluiting gemeld' : ''}. Afstemmen met de wegbeheerder.`,
      });
    }
  }

  if (inv.elementen === null) nietGetoetst.push('openbaar vervoer, hulpdiensten en zorg aan de route (OpenStreetMap niet bereikbaar)');
  else {
    const pos = (e: RouteElement): LngLat | undefined => { const lon = e.lon ?? e.center?.lon, lat = e.lat ?? e.center?.lat; return lon !== undefined && lat !== undefined ? [lon, lat] : undefined; };
    const gezien = new Set<string>();
    const eens = (sleutel: string) => (gezien.has(sleutel) ? false : (gezien.add(sleutel), true));
    for (const e of inv.elementen) {
      const a = e.tags?.amenity ?? '';
      const naam = e.tags?.name;
      if (HULPDIENST[a] && eens(a + naam)) b.push({ soort: 'hulpdienst', ernst: 'waarschuwing', positie: pos(e), tekst: `${HULPDIENST[a]}${naam ? ' ' + naam : ''} ligt aan de omleidingsroute: uitrukroute en extra verkeer afstemmen met de hulpdienst.` });
      else if (ZORG[a] && eens(a + naam)) b.push({ soort: 'zorg', ernst: 'info', positie: pos(e), tekst: `${ZORG[a]}${naam ? ' ' + naam : ''} ligt aan de omleidingsroute: bereikbaarheid voor ambulances en bezoekers bewaken.` });
      else if (handgetekend && (a === 'school' || a === 'kindergarten') && eens(a + naam)) b.push({ soort: 'school', ernst: 'waarschuwing', positie: pos(e), tekst: `De route komt langs ${naam ?? 'een school of kinderopvang'}: rekening houden met begin en eind van de schooldag.` });
      else if (handgetekend && e.type === 'way' && (e.tags?.maxheight || e.tags?.maxweight || e.tags?.maxwidth) && eens('b' + e.id)) {
        const t = e.tags;
        const delen = [t.maxheight && `hoogte ${t.maxheight} m`, t.maxweight && `gewicht ${t.maxweight} t`, t.maxwidth && `breedte ${t.maxwidth} m`].filter(Boolean).join(', ');
        b.push({ soort: 'beperking', ernst: 'waarschuwing', positie: pos(e), tekst: `Beperking op of bij de route (${t.name ?? 'weg zonder naam'}: ${delen}). Controleer of vrachtverkeer de route kan rijden.` });
      }
    }
    const lijnen = [...new Set(inv.elementen.filter((e) => e.type === 'relation').map((e) => e.tags?.ref ?? e.tags?.name).filter((x): x is string => !!x))].sort((x, y) => x.localeCompare(y, 'nl', { numeric: true }));
    const haltes = inv.elementen.filter((e) => e.tags?.highway === 'bus_stop').length;
    if (lijnen.length || haltes) {
      b.push({ soort: 'openbaar vervoer', ernst: 'info', tekst: `Openbaar vervoer op de omleidingsroute: ${lijnen.length ? `buslijn${lijnen.length > 1 ? 'en' : ''} ${lijnen.slice(0, 12).join(', ')}${lijnen.length > 12 ? ' en meer' : ''} rijden over of kruisen de route` : 'geen buslijn gevonden'}${haltes ? `, ${haltes} halte(s) aan de route` : ''}. Vervoerder informeren over het extra verkeer.` });
    }
  }
  const volgorde = { waarschuwing: 0, info: 1 };
  b.sort((x, y) => volgorde[x.ernst] - volgorde[y.ernst]);
  return { sleutel: routeSleutel(inv.fase, inv.start, inv.eind), getoetstOp: inv.nu ?? new Date().toISOString(), bevindingen: b, nietGetoetst };
}
