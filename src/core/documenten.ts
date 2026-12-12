import { crowNummer, crowStatusTelling, CROW96B_EDITIE, snelheidsKlasse } from './crow96b';
import { SNELHEIDSPARAMETERS_NOTITIE } from './profiel/landelijk';
import { maatregel } from './maatregelen';
import { PROFIEL_LABELS, waarden } from './profiel/resolve';
import type { FaseUitwerking, PlanUitwerking } from './plan';
import type { Fase, Klant, Project } from './types';
import { afstandTekst, routeRegel } from './omleiding';
import { lengteWGS } from './geo';
import { werktype } from './werktypes';
import { WEGBEHEERDER_NAMEN } from './omgeving';

const m = (x: number) => `${x.toFixed(2).replace('.', ',')} m`;
const datumNL = (s: string) => (s ? new Date(s + 'T00:00:00Z').toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '-');

export interface Sectie { kop: string; alineas: string[] }

/** Toelichting van 1 à 2 pagina's per fase. */
export function toelichting(project: Project, plan: PlanUitwerking, fu: FaseUitwerking, klant: Klant | null = null): Sectie[] {
  const o = plan.omgeving;
  const r = fu.ruimte;
  const w = werktype(project.intake.werktypeId);
  const pw = waarden(plan.profiel);
  const auto = maatregel(fu.keuze.auto)!;
  const fiets = maatregel(fu.keuze.fiets)!;
  const voet = maatregel(fu.keuze.voet)!;
  const alternatieven = fu.pakket.auto.filter((k) => k.maatregel.id !== fu.keuze.auto && k.maatregel.id !== 'A0');
  const afgeleid = Object.entries(plan.profiel).filter(([, v]) => v.status !== 'geverifieerd' && v.laag !== 'gebied');
  const s: Sectie[] = [];
  s.push({
    kop: 'Werk en locatie',
    alineas: [
      `${w.naam}: ${project.intake.omschrijving} Werkmethode: ${project.intake.werkmethode || '-'}.`,
      `Locatie: ${o.straatnaam.waarde || project.intake.adres}${o.woonplaats.waarde ? ', ' + o.woonplaats.waarde : ''} (gemeente ${o.gemeente.waarde.naam || '-'}). Wegbeheerder: ${WEGBEHEERDER_NAMEN[o.wegbeheerder.waarde.soort] ?? 'onbekend'} ${o.wegbeheerder.waarde.naam}.`,
      `Fase ${fu.fase.naam}: werkvak ${Math.round(fu.werkvakLengte)} m lang en ${m(fu.fase.werkvakBreedte)} breed in ${fu.fase.positie}, ${fu.fase.zijde} zijde. Periode ${datumNL(fu.planning.start)} t/m ${datumNL(fu.planning.eind)}, werktijden ${project.intake.werktijden}.`,
    ],
  });
  s.push({
    kop: 'Wegsituatie',
    alineas: [
      `${o.binnenBebouwdeKom.waarde ? 'Binnen' : 'Buiten'} de bebouwde kom, ${o.wegcategorie.waarde}, maximumsnelheid ${o.maxSnelheid.waarde} km/u${o.maxSnelheid.bron === 'geschat' ? ' (geschat)' : ''}. Intensiteit ca. ${o.intensiteitMvtPerUur.waarde} mvt/u in het maatgevende uur${o.intensiteitMvtPerUur.bron === 'geschat' ? ' (kental)' : ''}.`,
      `Profiel: rijbaan ${m(o.profiel.rijbaanBreedte.waarde)}, trottoir ${m(o.profiel.trottoirBreedte.waarde)}, fietsvoorziening ${o.profiel.fietsvoorziening.waarde}${o.profiel.fietspadBreedte.waarde ? ' ' + m(o.profiel.fietspadBreedte.waarde) : ''}, parkeerstrook ${m(o.profiel.parkeerstrookBreedte.waarde)}.`,
      [
        o.bushaltes.length ? `Bushaltes binnen 300 m: ${o.bushaltes.map((h) => `${h.naam} (${Math.round(h.afstand)} m)`).join(', ')}.` : 'Geen bushaltes binnen 300 m gevonden.',
        o.scholen.length ? `Scholen/kinderopvang binnen 300 m: ${o.scholen.map((h) => `${h.naam} (${Math.round(h.afstand)} m)`).join(', ')}.` : '',
        o.gevoeligeObjecten.length ? `Gevoelige objecten: ${o.gevoeligeObjecten.map((h) => `${h.naam} (${h.soort}, ${Math.round(h.afstand)} m)`).join(', ')}.` : '',
      ].filter(Boolean).join(' '),
    ],
  });
  s.push({
    kop: 'Gekozen maatregel en onderbouwing',
    alineas: [
      `Autoverkeer: ${auto.naam}. ${auto.beschrijving}`,
      `Fietsers: ${fiets.naam}. ${fiets.beschrijving}`,
      `Voetgangers: ${voet.naam}. ${voet.beschrijving}`,
      `Ruimte: inname rijbaan ${m(r.rijbaan.inname)} inclusief veiligheidsruimte ${m(r.veiligheidsruimte)}; resterende rijbaan ${m(r.restRijbaan)}. Resterend trottoir ${m(r.voet.rest)}, resterende fietsvoorziening ${m(r.fiets.rest)}.`,
      ...fu.pakket.extra.map((e) => `Aanvullend: ${e.omschrijving}`),
      `CROW-referentie: ${auto.crowReferentie}; ${crowNummer(auto.id)}.`,
      (() => { const t = crowStatusTelling(); return t.teVerifieren + t.openbareBron > 0
        ? `Maatvoering volgens de CROW 96b-regelset van de app; ${t.openbareBron} waarden komen uit openbare gemeentelijke handboeken die naar 96b verwijzen en ${t.teVerifieren} zijn nog plaatshouder. Geen van beide is getoetst aan ${CROW96B_EDITIE} zelf.`
        : `Maatvoering getoetst aan ${CROW96B_EDITIE}.`; })(),
    ],
  });
  if (fu.fase.omleiding.length >= 2) s.push({ kop: 'Omleiding', alineas: omleidingAlineas(fu.fase) });
  const regelaars = fu.symbolen.filter((x) => x.type === 'verkeersregelaar').length;
  if (regelaars) s[s.length - 1].alineas.push(`Verkeersregelaars: ${regelaars} post(en), aan weerszijden van het werkvak, om het verkeer per richting over de ene rijstrook te laten. Reden: de resterende rijbaan van ${m(r.restRijbaan)} is te smal voor tweerichtingsverkeer${fu.keuze.auto === 'A4' ? ' en het werk is te kort of te wisselend voor een verkeerslichtinstallatie' : ''}.`);
  s.push({
    kop: 'Afgewogen alternatieven',
    alineas: alternatieven.length
      ? alternatieven.map((k) => `${k.maatregel.naam}: ${k.haalbaar ? 'haalbaar' : 'niet haalbaar'}. ${k.redenen.join(' ')}${k.nadelen.length ? ' Nadelen: ' + k.nadelen.join(', ').toLowerCase() + '.' : ''}`)
      : ['Geen alternatieven nodig; het werk heeft geen invloed op de rijbaan.'],
  });
  const fouten = fu.controles.filter((c) => c.status === 'fout');
  const waarsch = fu.controles.filter((c) => c.status === 'waarschuwing');
  s.push({
    kop: 'Toets aan eisen',
    alineas: [
      `Hulpdiensten: vrije doorgang ${m(pw.hulpdienstVrijeBreedte)} breed en ${m(pw.hulpdienstVrijeHoogte)} hoog. Voetgangers minimaal ${m(pw.voetgangerMinBreedte)}. Aanvraagtermijn ${fu.planning.aanvraagtermijnDagen} dagen, vroegst mogelijke start ${datumNL(fu.planning.vroegsteStart)}.`,
      fouten.length ? `Niet voldaan: ${fouten.map((f) => `${f.titel} (${f.toelichting})`).join('; ')}.` : 'Alle harde eisen zijn voldaan.',
      waarsch.length ? `Aandachtspunten: ${waarsch.map((f) => `${f.titel}: ${f.toelichting}`).join(' ')}` : '',
    ].filter(Boolean),
  });
  const omleiding = ['A5', 'A6'].includes(fu.keuze.auto) || fu.keuze.fiets === 'F4';
  s.push({
    kop: 'Contact, communicatie en afstemming',
    alineas: [
      `Uitvoerder: ${klant?.bedrijf || '-'}, contactpersoon ${klant?.contactpersoon || '-'}, telefoon ${klant?.telefoon || '-'}, e-mail ${klant?.email || '-'}. Bij calamiteiten 24 uur per dag bereikbaar op ${klant?.calamiteitennummer || '[ontbreekt]'}. Opsteller van dit plan: ${project.opsteller || '-'}.`,
      `Verkeersmaatregelen worden geplaatst door ${klant?.brl9101 ? `${klant.bedrijf} (BRL 9101-gecertificeerd)` : 'een BRL 9101-gecertificeerd bedrijf; naam bij de aanvraag opgeven'}.`,
      'Bewoners en bedrijven aan en rond het werkvak krijgen vooraf een brief met begin en einde van het werk, de bereikbaarheid, de betrokken straten en de contactpersoon. Dit plan gaat uit van 2 weken vooraf; hanteert de wegbeheerder een andere termijn, dan geldt die.',
      `Hulpdiensten${o.bushaltes.length || o.busroute.waarde ? ', de OV-vervoerder' : ''} en de afvalinzamelaar worden vóór de aanvraag geïnformeerd; hun akkoord wordt bij de aanvraag gevoegd waar de wegbeheerder dat eist.`,
      omleiding ? 'De code van de omleidingsroute (letter of nummer) wordt met de wegbeheerder afgesproken en krijgt in Melvin dezelfde naam als op de borden.' : 'Er is geen omleiding nodig: het verkeer blijft langs het werkvak rijden.',
    ],
  });
  s.push({
    kop: 'Uitvoering, toezicht en wijzigingen',
    alineas: [
      'De goedgekeurde tekening en de toestemming van de wegbeheerder zijn (digitaal) op het werk aanwezig.',
      'De maatregelen worden dagelijks gecontroleerd, ook buiten werktijd en in het weekend. Omgewaaid of verplaatst materiaal wordt direct hersteld, uiterlijk binnen twee uur na melding.',
      'Bestaande borden en bewegwijzering die strijdig zijn met de tijdelijke maatregel worden afgedekt en na afloop weer zichtbaar gemaakt.',
      'Wijzigingen in tekening, maatregel, fasering of periode worden eerst aan de wegbeheerder voorgelegd.',
    ],
  });
  s.push({
    kop: 'Risico’s en aannames',
    alineas: [
      ...fu.pakket.aandachtspunten,
      SNELHEIDSPARAMETERS_NOTITIE,
      afgeleid.length
        ? `De volgende lokale regels zijn niet door de wegbeheerder bevestigd en zijn als aanname gehanteerd: ${afgeleid.slice(0, 12).map(([k, v]) => `${PROFIEL_LABELS[k as keyof typeof PROFIEL_LABELS]} (${v.laagNaam}, ${v.status})`).join('; ')}${afgeleid.length > 12 ? '; en meer' : ''}.`
        : 'Alle gebruikte lokale regels zijn geverifieerd.',
    ],
  });
  return s;
}

