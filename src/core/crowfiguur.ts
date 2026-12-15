// Voorbeeldfiguren per maatregel: een rechte weg met een werkvak van 40 m, uitgewerkt met dezelfde rekenkern en
// plaatsingsregels als een echt plan. Het zijn eigen principefiguren van de app, geen figuren uit CROW 96b:
// die publicatie is niet in de app opgenomen (licentie). De eisen ernaast komen uit de regelset, met bron en status.

import { aanloopUitLijn } from './aanloop';
import { AFZETTING_HART, CROW96B, snelheidsKlasse, VEILIGHEIDSRUIMTE, type CrowStatus, type CrowWaarde } from './crow96b';
import { naarWGS } from './geo';
import { CATALOGUS, type Maatregel } from './maatregelen';
import { maatvoering, type Maat } from './maatvoering';
import { legeOmgeving } from './omgeving';
import { rijbaanRanden } from './plaatsing';
import { werkFaseUit, type FaseUitwerking } from './plan';
import { losProfielOp } from './profiel/resolve';
import { BORDEN } from './symbolen';
import type { Fase, LngLat, Werkpositie } from './types';
import { legeIntake } from './werktypes';

interface Situatie { positie: Werkpositie; wb: number; rijbaan: number; trottoir?: number; parkeer?: number; fiets?: 'geen' | 'fietsstrook' | 'vrijliggend fietspad'; fietsbreedte?: number; uitleg: string }

/** Kleinste werkvak in de voorbeelden: sleuf, uitkomende grond en loopruimte passen niet in minder dan 2 m. */
export const MIN_WERKVAK_VOORBEELD = 2;
/** Wegsituatie waarin de maatregel vanzelf past. */
const SITUATIES: Record<string, Situatie> = {
  A0: { positie: 'trottoir', wb: 2, rijbaan: 6, trottoir: 4, uitleg: 'Werk in een breed trottoir, buiten de rijbaan en de veiligheidsruimte.' },
  A1: { positie: 'rijbaan', wb: 2, rijbaan: 9.5, uitleg: 'Werkvak langs de rand van een brede rijbaan.' },
  A2: { positie: 'rijbaan', wb: 2, rijbaan: 7.5, uitleg: 'Werkvak op één rijstrook; kort werkvak, weinig verkeer, goed overzicht.' },
  A3: { positie: 'rijbaan', wb: 2, rijbaan: 7.5, uitleg: 'Werkvak op één rijstrook; langer werkvak of meer verkeer.' },
  A4: { positie: 'rijbaan', wb: 2, rijbaan: 7.5, uitleg: 'Werkvak op één rijstrook; kort durend werk of piekmomenten.' },
  A5: { positie: 'rijbaan', wb: 2, rijbaan: 7.5, uitleg: 'Werkvak op één rijstrook; één richting wordt omgeleid.' },
  A6: { positie: 'rijbaan', wb: 3, rijbaan: 5, uitleg: 'Werkvak over het grootste deel van een smalle rijbaan.' },
  F0: { positie: 'trottoir', wb: 2, rijbaan: 6, trottoir: 4, fiets: 'vrijliggend fietspad', fietsbreedte: 2.5, uitleg: 'Werk in het trottoir; het fietspad wordt niet geraakt.' },
  F1: { positie: 'fietspad', wb: 2, rijbaan: 6, fiets: 'vrijliggend fietspad', fietsbreedte: 3.5, uitleg: 'Werk op een breed vrijliggend fietspad.' },
  F2: { positie: 'rijbaan', wb: 2, rijbaan: 9.5, fiets: 'fietsstrook', fietsbreedte: 1.5, uitleg: 'Werk op de fietsstrook; fietsers rijden langs het werk mee met het autoverkeer.' },
  F3: { positie: 'fietspad', wb: 2, rijbaan: 6, parkeer: 2, fiets: 'vrijliggend fietspad', fietsbreedte: 2, uitleg: 'Werk over het hele fietspad; tijdelijk fietspad op de parkeerstrook.' },
  F4: { positie: 'fietspad', wb: 2, rijbaan: 7.5, fiets: 'vrijliggend fietspad', fietsbreedte: 2, uitleg: 'Werk over het hele fietspad, geen ruimte voor een tijdelijk fietspad.' },
  V0: { positie: 'rijbaan', wb: 2, rijbaan: 9.5, uitleg: 'Werk op de rijbaan; het trottoir wordt niet geraakt.' },
  V1: { positie: 'trottoir', wb: 2, rijbaan: 6, trottoir: 4, uitleg: 'Werk in een breed trottoir.' },
  V2: { positie: 'trottoir', wb: 2, rijbaan: 6, trottoir: 2, parkeer: 2, uitleg: 'Werk over het hele trottoir; tijdelijk voetpad op de parkeerstrook.' },
  V3: { positie: 'trottoir', wb: 2, rijbaan: 7.5, trottoir: 2, uitleg: 'Werk over het hele trottoir, geen ruimte voor een tijdelijk voetpad.' },
};

