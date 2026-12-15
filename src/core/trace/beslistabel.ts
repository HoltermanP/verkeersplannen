// Beslistabel: de regels waarmee een wegvak zijn maatregeltype krijgt. De tabel is data (in de database, met
// versienummer); dit bestand levert alleen de eerste vulling en het uitvoeren van de regels.
//
// De eerste vulling is een één-op-één overzetting van de beslisregels die al in de app zitten
// (genereerMaatregelen in maatregelen.ts) met de drempelwaarden uit de regelset (crow96b.ts). Er zijn geen
// regels bijgemaakt. Elke regel neemt bron en status van zijn drempelwaarden over.

import { CROW96B, VEILIGHEIDSRUIMTE, OPENBARE_BRONNEN, type CrowStatus, type CrowWaarde } from '../crow96b';
import type { Beslisregel, Invoerveld, Voorwaarde } from './types';

export type Invoer = Record<Invoerveld, number | string | boolean | null>;

export const VELD_LABEL: Record<Invoerveld, string> = {
  wegtype: 'Wegtype', snelheid: 'Maximumsnelheid (km/u)', binnenKom: 'Binnen bebouwde kom', afstandTotRijbaan: 'Afstand sleuf tot rijbaan (m)',
  restRijbaan: 'Resterende rijbaan (m)', werkvakLengte: 'Werkvaklengte (m)', pae: 'Intensiteit (pae/u)', intensiteit: 'Intensiteit (mvt/u)',
  busOfVracht: 'Bus of veel vracht', afsluitingToegestaan: 'Afsluiting toegestaan', fietsGeraakt: 'Fietsers geraakt', fietsvoorziening: 'Fietsvoorziening',
  fietsRest: 'Rest fietspad (m)', ruimteTijdelijkFiets: 'Ruimte tijdelijk fietspad (m)', voetGeraakt: 'Voetgangers geraakt', voetRest: 'Rest voetpad (m)',
  ruimteTijdelijkVoet: 'Ruimte tijdelijk voetpad (m)', autoMaatregel: 'Maatregel autoverkeer', eenrichting: 'Eenrichtingsverkeer',
};

function past(v: Voorwaarde, x: number | string | boolean): boolean {
  switch (v.op) {
    case '=': return x === v.waarde;
    case '!=': return x !== v.waarde;
    case '<': return x < v.waarde;
    case '<=': return x <= v.waarde;
    case '>': return x > v.waarde;
    case '>=': return x >= v.waarde;
  }
}

export interface Uitkomst {
  regel: Beslisregel | null;
  /** Gevuld als er niet beslist kan worden: geen passende regel, of een regel die invoer nodig heeft die ontbreekt. */
  reden: string | null;
}

/**
 * Doorloop de regels van één modaliteit in volgorde; de eerste die past wint.
 * Heeft een regel invoer nodig die ontbreekt, dan stopt de beoordeling daar: doorlopen naar een latere regel
 * zou een stille gok zijn.
 */
export function beslis(regels: Beslisregel[], modaliteit: Beslisregel['modaliteit'], invoer: Invoer): Uitkomst {
  for (const r of regels.filter((x) => x.modaliteit === modaliteit).sort((a, b) => a.volgorde - b.volgorde)) {
    let alles = true;
    for (const v of r.voorwaarden) {
      const x = invoer[v.veld];
      if (x === null || x === undefined) return { regel: null, reden: `${VELD_LABEL[v.veld]} ontbreekt; regel ${r.id} kan niet worden beoordeeld.` };
      if (!past(v, x)) { alles = false; break; }
    }
    if (alles) return { regel: r, reden: null };
  }
  return { regel: null, reden: `Geen regel in de beslistabel voor deze combinatie (${modaliteit}).` };
}

const ERGST: CrowStatus[] = ['geverifieerd', 'openbare bron', 'aanname', 'nog te verifiëren'];
function vanWaarden(...ws: CrowWaarde<unknown>[]): { bron: string; status: CrowStatus } {
  const status = ws.map((w) => w.status).sort((a, b) => ERGST.indexOf(b) - ERGST.indexOf(a))[0] ?? 'aanname';
  return { bron: [...new Set(ws.map((w) => w.bron))].join('; '), status };
}

/**
 * Regel voor eenrichtingswegen: er hoeft maar één rijstrook open te blijven, dus een versmalling volstaat zodra die
 * strook past. Zonder deze regel wordt een eenrichtingsstraat aan de breedte voor twee richtingen getoetst.
 */