/** Beschrijving van de omleiding voor de toelichting: routes, afweging voor vrachtverkeer en uitgangspunten. */
export function omleidingAlineas(fase: Fase): string[] {
  const a = fase.omleidingAdvies;
  if (!a) return [`De omleidingsroute is met de hand getekend, lengte ca. ${afstandTekst(lengteWGS(fase.omleiding))}. Vrije hoogte en breedte, gewichtsbeperkingen en andere werken op de route zijn door de opsteller te controleren.`];
  return [
    ...a.routes.map((r) => `${routeRegel(r)} ${r.beslispunten} beslispunten met omleidingsborden.`),
    a.vrachtReden,
    ...[...new Set(a.routes.flatMap((r) => r.aandacht))].map((x) => `Aandachtspunt: ${x}`),
    ...a.waarschuwingen,
    ...a.uitgangspunten,
    `De routes zijn automatisch bepaald (bron: ${a.bron}) en door de opsteller te controleren op de tekening.`,
  ];
}

export interface Stakeholder { partij: string; reden: string; wanneer: string }

export function stakeholders(plan: PlanUitwerking, fu: FaseUitwerking, klant: Klant | null): Stakeholder[] {
  const o = plan.omgeving;
  const pw = waarden(plan.profiel);
  const l: Stakeholder[] = [
    { partij: `Wegbeheerder: ${o.wegbeheerder.waarde.naam || o.gemeente.waarde.naam || 'onbekend'}`, reden: 'Toestemming/melding verkeersmaatregel', wanneer: `${fu.planning.aanvraagtermijnDagen} dagen vooraf via ${pw.loket.naam}` },
    { partij: 'Veiligheidsregio (brandweer, ambulance, politie)', reden: fu.keuze.auto === 'A6' || fu.keuze.auto === 'A5' ? 'Afsluiting/omleiding en vrije doorgang' : 'Melding werk en vrije doorgang', wanneer: 'Bij aanvraag; meestal via de wegbeheerder of Melvin' },
    { partij: 'Bewoners en bedrijven in en rond het werkvak', reden: 'Bereikbaarheid, parkeren, hinder', wanneer: 'Minimaal 2 weken vooraf per brief (lokaal 2 werkdagen tot 2 weken)' },
  ];
  if (['A5', 'A6'].includes(fu.keuze.auto) || plan.omgeving.adressenInWerkvak > 0) l.push({ partij: 'Afvalinzamelaar', reden: 'Bereikbaarheid van containers en inzamelroute', wanneer: 'Bij aanvraag' });
  if (o.bushaltes.length || o.busroute.waarde) l.push({ partij: 'OV-vervoerder (concessiehouder)', reden: 'Route of halte geraakt', wanneer: `${pw.ovAfstemmingTermijnDagen} dagen vooraf` });
  for (const s of o.scholen.filter((x) => x.afstand <= 300)) l.push({ partij: s.naam, reden: 'School/kinderopvang in de buurt: schoolroutes en brengen/halen', wanneer: '2 weken vooraf' });
  for (const s of o.gevoeligeObjecten.filter((x) => x.afstand <= 300)) l.push({ partij: s.naam, reden: `${s.soort}: bereikbaarheid`, wanneer: '2 weken vooraf' });
  if (fu.symbolen.some((s) => s.type === 'verkeerslicht')) l.push({ partij: 'Beheerder VRI / verkeerslichten in de omgeving', reden: 'Afstemming met bestaande regelingen', wanneer: 'Bij aanvraag' });
  if (klant) l.push({ partij: `Uitvoerder: ${klant.bedrijf}`, reden: `24/7 bereikbaar: ${klant.calamiteitennummer || 'ONTBREEKT'}`, wanneer: 'Gedurende het werk' });
  return l;
}

