import { crowNummer, crowStatusTelling, CROW96B_EDITIE } from './crow96b';
import { SNELHEIDSPARAMETERS_NOTITIE } from './profiel/landelijk';
import { maatregel } from './maatregelen';
import { PROFIEL_LABELS, waarden } from './profiel/resolve';
import type { FaseUitwerking, PlanUitwerking } from './plan';
import type { Klant, Project } from './types';
import { werktype } from './werktypes';
import { WEGBEHEERDER_NAMEN } from './omgeving';

const m = (x: number) => `${x.toFixed(2).replace('.', ',')} m`;
const datumNL = (s: string) => (s ? new Date(s + 'T00:00:00Z').toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '-');

export interface Sectie { kop: string; alineas: string[] }

/** Toelichting van 1 à 2 pagina's per fase. */
export function toelichting(project: Project, plan: PlanUitwerking, fu: FaseUitwerking): Sectie[] {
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
      `${w.naam}: ${project.intake.omschrijving.replace(/\.?$/, '.')} Werkmethode: ${project.intake.werkmethode || '-'}.`,
      ...(project.intake.opmerkingen ? [`Opmerkingen: ${project.intake.opmerkingen}`] : []),
      `Locatie: ${o.straatnaam.waarde || project.intake.adres}${o.woonplaats.waarde ? ', ' + o.woonplaats.waarde : ''} (gemeente ${o.gemeente.waarde.naam || '-'}). Wegbeheerder: ${WEGBEHEERDER_NAMEN[o.wegbeheerder.waarde.soort] ?? 'onbekend'} ${o.wegbeheerder.waarde.naam}.`,
      `Fase ${fu.fase.naam}: werkvak ${Math.round(fu.werkvakLengte)} m lang en ${m(fu.fase.werkvakBreedte)} breed in ${fu.fase.positie}, ${fu.fase.zijde === 'midden' ? 'midden op de weg' : fu.fase.zijde === 'links' ? 'linkerzijde' : 'rechterzijde'} (gezien in tekenrichting). Periode ${datumNL(fu.planning.start)} t/m ${datumNL(fu.planning.eind)}, werktijden ${project.intake.werktijden}.`,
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

export interface Stakeholder { partij: string; reden: string; wanneer: string }

export function stakeholders(plan: PlanUitwerking, fu: FaseUitwerking, klant: Klant | null): Stakeholder[] {
  const o = plan.omgeving;
  const pw = waarden(plan.profiel);
  const l: Stakeholder[] = [
    { partij: `Wegbeheerder: ${o.wegbeheerder.waarde.naam || o.gemeente.waarde.naam || 'onbekend'}`, reden: 'Toestemming/melding verkeersmaatregel', wanneer: `${fu.planning.aanvraagtermijnDagen} dagen vooraf via ${pw.loket.naam}` },
    { partij: 'Veiligheidsregio (brandweer, ambulance, politie)', reden: fu.keuze.auto === 'A6' || fu.keuze.auto === 'A5' ? 'Afsluiting/omleiding en vrije doorgang' : 'Melding werk en vrije doorgang', wanneer: 'Bij aanvraag; meestal via de wegbeheerder of Melvin' },
    { partij: 'Bewoners en bedrijven in en rond het werkvak', reden: 'Bereikbaarheid, parkeren, hinder', wanneer: 'Minimaal 1 week vooraf per brief' },
  ];
  if (o.bushaltes.length || o.busroute.waarde) l.push({ partij: 'OV-vervoerder (concessiehouder)', reden: 'Route of halte geraakt', wanneer: `${pw.ovAfstemmingTermijnDagen} dagen vooraf` });
  for (const s of o.scholen.filter((x) => x.afstand <= 300)) l.push({ partij: s.naam, reden: 'School/kinderopvang in de buurt: schoolroutes en brengen/halen', wanneer: '2 weken vooraf' });
  for (const s of o.gevoeligeObjecten.filter((x) => x.afstand <= 300)) l.push({ partij: s.naam, reden: `${s.soort}: bereikbaarheid`, wanneer: '2 weken vooraf' });
  if (fu.symbolen.some((s) => s.type === 'verkeerslicht')) l.push({ partij: 'Beheerder VRI / verkeerslichten in de omgeving', reden: 'Afstemming met bestaande regelingen', wanneer: 'Bij aanvraag' });
  if (klant) l.push({ partij: `Uitvoerder: ${klant.bedrijf}`, reden: `24/7 bereikbaar: ${klant.calamiteitennummer || 'ONTBREEKT'}`, wanneer: 'Gedurende het werk' });
  return l;
}

export function bewonersbrief(project: Project, plan: PlanUitwerking, fu: FaseUitwerking, klant: Klant | null): string {
  const o = plan.omgeving;
  const auto = maatregel(fu.keuze.auto)!;
  const gevolgen: string[] = [];
  if (fu.keuze.auto === 'A6') gevolgen.push(`${o.straatnaam.waarde || 'De straat'} is in deze periode afgesloten voor autoverkeer. Volg de omleidingsborden.`);
  else if (fu.keuze.auto === 'A5') gevolgen.push('De straat is in één richting afgesloten. Volg de omleidingsborden.');
  else if (fu.keuze.auto !== 'A0') gevolgen.push(`Er geldt een tijdelijke verkeersmaatregel: ${auto.naam.toLowerCase()}. Houd rekening met enige vertraging.`);
  if (fu.keuze.voet === 'V3') gevolgen.push('Voetgangers worden gevraagd aan de overzijde te lopen.');
  if (fu.keuze.voet === 'V2') gevolgen.push('Voetgangers lopen via een tijdelijk, afgeschermd voetpad.');
  if (fu.pakket.extra.some((e) => e.code === 'E1') || fu.symbolen.some((x) => x.code === 'E1')) gevolgen.push('Langs het werk geldt een tijdelijk parkeerverbod.');
  if (project.intake.bereikbaarheid.geblokkeerdeInritten > 0) gevolgen.push('Uw in- of uitrit kan tijdelijk geblokkeerd zijn. De uitvoerder stemt dit vooraf met u af en zorgt waar nodig voor een loopplank of rijplaat.');
  if (!gevolgen.length) gevolgen.push('Het werk vindt naast de rijbaan plaats. U kunt de straat blijven gebruiken.');
  return [
    `Onderwerp: werkzaamheden ${o.straatnaam.waarde || project.intake.adres}${o.woonplaats.waarde ? ', ' + o.woonplaats.waarde : ''}`,
    '',
    'Beste bewoner, beste ondernemer,',
    '',
    `Van ${datumNL(fu.planning.start)} tot en met ${datumNL(fu.planning.eind)} voert ${klant?.bedrijf ?? 'de aannemer'} werkzaamheden uit bij u in de straat: ${werktype(project.intake.werktypeId).naam.toLowerCase()}. ${project.intake.omschrijving.replace(/\.?$/, '.')}`,
    '',
    'Wat merkt u ervan?',
    ...gevolgen.map((g) => '- ' + g),
    '- Hulpdiensten kunnen u altijd bereiken.',
    '',
    `Werktijden: ${project.intake.werktijden === 'dag' ? 'op werkdagen overdag' : project.intake.werktijden === 'nacht' ? 'in de nacht' : project.intake.werktijden}. Bij slecht weer kan de planning verschuiven.`,
    '',
    'Vragen?',
    `Neem contact op met ${klant?.contactpersoon || 'de uitvoerder'}${klant?.telefoon ? ', telefoon ' + klant.telefoon : ''}${klant?.email ? ', e-mail ' + klant.email : ''}. Bij calamiteiten (24 uur per dag): ${klant?.calamiteitennummer || '[calamiteitennummer]'}.`,
    '',
    'Wij danken u voor uw begrip.',
    '',
    'Met vriendelijke groet,',
    klant?.bedrijf ?? '[uitvoerder]',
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
      verkeersbesluitNodig: f.planning.conflicten.some((c) => c.soort === 'verkeersbesluit'),
    })),
    bijlagen: ['Verkeersplan (PDF, tekeningenset en toelichting)'],
  };
}

