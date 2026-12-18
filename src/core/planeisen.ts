import { routeNummer } from './bebording';
import { veldNaam } from './controle';
import { CROW96B } from './crow96b';
import { datumKort } from './documenten';
import type { FaseUitwerking, PlanUitwerking } from './plan';
import type { Klant, Project } from './types';

/**
 * Indieningseisen aan een verkeersplan: wat wegbeheerders in hun openbare richtlijnen eisen van
 * de tekening en van de toelichting/aanvraag. Samengesteld op 12-12-2026 uit 19 openbare richtlijnen
 * en getoetst aan 11 openbaar gepubliceerde voorbeeldplannen (bijlagen bij vergunningen en besluiten).
 * Geen enkele wegbeheerder publiceert een lijst met afkeurredenen; de eisen hieronder komen uit
 * toetsbepalingen en expliciete verboden. De CROW Kennisbank is niet gebruikt.
 *
 * `aantalBronnen` is het aantal wegbeheerders dat de eis stelt; `eis` geeft de strengste formulering.
 * `lokaal` markeert eisen die sterk per wegbeheerder verschillen en dus in het gemeenteprofiel horen.
 */

export const PLANEISEN_BRONNEN = {
  DH: { titel: 'Den Haag, Haagse richtlijn tijdelijke verkeersmaatregelen (jan. 2024), §2.5, §3.8, bijlage I', url: 'https://bereikbarestad.denhaag.nl/wp-content//uploads/2024/01/231950_DSB_Haagse_Richtlijnen_Tijdelijke_Verkeersmaatregelen2024.pdf' },
  AAL: { titel: 'Aalsmeer, ARTV (nov. 2024), §2.2, §2.3, §3.1, bijlage 1', url: 'https://www.aalsmeer.nl/sites/aalsmeer/files/2024-09/ARTV_Algemene%20richtlijn%20tijdelijke%20verkeersmaatregelen-Aalsmeer.pdf' },
  WL: { titel: 'Westland, Richtlijn 2.0 (Gemeenteblad 2024, 521755) en 3.0 (per 1-1-2026)', url: 'https://zoek.officielebekendmakingen.nl/gmb-2024-521755.pdf' },
  WB: { titel: 'West Betuwe, Beleidsregels en Richtlijnen TVM (Gemeenteblad 2024, 210004 en 210072)', url: 'https://zoek.officielebekendmakingen.nl/gmb-2024-210072.pdf' },
  TIL: { titel: 'Tilburg, Handleiding Randvoorwaarden TVM v15 (2-2-2026), tekentechnische eisen', url: 'https://www.tenderned.nl/papi/tenderned-rs-tns/v2/publicaties/424559/documenten/14188313/content' },
  NIJ: { titel: 'Nijmegen, Richtlijn verkeersmaatregelen v1.3 (17-2-2025), §3.1 t/m 3.4, §6.1', url: 'https://www.tenderned.nl/papi/tenderned-rs-tns/v2/publicaties/424475/documenten/14193228/content' },
  UTR: { titel: 'Utrecht, notitie Tijdelijke Verkeersmaatregelen Utrecht (TVU) en BLVC-bijlage raambestek', url: 'https://www.tenderned.nl/papi/tenderned-rs-tns/v2/publicaties/404572/documenten/13447550/content' },
  DB: { titel: "'s-Hertogenbosch, BLVC-uitgangspunten bestek 029-2025", url: 'https://www.tenderned.nl/papi/tenderned-rs-tns/v2/publicaties/407712/documenten/13545479/content' },
  ARN: { titel: 'Arnhem, Verkeersmaatregelen bij Werk in Uitvoering (2015)', url: 'https://arnhem.nl/wp-content/uploads/2025/01/Verkeersmaatregelen-bij-Werk-in-Uitvoering-Arnhem.pdf' },
  AMF: { titel: 'Amersfoort, Bijlage 3 (Tijdelijke) verkeersmaatregelen', url: 'https://amersfoort.nl/sites/default/files/2024-11/Bijlage%203%20-%20%28Tijdelijke%29%20verkeersmaatregelen.pdf' },
  GOR: { titel: 'Gorinchem, Handboek TVM (Gemeenteblad 2024, 256963)', url: 'https://zoek.officielebekendmakingen.nl/gmb-2024-256963.pdf' },
  HV: { titel: 'Heerenveen, Handboek Kabels en Leidingen 2019 (Gemeenteblad 2019, 295219), art. 3.1, 3.2, 4.1', url: 'https://zoek.officielebekendmakingen.nl/gmb-2019-295219.pdf' },
  NH: { titel: 'Noord-Holland, Richtlijn Verkeersmaatregelen PNH v1.1 en Invulinstructie Verkeersloket', url: 'https://www.noord-holland.nl/productfiles/6d37e45a-f1e8-4de0-9c5b-f065eba5a7d8.pdf' },
  ZH: { titel: 'Zuid-Holland, Richtlijn provinciale wegen 5.0 (sept. 2025)', url: 'https://www.zuid-holland.nl/publish/pages/36427/tvm_wegen_richtlijn_5-0.pdf' },
  LIM: { titel: 'Limburg, Algemene voorschriften werkzaamheden (aug. 2026)', url: 'https://www.limburg.nl/publish/pages/2483/algemene_voorschriften_werkzaamheden_provinicie_limburg_versie_augustus_2026.pdf' },
  AV: { titel: 'Amstelveen, Format BVC-plan (okt. 2019)', url: 'https://www.tenderned.nl/papi/tenderned-rs-tns/v2/publicaties/298007/documenten/9249856/content' },
  GRO: { titel: 'Groningen, BLVC-checklist', url: 'https://versterkenenvernieuwen.groningen.nl/sites/default/files/documents/BLVC-checklist.docx' },
} as const;
export type PlaneisBron = keyof typeof PLANEISEN_BRONNEN;