const datumMetDag = (s: string, metJaar = true) => (s
  ? new Date(s + 'T00:00:00Z').toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', ...(metJaar ? { year: 'numeric' } : {}), timeZone: 'UTC' })
  : '-');
const metPunt = (t: string) => { const x = t.trim(); return !x || /[.!?]$/.test(x) ? x : x + '.'; };

const WERKTIJD_TEKST: Record<string, string> = {
  dag: 'Op werkdagen, overdag',
  nacht: "In de avond en nacht",
  'dag+nacht': 'Overdag en in de nacht',
  weekend: 'In het weekend',
};

const BRIEF_AUTO: Record<string, (straat: string) => string> = {
  A0: () => 'Het werk vindt naast de rijbaan plaats. U kunt de straat gewoon blijven gebruiken.',
  A1: () => 'De rijbaan is ter hoogte van het werk smaller. Verkeer in beide richtingen kan blijven doorrijden.',
  A2: () => 'Langs het werk is één rijstrook beschikbaar. Verkeer uit beide richtingen rijdt om beurten; borden geven aan wie voorrang heeft.',
  A3: () => 'Langs het werk is één rijstrook beschikbaar. Tijdelijke verkeerslichten laten het verkeer om beurten door. Houd rekening met een korte wachttijd.',
  A4: () => 'Langs het werk is één rijstrook beschikbaar. Verkeersregelaars laten het verkeer om beurten door. Houd rekening met een korte wachttijd.',
  A5: (straat) => `${straat} is ter hoogte van het werk in één richting afgesloten. Verkeer in die richting wordt omgeleid; volg de gele borden.`,
  A6: (straat) => `${straat} is ter hoogte van het werk afgesloten voor autoverkeer. Volg de gele omleidingsborden.`,
};
const BRIEF_FIETS: Record<string, string> = {
  F1: 'Het fietspad is langs het werk smaller. U kunt er gewoon langs.',
  F2: 'Fietsers rijden langs het werk over de rijbaan.',
  F3: 'Fietsers rijden langs het werk over een tijdelijk, afgeschermd fietspad.',
  F4: 'Fietsers worden omgeleid. Volg de gele borden.',
};
const BRIEF_VOET: Record<string, string> = {
  V1: 'Het trottoir is langs het werk smaller, maar blijft begaanbaar.',
  V2: 'Voetgangers lopen langs het werk over een tijdelijk, afgeschermd voetpad.',
  V3: 'Het trottoir aan de kant van het werk is dicht. Voetgangers lopen aan de overkant van de straat.',
};

