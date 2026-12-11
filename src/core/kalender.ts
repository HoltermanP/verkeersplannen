// Kalender: feestdagen, schoolvakanties (Rijksoverheid) en hulpfuncties voor datums.
// Datums als 'yyyy-mm-dd' strings, rekenen in UTC om tijdzoneproblemen te vermijden.

export type Regio = 'noord' | 'midden' | 'zuid';

export const d2s = (d: Date) => d.toISOString().slice(0, 10);
export const s2d = (s: string) => new Date(s + 'T00:00:00Z');
export function plusDagen(s: string, n: number): string {
  const d = s2d(s);
  d.setUTCDate(d.getUTCDate() + n);
  return d2s(d);
}
export const dagVanWeek = (s: string) => s2d(s).getUTCDay(); // 0 = zondag
export const isWeekend = (s: string) => [0, 6].includes(dagVanWeek(s));
export function dagenTussen(a: string, b: string): number {
  return Math.round((s2d(b).getTime() - s2d(a).getTime()) / 86400000);
}

/** Paaszondag (anonieme Gregoriaanse berekening). */
export function pasen(jaar: number): string {
  const a = jaar % 19, b = Math.floor(jaar / 100), c = jaar % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const maand = Math.floor((h + l - 7 * m + 114) / 31);
  const dag = ((h + l - 7 * m + 114) % 31) + 1;
  return `${jaar}-${String(maand).padStart(2, '0')}-${String(dag).padStart(2, '0')}`;
}

export interface Feestdag { datum: string; naam: string }

export function feestdagen(jaar: number): Feestdag[] {
  const p = pasen(jaar);
  let koningsdag = `${jaar}-04-27`;
  if (dagVanWeek(koningsdag) === 0) koningsdag = `${jaar}-04-26`;
  const lijst: Feestdag[] = [
    { datum: `${jaar}-01-01`, naam: 'Nieuwjaarsdag' },
    { datum: plusDagen(p, -2), naam: 'Goede Vrijdag' },
    { datum: p, naam: 'Eerste Paasdag' },
    { datum: plusDagen(p, 1), naam: 'Tweede Paasdag' },
    { datum: koningsdag, naam: 'Koningsdag' },
    { datum: `${jaar}-05-05`, naam: 'Bevrijdingsdag' },
    { datum: plusDagen(p, 39), naam: 'Hemelvaartsdag' },
    { datum: plusDagen(p, 49), naam: 'Eerste Pinksterdag' },
    { datum: plusDagen(p, 50), naam: 'Tweede Pinksterdag' },
    { datum: `${jaar}-12-25`, naam: 'Eerste Kerstdag' },
    { datum: `${jaar}-12-26`, naam: 'Tweede Kerstdag' },
  ];
  return lijst;
}

export function isFeestdag(s: string): Feestdag | undefined {
  return feestdagen(Number(s.slice(0, 4))).find((f) => f.datum === s && f.naam !== 'Goede Vrijdag');
}

export interface Vakantie { naam: string; regio: Regio; van: string; tot: string }

/** Bron: rijksoverheid.nl, overzicht schoolvakanties 2026-2027 en 2027-2028 (geraadpleegd 11-12-2026). */
const SV: [string, Record<Regio, [string, string]>][] = [
  ['Herfstvakantie 2026', { noord: ['2026-10-10', '2026-10-18'], midden: ['2026-10-17', '2026-10-25'], zuid: ['2026-10-17', '2026-10-25'] }],
  ['Kerstvakantie 2026-2027', { noord: ['2026-12-19', '2027-01-03'], midden: ['2026-12-19', '2027-01-03'], zuid: ['2026-12-19', '2027-01-03'] }],
  ['Voorjaarsvakantie 2027', { noord: ['2027-02-20', '2027-02-28'], midden: ['2027-02-20', '2027-02-28'], zuid: ['2027-02-13', '2027-02-21'] }],
  ['Meivakantie 2027', { noord: ['2027-04-24', '2027-05-02'], midden: ['2027-04-24', '2027-05-02'], zuid: ['2027-04-24', '2027-05-02'] }],
  ['Zomervakantie 2027', { noord: ['2027-07-10', '2027-08-22'], midden: ['2027-07-17', '2027-08-29'], zuid: ['2027-07-24', '2027-09-05'] }],
  ['Herfstvakantie 2027', { noord: ['2027-10-16', '2027-10-24'], midden: ['2027-10-16', '2027-10-24'], zuid: ['2027-10-23', '2027-10-31'] }],
  ['Kerstvakantie 2027-2028', { noord: ['2027-12-25', '2028-01-09'], midden: ['2027-12-25', '2028-01-09'], zuid: ['2027-12-25', '2028-01-09'] }],
  ['Voorjaarsvakantie 2028', { noord: ['2028-02-19', '2028-02-27'], midden: ['2028-02-26', '2028-03-05'], zuid: ['2028-02-26', '2028-03-05'] }],
  ['Meivakantie 2028', { noord: ['2028-04-29', '2028-05-07'], midden: ['2028-04-29', '2028-05-07'], zuid: ['2028-04-29', '2028-05-07'] }],
  ['Zomervakantie 2028', { noord: ['2028-07-15', '2028-08-27'], midden: ['2028-07-08', '2028-08-20'], zuid: ['2028-07-22', '2028-09-03'] }],
];
export const SCHOOLVAKANTIES_BRON = 'https://www.rijksoverheid.nl/onderwerpen/schoolvakanties/overzicht-schoolvakanties-per-schooljaar';
export const SCHOOLVAKANTIES_TOT = '2028-09-03';