export interface PlanEis {
  id: string;
  onderdeel: 'tekening' | 'toelichting';
  titel: string;
  eis: string;
  bronnen: PlaneisBron[];
  lokaal?: boolean;
}

const e = (id: string, onderdeel: PlanEis['onderdeel'], titel: string, eis: string, bronnen: PlaneisBron[], lokaal = false): PlanEis => ({ id, onderdeel, titel, eis, bronnen, lokaal });

export const PLANEISEN: PlanEis[] = [
  // ---------- Tekening ----------
  e('t-omleiding', 'tekening', 'Omleidingstekening', 'Omleidingsroute op een aparte tekening (Den Haag: niet combineren met de maatregeltekening, schaal 1:1000 tot 1:2000, per modaliteit), of aantonen waarom geen omleiding nodig is.', ['DH', 'AAL', 'WL', 'WB', 'TIL', 'ARN', 'UTR', 'NH', 'LIM', 'DB', 'AMF']),
  e('t-maatvoering', 'tekening', 'Maatvoering en dwarsprofiel', 'Essentiële maatvoering in dwars- en langsrichting en een dwarsprofiel met maten op het krapste punt; verplicht zodra de wegbreedte wordt aangepast.', ['DH', 'AAL', 'WL', 'WB', 'TIL', 'NIJ', 'UTR', 'ZH']),
  e('t-bebording', 'tekening', 'Bebording en afzetmateriaal', 'Alle borden, bakens, hekken en barriers als pictogram ingetekend; tekstborden leesbaar op de tekening.', ['DH', 'AAL', 'WL', 'WB', 'TIL', 'ARN', 'UTR', 'NH']),
  e('t-fase', 'tekening', 'Per fase een tekening met uitvoeringsperiode', 'Per fase een eigen tekening met de uitvoeringsperiode van die fase; bij Noord-Holland en Nijmegen ook een aparte aanvraag per fase.', ['DH', 'AAL', 'WL', 'WB', 'NIJ', 'TIL', 'NH', 'DB']),
  e('t-ondergrond', 'tekening', 'Ondergrond', 'Actuele topografische ondergrond of BGT. Den Haag en ’s-Hertogenbosch weigeren een luchtfoto als ondergrond; elders wordt die in de praktijk geaccepteerd.', ['DH', 'AAL', 'WL', 'WB', 'TIL', 'DB'], true),
  e('t-werkvak', 'tekening', 'Werkvak, werkruimte en veiligheidsruimte', 'Werkvak duidelijk gearceerd of gekleurd, met ruimte voor materiaal en materieel, veiligheidsruimte en obstakelvrees.', ['NIJ', 'TIL', 'NH', 'AAL', 'DH', 'WL']),
  e('t-parkeren', 'tekening', 'Parkeerverboden', 'Tijdelijke parkeerverboden en het opheffen of instellen van verboden staan op de tekening.', ['DH', 'AAL', 'WL', 'WB', 'DB', 'TIL']),
  e('t-tekenhoofd', 'tekening', 'Tekenhoofd', 'Projectnaam en -nummer, fase, versie, datum en tekeningnummer; Westland ook de opdrachtgever, Tilburg een vak voor het akkoord van de wegbeheerder.', ['DH', 'AAL', 'WL', 'WB', 'TIL']),
  e('t-regelaars', 'tekening', 'Locaties verkeersregelaars', 'Plaats van elke verkeersregelaar; Den Haag en Westland ook aantal, taak en prioriteit.', ['DH', 'AAL', 'WL', 'WB', 'UTR']),
  e('t-crowfiguur', 'tekening', 'Verwijzing naar CROW 96b-figuur', 'Nijmegen eist het 96b-figuurnummer op de tekening; bij Westland, Aalsmeer, Tilburg en Noord-Holland mag het nummer een tekening vervangen bij een standaardmaatregel.', ['NIJ', 'WL', 'AAL', 'TIL', 'NH'], true),
  e('t-hulpdiensten', 'tekening', 'Hulpdiensten- en calamiteitenroute', 'Vrije calamiteitenroute en eventuele alternatieve routes zichtbaar; Tilburg wil het akkoord van de hulpdiensten op de tekening.', ['DH', 'AAL', 'WL', 'NH', 'TIL']),
  e('t-legenda', 'tekening', 'Legenda en straatnamen', 'Legenda van alle gebruikte symbolen en de straatnamen in en rond het werk.', ['DH', 'AAL', 'WL', 'WB']),
  e('t-noord-schaal', 'tekening', 'Noordpijl, schaal en formaat', 'Noordpijl; schaal 1:500 tot 1:1000 (Den Haag) of in elk geval leesbaar na afdrukken; PDF, leesbaar op A3.', ['DH', 'AAL', 'NH', 'TIL', 'WL', 'WB'], true),
  e('t-afwijkingen', 'tekening', 'Afwijkingen van CROW of richtlijn', 'Elke afwijking en de mate ervan expliciet in de aanvraag én op de tekening.', ['DH', 'AAL', 'NIJ']),
  e('t-afplakken', 'tekening', 'Bestaande bebording', 'Af te plakken bestaande borden en de wisselwerking met permanente en andere tijdelijke bebording aangeven.', ['DH', 'AAL', 'WL']),
  e('t-routecode', 'tekening', 'Routecodering omleiding', 'Codering van de omleidingsroute zoals op de borden: Limburg alleen letters, Amersfoort nummers; in Melvin dezelfde naam.', ['LIM', 'AMF', 'NH'], true),
  // ---------- Toelichting / aanvraag ----------
  e('a-termijn', 'toelichting', 'Indientermijn', 'Van 7 werkdagen (Arnhem) tot 20 werkdagen (Nijmegen, West Betuwe) en 30 werkdagen voor afsluitingen (Zuid-Holland).', ['ZH', 'NIJ', 'WB', 'HV', 'UTR', 'AAL', 'ARN', 'DB', 'AV', 'GOR'], true),
  e('a-brl', 'toelichting', 'BRL 9101', 'Plaatser gecertificeerd; bij Zuid-Holland en Tilburg ook de aanvrager, bij Nijmegen en ’s-Hertogenbosch ook de opsteller van de tekening.', ['ZH', 'TIL', 'NIJ', 'DB', 'WL', 'AAL', 'HV'], true),
  e('a-bewoners', 'toelichting', 'Bewonersbrief', 'Omwonenden en bedrijven vooraf per brief informeren: Utrecht en West Betuwe minimaal 2 weken, Tilburg 1 week, Heerenveen 2 werkdagen (bedrijven 5). Nijmegen wil een afschrift bij de aanvraag.', ['UTR', 'WB', 'WL', 'TIL', 'HV', 'NIJ', 'DB'], true),
  e('a-hulpdiensten-ov', 'toelichting', 'Afstemming hulpdiensten en OV', 'Afstemming met hulpdiensten en vervoerder aantoonbaar; bij Tilburg is hun akkoord voorwaarde voor goedkeuring, Nijmegen wil de OV-afstemming als bijlage.', ['TIL', 'NIJ', 'WB', 'NH', 'DH', 'LIM']),
  e('a-247', 'toelichting', '24/7-calamiteitennummer', 'Contactpersoon en calamiteitennummer die 24 uur per dag bereikbaar zijn.', ['WL', 'NIJ', 'ZH', 'NH', 'GRO']),
  e('a-periode', 'toelichting', 'Uitvoeringsperiode en fasering', 'Start, doorlooptijd en einddatum, per fase.', ['NIJ', 'AAL', 'WB', 'AV', 'UTR']),
  e('a-contact', 'toelichting', 'Contactgegevens', 'Volledige contactgegevens van de uitvoerder van de verkeersmaatregelen en van de uitvoerder van het werk.', ['NH', 'AV', 'GRO']),
  e('a-onderbouwing', 'toelichting', 'Aard van het werk en onderbouwing', 'Wat het werk is en waarom deze maatregel nodig is.', ['NIJ', 'AAL', 'AV']),
  e('a-regelaars', 'toelichting', 'Motivering verkeersregelaars', 'Per locatie de reden voor de inzet van verkeersregelaars.', ['DH', 'AAL', 'TIL']),
  e('a-ophetwerk', 'toelichting', 'Tekening en toestemming op het werk', 'Een (digitaal) exemplaar van de goedgekeurde tekening en de toestemming is op het werk aanwezig.', ['WL', 'WB', 'NH']),
  e('a-wijzigingen', 'toelichting', 'Wijzigingen opnieuw laten goedkeuren', 'Wijzigingen in tekening, maatregelen, fasering of periode eerst laten goedkeuren.', ['WL', 'WB', 'NH']),
  e('a-instandhouding', 'toelichting', 'Controle en instandhouding', 'Dagelijkse controle van de maatregelen, ook buiten werktijd; Heerenveen eist herstel binnen twee uur.', ['HV', 'AMF', 'ZH']),
];