/** Inhoud van de bewonersbrief, los van de opmaak. De PDF (web/brief.ts) en de tekstversie gebruiken dezelfde inhoud. */
export interface BriefInhoud {
  afzender: { bedrijf: string; contactregel: string };
  datum: string;
  kenmerk: string;
  aan: string[];
  onderwerp: string;
  aanhef: string;
  inleiding: string[];
  /** Kerngegevens voor het kader bovenaan: wat, waar, wanneer, werktijden. */
  kern: { label: string; waarde: string }[];
  gevolgenKop: string;
  gevolgen: { label: string; tekst: string }[];
  kaart: {
    /** Tekst in het label bij het werkvak; de eerste regel is de kop. */
    label: string[];
    legenda: { soort: 'werkvak' | 'omleiding' | 'afsluiting'; tekst: string }[];
    bijschrift: string;
  };
  vragenKop: string;
  vragen: string[];
  calamiteiten: { label: string; nummer: string };
  slot: string[];
  ondertekening: string[];
}

export function bewonersbriefInhoud(project: Project, plan: PlanUitwerking, fu: FaseUitwerking, klant: Klant | null, vandaag?: string): BriefInhoud {
  const o = plan.omgeving;
  const w = werktype(project.intake.werktypeId);
  const bedrijf = klant?.bedrijf || '[uitvoerder]';
  const straat = o.straatnaam.waarde || project.intake.adres || 'De straat';
  const plaats = o.woonplaats.waarde;
  const waar = `${straat}${plaats ? ', ' + plaats : ''}`;
  const { start, eind } = fu.planning;
  const zelfdeJaar = start.slice(0, 4) === eind.slice(0, 4);
  const zelfdeMaand = start.slice(0, 7) === eind.slice(0, 7);
  const dagEnNummer = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', timeZone: 'UTC' });
  const periode = start === eind ? datumMetDag(start) : `${zelfdeMaand ? dagEnNummer(start) : datumMetDag(start, !zelfdeJaar)} t/m ${datumMetDag(eind)}`;
  const heeftOmleiding = fu.fase.omleiding.length >= 2;

  const gevolgen: BriefInhoud['gevolgen'] = [];
  const auto = BRIEF_AUTO[fu.keuze.auto]?.(straat) ?? `Er geldt een tijdelijke verkeersmaatregel: ${maatregel(fu.keuze.auto)?.naam.toLowerCase() ?? 'zie de borden ter plaatse'}.`;
  gevolgen.push({ label: 'Met de auto', tekst: auto + (heeftOmleiding && (fu.keuze.auto === 'A5' || fu.keuze.auto === 'A6') ? ' De omleidingsroute staat op de kaart.' : '') });
  if (BRIEF_FIETS[fu.keuze.fiets]) gevolgen.push({ label: 'Met de fiets', tekst: BRIEF_FIETS[fu.keuze.fiets] });
  if (BRIEF_VOET[fu.keuze.voet]) gevolgen.push({ label: 'Te voet', tekst: BRIEF_VOET[fu.keuze.voet] });
  if (fu.pakket.extra.some((e) => e.code === 'E1')) gevolgen.push({ label: 'Parkeren', tekst: 'Langs het werk geldt een tijdelijk parkeerverbod. Let op de borden en parkeer uw auto in deze periode ergens anders.' });
  if (project.intake.bereikbaarheid.geblokkeerdeInritten > 0) gevolgen.push({ label: 'Uw in- of uitrit', tekst: `Uw in- of uitrit kan tijdelijk geblokkeerd zijn${project.intake.bereikbaarheid.maxDuurBlokkadeUren ? `, maximaal ${project.intake.bereikbaarheid.maxDuurBlokkadeUren} uur achter elkaar` : ''}. De uitvoerder stemt dit vooraf met u af en legt waar nodig een rijplaat of loopplank neer.` });
  gevolgen.push({ label: 'Hulpdiensten', tekst: 'Brandweer, ambulance en politie kunnen u altijd bereiken.' });

  const legenda: BriefInhoud['kaart']['legenda'] = [{ soort: 'werkvak', tekst: 'Hier wordt gewerkt' }];
  if (fu.keuze.auto === 'A6') legenda.push({ soort: 'afsluiting', tekst: 'Afgesloten voor autoverkeer' });
  if (heeftOmleiding) legenda.push({ soort: 'omleiding', tekst: 'Omleidingsroute' });

  const bereikbaar = [klant?.telefoon && `Telefoon: ${klant.telefoon}`, klant?.email && `E-mail: ${klant.email}`].filter(Boolean) as string[];
  return {
    afzender: { bedrijf, contactregel: [klant?.telefoon, klant?.email].filter(Boolean).join('  |  ') },
    datum: datumNL(vandaag ?? new Date().toISOString().slice(0, 10)),
    kenmerk: [project.projectnummer, plan.fasen.length > 1 ? `fase ${fu.fase.naam}` : ''].filter(Boolean).join(', '),
    aan: ['Aan de bewoners en ondernemers van', waar],
    onderwerp: `Werkzaamheden ${waar}`,
    aanhef: 'Beste bewoner, beste ondernemer,',
    inleiding: [
      `${start === eind ? `Op ${datumNL(start)}` : `Van ${datumNL(start)} tot en met ${datumNL(eind)}`} werkt ${bedrijf} bij u in de buurt. In deze brief leest u wat wij doen, waar dat is en wat u ervan merkt.`,
      metPunt(project.intake.omschrijving),
    ].filter(Boolean),
    kern: [
      { label: 'Wat', waarde: w.naam },
      { label: 'Waar', waarde: waar },
      { label: 'Wanneer', waarde: periode },
      { label: 'Werktijden', waarde: WERKTIJD_TEKST[project.intake.werktijden] ?? project.intake.werktijden },
    ],
    gevolgenKop: 'Wat merkt u ervan?',
    gevolgen,
    kaart: {
      label: ['Hier werken wij', start === eind ? datumNL(start) : `${zelfdeJaar ? datumNL(start).replace(/ \d{4}$/, '') : datumNL(start)} t/m ${datumNL(eind)}`],
      legenda,
      bijschrift: `Locatie van de werkzaamheden${heeftOmleiding ? ' en de omleidingsroute' : ''}.`,
    },
    vragenKop: 'Heeft u vragen?',
    vragen: [metPunt(`Neem dan contact op met ${klant?.contactpersoon || 'de uitvoerder van het werk'}${klant?.contactpersoon && klant.bedrijf ? ' van ' + klant.bedrijf : ''}`), ...bereikbaar],
    calamiteiten: { label: 'Bij calamiteiten, 24 uur per dag', nummer: klant?.calamiteitennummer || '[calamiteitennummer]' },
    slot: ['Bij slecht weer of onvoorziene omstandigheden kan de planning verschuiven. Wij doen ons best de overlast zo klein mogelijk te houden en danken u voor uw begrip.'],
    ondertekening: ['Met vriendelijke groet,', bedrijf],
  };
}

