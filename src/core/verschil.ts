// Verschillen tussen twee standen van een project, in gewone taal. Voor de wijzigingslijst bij een nieuwe versie
// en om een tussenversie te beoordelen voordat je hem terugzet.
import { lengteWGS } from './geo';
import { maatregel } from './maatregelen';
import type { Bronwaarde, Fase, Intake, Omgeving, Project, Wegprofiel } from './types';
import { werktype } from './werktypes';

const INTAKE: [keyof Intake, string][] = [
  ['omschrijving', 'Omschrijving werk'], ['werkmethode', 'Werkmethode'], ['adres', 'Adres'], ['positie', 'Positie werk'], ['werkvakBreedte', 'Breedte werkvak'],
  ['werkvakLengte', 'Lengte werkvak'], ['zijde', 'Zijde'], ['startdatum', 'Startdatum'], ['duurWerkdagen', 'Duur (werkdagen)'], ['werktijden', 'Werktijden'],
  ['metersPerDag', 'Meters per dag'], ['materieel', 'Materieel'], ['eigenAfzetmateriaal', 'Eigen afzetmateriaal'], ['opdrachtgeversvoorwaarden', 'Voorwaarden opdrachtgever'],
  ['klicMeldnummer', 'KLIC-meldnummer'], ['instemmingsbesluitNummer', 'Instemmingsbesluit'], ['opmerkingen', 'Opmerkingen'],
];
const OMGEVING: [keyof Omgeving, string][] = [
  ['gemeente', 'Gemeente'], ['straatnaam', 'Straat'], ['wegbeheerder', 'Wegbeheerder'], ['binnenBebouwdeKom', 'Binnen de bebouwde kom'], ['wegcategorie', 'Wegcategorie'],
  ['maxSnelheid', 'Maximumsnelheid'], ['intensiteitMvtPerUur', 'Intensiteit'], ['vrachtAandeel', 'Aandeel vracht'], ['fietsintensiteit', 'Fietsintensiteit'],
  ['busroute', 'Busroute'], ['hoofdfietsroute', 'Hoofdfietsroute'], ['aanrijrouteHulpdiensten', 'Aanrijroute hulpdiensten'], ['winkelgebied', 'Winkelgebied'],
];
const PROFIEL: [keyof Wegprofiel, string][] = [
  ['rijbaanBreedte', 'Rijbaanbreedte'], ['rijstroken', 'Rijstroken'], ['fietsvoorziening', 'Fietsvoorziening'], ['fietspadBreedte', 'Breedte fietspad'],
  ['trottoirBreedte', 'Breedte trottoir'], ['parkeerstrookBreedte', 'Breedte parkeerstrook'], ['bermBreedte', 'Breedte berm'],
];

function toon(v: unknown): string {
  if (v === undefined || v === null || v === '') return 'leeg';
  if (typeof v === 'boolean') return v ? 'ja' : 'nee';
  if (typeof v === 'number') return String(Math.round(v * 100) / 100).replace('.', ',');
  if (typeof v === 'object') { const o = v as { naam?: string }; return o.naam || JSON.stringify(v); }
  const s = String(v);
  return s.length > 60 ? s.slice(0, 57) + '...' : s;
}
const gelijk = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const naam = (id?: string) => (id ? `${id} ${maatregel(id)?.naam ?? ''}`.trim() : 'advies van de app');

