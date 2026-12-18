import { bordDatum, omleidingsBorden } from './bebording';
import { aanloopSleutel, geleiding, type AanloopEinde, type AanloopTak } from './aanloop';
import { AFZETTING_HART } from './crow96b';
import { lengteWGS, Lijn, naarWGS } from './geo';
import { snelheidsParameters } from './profiel/landelijk';
import type { ProfielWaarden } from './profiel/resolve';
import type { RuimteResultaat } from './ruimte';
import { symboolOmschrijving } from './symbolen';
import type { Fase, Intake, Omgeving, Symbool, SymboolType } from './types';

/**
 * Automatische plaatsing van symbolen langs het werkvak.
 * Conventie: de werkvaklijn is de hartlijn van het werkvak, getekend in een willekeurige richting.
 * 'zijde' geeft aan aan welke kant van de weg het werk ligt, gezien in tekenrichting.
 * Bij rechts liggen de rijbaan en het passerende verkeer links van de lijn (positieve offset).
 */

let teller = 0;
const nid = (p: string) => `${p}-${Date.now().toString(36)}-${(teller++).toString(36)}`;

export interface PlaatsingInvoer {
  fase: Fase;
  keuze: { auto: string; fiets: string; voet: string };
  extra: string[];
  ruimte: RuimteResultaat;
  omgeving: Omgeving;
  intake: Intake;
  profiel: ProfielWaarden;
  /** Uitvoeringsperiode (ISO-datums) voor teksten op borden. */
  periode?: { start: string; eind: string };
  /** Diepe ontgraving (pers- of ontvangstkuip): altijd rondom aaneengesloten afzetten met hekken, ook als het werk in de rijbaan ligt. */
  put?: boolean;
}

const HEK = 3.5; // lengte van één afzethek (m)
/** Afstand (m) waarop fietsers op een vrijliggend fietspad vóór het werkvak worden gewaarschuwd. */
export const FIETS_WAARSCHUWING = 25;
/** Breedte van een stalen rijplaat (m); gangbare lengtes zijn 3 en 6 m. */
export const RIJPLAAT_BREEDTE = 1.5;
/** Oplegging van een rijplaat op vaste grond, aan elke kant van de sleuf (m). */
export const RIJPLAAT_OPLEGGING = 0.5;
/** Breedte van een in- of uitrit waarover de platen komen (m). */
export const INRIT_BREEDTE = 3;
/** Kortste gangbare rijplaat die een sleuf van deze breedte overbrugt; 0 als de sleuf daarvoor te breed is. */
export function rijplaatLengte(sleufBreedte: number): number {
  const nodig = sleufBreedte + 2 * RIJPLAAT_OPLEGGING;
  return nodig <= 3 ? 3 : nodig <= 6 ? 6 : 0;
}
export const PUT_HEK_LABEL = 'Afzethek rondom de kuip (aaneengesloten, tastbaar, gekoppeld)';
/** Stations/offsets van een gesloten ring hekken om een rechthoekig werkvak van L x wb: per zijde gelijk verdeeld, zonder gaten. */
function ringHekken(L: number, wb: number, zet: (s: number, o: number) => void) {
  const langs = Math.max(1, Math.ceil(L / HEK)), dwars = Math.max(1, Math.ceil(wb / HEK));
  for (let i = 0; i < langs; i++) for (const z of [1, -1]) zet(((i + 0.5) * L) / langs, z * (wb / 2 + 0.1));
  for (let i = 0; i < dwars; i++) for (const s of [-0.2, L + 0.2]) zet(s, -wb / 2 + ((i + 0.5) * wb) / dwars);
}

/** Alleen de afzetting rondom een kuip, voor als het dwarsprofiel van de weg ter plaatse niet bekend is. */
export function putAfzetting(werkvak: Fase['werkvak'], breedte: number): Symbool[] {
  if (werkvak.length < 2) return [];
  const lijn = Lijn.vanWGS(werkvak);
  const out: Symbool[] = [];
  ringHekken(lijn.lengte, breedte, (s, o) => out.push({ id: nid('afzethek'), type: 'afzethek', positie: naarWGS(lijn.offset(s, o)), rotatie: lijn.bearing(Math.min(Math.max(s, 0), lijn.lengte)), automatisch: true, label: PUT_HEK_LABEL }));
  return out;
}