export function eenrichtingRegel(volgorde: number): Beslisregel {
  const w = CROW96B.breedtes.rijbaanMinEenStrook;
  return {
    id: 'A1-eenrichting', modaliteit: 'auto', volgorde, maatregel: 'A1', ...vanWaarden(w),
    voorwaarden: [{ veld: 'eenrichting', op: '=', waarde: true }, { veld: 'restRijbaan', op: '>=', waarde: w.waarde }],
    toelichting: 'Versmalling op een weg met eenrichtingsverkeer; de ene rijstrook blijft open.',
  };
}
export const heeftEenrichtingRegel = (regels: Beslisregel[]) => regels.some((r) => r.voorwaarden.some((x) => x.veld === 'eenrichting'));
/** Voeg de eenrichtingsregel toe aan een bestaande tabel, direct vóór de eerste regel voor autoverkeer die de rijbaan inneemt. */
export function metEenrichtingRegel(regels: Beslisregel[]): Beslisregel[] {
  if (heeftEenrichtingRegel(regels)) return regels;
  const auto = regels.filter((r) => r.modaliteit === 'auto').sort((a, b) => a.volgorde - b.volgorde);
  const eerste = auto.find((r) => r.maatregel !== 'A0');
  const vorige = auto.filter((r) => !eerste || r.volgorde < eerste.volgorde).pop();
  const volgorde = eerste ? (eerste.volgorde + (vorige?.volgorde ?? eerste.volgorde - 10)) / 2 : (vorige?.volgorde ?? 0) + 10;
  return [...regels, eenrichtingRegel(volgorde)];
}

