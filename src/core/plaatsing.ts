import { bordDatum, omleidingsBorden } from './bebording';
import { aanloopSleutel, geleiding, type AanloopEinde } from './aanloop';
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
}

/** Zijdelingse afstand (m, vanaf de werkvaklijn richting rijbaan) van de rijbaanrand aan de werkzijde en aan de overzijde. */
export function rijbaanRanden(fase: Pick<Fase, 'werkvakBreedte' | 'positie'>, ruimte: RuimteResultaat, rijbaan: number) {
  const wb = fase.werkvakBreedte;
  const randWerkzijde = ruimte.werkInRijbaan && ruimte.rijbaan.inname > 0
    ? -(wb / 2) + Math.max(0, wb - ruimte.rijbaan.inname + ruimte.veiligheidsruimte)
    : wb / 2 + ruimte.parkeer.rest + (ruimte.fiets.voorziening === 'vrijliggend fietspad' ? ruimte.fiets.rest : 0) + (fase.positie === 'berm' ? ruimte.berm.rest : 0);
  return { randWerkzijde, randOverzijde: randWerkzijde + rijbaan };
}

export function plaatsSymbolen({ fase, keuze, extra, ruimte, omgeving, intake, profiel, periode }: PlaatsingInvoer): Symbool[] {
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
  const krimp = (n: Nadering) => {
    const k = kantVan(n);
    if (!k || k.einde === 'lengte' || k.einde === 'onbekend') return 1;
    return Math.min(1, Math.max(0, (k.lijn.length >= 2 ? lengteWGS(k.lijn) : 0) - 1) / d);
  };
  // lengte waarover de rijstrook vóór het werkvak al bezet is: de invoeging aan de werkzijde, de uitloop aan de overzijde
  const UITLOOP = 10;
  const bezet = (n: Nadering) => (n.werkzijde ? sp.taperLengte : UITLOOP);
  // bij afsluiting van één richting: de nadering die wordt omgeleid (heen = tekenrichting van het werkvak)
  const omgeleid = fase.omleidingRichting ?? (fase.zijde === 'links' ? 'terug' : 'heen');
  const a = keuze.auto;
  const opRijbaan = a !== 'A0';
  const straat = omgeving.straatnaam.waarde;
  const periodeTekst = periode?.start && periode.eind ? `${bordDatum(periode.start)}\nt/m ${bordDatum(periode.eind)}` : '';
  const heeftRoute = fase.omleiding.length >= 2 || Boolean(fase.omleidingAdvies?.routes.length);

  // ---------- Borden per nadering ----------
  for (const n of naderingen) {
    const bord = (code: string, dist: number, label?: string, tekst?: string, noot = '') => zet('bord', voor(n, dist), n.offsetBord, { code, label, ...(tekst ? { tekst } : {}) }, noot);
    const f = krimp(n), einde = kantVan(n)?.einde;
    const noot = f < 1 && einde ? NOOT[einde] : '';
    // borden van de voorwaarschuwing: op een deel van de afstand d, naar verhouding dichterbij als de weg korter is
    const ver = (code: string, deel: number, label?: string, tekst?: string) => bord(code, d * deel * f, label, tekst, noot);
    const afstandTekst = (deel: number) => `${f < 1 ? Math.max(10, Math.round((d * deel * f) / 10) * 10) : Math.round(d * deel)} m`;
    const kmu = snelheid > 60 ? 50 : 30;
    // voorwaarschuwing met afstandsonderbord; bij een afsluiting staat het tekstbord vooraan en J16 halverwege
    const j16 = a === 'A6' ? 0.5 : 1;
    if (opRijbaan || snelheid >= 50) ver('J16', j16, undefined, afstandTekst(j16));
    if (extra.includes('A1-30')) {
      ver('A1', 0.66, `Bord RVV A1: ${kmu} km/u`);
      // de snelheidsbeperking eindigt voorbij het werkvak, voor de richting die er net langs is gereden
      zet('bord', na(n, 30), n.offsetBord, { code: 'A2', label: `Bord RVV A2: einde ${kmu} km/u` });
    }
    if (['A1', 'A2', 'A3', 'A4'].includes(a)) ver('J17', 0.33);
    // voorrang, licht en regelaar staan vóór het punt waar de rijstrook bezet raakt: daar wacht het verkeer
    if (a === 'A2') bord(n.werkzijde ? 'F5' : 'F6', bezet(n) + 2);
    if (a === 'A3') {
      zet('verkeerslicht', voor(n, bezet(n) + 2), n.offsetBord);
      bord('WIU-WACHT', bezet(n) + 4);
    }
    if (a === 'A4') zet('verkeersregelaar', voor(n, bezet(n) + 2), n.offsetBord + 1);
    if (a === 'A5') {
      // het inrijverbod geldt voor de richting die wordt omgeleid
      if ((n.richting === 1) === (omgeleid === 'heen')) {
        bord('C2', bezet(n) + 2);
        if (!heeftRoute) bord('WIU-OML', d + 20, 'Omleiding: verplaats naar het kruispunt vóór het werk');
      }
    }
    if (a === 'A6') {
      bord('C1', 2);
      bord('WIU-BESTEMMING', 2.5);
      ver('WIU-AFGESLOTEN', 1, undefined, [straat || 'Weg', 'afgesloten', periodeTekst].filter(Boolean).join('\n'));
      if (!heeftRoute) bord('WIU-OML', d + 20, 'Omleiding: verplaats naar het kruispunt vóór het werk');
      // afzetting dwars over de rijbaan
      const s = voor(n, 1);
      for (let o = randWerkzijde; o <= randOverzijde; o += 3.5) zet('schrikhek', s, o);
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
  if (ruimte.werkInRijbaan) {
    const zijden = fase.zijde === 'midden' ? [1, -1] : [1];
    for (const z of zijden) {
      const binnen = z * (wb / 2 + 0.1);
      // invoegtaper aan de nadering van de werkzijde
      const nW = naderingen[0];
      const tl = sp.taperLengte;
      const randStart = z === 1 ? randWerkzijde : -(wb / 2);
      for (let x = tl; x >= 0; x -= sp.bakenAfstandInvoeging) {
        const f = 1 - x / tl;
        zet('baken', voor(nW, x), randStart + (binnen - randStart) * f);
      }
      for (let s = 0; s <= L + 1e-6; s += sp.bakenAfstandLangs) zet('baken', s, binnen);
      // uitloop
      const nO = naderingen[1];
      for (let x = UITLOOP; x >= 0; x -= sp.bakenAfstandInvoeging * 2) zet('baken', voor(nO, x), randStart + (binnen - randStart) * (1 - x / UITLOOP));
      if (intake.werktijden !== 'dag' || snelheid >= 50) zet('flitslicht', voor(nW, tl), randStart);
    }
    if (snelheid >= 70) zet('pijlwagen', voor(naderingen[0], sp.taperLengte + 30), randWerkzijde + 1.5);
  }
  // werkvak zelf omzetten met afzethekken (tastbaar voor voetgangers) als het buiten de rijbaan ligt
  // of grenst aan voetgangers/fietsers
  if (!ruimte.werkInRijbaan || ruimte.voet.inname > 0 || ruimte.fiets.inname > 0) {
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
  const inritten = intake.bereikbaarheid.geblokkeerdeInritten;
  for (let i = 0; i < inritten; i++) {
    const s = (L * (i + 1)) / (inritten + 1);
    zet(ruimte.voet.inname > 0 && !ruimte.werkInRijbaan ? 'loopplank' : 'rijplaat', s, 0);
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