/** Tekstversie van de bewonersbrief (voor e-mail of eigen opmaak). */
export function bewonersbrief(project: Project, plan: PlanUitwerking, fu: FaseUitwerking, klant: Klant | null, vandaag?: string): string {
  const b = bewonersbriefInhoud(project, plan, fu, klant, vandaag);
  return [
    b.afzender.bedrijf,
    `${b.datum}${b.kenmerk ? ' | kenmerk ' + b.kenmerk : ''}`,
    '',
    ...b.aan,
    '',
    `Onderwerp: ${b.onderwerp}`,
    '',
    b.aanhef,
    '',
    ...b.inleiding.flatMap((a) => [a, '']),
    ...b.kern.map((k) => `${k.label}: ${k.waarde}`),
    '',
    b.gevolgenKop,
    ...b.gevolgen.map((g) => `- ${g.label}: ${g.tekst}`),
    '',
    b.vragenKop,
    ...b.vragen,
    `${b.calamiteiten.label}: ${b.calamiteiten.nummer}`,
    '',
    ...b.slot,
    '',
    ...b.ondertekening,
  ].join('\n');
}

/** Gegevens voor de aanvraag in Melvin of het gemeentelijk loket (velden zoals gangbaar in Melvin; niet officieel gekoppeld). */
export function aanvraaggegevens(project: Project, plan: PlanUitwerking, klant: Klant | null) {
  const o = plan.omgeving;
  const pw = waarden(plan.profiel);
  return {
    loket: pw.loket,
    project: { naam: project.naam, nummer: project.projectnummer, opsteller: project.opsteller, versie: project.versies.at(-1)?.nummer ?? 1 },
    aanvrager: klant ? { bedrijf: klant.bedrijf, contactpersoon: klant.contactpersoon, telefoon: klant.telefoon, calamiteitennummer24uur: klant.calamiteitennummer, email: klant.email, brl9101: klant.brl9101 } : null,
    locatie: { straat: o.straatnaam.waarde, woonplaats: o.woonplaats.waarde, gemeente: o.gemeente.waarde.naam, wegbeheerder: o.wegbeheerder.waarde.naam, adres: project.intake.adres },
    werk: { soort: werktype(project.intake.werktypeId).naam, omschrijving: project.intake.omschrijving, klicMeldnummer: project.intake.klicMeldnummer, instemmingsbesluit: project.intake.instemmingsbesluitNummer },
    fasen: plan.fasen.map((f) => ({
      naam: f.fase.naam,
      start: f.planning.start,
      eind: f.planning.eind,
      werktijden: project.intake.werktijden,
      hinderklasse: f.keuze.auto === 'A6' ? 'afsluiting' : f.keuze.auto === 'A5' ? 'afsluiting één richting' : f.keuze.auto === 'A0' ? 'geen invloed rijbaan' : 'rijstrookbeperking',
      maatregel: { auto: maatregel(f.keuze.auto)?.naam, fiets: maatregel(f.keuze.fiets)?.naam, voet: maatregel(f.keuze.voet)?.naam },
      werkvak: { type: 'LineString', coordinates: f.fase.werkvak },
      omleiding: f.fase.omleiding.length >= 2 ? { type: 'LineString', coordinates: f.fase.omleiding } : null,
      omleidingen: (f.fase.omleidingAdvies?.routes ?? []).map((r) => ({ doelgroep: r.doelgroep, richting: r.richtingTekst, lengteMeter: r.lengte, route: { type: 'LineString', coordinates: r.lijn } })),
      verkeersbesluitNodig: f.planning.conflicten.some((c) => c.soort === 'verkeersbesluit'),
    })),
    bijlagen: ['Verkeersplan (PDF, tekeningenset en toelichting)'],
  };
}

