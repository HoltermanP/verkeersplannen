import { crowStatusTelling, CROW96B_EDITIE } from './crow96b';
import { lengteWGS } from './geo';
import { omleidingSleutel, routeRegel } from './omleiding';
import { routeSleutel } from './routetoets';
import type { Maatregelpakket } from './maatregelen';
import type { Planningstoets } from './planning';
import type { OpgelostProfiel, ProfielSleutel } from './profiel/types';
import { waarden } from './profiel/resolve';
import type { RuimteResultaat } from './ruimte';
import type { Fase, Intake, Klant, Omgeving } from './types';
import { werktype } from './werktypes';

const VELDNAMEN: Record<string, string> = {
  maxSnelheid: 'maximumsnelheid', intensiteitMvtPerUur: 'verkeersintensiteit', binnenBebouwdeKom: 'binnen of buiten de bebouwde kom', wegcategorie: 'wegcategorie',
  rijbaanBreedte: 'breedte rijbaan', trottoirBreedte: 'breedte trottoir', fietsvoorziening: 'soort fietsvoorziening', fietspadBreedte: 'breedte fietspad',
  parkeerstrookBreedte: 'breedte parkeerstrook', bermBreedte: 'breedte berm', aantalRijstroken: 'aantal rijstroken',
};
/** Leesbare naam van een omgevingsveld, voor meldingen en documenten. */
export const veldNaam = (k: string): string => VELDNAMEN[k] ?? k.replace(/([A-Z])/g, ' $1').toLowerCase();

export type ControleStatus = 'ok' | 'waarschuwing' | 'fout' | 'info';

export interface Controle {
  id: string;
  categorie: 'ruimte' | 'hulpdiensten' | 'voetgangers' | 'fietsers' | 'planning' | 'procedure' | 'tekening' | 'gegevens';
  titel: string;
  status: ControleStatus;
  toelichting: string;
  regel?: string; // herkomst van de regel (laag en status)
}

export interface ControleInvoer {
  fase: Fase;
  keuze: { auto: string; fiets: string; voet: string };
  pakket: Maatregelpakket;
  ruimte: RuimteResultaat;
  omgeving: Omgeving;
  intake: Intake;
  klant?: Klant | null;
  profiel: OpgelostProfiel;
  planning: Planningstoets;
}

const herkomst = (p: OpgelostProfiel, k: ProfielSleutel) => `${p[k].laagNaam} (${p[k].status})`;

