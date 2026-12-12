import { Lijn, naarWGS } from './geo';
import { symboolOmschrijving } from './symbolen';
import type { Fase, LngLat, Symbool } from './types';

/**
 * Bebording van de omleidingsroute, zoals gangbaar op verkeersplannen van aannemers:
 * een tekstbord waar het verkeer de afgesloten weg verlaat ("<straat> dicht, volg <nr> omleiding"),
 * een routebord met nummer en pijl vóór elke afslag en een bord einde omleiding.
 */

let teller = 0;
const nid = () => `oml-${Date.now().toString(36)}-${(teller++).toString(36)}`;

const DAGEN = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
const MAANDEN = ['jan.', 'feb.', 'mrt.', 'apr.', 'mei', 'juni', 'juli', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.'];
/** Datum zoals op een tekstbord: "ma 12 jan.". */
export function bordDatum(iso: string): string {
  const d = new Date(iso + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return iso;
  return `${DAGEN[d.getUTCDay()]} ${d.getUTCDate()} ${MAANDEN[d.getUTCMonth()]}`;
}

/** Routenummer op de borden: de keuze van de ingenieur, anders het fasenummer. */
export function routeNummer(fase: Pick<Fase, 'naam' | 'omleidingNummer'>): string {
  const n = fase.omleidingNummer?.trim();
  if (n) return n;
  return /^[0-9A-Za-z]{1,2}$/.test(fase.naam) ? fase.naam : '1';
}

export interface Afslag { station: number; hoek: number }

/**
 * Afslagen op een route: punten waar de richting binnen korte afstand sterk verandert.
 * hoek in graden, positief = linksaf. Flauwe bochten in een doorgaande weg tellen niet mee.
 */
export function afslagen(lijn: Lijn, venster = 12, drempel = 40): Afslag[] {
  const uit: Afslag[] = [];
  for (let i = 1; i < lijn.pts.length - 1; i++) {
    const s = lijn.cum[i];
    const a = lijn.richting(Math.max(0.01, s - venster)), b = lijn.richting(Math.min(lijn.lengte - 0.01, s + venster));
    const hoek = (Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]) * 180) / Math.PI;
    if (Math.abs(hoek) < drempel) continue;
    const vorige = uit[uit.length - 1];
    if (vorige && s - vorige.station < 25) { if (Math.abs(hoek) > Math.abs(vorige.hoek)) uit[uit.length - 1] = { station: s, hoek }; }
    else uit.push({ station: s, hoek });
  }
  return uit;
}

/** Afstand waarop een routebord vóór de afslag staat en de zijdelingse afstand tot de as van de route (rechts van de rijrichting). */
const VOOR_AFSLAG = 15, NAAST_AS = 4, HERHALING = 500;

export interface OmleidingsbordenInvoer {
  fase: Fase;
  straat: string;
  /** Beide richtingen dicht (true) of één richting (false). */
  volledig: boolean;
}

export function omleidingsBorden({ fase, straat, volledig }: OmleidingsbordenInvoer): Symbool[] {
  const nummer = routeNummer(fase);
  const advies = fase.omleidingAdvies?.routes.filter((r) => r.lijn.length >= 2) ?? [];
  const routes: { lijn: LngLat[]; beide: boolean; vracht: boolean }[] = advies.length
    ? advies.map((r) => ({ lijn: r.lijn, beide: r.richting === 'beide', vracht: r.doelgroep === 'vracht' }))
    : fase.omleiding.length >= 2 ? [{ lijn: fase.omleiding, beide: volledig, vracht: false }] : [];
  const uit: Symbool[] = [];
  for (const r of routes) {
    const nr = r.vracht ? `${nummer}V` : nummer;
    for (const pts of r.beide ? [r.lijn, [...r.lijn].reverse()] : [r.lijn]) {
      const lijn = Lijn.vanWGS(pts);
      const L = lijn.lengte;
      const zet = (code: string, s: number, extra: Partial<Symbool>) => uit.push({
        id: nid(), type: 'bord', code, positie: naarWGS(lijn.offset(s, -NAAST_AS)), rotatie: lijn.bearing(Math.min(Math.max(s, 0), L)),
        automatisch: true, nummer: nr, label: `${symboolOmschrijving('bord', code)}, route ${nr}`, ...extra,
      });
      zet('WIU-TEKST', 0, { tekst: [straat || 'Weg', volledig ? 'dicht' : 'in één richting dicht', r.vracht ? 'vrachtverkeer volg' : 'volg'].join('\n') });
      let vorige = 0;
      const herhaal = (tot: number) => { for (let s = vorige + HERHALING; s < tot - HERHALING / 2; s += HERHALING) zet('WIU-ROUTE', s, { pijl: 'rechtdoor' }); };
      for (const a of afslagen(lijn)) {
        const s = Math.max(0, a.station - VOOR_AFSLAG);
        herhaal(s);
        zet('WIU-ROUTE', s, { pijl: a.hoek > 0 ? 'links' : 'rechts' });
        vorige = s;
      }
      herhaal(L);
      zet('WIU-EINDE', L, {});
    }
  }
  return uit;
}

/** Codes van borden die bij de omleidingsroute horen (voor de omleidingstekening). */
export const OMLEIDING_BORDCODES = ['WIU-TEKST', 'WIU-ROUTE', 'WIU-EINDE', 'WIU-OML', 'WIU-OML-F', 'WIU-AFGESLOTEN', 'C1', 'C2'];