export function checklistUitvoering(fu: FaseUitwerking): string[] {
  return [
    'Vóór plaatsen: goedgekeurde tekening, toestemming wegbeheerder en eventueel verkeersbesluit (digitaal) aanwezig op locatie.',
    'Bewoners, bedrijven en hulpdiensten geïnformeerd.',
    'Plaatsen in volgorde van de rijrichting: eerst voorwaarschuwing, dan geleiding, dan afzetting werkvak.',
    'Plaatsen en verwijderen alleen binnen de werkbare uren.',
    'Borden niet eerder plaatsen dan toegestaan; bestaande strijdige borden afdekken.',
    ...fu.materiaal.map((r) => `Aanwezig: ${r.aantal} ${r.eenheid} ${r.omschrijving}${r.code ? ` (${r.code})` : ''}.`),
    `Vrije doorgang gecontroleerd: rijbaan ${fu.ruimte.restRijbaan.toFixed(2).replace('.', ',')} m, trottoir ${fu.ruimte.voet.rest.toFixed(2).replace('.', ',')} m.`,
    'Bakens en kegels minimaal klasse III-reflectie; signaalkleding fluorescerend oranje-rood (klasse 2 of 3), verkeersregelaars in de wettelijke geel/oranje hes.',
    'Verlichting werkt bij duisternis (bakenlampen, flitslichten).',
    'Dagelijkse schouw, ook buiten werktijd: materiaal op positie, niet omgewaaid, borden leesbaar; herstel binnen twee uur.',
    'Wijziging nodig? Eerst voorleggen aan de wegbeheerder.',
    'Na afloop: alles verwijderd uiterlijk de eerstvolgende werkdag; afgedekte borden weer zichtbaar.',
    `CROW-referentie maatregel: ${maatregel(fu.keuze.auto)?.crowReferentie}; ${crowNummer(fu.keuze.auto)}.`,
  ];
}