/** Zijdelingse afstand (m, vanaf de werkvaklijn richting rijbaan) van de rijbaanrand aan de werkzijde en aan de overzijde. */
export function rijbaanRanden(fase: Pick<Fase, 'werkvakBreedte' | 'positie'>, ruimte: RuimteResultaat, rijbaan: number) {
  const wb = fase.werkvakBreedte;
  const randWerkzijde = ruimte.werkInRijbaan && ruimte.rijbaan.inname > 0
    ? -(wb / 2) + Math.max(0, wb - ruimte.rijbaan.inname + ruimte.veiligheidsruimte)
    // werk in het trottoir begint aan de buitenkant (zo rekent berekenRuimte): wat er van het trottoir over is, ligt tussen werkvak en rijbaan
    : wb / 2 + ruimte.parkeer.rest + (ruimte.fiets.voorziening === 'vrijliggend fietspad' ? ruimte.fiets.rest : 0) + (fase.positie === 'berm' ? ruimte.berm.rest : 0) + (fase.positie === 'trottoir' ? ruimte.voet.rest : 0);
  return { randWerkzijde, randOverzijde: randWerkzijde + rijbaan };
}

export function plaatsSymbolen({ fase, keuze, extra, ruimte, omgeving, intake, profiel, periode, put }: PlaatsingInvoer): Symbool[] {
  if (fase.werkvak.length < 2) return [];
  const lijn = Lijn.vanWGS(fase.werkvak);
  const L = lijn.lengte;
  const snelheid = omgeving.maxSnelheid.waarde;
  const sp = snelheidsParameters(snelheid);
  const wb = fase.werkvakBreedte;
  const t = fase.zijde === 'links' ? -1 : 1; // richting van werkvak naar rijbaan
  const rijbaan = omgeving.profiel.rijbaanBreedte.waarde;
  // offset (vanaf werkvaklijn) van de rand van de rijbaan aan de werkzijde
  const { randWerkzijde, randOverzijde } = rijbaanRanden(fase, ruimte, rijbaan);
  const out: Symbool[] = [];
  // Buiten het werkvak volgt de plaatsing het wegverloop (fase.aanloop) en houdt op waar de weg ophoudt.
  const plek = geleiding(fase.werkvak, fase.aanloop);
  const REEKS = new Set<SymboolType>(['baken', 'barrier', 'afzethek', 'schrikhek']);
  const NOOT: Record<AanloopEinde, string> = { kruispunt: ' (weg eindigt hier op een kruising: per tak plaatsen)', doodlopend: ' (weg loopt hier dood: plaats beoordelen)', lengte: '', onbekend: '' };
  const zet = (type: SymboolType, s: number, o: number, extraProps: Partial<Symbool> = {}, noot = '') => {
    const p = plek(s, t * o);
    if (p.voorbij && REEKS.has(type)) return; // geen afzetting voorbij het einde van de weg
    out.push({ id: nid(type), type, positie: naarWGS(p.punt), rotatie: p.bearing, automatisch: true, ...extraProps, label: (extraProps.label ?? symboolOmschrijving(type, extraProps.code)) + (p.voorbij ? NOOT[p.voorbij] : noot) });
  };

  // Naderingen: werkzijde-nadering rijdt in tekenrichting bij 'rechts', tegen tekenrichting bij 'links'.
  const werkzijdeVanStart = fase.zijde !== 'links';
  type Nadering = { richting: 1 | -1; s0: number; offsetBord: number; werkzijde: boolean };
  const naderingen: Nadering[] = [
    { richting: werkzijdeVanStart ? 1 : -1, s0: werkzijdeVanStart ? 0 : L, offsetBord: randWerkzijde - 0.6, werkzijde: true },
    { richting: werkzijdeVanStart ? -1 : 1, s0: werkzijdeVanStart ? L : 0, offsetBord: randOverzijde + 0.6, werkzijde: false },
  ];
  // station op afstand d vóór het werkvak, gezien vanuit de nadering
  const voor = (n: Nadering, d: number) => n.s0 - n.richting * d;
  // station op afstand d voorbij het werkvak, gezien vanuit de nadering
  const na = (n: Nadering, d: number) => (n.s0 === 0 ? L : 0) + n.richting * d;
  const d = sp.voorwaarschuwingAfstand;
  // Houdt de weg vóór het werkvak op (kruising, doodlopend) binnen de voorwaarschuwingsafstand, dan schuiven de borden van
  // de nadering naar verhouding op. Zo blijft de volgorde gelijk en staan ze niet op een hoop bij het einde van de weg.
  const aanloop = fase.aanloop && fase.aanloop.sleutel === aanloopSleutel(fase.werkvak) ? fase.aanloop : undefined;
  const kantVan = (n: Nadering) => (n.s0 === 0 ? aanloop?.voor : aanloop?.na);
  const wegLengte = (n: Nadering) => { const k = kantVan(n); return k && k.lijn.length >= 2 ? lengteWGS(k.lijn) : 0; };
  // Eindigt de weg op een kruising, dan komt het verkeer over de takken van die kruising: wat niet meer op de weg zelf past,
  // komt op elke tak te staan, op de afstand die nog over is.
  const eindTakken = (n: Nadering): AanloopTak[] => { const k = kantVan(n); return k?.einde === 'kruispunt' ? (k.takken ?? []).filter((x) => x.eind) : []; };
  const krimp = (n: Nadering) => {
    const k = kantVan(n);
    if (!k || k.einde === 'lengte' || k.einde === 'onbekend' || eindTakken(n).length) return 1;
    // is er vóór de afzetting te weinig weg over om de borden achter elkaar te zetten, dan verdelen ze zich over de hele lengte
    const vrij = wegLengte(n) - 1 - basis(n);
    return Math.min(1, (vrij >= MIN_VOOR_AFZETTING ? vrij : Math.max(0, wegLengte(n) - 1)) / d);
  };
  /** Zijdelingse afstand van de wegas van een zijweg tot een bord rechts van het verkeer dat naar de aansluiting rijdt. */
  const TAK_OFFSET = 3.2;
  /** Zet een symbool op een zijweg of tak, x meter vanaf de aansluiting; nooit twee keer hetzelfde op dezelfde plek. */
  const zetOpTak = (tak: AanloopTak, x: number, type: SymboolType, extraProps: Partial<Symbool> = {}, offset = TAK_OFFSET) => {
    const l = Lijn.vanWGS(tak.lijn);
    if (x > l.lengte + 0.5 && tak.einde === 'doodlopend') return; // over een doodlopende weg komt geen doorgaand verkeer
    const s = Math.min(Math.max(x, 5), Math.max(5, l.lengte));
    const positie = naarWGS(l.offset(s, offset));
    const zelfde = out.some((q) => q.zijweg !== undefined && q.type === type && q.code === extraProps.code && lengteWGS([q.positie, positie]) < 6);
    if (zelfde) return;
    const waar = tak.naam ? `${tak.eind ? 'tak' : 'zijweg'} ${tak.naam}` : tak.eind ? 'tak van de kruising' : 'zijweg';
    out.push({ id: nid(type), type, positie, rotatie: (l.bearing(s) + 180) % 360, automatisch: true, ...extraProps, zijweg: tak.naam ?? '', label: `${extraProps.label ?? symboolOmschrijving(type, extraProps.code)} (op ${waar})` });
  };
  /** Zet een symbool op afstand D vóór het werkvak; past dat niet meer vóór de kruising, dan op elke tak. */
  const zetVoor = (n: Nadering, D: number, type: SymboolType, o: number, extraProps: Partial<Symbool> = {}, noot = '') => {
    const takken = eindTakken(n), len = wegLengte(n);
    if (takken.length && D > len - 1) { for (const tak of takken) zetOpTak(tak, D - len, type, extraProps, type === 'verkeersregelaar' ? TAK_OFFSET - 1 : TAK_OFFSET); return; }
    zet(type, voor(n, D), o, extraProps, noot);
  };
  // lengte waarover de rijstrook vóór het werkvak al bezet is: de invoeging aan de werkzijde, de uitloop aan de overzijde
  const UITLOOP = 10;
  // tussen invoeging en werkruimte ligt de bufferruimte; alleen als er een langsafzetting op de rijbaan staat
  const bufferVoor = ruimte.werkInRijbaan ? sp.bufferVoor : 0, bufferNa = ruimte.werkInRijbaan ? sp.bufferNa : 0;
  const bezet = (n: Nadering) => (n.werkzijde ? bufferVoor + sp.taperLengte : bufferNa + UITLOOP);
  // De voorwaarschuwing telt vanaf het begin van de afzetting, niet vanaf het werkvak: anders staan snelheidsbord en
  // versmalling bij een lange invoeging (hoge snelheid) voorbij het verkeerslicht, tussen de bakens.
  const MIN_VOOR_AFZETTING = 15;
  const basis = (n: Nadering) => {
    if (!ruimte.werkInRijbaan || keuze.auto === 'A0' || keuze.auto === 'A6') return 0;
    const k = kantVan(n);
    const kort = k && k.einde !== 'lengte' && k.einde !== 'onbekend' && !eindTakken(n).length && wegLengte(n) - 1 - bezet(n) < MIN_VOOR_AFZETTING;
    return kort ? 0 : bezet(n);
  };
  // bij afsluiting van één richting: de nadering die wordt omgeleid (heen = tekenrichting van het werkvak)
  const omgeleid = fase.omleidingRichting ?? (fase.zijde === 'links' ? 'terug' : 'heen');
  const a = keuze.auto;
  const opRijbaan = a !== 'A0';
  const straat = omgeving.straatnaam.waarde;
  const periodeTekst = periode?.start && periode.eind ? `${bordDatum(periode.start)}\nt/m ${bordDatum(periode.eind)}` : '';
  const heeftRoute = fase.omleiding.length >= 2 || Boolean(fase.omleidingAdvies?.routes.length);

  // ---------- Borden per nadering ----------
  for (const n of naderingen) {
    const bord = (code: string, dist: number, label?: string, tekst?: string, noot = '') => zetVoor(n, dist, 'bord', n.offsetBord, { code, label, ...(tekst ? { tekst } : {}) }, noot);
    const f = krimp(n), einde = kantVan(n)?.einde;
    const noot = f < 1 && einde ? NOOT[einde] : '';
    // borden van de voorwaarschuwing: op een deel van de afstand d, naar verhouding dichterbij als de weg korter is
    const ver = (code: string, deel: number, label?: string, tekst?: string) => bord(code, basis(n) + d * deel * f, label, tekst, noot);
    const afstandTekst = (deel: number) => `${f < 1 ? Math.max(10, Math.round((d * deel * f) / 10) * 10) : Math.round(d * deel)} m`;
    const kmu = snelheid > 60 ? 50 : 30;
    // voorwaarschuwing met afstandsonderbord; bij een afsluiting staat het tekstbord vooraan en J16 halverwege
    const j16 = a === 'A6' ? 0.5 : 1;
    if (opRijbaan || snelheid >= 50) ver('J16', j16, undefined, afstandTekst(j16));
    if (extra.includes('A1-30')) {
      ver('A1', 0.66, `Bord RVV A1: ${kmu} km/u`);
      // de snelheidsbeperking eindigt voorbij het werkvak, voor de richting die er net langs is gereden
      // en voorbij de afzetting en het wachtpunt van de tegenrichting
      const ander = naderingen.find((x) => x !== n)!;
      zet('bord', na(n, Math.max(30, basis(ander) + 10)), n.offsetBord, { code: 'A2', label: `Bord RVV A2: einde ${kmu} km/u` });
    }
    if (['A1', 'A2', 'A3', 'A4'].includes(a)) ver('J17', 0.33);
    // voorrang, licht en regelaar staan vóór het punt waar de rijstrook bezet raakt: daar wacht het verkeer
    if (a === 'A2') bord(n.werkzijde ? 'F5' : 'F6', bezet(n) + 2);
    if (a === 'A3') {
      zetVoor(n, bezet(n) + 2, 'verkeerslicht', n.offsetBord);
      bord('WIU-WACHT', bezet(n) + 4);
    }
    if (a === 'A4') zetVoor(n, bezet(n) + 2, 'verkeersregelaar', n.offsetBord + 1);
    if (a === 'A5') {
      // het inrijverbod geldt voor de richting die wordt omgeleid
      if ((n.richting === 1) === (omgeleid === 'heen')) {
        bord('C2', bezet(n) + 2);
        if (!heeftRoute) bord('WIU-OML', basis(n) + d + 20, 'Omleiding: verplaats naar het kruispunt vóór het werk');
      }
    }
    if (a === 'A6') {
      bord('C1', 2);
      bord('WIU-BESTEMMING', 2.5);
      ver('WIU-AFGESLOTEN', 1, undefined, [straat || 'Weg', 'afgesloten', periodeTekst].filter(Boolean).join('\n'));
      if (!heeftRoute) bord('WIU-OML', basis(n) + d + 20, 'Omleiding: verplaats naar het kruispunt vóór het werk');
      // afzetting dwars over de rijbaan
      const s = voor(n, 1);
      for (let o = randWerkzijde; o <= randOverzijde; o += 3.5) zet('schrikhek', s, o);
    }
  }
  // ---------- Zijwegen ----------
  // Verkeer dat tussen de voorwaarschuwing en het werkvak de weg op draait, heeft de borden op de weg zelf niet gezien.
  if (opRijbaan || snelheid >= 50) {
    for (const n of naderingen) {
      const bereik = Math.min(basis(n) + d * krimp(n), wegLengte(n));
      for (const tak of kantVan(n)?.takken ?? []) {
        if (tak.eind || tak.op >= bereik - 5) continue;
        const x = Math.min(15, Math.max(5, lengteWGS(tak.lijn) / 2));
        zetOpTak(tak, x, 'bord', { code: 'J16', tekst: `${Math.max(10, Math.round((tak.op + x - basis(n)) / 10) * 10)} m` });
        if (a === 'A6') zetOpTak(tak, x + 10, 'bord', { code: 'WIU-AFGESLOTEN', tekst: [straat || 'Weg', 'afgesloten', periodeTekst].filter(Boolean).join('\n') });
      }
    }
  }
  // tijdelijk parkeerverbod: aan begin en eind en herhaald langs de strook, met de periode op het onderbord
  if (extra.includes('E1')) {
    const n = Math.max(2, Math.ceil(L / 25) + 1);
    for (let i = 0; i < n; i++) zet('bord', (L * i) / (n - 1), randWerkzijde - 0.6, { code: 'E1', label: 'Bord RVV E1 tijdelijk parkeerverbod met onderbord periode', tekst: periodeTekst || 'periode invullen' });
  }
  // bebording van de omleidingsroute
  if (heeftRoute) out.push(...omleidingsBorden({ fase, straat, volledig: a !== 'A5' }));

  // ---------- Afzetting werkvak ----------
  // bij een volledige afsluiting (A6) passeert er geen verkeer: de dwarsafzetting sluit de weg, een langsafzetting heeft geen functie
  if (ruimte.werkInRijbaan && a !== 'A6') {
    const zijden = fase.zijde === 'midden' ? [1, -1] : [1];
    const nW = naderingen[0], nO = naderingen[1];
    const tl = sp.taperLengte;
    for (const z of zijden) {
      // hart van de bakens: vrije ruimte plus de halve breedte van de afzetting uit de rand van de werkruimte
      const binnen = z * (wb / 2 + AFZETTING_HART);
      // invoeging aan de nadering van de werkzijde; ze eindigt een bufferlengte vóór de werkruimte
      const randStart = z === 1 ? randWerkzijde : -(wb / 2);
      for (let x = tl; x > 0; x -= sp.bakenAfstandInvoeging) zet('baken', voor(nW, bufferVoor + x), randStart + (binnen - randStart) * (1 - x / tl));
      // langs de buffer vóór, het werkvak en de buffer na
      for (let x = -bufferVoor; x <= L + bufferNa + 1e-6; x += sp.bakenAfstandLangs) zet('baken', nW.s0 + nW.richting * x, binnen);
      // uitloop
      for (let x = UITLOOP; x > 0; x -= sp.bakenAfstandInvoeging * 2) zet('baken', voor(nO, bufferNa + x), randStart + (binnen - randStart) * (1 - x / UITLOOP));
      if (intake.werktijden !== 'dag' || snelheid >= 50) zet('flitslicht', voor(nW, bufferVoor + tl), randStart);
    }
    if (snelheid >= 70) zet('pijlwagen', voor(nW, bufferVoor + tl + 30), randWerkzijde + 1.5);
  }
  // werkvak zelf omzetten met afzethekken (tastbaar voor voetgangers) als het buiten de rijbaan ligt
  // of grenst aan voetgangers/fietsers
  if (put) {
    ringHekken(L, wb, (s, o) => zet('afzethek', s, o, { label: PUT_HEK_LABEL }));
  } else if (!ruimte.werkInRijbaan || ruimte.voet.inname > 0 || ruimte.fiets.inname > 0) {
    for (let s = 0; s <= L + 1e-6; s += 3.5) {
      zet('afzethek', s, wb / 2 + 0.1);
      zet('afzethek', s, -(wb / 2 + 0.1));
    }
    for (let o = -wb / 2; o <= wb / 2 + 1e-6; o += 3.5) {
      zet('afzethek', -0.2, o);
      zet('afzethek', L + 0.2, o);
    }
  }

  // ---------- Voetgangers ----------
  if (keuze.voet === 'V2') {
    const buiten = wb / 2 + profiel.voetgangerMinBreedte + 0.3;
    for (let s = -3; s <= L + 3; s += 2) zet('barrier', s, buiten);
  }
  if (keuze.voet === 'V3') {
    zet('bord', -6, -(wb / 2 + 0.5), { code: 'WIU-VOET-OVERSTEEK' });
    zet('bord', L + 6, -(wb / 2 + 0.5), { code: 'WIU-VOET-OVERSTEEK' });
  }
  // ---------- Fietsers ----------
  // Versmald vrijliggend fietspad: de borden langs de rijbaan zijn er voor het autoverkeer; fietsers krijgen hun eigen
  // waarschuwing naast het pad, aan de kant die van de rijbaan af ligt.
  if (keuze.fiets === 'F1' && ruimte.fiets.voorziening === 'vrijliggend fietspad') {
    for (const s of [-FIETS_WAARSCHUWING, L + FIETS_WAARSCHUWING]) zet('bord', s, -(wb / 2 + 0.5), { code: 'J16', label: 'Bord RVV J16: Werk in uitvoering (voor fietsers, naast het fietspad)', tekst: `${FIETS_WAARSCHUWING} m` });
  }
  if (keuze.fiets === 'F2') {
    zet('bord', -15, randWerkzijde - 0.8, { code: 'WIU-FIETS-RIJBAAN' });
    zet('bord', L + 15, randWerkzijde - 0.8, { code: 'WIU-FIETS-RIJBAAN' });
  }
  if (keuze.fiets === 'F4') {
    zet('bord', -25, randWerkzijde - 0.8, { code: 'WIU-OML-F' });
    zet('bord', L + 25, randWerkzijde - 0.8, { code: 'WIU-OML-F' });
  }
  if (keuze.fiets === 'F3') {
    // het tijdelijke fietspad ligt eerst op wat er van de parkeerstrook over is, daarna pas op de rijbaan
    const buiten = randWerkzijde - ruimte.parkeer.rest + profiel.fietserMinBreedteEenrichting + 0.3;
    for (let s = -5; s <= L + 5; s += 2) zet('barrier', s, buiten);
  }
  // ---------- Bereikbaarheid ----------
  // Een plaat overbrugt de sleuf: de lange zijde ligt dwars op de sleuf, met aan elke kant oplegging op vaste grond.
  // Een inrit is breder dan één plaat, dus de platen liggen naast elkaar. Voetgangers krijgen één loopplank met leuning.
  const inritten = intake.bereikbaarheid.geblokkeerdeInritten;
  const voetpad = ruimte.voet.inname > 0 && !ruimte.werkInRijbaan;
  const plaatLengte = rijplaatLengte(wb);
  const maat = plaatLengte ? `${plaatLengte.toFixed(1).replace('.', ',')} x ${RIJPLAAT_BREEDTE.toFixed(1).replace('.', ',')} m` : '';
  const rijplaatLabel = plaatLengte
    ? `Rijplaat ${maat}, dwars over de sleuf, min. ${RIJPLAAT_OPLEGGING.toFixed(1).replace('.', ',')} m oplegging per zijde`
    : `Rijplaat: sleuf van ${wb.toFixed(1).replace('.', ',')} m is te breed om te overbruggen, inrit in overleg stremmen of sleuf ter plaatse dichten`;
  const platen = Math.ceil(INRIT_BREEDTE / RIJPLAAT_BREEDTE);
  for (let i = 0; i < inritten; i++) {
    const s = (L * (i + 1)) / (inritten + 1);
    if (voetpad) zet('loopplank', s, 0, { label: 'Loopplank met leuning, dwars over de sleuf' });
    else for (let k = 0; k < platen; k++) zet('rijplaat', s + (k - (platen - 1) / 2) * RIJPLAAT_BREEDTE, 0, { label: rijplaatLabel });
  }
  return out;
}