/** Eerste vulling van de beslistabel uit de regels en drempels die al in de app zitten. */
export function standaardBeslistabel(): Beslisregel[] {
  const B = CROW96B.breedtes, W = CROW96B.wisselstrook;
  const vrBinnen = Math.round((VEILIGHEIDSRUIMTE.vrijeRuimte + VEILIGHEIDSRUIMTE.afzetting + VEILIGHEIDSRUIMTE.obstakelvreesBinnenKom) * 100) / 100;
  const vrBuiten = Math.round((VEILIGHEIDSRUIMTE.vrijeRuimte + VEILIGHEIDSRUIMTE.afzetting + VEILIGHEIDSRUIMTE.obstakelvreesBuitenKom) * 100) / 100;
  const vr = { bron: `${OPENBARE_BRONNEN.wijdemeren.titel}, p. 5`, status: 'openbare bron' as CrowStatus };
  const app = (tekst: string) => ({ bron: `Beslisregel van de app (maatregelen.ts): ${tekst}`, status: 'aanname' as CrowStatus });
  const v = (veld: Invoerveld, op: Voorwaarde['op'], waarde: Voorwaarde['waarde']): Voorwaarde => ({ veld, op, waarde });
  let n = 0;
  const regel = (modaliteit: Beslisregel['modaliteit'], maatregel: string, voorwaarden: Voorwaarde[], herkomst: { bron: string; status: CrowStatus }, toelichting: string): Beslisregel =>
    ({ id: `${maatregel}-${++n}`, modaliteit, volgorde: n * 10, voorwaarden, maatregel, ...herkomst, toelichting });

  return [
    // ---------- Autoverkeer: minste hinder eerst ----------
    regel('auto', 'A0', [v('binnenKom', '=', true), v('afstandTotRijbaan', '>=', vrBinnen)], vr, `Sleuf en veiligheidsruimte (${vrBinnen} m binnen de kom) liggen buiten de rijbaan.`),
    regel('auto', 'A0', [v('binnenKom', '=', false), v('afstandTotRijbaan', '>=', vrBuiten)], vr, `Sleuf en veiligheidsruimte (${vrBuiten} m buiten de kom) liggen buiten de rijbaan.`),
    eenrichtingRegel(25),
    regel('auto', 'A1', [v('busOfVracht', '=', false), v('restRijbaan', '>=', B.rijbaanMinTweerichting.waarde)], vanWaarden(B.rijbaanMinTweerichting), 'Versmalling; tweerichtingsverkeer blijft mogelijk.'),
    regel('auto', 'A1', [v('busOfVracht', '=', true), v('restRijbaan', '>=', B.rijbaanMinTweerichtingBus.waarde)], vanWaarden(B.rijbaanMinTweerichtingBus), 'Versmalling bij bus of veel vracht; tweerichtingsverkeer blijft mogelijk.'),
    regel('auto', 'A2', [v('restRijbaan', '>=', B.rijbaanMinEenStrook.waarde), v('werkvakLengte', '<=', W.voorrangMaxLengte.waarde), v('pae', '<=', W.voorrangMaxIntensiteit.waarde), v('snelheid', '<=', W.voorrangMaxSnelheid.waarde)],
      vanWaarden(B.rijbaanMinEenStrook, W.voorrangMaxLengte, W.voorrangMaxIntensiteit, W.voorrangMaxSnelheid), 'Wisselstrook met voorrangsregeling: kort werkvak, weinig verkeer, lage snelheid.'),
    regel('auto', 'A3', [v('restRijbaan', '>=', B.rijbaanMinEenStrook.waarde), v('werkvakLengte', '<=', 30), v('pae', '<=', W.verkeerslichtenMaxIntensiteitTot30m.waarde)],
      vanWaarden(B.rijbaanMinEenStrook, W.verkeerslichtenMaxIntensiteitTot30m), 'Wisselstrook met tijdelijke verkeerslichten, werkvak tot 30 m.'),
    regel('auto', 'A3', [v('restRijbaan', '>=', B.rijbaanMinEenStrook.waarde), v('werkvakLengte', '<=', W.verkeerslichtenMaxLengte.waarde), v('pae', '<=', W.verkeerslichtenMaxIntensiteitTot80m.waarde)],
      vanWaarden(B.rijbaanMinEenStrook, W.verkeerslichtenMaxLengte, W.verkeerslichtenMaxIntensiteitTot80m), `Wisselstrook met tijdelijke verkeerslichten, werkvak tot ${W.verkeerslichtenMaxLengte.waarde} m.`),
    regel('auto', 'A5', [v('restRijbaan', '>=', B.rijbaanMinEenStrook.waarde)], vanWaarden(B.rijbaanMinEenStrook),
      'Eén richting langs het werk, de andere richting omgeleid. Verkeersregelaars (A4) kiest de app alleen bij werk van één dag en staan daarom niet in de tabel.'),
    regel('auto', 'A6', [v('afsluitingToegestaan', '=', true)], app('volledige afsluiting alleen als de opdracht dat toestaat'), 'Volledige afsluiting met omleiding.'),

    // ---------- Fietsers ----------
    regel('fiets', 'F0', [v('fietsGeraakt', '=', false)], app('fietsvoorziening wordt niet geraakt'), 'Fietsers houden hun voorziening of rijden mee met de maatregel voor autoverkeer.'),
    regel('fiets', 'F1', [v('fietsvoorziening', '!=', 'geen'), v('fietsRest', '>=', B.fietserMinBreedteEenrichting.waarde)], vanWaarden(B.fietserMinBreedteEenrichting), 'Fietspad versmald; fietsers passeren langs de sleuf.'),
    regel('fiets', 'F2', [v('snelheid', '<=', W.fietsMengenMaxSnelheid.waarde), v('intensiteit', '<=', W.fietsMengenMaxIntensiteit.waarde), v('autoMaatregel', '!=', 'A6')],
      vanWaarden(W.fietsMengenMaxSnelheid, W.fietsMengenMaxIntensiteit), 'Fietsers langs het werk over de rijbaan.'),
    regel('fiets', 'F3', [v('ruimteTijdelijkFiets', '>=', B.fietserMinBreedteEenrichting.waarde)], vanWaarden(B.fietserMinBreedteEenrichting, B.rijbaanMinTweerichting), 'Tijdelijk afgeschermd fietspad op de rijbaan.'),
    regel('fiets', 'F4', [], app('fietsomleiding is altijd mogelijk'), 'Fietsomleiding; omweg en sociale veiligheid beoordelen.'),

    // ---------- Voetgangers ----------
    regel('voet', 'V0', [v('voetGeraakt', '=', false)], app('voetpad wordt niet geraakt'), 'Voetgangers houden hun voorziening.'),
    regel('voet', 'V1', [v('voetRest', '>=', B.voetgangerMinBreedte.waarde)], vanWaarden(B.voetgangerMinBreedte), 'Voetpad versmald; voetgangers passeren langs de sleuf.'),
    regel('voet', 'V2', [v('ruimteTijdelijkVoet', '>=', Math.round((B.voetgangerMinBreedte.waarde + 0.3) * 100) / 100)], vanWaarden(B.voetgangerMinBreedte), 'Tijdelijk afgeschermd voetpad naast het werkvak (minimale breedte plus 0,30 m afscherming).'),
    regel('voet', 'V3', [], app('voetgangers naar de overzijde als er geen ruimte is'), 'Voetgangers steken voor en na het werkvak over.'),
  ];
}
