// Tracé en projectinformatie uit een PDF (tekst, kaartje of foto) via de Claude API.
// Claude leest de projectgegevens en beschrijft het tracé als een reeks punten langs straten (adres of kruising).
// De server zoekt die punten op bij PDOK, legt er een route langs het NWB tussen en schuift die naar de opgegeven
// zijde van de weg. De uitkomst is indicatief: een foto heeft geen coördinaten. Controleer de lijn altijd.
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { Lijn, naarWGS, type XY } from '../src/core/geo';
import type { NwbWegvak } from '../src/core/trace/brondata';
import { bboxVan, deelLijn, dichtstOpLijn, type Bbox } from '../src/core/trace/ruimtelijk';
import type { LngLat } from '../src/core/types';
import { haalNwb } from './bronnen';

const MODEL = 'claude-opus-5-5';
const LOCATIESERVER = 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/free';

const Punt = z.object({
  straat: z.string().describe('Straatnaam waar het tracé op dit punt ligt, zonder huisnummer'),
  kruisendeStraat: z.string().nullable().describe('Bij een kruising of bocht: de straat die hier kruist of waar het tracé op overgaat; anders null'),
  huisnummer: z.string().nullable().describe('Huisnummer als het punt bij een adres ligt; anders null'),
  plaats: z.string().describe('Woonplaats'),
  toelichting: z.string().describe('Waarom dit punt: begin, bocht, kruising, eind'),
});
const Gelezen = z.object({
  project: z.object({
    naam: z.string().describe('Korte projectnaam, bijvoorbeeld "MS-kabel Dorpsstraat Hattem"'),
    opdrachtgever: z.string().nullable(),
    projectnummer: z.string().nullable(),
    omschrijving: z.string().describe('Wat er wordt aangelegd en hoe, in twee of drie zinnen, alleen wat in het document staat'),
    startdatum: z.string().nullable().describe('Startdatum uitvoering als ISO-datum jjjj-mm-dd; null als die niet in het document staat'),
    sleufbreedte: z.number().nullable().describe('Breedte van de sleuf in meter; null als die niet in het document staat'),
    ligging: z.enum(['berm', 'trottoir', 'fietspad', 'rijbaan', 'onbekend']).describe('Waar de sleuf overwegend ligt'),
  }),
  trace: z.object({
    punten: z.array(Punt).describe('Het tracé van begin tot eind, in volgorde: begin, elke bocht of overgang naar een andere straat, en eind'),
    boringen: z.array(z.string()).describe('Straten die volgens het document met een boring of persing worden gekruist'),
    zekerheid: z.enum(['hoog', 'middel', 'laag']).describe('Hoe zeker het tracé uit het document is af te leiden'),
    toelichting: z.string().describe('Waaruit het tracé is afgeleid en wat onzeker is'),
  }),
});
export type GelezenPdf = z.infer<typeof Gelezen>;

const OPDRACHT = `Dit document hoort bij graafwerk voor kabels of leidingen langs de openbare weg in Nederland. Er wordt een verkeersplan voor gemaakt.

Lees de projectinformatie en bepaal het tracé van de sleuf. Het tracé staat meestal als lijn op een kaart, luchtfoto of tekening, soms alleen in de tekst. Beschrijf het als punten in de volgorde van het tracé: het beginpunt, elk punt waar het tracé afbuigt of op een andere straat overgaat, en het eindpunt. Geef elk punt als kruising van twee straten of als adres met huisnummer, zodat het op de kaart terug te vinden is. Gebruik de straatnamen zoals ze op de kaart of in de tekst staan.

Neem alleen over wat in het document staat. Staat een gegeven er niet in, geef dan null. Zijn straatnamen op de kaart niet leesbaar, zeg dat in de toelichting en geef de zekerheid "laag".`;

export class PdfFout extends Error {}