export interface FiguurEis { eis: string; waarde: string; bron: string; status: CrowStatus; notitie?: string }
export interface Voorbeeldfiguur {
  maatregel: Maatregel;
  snelheid: number;
  situatie: string;
  /** Combinatie zoals getekend: de gevraagde maatregel met wat de app er voor de andere verkeersdeelnemers bij kiest. */
  keuze: { auto: string; fiets: string; voet: string };
  uitwerking: FaseUitwerking;
  maten: Maat[];
  randen: { werkzijde: number; overzijde: number };
  borden: { code: string; naam: string; aantal: number }[];
  eisen: FiguurEis[];
}

export const FIGUUR_SNELHEDEN = [30, 50, 60, 80];
const ORIGINEEL: [number, number] = [150000, 460000];
const WERKVAK = 40;
const g = (x: number, eenheid = 'm') => `${String(x).replace('.', ',')} ${eenheid}`;

const BREEDTE_NAAM: Record<string, string> = {
  rijbaanMinTweerichting: 'Rijbaan bij tweerichtingsverkeer, minimaal', rijbaanMinTweerichtingBus: 'Idem bij bus- of veel vrachtverkeer', rijbaanMinEenStrook: 'Resterende rijstrook, minimaal',
  fietserMinBreedteEenrichting: 'Fietspad in één richting, minimaal', fietserMinBreedteTweerichting: 'Fietspad in twee richtingen, minimaal', voetgangerMinBreedte: 'Vrije doorgang voetgangers, minimaal',
  voetgangerDraaicirkel: 'Draaicirkel rolstoel', hellingbaanVanafHoogteverschilCm: 'Hellingbaan vanaf een hoogteverschil van',
};
const WISSEL_NAAM: Record<string, [string, string]> = {
  voorrangMaxLengte: ['Voorrangsregeling: werkvak maximaal', 'm'], voorrangMaxIntensiteit: ['Voorrangsregeling: intensiteit maximaal', 'pae/u'], voorrangMaxSnelheid: ['Voorrangsregeling: snelheid maximaal', 'km/u'],
  verkeerslichtenMaxLengte: ['Verkeerslichten: werkvak maximaal', 'm'], verkeerslichtenMaxIntensiteitTot30m: ['Verkeerslichten: intensiteit bij werkvak tot 30 m', 'pae/u'], verkeerslichtenMaxIntensiteitTot80m: ['Verkeerslichten: intensiteit bij werkvak 31-80 m', 'pae/u'],
  fietsMengenMaxSnelheid: ['Fietsers op de rijbaan: snelheid maximaal', 'km/u'], fietsMengenMaxIntensiteit: ['Fietsers op de rijbaan: intensiteit maximaal', 'mvt/u'],
};

function eisenVoor(id: string, snelheid: number): FiguurEis[] {
  const k = snelheidsKlasse(snelheid);
  const rij = (eis: string, w: CrowWaarde<unknown>, eenheid = 'm'): FiguurEis => ({ eis, waarde: w.waarde === null ? 'nog in te vullen' : typeof w.waarde === 'number' ? g(w.waarde, eenheid) : String(w.waarde), bron: w.bron, status: w.status, notitie: w.notitie });
  const b = (key: keyof typeof CROW96B.breedtes) => rij(BREEDTE_NAAM[key] ?? key, CROW96B.breedtes[key], key === 'hellingbaanVanafHoogteverschilCm' ? 'cm' : 'm');
  const w = (key: keyof typeof CROW96B.wisselstrook) => rij(WISSEL_NAAM[key]?.[0] ?? key, CROW96B.wisselstrook[key], WISSEL_NAAM[key]?.[1] ?? '');
  const uit: FiguurEis[] = [];
  const nr = CROW96B.maatregelnummers[id];
  if (nr) uit.push(rij('Figuurnummer in CROW 96b', nr, ''));
  const klasse = `bij ${snelheid} km/u`;
  if (id.startsWith('A')) {
    uit.push(rij(`Veiligheidsruimte zijdelings ${klasse}`, k.veiligheidsruimteZijdelings), rij(`Voorwaarschuwing (J16) vóór het werkvak ${klasse}`, k.voorwaarschuwingAfstand));
    if (id !== 'A0') uit.push(rij(`Bakenafstand langs het werkvak ${klasse}`, k.bakenAfstandLangs), rij('Bakenafstand in de invoeging', k.bakenAfstandInvoeging), rij(`Lengte van de invoeging ${klasse}`, k.taperLengte),
      { eis: 'Bakens uit de rand van het werkvak (hart afzetting)', waarde: g(AFZETTING_HART), bron: k.veiligheidsruimteZijdelings.bron, status: k.veiligheidsruimteZijdelings.status, notitie: `${g(VEILIGHEIDSRUIMTE.vrijeRuimte)} vrije ruimte tussen afzetting en werkruimte plus de halve breedte van de afzetting (${g(VEILIGHEIDSRUIMTE.afzetting)}).` },
      rij(`Buffer vóór het werkvak ${klasse}`, k.bufferVoor), rij(`Buffer na het werkvak ${klasse}`, k.bufferNa));
    if (id === 'A1') uit.push(b('rijbaanMinTweerichting'), b('rijbaanMinTweerichtingBus'));
    if (['A2', 'A3', 'A4', 'A5'].includes(id)) uit.push(b('rijbaanMinEenStrook'));
    if (id === 'A2') uit.push(w('voorrangMaxLengte'), w('voorrangMaxIntensiteit'), w('voorrangMaxSnelheid'));
    if (id === 'A3') uit.push(w('verkeerslichtenMaxLengte'), w('verkeerslichtenMaxIntensiteitTot30m'), w('verkeerslichtenMaxIntensiteitTot80m'));
  }
  if (['F1', 'F3'].includes(id)) uit.push(b('fietserMinBreedteEenrichting'), b('fietserMinBreedteTweerichting'));
  if (id === 'F2') uit.push(w('fietsMengenMaxSnelheid'), w('fietsMengenMaxIntensiteit'));
  if (['V1', 'V2'].includes(id)) uit.push(b('voetgangerMinBreedte'), b('voetgangerDraaicirkel'), b('hellingbaanVanafHoogteverschilCm'));
  return uit;
}