export function checklistUitvoering(fu: FaseUitwerking): string[] {
  return [
    'Vóór plaatsen: toestemming wegbeheerder en eventueel verkeersbesluit aanwezig op locatie.',
    'Bewoners, bedrijven en hulpdiensten geïnformeerd.',
    'Plaatsen in volgorde van de rijrichting: eerst voorwaarschuwing, dan geleiding, dan afzetting werkvak.',
    'Plaatsen en verwijderen alleen binnen de werkbare uren.',
    'Borden niet eerder plaatsen dan toegestaan; bestaande strijdige borden afdekken.',
    ...fu.materiaal.map((r) => `Aanwezig: ${r.aantal} ${r.eenheid} ${r.omschrijving}${r.code ? ` (${r.code})` : ''}.`),
    `Vrije doorgang gecontroleerd: rijbaan ${fu.ruimte.restRijbaan.toFixed(2).replace('.', ',')} m, trottoir ${fu.ruimte.voet.rest.toFixed(2).replace('.', ',')} m.`,
    'Bakens en kegels met klasse III-reflectie; signaalkleding oranjerood.',
    'Verlichting werkt bij duisternis (bakenlampen, flitslichten).',
    'Dagelijkse schouw: materiaal op positie, niet omgewaaid, borden leesbaar.',
    'Na afloop: alles verwijderd uiterlijk de eerstvolgende werkdag; afgedekte borden weer zichtbaar.',
    `CROW-referentie maatregel: ${maatregel(fu.keuze.auto)?.crowReferentie}; ${crowNummer(fu.keuze.auto)}.`,
  ];
}