/** Laat Claude de PDF lezen. De sleutel komt uit de omgeving (ANTHROPIC_API_KEY) of uit `ant auth login`. */
export async function leesPdf(base64: string): Promise<GelezenPdf> {
  const client = new Anthropic();
  try {
    const r = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'high', format: betaZodOutputFormat(Gelezen) },
      messages: [{
        role: 'user',
        content: [
          { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64 } },
          { type: 'text', text: OPDRACHT },
        ],
      }],
    });
    if (r.stop_reason === 'refusal') throw new PdfFout('Claude heeft dit document niet willen verwerken.');
    if (r.stop_reason === 'max_tokens' || !r.parsed_output) throw new PdfFout('Het antwoord van Claude was onvolledig; probeer het opnieuw of lever het tracé als DXF aan.');
    return r.parsed_output;
  } catch (e) {
    if (e instanceof PdfFout) throw e;
    if (e instanceof Anthropic.AuthenticationError || (e instanceof Error && /api key|apiKey|authToken|credentials/i.test(e.message) && !(e instanceof Anthropic.APIError))) {
      throw new PdfFout('Geen geldige aanmelding bij de Claude API. Voer in een terminal `ant auth login` uit of zet ANTHROPIC_API_KEY en start de app opnieuw.');
    }
    if (e instanceof Anthropic.RateLimitError) throw new PdfFout('De Claude API is tijdelijk overbelast (limiet bereikt); probeer het over een minuut opnieuw.');
    if (e instanceof Anthropic.BadRequestError) throw new PdfFout(`De PDF is niet te verwerken (te groot, beveiligd of beschadigd): ${e.message}`);
    if (e instanceof Anthropic.APIConnectionError) throw new PdfFout('Geen verbinding met de Claude API.');
    if (e instanceof Anthropic.APIError) throw new PdfFout(`Claude API gaf een fout (${e.status}): ${e.message}`);
    throw e;
  }
}

// ---------- Punten opzoeken en een lijn langs de weg leggen ----------