/** Werk de voorbeeldsituatie van een maatregel uit bij de gegeven snelheid. */
export function voorbeeldfiguur(id: string, snelheid = 50): Voorbeeldfiguur | null {
  const maatregel = CATALOGUS.find((m) => m.id === id), sit = SITUATIES[id];
  if (!maatregel || !sit) return null;
  const h = <T>(waarde: T) => ({ waarde, bron: 'handmatig' as const });
  const o = legeOmgeving();
  o.straatnaam = h('Voorbeeldstraat');
  o.wegbeheerder = h({ soort: 'G' as const, naam: 'Voorbeeld' });
  o.maxSnelheid = h(snelheid);
  o.binnenBebouwdeKom = h(snelheid <= 50);
  o.wegcategorie = h(snelheid <= 30 ? 'erftoegangsweg' : 'gebiedsontsluitingsweg') as typeof o.wegcategorie;
  o.intensiteitMvtPerUur = h(150);
  o.profiel.rijbaanBreedte = h(sit.rijbaan);
  o.profiel.trottoirBreedte = h(sit.trottoir ?? 2);
  o.profiel.parkeerstrookBreedte = h(sit.parkeer ?? 0);
  o.profiel.fietsvoorziening = h(sit.fiets ?? 'geen');
  o.profiel.fietspadBreedte = h(sit.fietsbreedte ?? 0);
  o.profiel.bermBreedte = h(0);

  const punt = (x: number): LngLat => naarWGS([ORIGINEEL[0] + x, ORIGINEEL[1]]);
  const werkvak = [punt(0), punt(WERKVAK)];
  const weg = [punt(-600), punt(WERKVAK + 600)];
  const intake = { ...legeIntake(), positie: sit.positie, werkvakBreedte: sit.wb, werkvakLengte: WERKVAK, zijde: 'rechts' as const, werktijden: 'dag' as const };
  const modaliteit = maatregel.modaliteit;
  const fase: Fase = {
    id: `voorbeeld-${id}`, naam: maatregel.naam, werkvak, aanloop: aanloopUitLijn(werkvak, weg, 600, 600 + WERKVAK, 'voorbeeld', 500),
    positie: sit.positie, zijde: 'rechts', werkvakBreedte: sit.wb, keuze: { [modaliteit]: id }, symbolenVergrendeld: false, symbolen: [], omleiding: [],
  } as Fase;
  const uitwerking = werkFaseUit(fase, intake, o, null, losProfielOp({ gemeentecode: '', provincie: '', wegbeheerder: 'G' } as Parameters<typeof losProfielOp>[0]));
  const { randWerkzijde, randOverzijde } = rijbaanRanden(fase, uitwerking.ruimte, sit.rijbaan);
  const telling = new Map<string, number>();
  for (const s of uitwerking.symbolen) if (s.type === 'bord' && s.code) telling.set(s.code, (telling.get(s.code) ?? 0) + 1);
  return {
    maatregel, snelheid, situatie: sit.uitleg, keuze: uitwerking.keuze, uitwerking,
    maten: maatvoering(werkvak, uitwerking.symbolen, fase.aanloop),
    randen: { werkzijde: randWerkzijde, overzijde: randOverzijde },
    borden: [...telling].map(([code, aantal]) => ({ code, naam: BORDEN[code]?.naam ?? code, aantal })),
    eisen: eisenVoor(id, snelheid),
  };
}

export const voorbeeldfiguren = (snelheid = 50): Voorbeeldfiguur[] => CATALOGUS.map((m) => voorbeeldfiguur(m.id, snelheid)).filter((v): v is Voorbeeldfiguur => !!v);