export function schoolvakanties(regio: Regio): Vakantie[] {
  return SV.map(([naam, r]) => ({ naam, regio, van: r[regio][0], tot: r[regio][1] }));
}

const MIDDEN_GELDERLAND = ['Aalten', 'Apeldoorn', 'Barneveld', 'Berkelland', 'Bronckhorst', 'Brummen', 'Buren', 'Culemborg', 'Doetinchem', 'Ede', 'Elburg', 'Epe', 'Ermelo', 'Harderwijk', 'Heerde', 'Lochem', 'Montferland', 'Neder-Betuwe', 'Nijkerk', 'Nunspeet', 'Oldebroek', 'Oost Gelre', 'Oost-Gelre', 'Oude IJsselstreek', 'Putten', 'Scherpenzeel', 'Tiel', 'Voorst', 'Wageningen', 'West Betuwe', 'Winterswijk', 'Zutphen'];

/** Regio-indeling schoolvakanties (rijksoverheid.nl/onderwerpen/schoolvakanties/regios-schoolvakantie). */
export function schoolRegio(provincie?: string, gemeente?: string): { regio: Regio; zeker: boolean } {
  const p = (provincie ?? '').toLowerCase();
  const g = (gemeente ?? '').trim();
  if (g === 'Hattem') return { regio: 'noord', zeker: true };
  if (g === 'Eemnes') return { regio: 'noord', zeker: true };
  if (g === 'Zeewolde') return { regio: 'midden', zeker: true };
  if (g === 'Altena') return { regio: 'midden', zeker: false };
  if (g === 'De Ronde Venen') return { regio: 'midden', zeker: false }; // voormalig Abcoude = noord
  if (['drenthe', 'flevoland', 'friesland', 'fryslân', 'groningen', 'noord-holland', 'overijssel'].includes(p)) return { regio: 'noord', zeker: true };
  if (['utrecht', 'zuid-holland'].includes(p)) return { regio: 'midden', zeker: true };
  if (['limburg', 'noord-brabant', 'zeeland'].includes(p)) return { regio: 'zuid', zeker: true };
  if (p === 'gelderland') {
    if (MIDDEN_GELDERLAND.includes(g)) return { regio: 'midden', zeker: !['Montferland', 'Neder-Betuwe'].includes(g) };
    return { regio: 'zuid', zeker: Boolean(g) };
  }
  return { regio: 'midden', zeker: false };
}

/** Valt datum s binnen het terugkerende MM-DD-interval (kan over de jaarwisseling lopen)? */
export function inTerugkerendInterval(s: string, van: string, tot: string): boolean {
  const md = s.slice(5);
  return van <= tot ? md >= van && md <= tot : md >= van || md <= tot;
}

export function overlapt(a1: string, a2: string, b1: string, b2: string): boolean {
  return a1 <= b2 && b1 <= a2;
}

/** Werkdagen (ma-vr, geen feestdag) vanaf start; geeft einddatum na n werkdagen. */
export function eindNaWerkdagen(start: string, n: number, metWeekend = false): string {
  let d = start;
  let teller = 0;
  for (let i = 0; i < 3650; i++) {
    const telt = (metWeekend || !isWeekend(d)) && !isFeestdag(d);
    if (telt) teller++;
    if (teller >= n) return d;
    d = plusDagen(d, 1);
  }
  return d;
}

/** Minuten sinds middernacht. */
export const tijdMin = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
};

/** Ligt tijdvak [a,b] volledig binnen één van de toegestane vakken (vakken mogen over middernacht lopen)? */
export function binnenTijdvakken(a: string, b: string, vakken: [string, string][]): boolean {
  const norm = (x: [number, number]): [number, number][] => (x[1] > x[0] ? [x] : [[x[0], 1440], [0, x[1]]]);
  const doel = norm([tijdMin(a), tijdMin(b)]);
  const toegestaan = vakken.flatMap((v) => norm([tijdMin(v[0]), tijdMin(v[1])]));
  return doel.every(([s, e]) => toegestaan.some(([ts, te]) => s >= ts && e <= te));
}