export function controleer(inv: ControleInvoer): Controle[] {
  const { fase, keuze, ruimte: r, omgeving: o, intake, klant, profiel: op, planning } = inv;
  const p = waarden(op);
  const c: Controle[] = [];
  const add = (x: Controle) => c.push(x);
  const a = keuze.auto;
  const bus = o.busroute.waarde || o.vrachtAandeel.waarde > 0.1;
  const minTwee = bus ? p.rijbaanMinTweerichtingBus : p.rijbaanMinTweerichting;

  // CROW 96b-regelset
  const ct = crowStatusTelling();
  add({ id: 'crow96b', categorie: 'gegevens', titel: 'Rekenwaarden CROW 96b', status: ct.teVerifieren + ct.openbareBron > 0 ? 'waarschuwing' : 'ok',
    toelichting: ct.teVerifieren + ct.openbareBron > 0
      ? `${ct.teVerifieren + ct.openbareBron} van ${ct.totaal} rekenwaarden zijn nog niet getoetst aan ${CROW96B_EDITIE} (${ct.openbareBron} komen uit openbare gemeentelijke handboeken die naar 96b verwijzen, ${ct.teVerifieren} zijn plaatshouders). Controleer maatvoering en maatregelnummer handmatig.`
      : `Alle rekenwaarden getoetst aan ${CROW96B_EDITIE}${ct.aanname ? ` (${ct.aanname} waarden zijn een aanname omdat 96b ze niet geeft)` : ''}.` });
  // Werkvak
  if (fase.werkvak.length < 2) add({ id: 'werkvak', categorie: 'tekening', titel: 'Werkvak getekend', status: 'fout', toelichting: 'Teken het werkvak als lijn op de kaart.' });
  // Rijbaan
  if (a === 'A1') add({ id: 'rijbaan-twee', categorie: 'ruimte', titel: 'Breedte tweerichtingsverkeer', status: r.restRijbaan >= minTwee ? 'ok' : 'fout', toelichting: `Rest ${r.restRijbaan} m, minimaal ${minTwee} m.`, regel: herkomst(op, bus ? 'rijbaanMinTweerichtingBus' : 'rijbaanMinTweerichting') });
  if (['A2', 'A3', 'A4', 'A5'].includes(a)) add({ id: 'rijbaan-een', categorie: 'ruimte', titel: 'Breedte rijstrook', status: r.restRijbaan >= p.rijbaanMinEenStrook ? 'ok' : 'fout', toelichting: `Rest ${r.restRijbaan} m, minimaal ${p.rijbaanMinEenStrook} m.`, regel: herkomst(op, 'rijbaanMinEenStrook') });
  // Hulpdiensten
  if (['A0', 'A1'].includes(a)) add({ id: 'hulpdienst', categorie: 'hulpdiensten', titel: 'Vrije doorgang hulpdiensten', status: 'ok', toelichting: `Rest rijbaan ${r.restRijbaan} m ≥ ${p.hulpdienstVrijeBreedte} m.`, regel: herkomst(op, 'hulpdienstVrijeBreedte') });
  else if (a === 'A6') add({ id: 'hulpdienst', categorie: 'hulpdiensten', titel: 'Vrije doorgang hulpdiensten', status: 'waarschuwing', toelichting: `Weg afgesloten: doorgang voor hulpdiensten (${p.hulpdienstVrijeBreedte} m breed, ${p.hulpdienstVrijeHoogte} m hoog) regelen of omleiding melden bij de veiligheidsregio.`, regel: herkomst(op, 'hulpdienstVrijeBreedte') });
  else add({ id: 'hulpdienst', categorie: 'hulpdiensten', titel: 'Vrije doorgang hulpdiensten', status: r.restRijbaan >= p.hulpdienstVrijeBreedte ? 'ok' : 'fout', toelichting: `Rest rijbaan ${r.restRijbaan} m, eis ${p.hulpdienstVrijeBreedte} m.`, regel: herkomst(op, 'hulpdienstVrijeBreedte') });
  // Open sleuf
  const wt = werktype(intake.werktypeId);
  if (wt.graafwerk && intake.bereikbaarheid.geblokkeerdeInritten > 0) {
    const max = intake.bereikbaarheid.adresVanTweeKantenBereikbaar ? p.maxOpenSleufTweeKanten : p.maxOpenSleuf;
    const lengte = Math.min(lengteWGS(fase.werkvak) || intake.werkvakLengte, intake.metersPerDag ?? Infinity);
    add({ id: 'open-sleuf', categorie: 'hulpdiensten', titel: 'Lengte open sleuf voor bereikbaarheid', status: lengte <= max ? 'ok' : 'fout', toelichting: `Open sleuf ca. ${Math.round(lengte)} m, maximaal ${max} m.`, regel: herkomst(op, 'maxOpenSleuf') });
  }
  // Voetgangers
  if (keuze.voet === 'V1') add({ id: 'voet', categorie: 'voetgangers', titel: 'Vrije doorgang voetgangers', status: r.voet.rest >= p.voetgangerMinBreedte ? 'ok' : 'fout', toelichting: `Rest trottoir ${r.voet.rest} m, minimaal ${p.voetgangerMinBreedte} m.`, regel: herkomst(op, 'voetgangerMinBreedte') });
  if (keuze.voet === 'V2') add({ id: 'voet', categorie: 'voetgangers', titel: 'Tijdelijk voetpad', status: 'info', toelichting: `Minimaal ${p.voetgangerMinBreedte} m vrij, draaicirkel ${p.voetgangerDraaicirkel} m, hellingbaan bij meer dan ${p.hellingbaanVanafHoogteverschilCm} cm hoogteverschil, tastbare afscherming.` });
  if (keuze.voet === 'V3') add({ id: 'voet', categorie: 'voetgangers', titel: 'Voetgangers oversteken', status: o.gevoeligeObjecten.some((x) => x.afstand < 100) ? 'waarschuwing' : 'info', toelichting: 'Controleer of aan de overzijde een trottoir ligt en of de oversteken veilig en toegankelijk zijn.' });
  // Fietsers
  if (keuze.fiets === 'F1') add({ id: 'fiets', categorie: 'fietsers', titel: 'Breedte fietspad', status: r.fiets.rest >= p.fietserMinBreedteEenrichting ? 'ok' : 'fout', toelichting: `Rest ${r.fiets.rest} m, minimaal ${p.fietserMinBreedteEenrichting} m (eenrichting).`, regel: herkomst(op, 'fietserMinBreedteEenrichting') });
  if (keuze.fiets === 'F2' && o.maxSnelheid.waarde > 30) add({ id: 'fiets-meng', categorie: 'fietsers', titel: 'Fietsers mengen bij ' + o.maxSnelheid.waarde + ' km/u', status: 'waarschuwing', toelichting: 'Overweeg een tijdelijke snelheidsverlaging naar 30 km/u.' });
  // Omleiding
  const omlNodig = ['A5', 'A6'].includes(a) || keuze.fiets === 'F4';
  if (omlNodig) {
    const adv = fase.omleidingAdvies;
    const autoNodig = ['A5', 'A6'].includes(a);
    if (fase.omleiding.length < 2) add({ id: 'omleiding', categorie: 'tekening', titel: 'Omleidingsroute', status: 'fout', toelichting: autoNodig ? 'De maatregel vraagt een omleiding. De app bepaalt de route automatisch op het tabblad Tekening; lukt dat niet, teken de route dan zelf.' : 'Maatregel vraagt een omleiding; teken de route op de kaart.' });
    else if (!adv) add({ id: 'omleiding', categorie: 'tekening', titel: 'Omleidingsroute', status: 'ok', toelichting: `Omleiding met de hand getekend (${Math.round(lengteWGS(fase.omleiding))} m). Controleer vrije hoogte en breedte op de route.` });
    else {
      const verouderd = adv.sleutel !== omleidingSleutel(fase, a, o.intensiteitMvtPerUur.waarde, o.vrachtAandeel.waarde);
      const punten = [...adv.waarschuwingen, ...new Set(adv.routes.flatMap((r) => r.aandacht))];
      add({ id: 'omleiding', categorie: 'tekening', titel: 'Omleidingsroute', status: verouderd || punten.length ? 'waarschuwing' : 'ok',
        toelichting: `${verouderd ? 'Werkvak, maatregel of verkeersgegevens zijn gewijzigd na de berekening: de omleiding wordt opnieuw bepaald op het tabblad Tekening. ' : ''}Automatisch bepaald: ${adv.routes.map(routeRegel).join(' ')}${punten.length ? ' Aandacht: ' + punten.join(' ') : ''}` });
      add({ id: 'omleiding-vracht', categorie: 'tekening', titel: 'Omleiding vrachtverkeer', status: adv.vrachtApart ? 'info' : /niet gevonden|geen vrachtroute/i.test(adv.vrachtReden + adv.waarschuwingen.join(' ')) ? 'waarschuwing' : 'info', toelichting: adv.vrachtReden });
    }
  }
  // Toets van de omleidingsroute (openbaar vervoer, hulpdiensten, werk van anderen)
  if (fase.omleiding.length >= 2 || fase.omleidingAdvies) {
    const rt = fase.routeToets;
    if (!rt) add({ id: 'route-toets', categorie: 'tekening', titel: 'Toets omleidingsroute', status: 'info', toelichting: 'De route is nog niet getoetst op openbaar vervoer, hulpdiensten en werk van anderen; dat gebeurt vanzelf op het tabblad Tekening.' });
    else {
      const verouderd = rt.sleutel !== routeSleutel(fase, planning.start, planning.eind);
      const ernstig = rt.bevindingen.filter((x) => x.ernst === 'waarschuwing');
      add({ id: 'route-toets', categorie: 'tekening', titel: 'Toets omleidingsroute', status: verouderd || ernstig.length || rt.nietGetoetst.length ? 'waarschuwing' : rt.bevindingen.length ? 'info' : 'ok',
        toelichting: `${verouderd ? 'Route of periode is gewijzigd na de toets; de toets wordt opnieuw gedaan. ' : ''}${rt.bevindingen.length ? rt.bevindingen.map((x) => x.tekst).join(' ') : 'Geen openbaar vervoer, hulpdienstpost of werk van anderen aan de route gevonden.'}${rt.nietGetoetst.length ? ` Niet getoetst: ${rt.nietGetoetst.join('; ')}.` : ''}` });
    }
  }
  // Borden
  const codes = new Set(fase.symbolen.filter((s) => s.type === 'bord').map((s) => s.code));
  if (a !== 'A0') add({ id: 'bord-j16', categorie: 'tekening', titel: 'Voorwaarschuwing J16', status: codes.has('J16') ? 'ok' : 'fout', toelichting: codes.has('J16') ? 'Bord J16 geplaatst.' : 'Werk op de rijbaan zonder voorwaarschuwing J16.' });
  if (a === 'A2') add({ id: 'bord-f5f6', categorie: 'tekening', titel: 'Voorrangsregeling F5/F6', status: codes.has('F5') && codes.has('F6') ? 'ok' : 'fout', toelichting: 'Beide richtingen moeten een voorrangsbord hebben.' });
  if (a === 'A6') add({ id: 'bord-c1', categorie: 'tekening', titel: 'Afsluiting C1', status: codes.has('C1') ? 'ok' : 'fout', toelichting: 'Afsluiting moet aan beide zijden met C1 en afzetting zijn aangegeven.' });
  if (a === 'A3' && !fase.symbolen.some((s) => s.type === 'verkeerslicht')) add({ id: 'vri', categorie: 'tekening', titel: 'Tijdelijke verkeerslichten', status: 'fout', toelichting: 'Maatregel met verkeerslichten zonder geplaatste lichten.' });
  // Planning
  for (const k of planning.conflicten) {
    add({ id: 'plan-' + k.soort + '-' + c.length, categorie: 'planning', titel: k.soort[0].toUpperCase() + k.soort.slice(1), status: k.ernst === 'blokkerend' ? 'fout' : k.ernst === 'waarschuwing' ? 'waarschuwing' : 'info', toelichting: k.omschrijving });
  }
  if (r.werkInRijbaan) add({ id: 'werkbare-uren', categorie: 'planning', titel: 'Werkbare uren', status: 'info', toelichting: `Materiaal op de rijbaan alleen plaatsen en verwijderen binnen de werkbare uren: ${planning.werkbareUren}`, regel: herkomst(op, 'werkbareUrenWerkdag') });
  add({ id: 'borden-vooraf', categorie: 'planning', titel: 'Plaatsing borden', status: 'info', toelichting: `Tijdelijke borden maximaal ${p.bordenMaxDagenVooraf} dagen vooraf plaatsen en direct na afloop verwijderen.`, regel: herkomst(op, 'bordenMaxDagenVooraf') });
  // Procedure
  add({ id: 'loket', categorie: 'procedure', titel: 'Indienen', status: 'info', toelichting: `${p.loket.naam}${p.loket.viaMelvin ? ' (Melvin)' : ''}; aanvraagtermijn ${planning.aanvraagtermijnDagen} dagen.`, regel: herkomst(op, 'loket') });
  if (wt.graafwerk) add({ id: 'klic', categorie: 'procedure', titel: 'KLIC-melding', status: intake.klicMeldnummer ? 'ok' : 'waarschuwing', toelichting: intake.klicMeldnummer ? `Meldnummer ${intake.klicMeldnummer}.` : 'Graafwerk: KLIC-melding (WIBON) ontbreekt in de intake.' });
  if (wt.graafwerk) add({ id: 'instemming', categorie: 'procedure', titel: 'Instemmingsbesluit (AVOI/leidingenverordening)', status: intake.instemmingsbesluitNummer ? 'ok' : 'waarschuwing', toelichting: intake.instemmingsbesluitNummer ? `Nummer ${intake.instemmingsbesluitNummer}.` : 'Bij kabels en leidingen in gemeentegrond is meestal een instemmingsbesluit of vergunning nodig: voor telecom op grond van de Telecommunicatiewet (art. 5.4), voor elektriciteit, gas en water op grond van de gemeentelijke AVOI of leidingenverordening.' });
  if (klant) add({ id: 'brl', categorie: 'procedure', titel: 'BRL 9101', status: klant.brl9101 ? 'ok' : 'info', toelichting: klant.brl9101 ? 'Klant heeft het KOMO-procescertificaat BRL 9101 (toepassen van verkeersmaatregelen). Controleer of de wegbeheerder ook eist dat de aanvrager of de tekenaar gecertificeerd is.' : 'Klant heeft geen BRL 9101-certificaat. Het is geen wettelijke plicht, maar veel wegbeheerders eisen het voor plaatsen, en sommige ook voor aanvragen of tekenen (o.a. Zuid-Holland, Tilburg, Nijmegen): schakel dan een gecertificeerd bedrijf in.' });
  if (klant && !klant.calamiteitennummer) add({ id: '247', categorie: 'gegevens', titel: '24/7 calamiteitennummer', status: 'fout', toelichting: 'Calamiteitennummer van de uitvoerder ontbreekt.' });
  if (o.bushaltes.some((h) => h.afstand <= 50) || o.busroute.waarde) add({ id: 'ov', categorie: 'procedure', titel: 'Openbaar vervoer', status: 'waarschuwing', toelichting: `Buslijn of halte bij het werk: vervoerder ${p.ovAfstemmingTermijnDagen} dagen vooraf informeren en afstemmen.`, regel: herkomst(op, 'ovAfstemmingTermijnDagen') });
  add({ id: 'materiaal', categorie: 'procedure', titel: 'Materiaaleisen', status: 'info', toelichting: 'Bakens en kegels minimaal klasse III-reflectie (klasse II sinds 1-1-2026 niet meer toegestaan in een wegafzetting). Signaalkleding fluorescerend oranje-rood, NEN-EN-ISO 20471 klasse 2 of 3; verkeersregelaars dragen de wettelijke geel/oranje hes.' });
  // Gegevenskwaliteit
  const geschat = (['maxSnelheid', 'intensiteitMvtPerUur', 'binnenBebouwdeKom', 'wegcategorie'] as const).filter((k) => o[k].bron === 'geschat');
  const profielGeschat = Object.entries(o.profiel).filter(([, v]) => v.bron === 'geschat').map(([k]) => k);
  if (geschat.length || profielGeschat.length) add({ id: 'geschat', categorie: 'gegevens', titel: 'Geschatte omgevingswaarden', status: 'waarschuwing', toelichting: `Bevestig of corrigeer: ${[...geschat, ...profielGeschat].map(veldNaam).join(', ')}.` });
  const gemeenten = o.gemeenten ?? [];
  // Kruising of zijwegen binnen de nadering: de app heeft daar borden op de toeleidende wegen gezet
  const opZijweg = fase.symbolen.filter((x) => x.automatisch && x.zijweg !== undefined);
  if (opZijweg.length) {
    const wegen = [...new Set(opZijweg.map((x) => x.zijweg || 'naamloze weg'))];
    const regeling = opZijweg.filter((x) => x.type === 'verkeerslicht' || x.type === 'verkeersregelaar' || x.code === 'F5' || x.code === 'F6');
    add({ id: 'zijwegen', categorie: 'tekening', titel: 'Borden op zijwegen en takken', status: 'info', toelichting: `${opZijweg.length} bord(en) en andere symbolen staan op toeleidende wegen (${wegen.join(', ')}), op de resterende afstand tot het werkvak. Controleer de plaats in het werk.` });
    if (regeling.length) add({ id: 'kruising-regeling', categorie: 'tekening', titel: 'Kruising binnen de wisselstrook', status: 'waarschuwing', toelichting: `Er ligt een kruising binnen de wachtruimte van de wisselstrook: ${a === 'A2' ? 'een voorrangsregeling werkt daar niet goed; kies verkeerslichten of verkeersregelaars' : a === 'A3' ? 'elke tak heeft een eigen verkeerslicht gekregen en de regeling wordt een kruispuntregeling met langere wachttijden' : 'elke tak heeft een eigen post gekregen'}. Stem de regeling af met de wegbeheerder of verkort het werkvak tot voorbij de kruising.` });
  }
  if (gemeenten.length > 1) add({ id: 'gemeenten', categorie: 'procedure', titel: 'Werk in meerdere gemeenten', status: 'waarschuwing', toelichting: `Het werk ligt in ${gemeenten.map((g) => `${g.naam} (${g.lengte} m)`).join(' en ')}. Deze fase is getoetst aan de regels van ${o.gemeente.waarde.naam || 'de eigen gemeente'}. Vraag de maatregel bij elke wegbeheerder apart aan.` });
  const afgeleid = Object.values(op).filter((v) => v.status === 'afgeleid').length;
  const uitgelezen = Object.values(op).filter((v) => v.status === 'uitgelezen').length;
  const verouderd = Object.values(op).filter((v) => v.status === 'verouderd').length;
  add({ id: 'profiel', categorie: 'gegevens', titel: `Status gemeenteprofiel${o.gemeente.waarde.naam ? ' ' + o.gemeente.waarde.naam : ''}`, status: verouderd ? 'waarschuwing' : uitgelezen ? 'waarschuwing' : 'info', toelichting: `${afgeleid} regels afgeleid uit landelijke/regionale basis, ${uitgelezen} uitgelezen (nog niet geverifieerd), ${verouderd} verouderd. Afgeleide regels worden als aanname in de toelichting genoemd.` });
  return c;
}

export function samenvatting(c: Controle[]) {
  return {
    fout: c.filter((x) => x.status === 'fout').length,
    waarschuwing: c.filter((x) => x.status === 'waarschuwing').length,
    ok: c.filter((x) => x.status === 'ok').length,
    info: c.filter((x) => x.status === 'info').length,
  };
}
