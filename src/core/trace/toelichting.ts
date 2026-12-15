// Toelichting en toets aan de indieningseisen voor het tracéplan. Wegbeheerders eisen bij een tracé hetzelfde als bij
// een los verkeersplan: wie voert uit, wie is 24/7 bereikbaar, wat is het werk, wat is afgestemd en hoe wordt toezicht gehouden.

import { crowNummer, crowStatusTelling } from '../crow96b';
import type { Sectie } from '../documenten';
import { CATALOGUS } from '../maatregelen';
import { PLANEISEN, type PlaneisStatus, type PlaneisToets } from '../planeisen';
import type { Klant } from '../types';
import { geldendType, kuipMaten, moetHandmatig, typeCode, werkvakBreedte, type Knelpunt, type Trace, type TraceFase, type Wegvak } from './types';

export interface Traceplan { trace: Trace; wegvakken: Wegvak[]; knelpunten: Knelpunt[]; fasen: TraceFase[] }

const getal = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',');
const km = (m: number) => (m >= 1000 ? `${getal(m / 1000)} km` : `${Math.round(m)} m`);
const datum = (iso: string) => (iso ? new Date(iso.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '-');
const naam = (id: string) => CATALOGUS.find((m) => m.id === id)?.naam ?? id;
const uniek = <T>(a: T[]) => [...new Set(a)];
const metOmleiding = (k: Knelpunt) => !!k.maatregel && (['A5', 'A6'].includes(k.maatregel.auto) || k.maatregel.fiets === 'F4');
/** Knelpunten waarvan de maatregel een omleiding vraagt, maar waar nog geen route voor is vastgelegd. */
export const zonderOmleidingsroute = (knelpunten: Knelpunt[]) => knelpunten.filter((k) => metOmleiding(k) && (!k.omleidingLijn || k.omleidingLijn.length < 2));

/** Lengte per maatregeltype, in volgorde van voorkomen. */
function perType(wegvakken: Wegvak[]) {
  const m = new Map<string, { code: string; auto: string; fiets: string; voet: string; lengte: number; wegvakken: number }>();
  for (const w of wegvakken) {
    const t = moetHandmatig(w) ? null : geldendType(w);
    if (!t) continue;
    const code = typeCode(t);
    const r = m.get(code) ?? { code, auto: t.auto, fiets: t.fiets, voet: t.voet, lengte: 0, wegvakken: 0 };
    r.lengte += w.tot - w.van; r.wegvakken++;
    m.set(code, r);
  }
  return [...m.values()];
}

/** Vaste opmerkingen op elke maatregeltekening van het tracéplan. */
export function traceTekeningOpmerkingen(auto?: string): string[] {
  return [
    'Plaatsing volgens CROW 96b en de richtlijn van de wegbeheerder. Maatlijnen: afstanden in meters, gemeten langs de weg; controleer de maten in het werk.',
    'Strijdige bestaande RVV-borden afdekken (afplakken of wegdraaien); strijdige bewegwijzering afdekken als het werk langer dan 24 uur duurt. Na afloop weer zichtbaar maken.',
    'Borden staan vergroot naast de weg; de stip aan de aanhaallijn is de plaats van het bord. Die plaats is indicatief, definitieve plaats in het werk bepalen. Geen borden aan lichtmasten. Verkeersborden retroreflecterend klasse III; geleidebakens 1,0 m hoog.',
    ...(auto ? [`CROW 96b-figuur: ${crowNummer(auto).startsWith('CROW') ? '........ (in te vullen)' : crowNummer(auto)}. Hulpdiensten: vrije doorgang volgens het dwarsprofiel; akkoord hulpdiensten: ........`] : []),
  ];
}

export function traceToelichting(plan: Traceplan, klant: Klant | null): Sectie[] {
  const { trace, wegvakken, knelpunten, fasen } = plan;
  const lengte = wegvakken.reduce((s, w) => s + w.tot - w.van, 0);
  const gemeenten = uniek(wegvakken.map((w) => w.kenmerken.gemeente.waarde).filter(Boolean)) as string[];
  const beheerders = uniek(wegvakken.map((w) => w.kenmerken.wegbeheerder.waarde?.naam ?? 'onbekend'));
  const straten = uniek(wegvakken.map((w) => w.kenmerken.straat.waarde).filter(Boolean)) as string[];
  const types = perType(wegvakken);
  const handmatig = wegvakken.filter(moetHandmatig);
  const tel = (s: Knelpunt['soort']) => knelpunten.filter((k) => k.soort === s).length;
  const ov = tel('bushalte') > 0;
  const omleidingen = knelpunten.filter(metOmleiding);
  const i = trace.invoer;
  const s: Sectie[] = [];

  s.push({
    kop: 'Werk en locatie',
    feiten: [
      ['Werk', trace.omschrijving?.trim() || '[omschrijving van het werk ontbreekt; vul deze in op het tabblad Tracé]'],
      ['Tracé', `${km(lengte)} in ${gemeenten.join(', ') || '-'}`],
      ['Straten', straten.length ? `${straten.slice(0, 25).join(', ')}${straten.length > 25 ? ` en ${straten.length - 25} andere` : ''}` : '-'],
      ['Wegbeheerder(s)', beheerders.join(', ')],
      ['Sleuf', `${getal(i.sleufBreedte)} m breed, werkvak met werkruimte ${getal(werkvakBreedte(i))} m breed, aan de ${i.zijde === 'links' ? 'linkerzijde' : 'rechterzijde'} van de weg (gezien in de richting van het tracé)`],
      ['Werkwijze', `voortschrijdend werkvak van maximaal ${i.maxWerkvakLengte} m dat per werkdag ongeveer ${i.dagproductie} m opschuift; afzetting en bebording schuiven mee`],
      ['Wegkruisingen', `${tel('wegkruising open')} in open ontgraving, ${tel('perskuip')} boring(en) of persing(en) met pers- en ontvangstkuip${tel('perskuip') ? ` (${getal(kuipMaten(i).perskuipLengte)} en ${getal(kuipMaten(i).ontvangstkuipLengte)} m lang, ${getal(kuipMaten(i).kuipBreedte)} m breed, rondom afgezet met hekken)` : ''}`],
      ['Periode', fasen.length ? `${datum(fasen[0].van)} t/m ${datum(fasen[fasen.length - 1].tot)}, ${fasen.length} weekfasen; zie de faseringstabel` : `start ${datum(i.startdatum)}; fasering nog niet bepaald`],
    ],
    alineas: [],
  });

  s.push({
    kop: 'Maatregelen en onderbouwing',
    punten: [
      ...types.map((t) => `${t.code}, ${km(t.lengte)} in ${t.wegvakken} wegvak(ken). Auto: ${naam(t.auto)}. Fiets: ${naam(t.fiets)}. Voetgangers: ${naam(t.voet)}. CROW 96b-figuur: ${crowNummer(t.auto).startsWith('CROW') ? 'nog in te vullen' : crowNummer(t.auto)}.`),
      ...(handmatig.length ? [`${handmatig.length} wegvak(ken) hebben nog geen maatregel (nr. ${handmatig.map((w) => w.volgorde).join(', ')}).`] : []),
    ],
    alineas: [
      `Het maatregeltype per wegvak volgt uit de beslistabel (versie ${trace.beslistabelVersie ?? '-'}) op basis van snelheid, ligging binnen of buiten de kom, wegbreedte en de voorzieningen voor fietsers en voetgangers. De lichtste maatregel waarbij de sleuf veilig kan worden gemaakt is gekozen; per wegvak staat de herkomst in de verantwoording.`,
      `Voor elk maatregeltype is er een principetekening met maatvoering en dwarsprofiel. Voor ${knelpunten.filter((k) => k.soort !== 'inrit').length} knelpunten (kruisingen, rotondes, bushaltes, scholen en zorginstellingen) is er een eigen detailtekening${omleidingen.length ? `; bij ${omleidingen.length} daarvan hoort een omleiding` : '. Er is geen omleiding nodig: het verkeer blijft langs het werkvak rijden'}.`,
    ],
  });

  s.push({
    kop: 'Contact, communicatie en afstemming',
    feiten: [
      ['Uitvoerder', [klant?.bedrijf, klant?.contactpersoon, klant?.telefoon, klant?.email].filter(Boolean).join(', ') || '[ontbreekt; kies de opdrachtgever op het tabblad Tracé]'],
      ['Calamiteiten (24/7)', klant?.calamiteitennummer || '[ontbreekt]'],
      ['Opsteller plan', trace.opsteller.naam || '[ontbreekt]'],
      ['Plaatsing', klant?.brl9101 ? `${klant.bedrijf} (BRL 9101-gecertificeerd)` : 'BRL 9101-gecertificeerd bedrijf; naam bij de aanvraag opgeven'],
      ['Bewoners en bedrijven', 'Brief per fase, 2 weken vooraf (of de termijn van de wegbeheerder), met periode, bereikbaarheid, betrokken straten en contactpersoon'],
      ['Hulpdiensten en derden', `Hulpdiensten${ov ? ', OV-vervoerder' : ''} en afvalinzamelaar worden vóór de aanvraag geïnformeerd over tracé en fasering; hun akkoord gaat mee met de aanvraag waar de wegbeheerder dat eist`],
      ['Bereikbaarheid', `${tel('inrit')} in- en uitritten langs het tracé blijven bereikbaar met rijplaten of worden in overleg kort gestremd${tel('school') + tel('zorginstelling') ? `; ${tel('school')} school/scholen en ${tel('zorginstelling')} zorginstelling(en) blijven bereikbaar, zie de detailtekeningen` : ''}`],
      ['Omleiding', omleidingen.length ? 'Routecode (letter of nummer) afspreken met de wegbeheerder; in Melvin dezelfde naam als op de borden' : 'Niet nodig'],
      ['Aanvraag', beheerders.length > 1 ? `Per wegbeheerder een eigen deelpakket (${beheerders.join(', ')})` : 'Eén aanvraag; waar de wegbeheerder dat eist per fase een eigen melding'],
    ],
    alineas: [],
  });

  s.push({
    kop: 'Uitvoering, toezicht en wijzigingen',
    punten: [
      'Goedgekeurde tekeningen en toestemming van de wegbeheerder zijn (digitaal) op het werk aanwezig.',
      'De afzetting en bebording worden elke werkdag verplaatst volgens de principetekening; borden die niet meer gelden worden direct verwijderd of afgedekt.',
      'Dagelijkse controle van de maatregelen, ook buiten werktijd en in het weekend; herstel direct, uiterlijk binnen twee uur na melding.',
      'Buiten werktijd is de sleuf gedicht of afgezet en zijn inritten bereikbaar.',
      'Strijdige bestaande borden en bewegwijzering worden afgedekt en na afloop weer zichtbaar gemaakt.',
      'Wijzigingen in tekening, maatregel, fasering of periode gaan eerst naar de wegbeheerder.',
    ],
    alineas: [],
  });

  const crow = crowStatusTelling();
  const plaatshouders = wegvakken.filter((w) => w.classificatie.plaatshouders.length).length;
  s.push({
    kop: 'Risico’s en aannames',
    punten: [
      ...(crow.teVerifieren > 0 ? ['Veiligheidsruimte, voorwaarschuwingsafstand en bakenafstanden met de status "nog te verifiëren" zijn plaatshouders en moeten aan CROW 96b worden getoetst.'] : []),
      ...(plaatshouders ? [`Bij ${plaatshouders} wegvak(ken) leunt het maatregeltype op regels in de beslistabel die nog niet zijn geverifieerd.`] : []),
      'Wegbreedtes komen uit de BGT en snelheden uit de landelijke bestanden; meet op krappe punten na in het werk.',
      'De fasering gaat uit van de opgegeven dagproductie; bij uitloop schuiven de weken op en wordt de wegbeheerder geïnformeerd.',
    ],
    alineas: [],
  });
  return s;
}

/** Toets het tracéplan aan dezelfde indieningseisen als een los verkeersplan. */
export function toetsTraceEisen(plan: Traceplan, klant: Klant | null, vandaag = new Date().toISOString().slice(0, 10)): PlaneisToets[] {
  const { trace, wegvakken, knelpunten, fasen } = plan;
  const t = (status: PlaneisStatus, toelichting: string) => ({ status, toelichting });
  const ontbrekend = (velden: [string, unknown][]) => velden.filter(([, v]) => !v).map(([n]) => n);
  const types = perType(wegvakken);
  const handmatig = wegvakken.filter(moetHandmatig).length;
  const tekenbaar = knelpunten.filter((k) => k.soort !== 'inrit');
  const symbolen = knelpunten.flatMap((k) => k.symbolen);
  const omleidingen = knelpunten.filter(metOmleiding);
  const zonderRoute = zonderOmleidingsroute(knelpunten);
  const regelaars = types.some((x) => x.auto === 'A4') || symbolen.some((x) => x.type === 'verkeersregelaar');
  const zonderFiguur = uniek(types.map((x) => x.auto)).filter((a) => crowNummer(a).startsWith('CROW'));
  const dagenTotStart = Math.round((Date.parse(trace.invoer.startdatum) - Date.parse(vandaag)) / 86400000);
  const periode = fasen.length ? `${datum(fasen[0].van)} t/m ${datum(fasen[fasen.length - 1].tot)}` : '';

  const oordeel: Record<string, { status: PlaneisStatus; toelichting: string }> = {
    't-omleiding': !omleidingen.length ? t('n.v.t.', 'Geen omleiding nodig: het verkeer blijft langs het werkvak rijden. Dit staat in de toelichting.')
      : zonderRoute.length ? t('ontbreekt', `Bij ${zonderRoute.length} knelpunt(en) met afsluiting of eenrichtingsverkeer is de omleidingsroute nog niet vastgelegd: ${zonderRoute.map((k) => k.naam).join('; ')}.`)
        : t('voldaan', 'Elke omleiding staat op een eigen blad op topografische ondergrond.'),
    't-maatvoering': types.length ? t('voldaan', 'Maatlijnen langs de weg en een dwarsprofiel met maten staan op elke principetekening en detailtekening.') : t('ontbreekt', 'Er zijn nog geen maatregeltypes bepaald.'),
    't-bebording': !types.length ? t('ontbreekt', 'Er zijn nog geen maatregeltypes bepaald.')
      : tekenbaar.some((k) => !k.symbolen.length && k.maatregel) ? t('handmatig', 'Bij een deel van de knelpunten zijn geen symbolen geplaatst; controleer die detailtekeningen.')
        : t('voldaan', 'Borden en afzetmateriaal staan als pictogram op de principe- en detailtekeningen, met legenda.'),
    't-fase': fasen.length ? t('voldaan', `Fasering per week (${periode}) op een eigen overzichtskaart en in de faseringstabel; elke detailtekening noemt fase en periode.`) : t('ontbreekt', 'De fasering is nog niet bepaald.'),
    't-ondergrond': t('voldaan', 'Principe- en detailtekeningen op BGT, overzichts- en omleidingskaarten op de topografische kaart.'),
    't-werkvak': types.length ? t('voldaan', `Werkvak als rood vlak, ${getal(werkvakBreedte(trace.invoer))} m breed (sleuf ${getal(trace.invoer.sleufBreedte)} m met werkruimte) en maximaal ${trace.invoer.maxWerkvakLengte} m lang; veiligheidsruimte in het dwarsprofiel.`) : t('ontbreekt', 'Er zijn nog geen maatregeltypes bepaald.'),
    't-parkeren': symbolen.some((x) => x.code === 'E1') ? t('voldaan', 'Tijdelijk parkeerverbod (E1) staat op de tekening.') : t('handmatig', 'De app stelt bij een tracé niet vast of er parkeervakken worden ingenomen. Loop het tracé na en teken waar nodig bord E1 in op de detailtekening.'),
    't-tekenhoofd': (() => {
      const m = ontbrekend([['projectnaam', trace.naam], ['projectnummer', trace.projectnummer], ['opsteller', trace.opsteller.naam], ['opdrachtgever', klant?.bedrijf]]);
      return m.length ? t('ontbreekt', `Niet ingevuld: ${m.join(', ')}.`) : t('voldaan', 'Project, projectnummer, opdrachtgever, opsteller, fase, periode, versie, datum, tekeningnummer, schaal en akkoordvak wegbeheerder staan in het tekenhoofd.');
    })(),
    't-regelaars': regelaars ? (symbolen.some((x) => x.type === 'verkeersregelaar') ? t('handmatig', 'Posities staan op de tekening. Vul per post taak en prioriteit aan als de wegbeheerder dat eist.') : t('handmatig', 'Maatregeltype met verkeersregelaars: controleer of de posten op de tekeningen staan.')) : t('n.v.t.', 'Geen verkeersregelaars.'),
    't-crowfiguur': !types.length ? t('ontbreekt', 'Er zijn nog geen maatregeltypes bepaald.') : zonderFiguur.length ? t('handmatig', `Het 96b-figuurnummer is nog niet ingevuld voor ${zonderFiguur.join(', ')}. Vul het in op de pagina CROW 96b of met de hand op de tekening.`) : t('voldaan', '96b-figuurnummers staan op de tekeningen.'),
    't-hulpdiensten': types.length && types.every((x) => ['A0', 'A1'].includes(x.auto)) ? t('voldaan', 'De weg blijft overal in beide richtingen open; de vrije doorgang staat in het dwarsprofiel.') : t('handmatig', 'De vrije doorgang staat in het dwarsprofiel op elke tekening. Stem tracé en fasering af met de hulpdiensten en vul hun akkoord in op de tekening.'),
    't-legenda': t('voldaan', 'Legenda op elke tekening; straatnamen op de ondergrond en in de kolom naast de tekening.'),
    't-noord-schaal': t('voldaan', 'Noordpijl, schaalbalk en schaal in het tekenhoofd; PDF op A3 liggend.'),
    't-afwijkingen': handmatig ? t('ontbreekt', `${handmatig} wegvak(ken) hebben nog geen maatregel.`) : t('handmatig', 'De restbreedte per maatregeltype staat op de principetekening. De app toetst die bij een tracé niet aan de lokale eisen van elke wegbeheerder: controleer dit en vermeld afwijkingen.'),
    't-afplakken': t('handmatig', 'De opmerking over afdekken van strijdige bebording staat op de tekeningen. Welke bestaande borden het zijn, moet je op locatie vaststellen.'),
    't-routecode': omleidingen.length ? t('handmatig', 'Stem de routecode af met de wegbeheerder en gebruik dezelfde naam in Melvin.') : t('n.v.t.', 'Geen omleiding.'),
    'a-termijn': dagenTotStart >= 42 ? t('voldaan', `Start over ${dagenTotStart} dagen: ruim binnen de langste gevonden termijn (30 werkdagen).`) : dagenTotStart < 9 ? t('ontbreekt', `Start ${datum(trace.invoer.startdatum)} ligt ${dagenTotStart < 0 ? 'in het verleden' : `over ${dagenTotStart} dagen`}: te kort voor de kortste gevonden indientermijn (7 werkdagen). Schuif de startdatum op.`)
      : t('handmatig', `Start ${datum(trace.invoer.startdatum)}, over ${dagenTotStart} dagen. De termijnen lopen van 7 tot 20 werkdagen en 30 werkdagen bij afsluitingen: controleer de termijn van elke wegbeheerder.`),
    'a-brl': !klant ? t('ontbreekt', 'Geen opdrachtgever gekozen.') : klant.brl9101 ? t('voldaan', 'Uitvoerder heeft BRL 9101. Controleer of de wegbeheerder dit ook van aanvrager of tekenaar eist.') : t('handmatig', 'Uitvoerder heeft geen BRL 9101: vermeld het gecertificeerde bedrijf dat plaatst.'),
    'a-bewoners': t('handmatig', 'Het tracéplan bevat geen bewonersbrief. Verstuur per fase een brief, minimaal 2 weken vooraf (strengste gevonden eis), en voeg waar gevraagd een afschrift bij.'),
    'a-hulpdiensten-ov': t('handmatig', 'Partijen staan in de toelichting. Leg het akkoord van hulpdiensten en vervoerder vast en voeg het bij.'),
    'a-247': klant?.calamiteitennummer ? t('voldaan', '24/7-nummer staat op het voorblad en in de toelichting.') : t('ontbreekt', '24/7-calamiteitennummer van de uitvoerder ontbreekt.'),
    'a-periode': fasen.length ? t('voldaan', `${periode}, per week in de faseringstabel.`) : t('ontbreekt', 'De fasering is nog niet bepaald.'),
    'a-contact': (() => {
      const m = ontbrekend([['bedrijf', klant?.bedrijf], ['contactpersoon', klant?.contactpersoon], ['telefoon', klant?.telefoon], ['e-mail', klant?.email], ['opsteller', trace.opsteller.naam]]);
      return m.length ? t('ontbreekt', `Niet ingevuld: ${m.join(', ')}.`) : t('voldaan', 'Contactgegevens van uitvoerder en opsteller staan op het voorblad en in de toelichting.');
    })(),
    'a-onderbouwing': trace.omschrijving?.trim() ? t('voldaan', 'Omschrijving van het werk en de onderbouwing van de maatregeltypes staan in de toelichting en de verantwoording per wegvak.') : t('ontbreekt', 'Omschrijving van het werk ontbreekt (tabblad Tracé).'),
    'a-regelaars': regelaars ? t('handmatig', 'Motiveer per locatie de inzet van verkeersregelaars.') : t('n.v.t.', 'Geen verkeersregelaars.'),
    'a-ophetwerk': t('voldaan', 'Staat in de toelichting.'),
    'a-wijzigingen': t('voldaan', 'Staat in de toelichting.'),
    'a-instandhouding': t('voldaan', 'Dagelijkse controle en herstel staan in de toelichting.'),
  };
  return PLANEISEN.map((eis) => ({ eis, ...(oordeel[eis.id] ?? t('handmatig', 'Handmatig controleren.')) }));
}