type Zoek = (q: string, type: 'adres' | 'weg') => Promise<XY | null>;
const zoekPdok: Zoek = async (q, type) => {
  const u = new URL(LOCATIESERVER);
  u.searchParams.set('q', q); u.searchParams.set('fq', `type:${type}`); u.searchParams.set('rows', '1'); u.searchParams.set('fl', 'centroide_rd');
  const r = await fetch(u, { signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new PdfFout('PDOK Locatieserver is niet bereikbaar; de punten van het tracé kunnen niet worden opgezocht.');
  const m = /POINT\(([\d.]+) ([\d.]+)\)/.exec((await r.json()).response?.docs?.[0]?.centroide_rd ?? '');
  return m ? [Number(m[1]), Number(m[2])] : null;
};

const gelijk = (a: string, b: string) => a.toLowerCase().replace(/[^a-z0-9]/g, '') === b.toLowerCase().replace(/[^a-z0-9]/g, '');
const afst = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lengte = (l: XY[]) => l.slice(1).reduce((s, p, i) => s + afst(l[i], p), 0);

/** Het punt waar twee straten elkaar raken in het NWB; bij meer dan één het punt het dichtst bij 'bij'. */
export function kruisingVan(net: NwbWegvak[], a: string, b: string, bij: XY | null): XY | null {
  const A = net.filter((w) => gelijk(w.straat, a)), B = net.filter((w) => gelijk(w.straat, b));
  if (!A.length || !B.length) return null;
  const knopen = new Map<number, XY>();
  for (const w of A) { knopen.set(w.jteBegin, w.lijn[0]); knopen.set(w.jteEind, w.lijn[w.lijn.length - 1]); }
  let kandidaten: XY[] = [];
  for (const w of B) for (const j of [w.jteBegin, w.jteEind]) if (knopen.has(j)) kandidaten.push(knopen.get(j)!);
  if (!kandidaten.length) {
    // geen gedeelde knoop (bijvoorbeeld gescheiden rijbanen): de plek waar de straten elkaar het dichtst naderen, tot 30 m
    let best: { p: XY; d: number } | null = null;
    for (const w of A) for (const p of w.lijn) for (const x of B) { const d = dichtstOpLijn(p, x.lijn).afstand; if (d <= 30 && (!best || d < best.d)) best = { p, d }; }
    if (best) kandidaten = [best.p];
  }
  if (!kandidaten.length) return null;
  return bij ? kandidaten.reduce((x, y) => (afst(x, bij) <= afst(y, bij) ? x : y)) : kandidaten[0];
}

/** Kortste route over het NWB tussen twee punten; null als ze niet verbonden zijn. */
export function routeLangsWeg(net: NwbWegvak[], van: XY, naar: XY): XY[] | null {
  const snap = (p: XY) => {
    let best: { w: NwbWegvak; s: number; d: number } | null = null;
    for (const w of net) { const d = dichtstOpLijn(p, w.lijn); if (!best || d.afstand < best.d) best = { w, s: d.station, d: d.afstand }; }
    return best;
  };
  const a = snap(van), b = snap(naar);
  if (!a || !b || a.d > 150 || b.d > 150) return null;
  const stuk = (w: NwbWegvak, s0: number, s1: number) => (s0 <= s1 ? deelLijn(w.lijn, s0, s1) : deelLijn(w.lijn, s1, s0).reverse());
  if (a.w.id === b.w.id) return stuk(a.w, a.s, b.s);
  const buren = new Map<number, { naar: number; w: NwbWegvak; l: number }[]>();
  for (const w of net) {
    const l = lengte(w.lijn);
    for (const [x, y] of [[w.jteBegin, w.jteEind], [w.jteEind, w.jteBegin]]) buren.set(x, [...(buren.get(x) ?? []), { naar: y, w, l }]);
  }
  const la = lengte(a.w.lijn), lb = lengte(b.w.lijn);
  const kost = new Map<number, number>([[a.w.jteBegin, a.s], [a.w.jteEind, la - a.s]]);
  const via = new Map<number, { van: number; w: NwbWegvak }>();
  const klaar = new Set<number>();
  for (;;) {
    let u = -1, ku = Infinity;
    for (const [k, v] of kost) if (!klaar.has(k) && v < ku) { u = k; ku = v; }
    if (u < 0) break;
    klaar.add(u);
    for (const e of buren.get(u) ?? []) {
      if (ku + e.l < (kost.get(e.naar) ?? Infinity)) { kost.set(e.naar, ku + e.l); via.set(e.naar, { van: u, w: e.w }); }
    }
  }
  const eindes: [number, number][] = [[b.w.jteBegin, b.s], [b.w.jteEind, lb - b.s]];
  const doel = eindes.filter(([k]) => kost.has(k)).sort((x, y) => kost.get(x[0])! + x[1] - (kost.get(y[0])! + y[1]))[0];
  if (!doel) return null;
  // van het doel terug naar het begin
  const delen: XY[][] = [doel[0] === b.w.jteBegin ? stuk(b.w, 0, b.s) : stuk(b.w, lb, b.s)];
  let k = doel[0];
  while (via.has(k)) {
    const v = via.get(k)!;
    delen.unshift(v.w.jteBegin === v.van ? v.w.lijn : [...v.w.lijn].reverse());
    k = v.van;
  }
  delen.unshift(k === a.w.jteBegin ? stuk(a.w, a.s, 0) : stuk(a.w, a.s, la));
  return delen.flat();
}

const ontdubbel = (l: XY[]) => l.filter((p, i) => i === 0 || afst(p, l[i - 1]) > 0.3);

export interface LijnUitPunten { lijn: LngLat[]; meldingen: string[] }

/**
 * Maak van de gelezen punten een lijn: opzoeken, route langs de weg, en verschuiven naar de zijde van de weg.
 * afstandWegas is de afstand (m) van de sleuf tot de as van de weg; 0 legt de lijn op de wegas.
 */
export async function lijnUitPunten(g: GelezenPdf['trace'], zijde: 'links' | 'rechts', afstandWegas: number, zoek: Zoek = zoekPdok, haal: (b: Bbox) => Promise<NwbWegvak[]> = haalNwb): Promise<LijnUitPunten> {
  const meldingen: string[] = [];
  if (g.punten.length < 2) throw new PdfFout(`Uit de PDF is geen tracé af te leiden (${g.toelichting || 'minder dan twee punten gevonden'}). Lever het tracé als DXF aan of teken het op de kaart.`);
  // 1. ruwe ligging: adres of anders het midden van de straat
  const ruw: (XY | null)[] = [];
  for (const p of g.punten) ruw.push((p.huisnummer ? await zoek(`${p.straat} ${p.huisnummer} ${p.plaats}`, 'adres') : null) ?? await zoek(`${p.straat} ${p.plaats}`, 'weg'));
  const gevonden = ruw.filter((p): p is XY => p !== null);
  if (gevonden.length < 2) throw new PdfFout(`De straten uit de PDF zijn niet gevonden bij PDOK (${g.punten.map((p) => `${p.straat}, ${p.plaats}`).join('; ')}). Lever het tracé als DXF aan of teken het op de kaart.`);
  const b = bboxVan(gevonden);
  if (b[2] - b[0] > 30_000 || b[3] - b[1] > 30_000) throw new PdfFout('De punten uit de PDF liggen meer dan 30 km uit elkaar; waarschijnlijk zijn straatnamen verkeerd gelezen. Lever het tracé als DXF aan.');
  const net = await haal([b[0] - 1500, b[1] - 1500, b[2] + 1500, b[3] + 1500]);
  if (!net.length) throw new PdfFout('Geen wegen gevonden in het NWB rond de punten uit de PDF.');

  // 2. precieze ligging: kruising in het NWB waar die is opgegeven
  const punten: XY[] = [];
  g.punten.forEach((p, i) => {
    const naam = `${p.straat}${p.kruisendeStraat ? ` / ${p.kruisendeStraat}` : p.huisnummer ? ` ${p.huisnummer}` : ''}, ${p.plaats}`;
    if (p.huisnummer && ruw[i]) { punten.push(ruw[i]!); return; }
    const k = p.kruisendeStraat ? kruisingVan(net, p.straat, p.kruisendeStraat, punten[punten.length - 1] ?? ruw[i]) : null;
    if (k) { punten.push(k); return; }
    if (!ruw[i]) { meldingen.push(`Punt ${i + 1} (${naam}) is niet gevonden en overgeslagen.`); return; }
    punten.push(ruw[i]!);
    meldingen.push(`Punt ${i + 1} (${naam}) is ${p.kruisendeStraat ? 'niet als kruising gevonden in het NWB en' : ''} op het midden van de straat gezet: controleer de ligging.`.replace('  ', ' '));
  });
  if (punten.length < 2) throw new PdfFout('Te weinig punten van het tracé gevonden om een lijn te maken.');

  // 3. route langs de weg tussen opeenvolgende punten
  let as: XY[] = [];
  for (let i = 1; i < punten.length; i++) {
    const r = routeLangsWeg(net, punten[i - 1], punten[i]);
    if (!r) meldingen.push(`Tussen punt ${i} en ${i + 1} is geen route langs de weg gevonden; daar is een rechte lijn getrokken.`);
    as.push(...(r ?? [punten[i - 1], punten[i]]));
  }
  as = ontdubbel(as);
  if (as.length < 2 || lengte(as) < 20) throw new PdfFout('Het tracé uit de PDF is korter dan 20 m; waarschijnlijk zijn de punten niet goed gevonden.');

  // 4. naar de zijde van de weg (positieve offset = links van de tekenrichting)
  let lijn = as;
  if (afstandWegas > 0) {
    const l = new Lijn(as);
    lijn = ontdubbel(l.cum.map((s) => l.offset(s, zijde === 'links' ? afstandWegas : -afstandWegas)));
  }
  meldingen.unshift(
    `Tracé door Claude afgeleid uit de PDF (zekerheid ${g.zekerheid}): ${g.toelichting}`,
    `De lijn volgt de wegas uit het NWB tussen ${punten.length} punten${afstandWegas > 0 ? ` en is ${String(afstandWegas).replace('.', ',')} m naar ${zijde} verschoven` : ''}. Dit is een benadering: controleer de ligging op de kaart en verschuif de lijn waar nodig, en verwerk daarna opnieuw.`,
  );
  return { lijn: lijn.map(naarWGS) as LngLat[], meldingen };
}