export function projectVerschillen(oud: Project, nieuw: Project): string[] {
  const uit: string[] = [];
  const meld = (label: string, a: unknown, b: unknown) => { if (!gelijk(a, b)) uit.push(`${label}: ${toon(a)} → ${toon(b)}`); };

  meld('Projectnaam', oud.naam, nieuw.naam);
  if (oud.klantId !== nieuw.klantId) uit.push('Klant gewijzigd');
  meld('Opsteller', oud.opsteller, nieuw.opsteller);
  if (oud.intake.werktypeId !== nieuw.intake.werktypeId) uit.push(`Type werk: ${werktype(oud.intake.werktypeId).naam} → ${werktype(nieuw.intake.werktypeId).naam}`);
  for (const [k, label] of INTAKE) meld(label, oud.intake[k], nieuw.intake[k]);
  if (!gelijk(oud.intake.flexibiliteit, nieuw.intake.flexibiliteit)) uit.push('Flexibiliteit in de uitvoering gewijzigd');
  if (!gelijk(oud.intake.bereikbaarheid, nieuw.intake.bereikbaarheid)) uit.push('Bereikbaarheid (inritten, blokkades) gewijzigd');
  if (!gelijk(oud.intake.verkeersregelaars, nieuw.intake.verkeersregelaars)) uit.push('Inzet verkeersregelaars gewijzigd');

  if (!oud.omgeving && nieuw.omgeving) uit.push('Omgevingsscan uitgevoerd');
  else if (oud.omgeving && nieuw.omgeving) {
    const a = oud.omgeving, b = nieuw.omgeving;
    for (const [k, label] of OMGEVING) meld(label, (a[k] as Bronwaarde<unknown>)?.waarde, (b[k] as Bronwaarde<unknown>)?.waarde);
    for (const [k, label] of PROFIEL) meld(label, a.profiel[k]?.waarde, b.profiel[k]?.waarde);
    for (const [k, label] of [['bushaltes', 'bushaltes'], ['scholen', 'scholen'], ['gevoeligeObjecten', 'gevoelige objecten'], ['evenementen', 'evenementen'], ['andereWerken', 'andere werken']] as const) {
      if (a[k].length !== b[k].length) uit.push(`Aantal ${label}: ${a[k].length} → ${b[k].length}`);
    }
  }

  const oudeFasen = new Map(oud.fasen.map((f) => [f.id, f]));
  for (const f of nieuw.fasen) {
    const o = oudeFasen.get(f.id);
    if (!o) { uit.push(`Fase ${f.naam} toegevoegd`); continue; }
    oudeFasen.delete(f.id);
    uit.push(...faseVerschillen(o, f));
  }
  for (const f of oudeFasen.values()) uit.push(`Fase ${f.naam} verwijderd`);
  return uit;
}

function faseVerschillen(a: Fase, b: Fase): string[] {
  const uit: string[] = [];
  const t = `Fase ${b.naam}: `;
  const meld = (label: string, x: unknown, y: unknown) => { if (!gelijk(x, y)) uit.push(`${t}${label} ${toon(x)} → ${toon(y)}`); };
  meld('naam', a.naam, b.naam);
  if (!gelijk(a.werkvak, b.werkvak)) uit.push(`${t}werkvak opnieuw getekend (${Math.round(lengteWGS(a.werkvak))} m → ${Math.round(lengteWGS(b.werkvak))} m)`);
  meld('positie', a.positie, b.positie);
  meld('zijde', a.zijde, b.zijde);
  meld('breedte werkvak', a.werkvakBreedte, b.werkvakBreedte);
  meld('startdatum', a.van, b.van);
  for (const [k, label] of [['auto', 'maatregel autoverkeer'], ['fiets', 'maatregel fietsers'], ['voet', 'maatregel voetgangers']] as const) {
    if (a.keuze[k] !== b.keuze[k]) uit.push(`${t}${label} ${naam(a.keuze[k])} → ${naam(b.keuze[k])}`);
  }
  const hand = (f: Fase) => f.symbolen.filter((s) => !s.automatisch);
  if (a.symbolenVergrendeld !== b.symbolenVergrendeld) uit.push(`${t}${b.symbolenVergrendeld ? 'tekening met de hand bewerkt (automatische plaatsing uit)' : 'automatische plaatsing weer aan'}`);
  else if (!gelijk(b.symbolenVergrendeld ? a.symbolen : hand(a), b.symbolenVergrendeld ? b.symbolen : hand(b))) {
    const x = (b.symbolenVergrendeld ? a.symbolen : hand(a)).length, y = (b.symbolenVergrendeld ? b.symbolen : hand(b)).length;
    uit.push(`${t}borden en afzetting met de hand aangepast${x !== y ? ` (${x} → ${y} symbolen)` : ''}`);
  }
  if (!gelijk(a.omleiding, b.omleiding)) uit.push(`${t}omleidingsroute ${a.omleiding.length < 2 ? 'toegevoegd' : b.omleiding.length < 2 ? 'vervallen' : `gewijzigd (${Math.round(lengteWGS(a.omleiding))} m → ${Math.round(lengteWGS(b.omleiding))} m)`}`);
  meld('omgeleide richting', a.omleidingRichting, b.omleidingRichting);
  meld('routenummer omleiding', a.omleidingNummer, b.omleidingNummer);
  if (!a.eigen !== !b.eigen) uit.push(`${t}${b.eigen ? 'eigen wegprofiel gemeten' : 'gebruikt weer het wegprofiel van het project'}`);
  else if (a.eigen && b.eigen) {
    for (const [k, label] of PROFIEL) meld(label.toLowerCase(), a.eigen.profiel[k]?.waarde, b.eigen.profiel[k]?.waarde);
    meld('maximumsnelheid', a.eigen.maxSnelheid.waarde, b.eigen.maxSnelheid.waarde);
  }
  return uit;
}