export interface MateriaalRegel {
  omschrijving: string;
  code?: string;
  aantal: number;
  eenheid: string;
  opmerking?: string;
}

/** Materiaalstaat per fase op basis van de geplaatste symbolen. */
export function materiaalstaat(symbolen: Symbool[], fase: Fase, intake: Intake): MateriaalRegel[] {
  const groepen = new Map<string, MateriaalRegel>();
  for (const s of symbolen) {
    if (s.type === 'tekst') continue;
    const key = s.type + '|' + (s.code ?? '');
    const r = groepen.get(key) ?? { omschrijving: symboolOmschrijving(s.type, s.code), code: s.code, aantal: 0, eenheid: 'st' };
    r.aantal += s.aantal ?? 1;
    groepen.set(key, r);
  }
  const regels = [...groepen.values()].sort((a, b) => a.omschrijving.localeCompare(b.omschrijving));
  const borden = symbolen.filter((s) => s.type === 'bord').length;
  if (borden) regels.push({ omschrijving: 'Bordvoet met ballast (zandzak of voetplaat)', aantal: borden, eenheid: 'st' });
  const lichten = symbolen.filter((s) => s.type === 'verkeerslicht').length;
  if (lichten) regels.push({ omschrijving: 'Verkeerslichtinstallatie (set, incl. accu/voeding en programmering)', aantal: Math.ceil(lichten / 2), eenheid: 'set' });
  const regelaars = symbolen.filter((s) => s.type === 'verkeersregelaar').length;
  if (regelaars) regels.push({ omschrijving: 'Inzet verkeersregelaars (per dienst)', aantal: regelaars * Math.max(1, intake.duurWerkdagen), eenheid: 'dienst', opmerking: 'Instructie volgens Regeling verkeersregelaars 2009' });
  if (fase.werkvak.length >= 2 && intake.werktijden !== 'dag') {
    const bakens = symbolen.filter((s) => s.type === 'baken').length;
    if (bakens) regels.push({ omschrijving: 'Bakenlamp (geel, knipperend of continu)', aantal: bakens, eenheid: 'st' });
  }
  return regels;
}