export type PlaneisStatus = 'voldaan' | 'ontbreekt' | 'handmatig' | 'n.v.t.';
export interface PlaneisToets { eis: PlanEis; status: PlaneisStatus; toelichting: string }

export interface PlaneisOpties {
  /** Ondergrond van de maatregeltekening in de PDF. */
  ondergrond?: string;
}

/** Toets één fase aan de indieningseisen. 'handmatig' = de app kan het niet zelf vaststellen; de ingenieur controleert. */
export function toetsPlaneisen(project: Project, klant: Klant | null, plan: PlanUitwerking, fu: FaseUitwerking, opties: PlaneisOpties = {}): PlaneisToets[] {
  const o = fu.omgeving;
  const a = fu.keuze.auto;
  const borden = new Set(fu.symbolen.filter((s) => s.type === 'bord').map((s) => s.code));
  const getekend = fu.fase.werkvak.length >= 2;
  const omleidingNodig = ['A5', 'A6'].includes(a) || fu.keuze.fiets === 'F4';
  const omleidingGetekend = fu.fase.omleiding.length >= 2;
  const fouten = fu.controles.filter((c) => c.status === 'fout' && ['ruimte', 'hulpdiensten', 'voetgangers', 'fietsers'].includes(c.categorie));
  const profielGeschat = Object.entries(o.profiel).filter(([, v]) => v.bron === 'geschat').map(([k]) => veldNaam(k));
  const t = (status: PlaneisStatus, toelichting: string) => ({ status, toelichting });
  const ontbrekend = (velden: [string, unknown][]) => velden.filter(([, v]) => !v).map(([n]) => n);

  const oordeel: Record<string, { status: PlaneisStatus; toelichting: string }> = {
    't-omleiding': !omleidingNodig ? t('n.v.t.', 'Geen omleiding nodig: het verkeer blijft langs het werkvak rijden. Dit staat in de toelichting.')
      : omleidingGetekend ? t('voldaan', 'Omleiding staat op een eigen blad op topografische ondergrond met straatnamen.')
        : t('ontbreekt', 'De maatregel vraagt een omleiding, maar de route is niet getekend.'),
    't-maatvoering': !getekend ? t('ontbreekt', 'Werkvak is niet getekend.')
      : profielGeschat.length ? t('handmatig', `Dwarsprofiel en maten staan op de tekening, maar zijn gebaseerd op geschatte breedtes (${profielGeschat.join(', ')}). Meet na of bevestig.`)
        : t('voldaan', 'Dwarsprofiel met maten, lengte van het werkvak en afstanden van de borden staan op de tekening.'),
    't-bebording': fu.symbolen.length ? t('voldaan', `${fu.symbolen.length} symbolen ingetekend; borden vergroot met aanhaallijn naar de plaats, code en aantal in de legenda.`) : t('ontbreekt', 'Er zijn geen borden of afzetmaterialen geplaatst.'),
    't-fase': fu.planning.start && fu.planning.eind ? t('voldaan', `Eigen blad voor fase ${fu.fase.naam} met periode ${datumKort(fu.planning.start)} t/m ${datumKort(fu.planning.eind)}.`) : t('ontbreekt', 'De uitvoeringsperiode van de fase ontbreekt.'),
    't-ondergrond': opties.ondergrond === 'luchtfoto' ? t('handmatig', 'Maatregeltekening op luchtfoto: Den Haag en ’s-Hertogenbosch weigeren dat. Kies BGT of kaart, tenzij deze wegbeheerder luchtfoto accepteert.')
      : t('voldaan', `Maatregeltekening op ${opties.ondergrond === 'bgt' || !opties.ondergrond ? 'BGT' : 'topografische kaart'}.`),
    't-werkvak': getekend ? t('voldaan', `Werkvak als rood vlak, ${Math.round(fu.werkvakLengte)} x ${fu.fase.werkvakBreedte} m; veiligheidsruimte ${fu.ruimte.veiligheidsruimte} m in dwarsprofiel en maatvoering.`) : t('ontbreekt', 'Werkvak is niet getekend.'),
    't-parkeren': fu.ruimte.parkeer.inname > 0 || fu.pakket.extra.some((x) => x.code === 'E1') ? (borden.has('E1') ? t('voldaan', 'Tijdelijk parkeerverbod (E1) staat op de tekening.') : t('ontbreekt', 'Parkeerstrook wordt ingenomen of gebruikt voor een tijdelijk pad, maar bord E1 ontbreekt op de tekening.'))
      : borden.has('E1') ? t('voldaan', 'Tijdelijk parkeerverbod (E1) met periode op het onderbord staat op de tekening.') : t('n.v.t.', 'Geen parkeerplaatsen geraakt en geen parkeerverbod ingesteld.'),
    't-tekenhoofd': (() => {
      const m = ontbrekend([['projectnaam', project.naam], ['projectnummer', project.projectnummer], ['opsteller', project.opsteller], ['opdrachtgever', klant?.bedrijf]]);
      return m.length ? t('ontbreekt', `Niet ingevuld: ${m.join(', ')}.`) : t('voldaan', 'Project, projectnummer, opdrachtgever, opsteller, fase, versie met versietabel, datum, tekeningnummer, bladnummer, schaal en akkoordvak wegbeheerder staan in het tekenhoofd.');
    })(),
    't-regelaars': a === 'A4' || fu.symbolen.some((s) => s.type === 'verkeersregelaar')
      ? (fu.symbolen.some((s) => s.type === 'verkeersregelaar') ? t('handmatig', 'Posities staan op de tekening. Vul per post taak en prioriteit aan als de wegbeheerder dat eist (Den Haag, Westland).') : t('ontbreekt', 'Maatregel met verkeersregelaars, maar er staan geen posten op de tekening.'))
      : t('n.v.t.', 'Geen verkeersregelaars in deze fase.'),
    't-crowfiguur': CROW96B.maatregelnummers[a]?.waarde ? t('voldaan', `96b-figuur ${CROW96B.maatregelnummers[a].waarde} staat op de tekening.`) : a === 'A0' ? t('handmatig', 'Werk buiten de rijbaan: vul het 96b-figuurnummer in als de wegbeheerder dat eist.') : t('handmatig', 'Het 96b-figuurnummer is nog niet in de regelset ingevuld. Nijmegen eist het op de tekening: vul het met de hand in.'),
    't-hulpdiensten': ['A0', 'A1'].includes(a) ? t('voldaan', 'De weg blijft in beide richtingen open; de vrije doorgang staat in de opmerkingen op de tekening.')
      : a === 'A6' ? t('handmatig', 'Volledige afsluiting: teken de calamiteitenroute of de doorgang voor hulpdiensten in en leg het akkoord van de veiligheidsregio vast.')
        : t('handmatig', `Vrije doorgang ${fu.ruimte.restRijbaan} m staat op de tekening. Stem af met de hulpdiensten en vermeld hun akkoord.`),
    't-legenda': o.straatnaam.waarde ? t('voldaan', 'Legenda met alle gebruikte symbolen; straatnaam staat op de tekening.') : t('ontbreekt', 'Straatnaam ontbreekt in de omgevingsgegevens.'),
    't-noord-schaal': t('voldaan', 'Noordpijl, schaalbalk en ronde schaal in het tekenhoofd; PDF op A3 liggend.'),
    't-afwijkingen': fouten.length ? t('handmatig', `${fouten.length} eis(en) waaraan niet is voldaan staan als afwijking op de tekening en in de toelichting. Motiveer ze of los ze op: ${fouten.map((f) => f.titel).join(', ')}.`) : t('voldaan', 'Geen afwijkingen van de gehanteerde eisen.'),
    't-afplakken': t('handmatig', 'De opmerking over afdekken van strijdige bebording staat op de tekening. Welke bestaande borden het zijn, moet je op locatie vaststellen en intekenen.'),
    't-routecode': omleidingNodig ? t('handmatig', `Routenummer ${routeNummer(fu.fase)} staat op de omleidingsborden en de omleidingstekening. Stem het af met de wegbeheerder (Limburg letters, Amersfoort nummers) en gebruik dezelfde naam in Melvin.`) : t('n.v.t.', 'Geen omleiding.'),
    'a-termijn': fu.planning.start >= fu.planning.vroegsteStart ? t('voldaan', `Start ${datumKort(fu.planning.start)} ligt na de aanvraagtermijn van ${fu.planning.aanvraagtermijnDagen} dagen (vroegst ${datumKort(fu.planning.vroegsteStart)}).`) : t('ontbreekt', `Start ${datumKort(fu.planning.start)} ligt vóór de vroegst mogelijke start ${datumKort(fu.planning.vroegsteStart)} (aanvraagtermijn ${fu.planning.aanvraagtermijnDagen} dagen).`),
    'a-brl': !klant ? t('ontbreekt', 'Geen klant gekoppeld.') : klant.brl9101 ? t('voldaan', 'Uitvoerder heeft BRL 9101. Controleer of de wegbeheerder dit ook van aanvrager of tekenaar eist.') : t('handmatig', 'Uitvoerder heeft geen BRL 9101: vermeld het gecertificeerde bedrijf dat plaatst en, waar geëist, aanvraagt of tekent.'),
    'a-bewoners': t('handmatig', 'Bewonersbrief staat klaar in de uitvoer. Verstuur hem minimaal 2 weken vooraf (strengste gevonden eis) en voeg waar gevraagd een afschrift bij de aanvraag.'),
    'a-hulpdiensten-ov': t('handmatig', 'Partijen en termijnen staan in de toelichting. Leg het akkoord van hulpdiensten en vervoerder vast en voeg het bij.'),
    'a-247': klant?.calamiteitennummer ? t('voldaan', '24/7-nummer staat op voorblad, in toelichting en aanvraaggegevens.') : t('ontbreekt', '24/7-calamiteitennummer van de uitvoerder ontbreekt.'),
    'a-periode': fu.planning.start && fu.planning.eind ? t('voldaan', `${datumKort(fu.planning.start)} t/m ${datumKort(fu.planning.eind)}, ${fu.planning.kalenderdagen} kalenderdagen.`) : t('ontbreekt', 'Periode ontbreekt.'),
    'a-contact': (() => {
      const m = ontbrekend([['bedrijf', klant?.bedrijf], ['contactpersoon', klant?.contactpersoon], ['telefoon', klant?.telefoon], ['e-mail', klant?.email], ['opsteller', project.opsteller]]);
      return m.length ? t('ontbreekt', `Niet ingevuld: ${m.join(', ')}.`) : t('voldaan', 'Contactgegevens van uitvoerder en opsteller staan in de toelichting.');
    })(),
    'a-onderbouwing': project.intake.omschrijving.trim() ? t('voldaan', 'Omschrijving van het werk, gekozen maatregel en afgewogen alternatieven staan in de toelichting.') : t('ontbreekt', 'Omschrijving van het werk ontbreekt in de intake.'),
    'a-regelaars': fu.symbolen.some((s) => s.type === 'verkeersregelaar') ? t('voldaan', 'De reden voor de inzet van verkeersregelaars staat in de toelichting.') : t('n.v.t.', 'Geen verkeersregelaars in deze fase.'),
    'a-ophetwerk': t('voldaan', 'Staat in de toelichting en in de controlechecklist.'),
    'a-wijzigingen': t('voldaan', 'Staat in de toelichting.'),
    'a-instandhouding': t('voldaan', 'Dagelijkse controle en herstel staan in de toelichting en in de controlechecklist.'),
  };
  return PLANEISEN.map((eis) => ({ eis, ...(oordeel[eis.id] ?? t('handmatig', 'Handmatig controleren.')) }));
}

export function planeisenTelling(toets: PlaneisToets[]) {
  return {
    voldaan: toets.filter((x) => x.status === 'voldaan' || x.status === 'n.v.t.').length,
    ontbreekt: toets.filter((x) => x.status === 'ontbreekt').length,
    handmatig: toets.filter((x) => x.status === 'handmatig').length,
    totaal: toets.length,
  };
}