/** Maatvoering in langsrichting voor op de tekening: lengtes en afstanden van borden tot het werkvak. */
export function maatvoeringLangs(plan: PlanUitwerking, fu: FaseUitwerking): string[] {
  const k = snelheidsKlasse(plan.omgeving.maxSnelheid.waarde);
  const codes = new Set(fu.symbolen.filter((x) => x.type === 'bord').map((x) => x.code));
  const d = k.voorwaarschuwingAfstand.waarde;
  const out = [`Lengte werkvak: ${Math.round(fu.werkvakLengte)} m`];
  if (codes.has('J16')) out.push(`J16 op ${d} m vóór het werkvak`);
  if (codes.has('A1')) out.push(`A1 op ${Math.round(d * 0.66)} m`);
  if (codes.has('J17')) out.push(`J17 op ${Math.round(d * 0.33)} m`);
  if (fu.ruimte.werkInRijbaan) out.push(`Invoeging ${k.taperLengte.waarde} m, bakens om de ${String(k.bakenAfstandInvoeging.waarde).replace('.', ',')} m; langs het werkvak om de ${k.bakenAfstandLangs.waarde} m`);
  return out;
}

/** Opmerkingen voor op de maatregeltekening (vast blok, zoals gangbaar op verkeersplannen). */
export function tekeningOpmerkingen(plan: PlanUitwerking, fu: FaseUitwerking): string[] {
  const pw = waarden(plan.profiel);
  const fouten = fu.controles.filter((c) => c.status === 'fout' && ['ruimte', 'hulpdiensten', 'voetgangers', 'fietsers'].includes(c.categorie));
  const a = fu.keuze.auto;
  return [
    'Plaatsing volgens CROW 96b en de richtlijn van de wegbeheerder.',
    'Strijdige bestaande RVV-borden afdekken (afplakken of wegdraaien); strijdige bewegwijzering afdekken als het werk langer dan 24 uur duurt. Na afloop weer zichtbaar maken.',
    'Borden staan vergroot naast de weg; de stip aan de aanhaallijn is de plaats van het bord. Die plaats is indicatief, definitieve plaats in het werk bepalen. Geen borden aan lichtmasten.',
    'Verkeersborden retroreflecterend klasse III; geleidebakens 1,0 m hoog.',
    a === 'A6' ? `Hulpdiensten: doorgang van ${m(pw.hulpdienstVrijeBreedte)} breed en ${m(pw.hulpdienstVrijeHoogte)} hoog regelen of de omleiding melden bij de veiligheidsregio.`
      : `Hulpdiensten: vrije doorgang ${m(a === 'A0' ? fu.ruimte.rijbaan.origineel : fu.ruimte.restRijbaan)} (eis ${m(pw.hulpdienstVrijeBreedte)} breed, ${m(pw.hulpdienstVrijeHoogte)} hoog).`,
    `CROW 96b-figuur: ${crowNummer(a).startsWith('CROW') ? '........ (in te vullen)' : crowNummer(a)}.`,
    fouten.length ? `Afwijkingen van de gehanteerde eisen: ${fouten.map((f) => `${f.titel} (${f.toelichting})`).join('; ')}.` : 'Geen afwijkingen van de gehanteerde eisen.',
  ];
}
