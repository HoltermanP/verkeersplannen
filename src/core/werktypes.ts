import type { Intake, Werkpositie, WerktijdType } from './types';

/** Intakesjablonen per type werk. Velden worden voor-ingevuld; de klant of ingenieur past aan. */
export interface Werktype {
  id: string;
  naam: string;
  omschrijving: string;
  positie: Werkpositie;
  werkvakBreedte: number;
  werkvakLengte: number;
  duurWerkdagen: number;
  werktijden: WerktijdType;
  werkmethode: string;
  materieel: string;
  graafwerk: boolean;
  metersPerDag?: number;
  vragen: string[]; // extra intakevragen voor dit type
}

export const WERKTYPES: Werktype[] = [
  {
    id: 'huisaansluiting-trottoir',
    naam: 'Huisaansluiting in trottoir',
    omschrijving: 'Aanleggen of vervangen van een huisaansluiting (gas, water, elektra, data) met een korte sleuf in het trottoir.',
    positie: 'trottoir', werkvakBreedte: 1.2, werkvakLengte: 8, duurWerkdagen: 1, werktijden: 'dag',
    werkmethode: 'Open ontgraving handmatig/minigraver, aansluiten, aanvullen en bestraten',
    materieel: 'Minigraver, bestelbus, aanhanger met zand', graafwerk: true,
    vragen: ['Wordt de rijbaan of de parkeerstrook ook gebruikt voor materieel?', 'Is de woning tijdens het werk bereikbaar?'],
  },
  {
    id: 'sleuf-trottoir',
    naam: 'Sleuf in trottoir',
    omschrijving: 'Kabel- of leidingwerk in een sleuf in het trottoir over een langere lengte.',
    positie: 'trottoir', werkvakBreedte: 1.5, werkvakLengte: 100, duurWerkdagen: 10, werktijden: 'dag', metersPerDag: 25,
    werkmethode: 'Sleuf graven met minigraver, kabel/leiding leggen, aanvullen, bestraten; werkvak schuift mee',
    materieel: 'Minigraver, kraakwagen of vrachtwagen voor afvoer, bestelbussen', graafwerk: true,
    vragen: ['Hoeveel meter per dag?', 'Blijft de sleuf ’s nachts open (afgedekt met loopplaten)?'],
  },
  {
    id: 'sleuf-berm',
    naam: 'Sleuf in berm',
    omschrijving: 'Kabel- of leidingwerk in de berm naast de rijbaan, meestal buiten de bebouwde kom.',
    positie: 'berm', werkvakBreedte: 2.0, werkvakLengte: 200, duurWerkdagen: 10, werktijden: 'dag', metersPerDag: 60,
    werkmethode: 'Sleuf graven of ploegen in de berm; aanvoer vanaf de rijbaan',
    materieel: 'Graafmachine op rupsen of banden, kipper', graafwerk: true,
    vragen: ['Staat materieel tijdens het werk op de rijbaan?', 'Wat is de afstand van het werk tot de kant van de rijbaan?'],
  },
  {
    id: 'sleuf-rijbaan',
    naam: 'Sleuf in rijbaan',
    omschrijving: 'Kabel- of leidingwerk in de rijbaan, inclusief herstel van de verharding.',
    positie: 'rijbaan', werkvakBreedte: 2.5, werkvakLengte: 50, duurWerkdagen: 5, werktijden: 'dag', metersPerDag: 20,
    werkmethode: 'Zagen, opbreken, sleuf graven, leggen, aanvullen, tijdelijk/definitief herstel',
    materieel: 'Graafmachine, zaagmachine, vrachtwagen, wals', graafwerk: true,
    vragen: ['Moet de sleuf de hele rijbaan oversteken (fasering per helft)?', 'Is ’s nachts rijden over rijplaten mogelijk?'],
  },
  {
    id: 'gestuurde-boring',
    naam: 'Gestuurde boring',
    omschrijving: 'Horizontaal gestuurde boring met in- en uittredeput; werkvak bij de boorstelling.',
    positie: 'berm', werkvakBreedte: 3.0, werkvakLengte: 25, duurWerkdagen: 3, werktijden: 'dag',
    werkmethode: 'Boorstelling bij intredepunt, uittredeput aan de overzijde, intrekken buis',
    materieel: 'Boorstelling, mixer/bentoniet, vrachtwagen, graafmachine', graafwerk: true,
    vragen: ['Waar staan boorstelling en uittredeput?', 'Hoe lang is de buis die op straat wordt uitgelegd?'],
  },
  {
    id: 'kast-plaatsen',
    naam: 'Kast plaatsen',
    omschrijving: 'Plaatsen of vervangen van een kast (verdeelkast, glasvezelkast, laadpaal).',
    positie: 'trottoir', werkvakBreedte: 2.0, werkvakLengte: 6, duurWerkdagen: 2, werktijden: 'dag',
    werkmethode: 'Uitgraven, fundatie, kast hijsen, aansluiten, herstel bestrating',
    materieel: 'Vrachtwagen met kraan, minigraver', graafwerk: true,
    vragen: ['Staat de kraanwagen op de rijbaan of parkeerstrook?'],
  },
  {
    id: 'asfalt',
    naam: 'Asfaltwerk',
    omschrijving: 'Frezen en asfalteren van de rijbaan of een deel ervan.',
    positie: 'rijbaan', werkvakBreedte: 3.5, werkvakLengte: 150, duurWerkdagen: 3, werktijden: 'dag',
    werkmethode: 'Frezen, kleeflaag, asfalteren, walsen; afkoeltijd voor vrijgave',
    materieel: 'Freesmachine, asfaltspreidmachine, walsen, vrachtwagens', graafwerk: false,
    vragen: ['Wordt de hele breedte tegelijk gedaan?', 'Is nachtwerk mogelijk?'],
  },
  {
    id: 'kraan-hoogwerker',
    naam: 'Kraan of hoogwerker',
    omschrijving: 'Hijswerk of werk op hoogte met materieel dat op de rijbaan of het trottoir staat.',
    positie: 'rijbaan', werkvakBreedte: 3.0, werkvakLengte: 15, duurWerkdagen: 1, werktijden: 'dag',
    werkmethode: 'Opstellen kraan/hoogwerker met stempels, hijsen, afbouwen',
    materieel: 'Mobiele kraan of hoogwerker, vrachtwagen', graafwerk: false,
    vragen: ['Wat is de draaicirkel van de last en ligt die boven trottoir of rijbaan?', 'Hoe breed zijn de stempels uitgeschoven?'],
  },
  {
    id: 'overig',
    naam: 'Overig werk',
    omschrijving: 'Ander werk in of langs de weg.',
    positie: 'trottoir', werkvakBreedte: 2.0, werkvakLengte: 20, duurWerkdagen: 1, werktijden: 'dag',
    werkmethode: '', materieel: '', graafwerk: false, vragen: [],
  },
];

export function werktype(id: string): Werktype {
  return WERKTYPES.find((w) => w.id === id) ?? WERKTYPES[WERKTYPES.length - 1];
}

export function legeIntake(werktypeId = 'huisaansluiting-trottoir', vandaag = new Date().toISOString().slice(0, 10)): Intake {
  const w = werktype(werktypeId);
  const start = new Date(vandaag + 'T00:00:00Z');
  start.setUTCDate(start.getUTCDate() + 35);
  return {
    werktypeId: w.id,
    omschrijving: w.omschrijving,
    werkmethode: w.werkmethode,
    adres: '',
    positie: w.positie,
    werkvakBreedte: w.werkvakBreedte,
    werkvakLengte: w.werkvakLengte,
    zijde: 'rechts',
    startdatum: start.toISOString().slice(0, 10),
    duurWerkdagen: w.duurWerkdagen,
    werktijden: w.werktijden,
    metersPerDag: w.metersPerDag,
    flexibiliteit: { nachtwerk: false, weekendwerk: false, inDelen: true, volledigeAfsluitingToegestaan: true, opschuiven: true },
    bereikbaarheid: { geblokkeerdeInritten: 0, maxDuurBlokkadeUren: 0, adresVanTweeKantenBereikbaar: false },
    materieel: w.materieel,
    eigenAfzetmateriaal: '',
    verkeersregelaars: { beschikbaar: false, aantal: 0 },
    opdrachtgeversvoorwaarden: '',
    klicMeldnummer: '',
    instemmingsbesluitNummer: '',
    opmerkingen: '',
  };
}

/** Pas een sjabloon toe op een bestaande intake zonder klantgegevens te verliezen. */
export function pasWerktypeToe(intake: Intake, werktypeId: string): Intake {
  const w = werktype(werktypeId);
  return {
    ...intake,
    werktypeId: w.id,
    omschrijving: w.omschrijving,
    werkmethode: w.werkmethode,
    positie: w.positie,
    werkvakBreedte: w.werkvakBreedte,
    werkvakLengte: w.werkvakLengte,
    duurWerkdagen: w.duurWerkdagen,
    werktijden: w.werktijden,
    metersPerDag: w.metersPerDag,
    materieel: w.materieel,
  };
}
