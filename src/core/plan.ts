import { controleer, type Controle } from './controle';
import { eindNaWerkdagen } from './kalender';
import { lengteWGS, middenpunt } from './geo';
import { genereerMaatregelen, type Maatregelpakket } from './maatregelen';
import { vulSchattingenAan, legeOmgeving } from './omgeving';
import { materiaalstaat, plaatsSymbolen, type MateriaalRegel } from './plaatsing';
import { planningstoets, type Planningstoets } from './planning';
import { losProfielOp, waarden, type ProfielBronnen } from './profiel/resolve';
import type { OpgelostProfiel } from './profiel/types';
import { berekenRuimte, type RuimteResultaat } from './ruimte';
import type { Fase, Intake, Klant, Omgeving, Project, Symbool } from './types';

/** Omgeving zoals die voor één fase geldt: de projectgegevens, met het eigen wegprofiel van de fase als dat er is. */
export function faseOmgeving(omgeving: Omgeving, fase: Pick<Fase, 'eigen' | 'gemeente'>): Omgeving {
  const e = fase.eigen, g = fase.gemeente;
  if (!e && !g) return omgeving;
  const toelichting = 'Gemeentegrenzen (Kadaster), werkvak van deze fase';
  return {
    ...omgeving,
    ...(e ? { profiel: e.profiel, straatnaam: e.straatnaam, maxSnelheid: e.maxSnelheid } : {}),
    ...(g ? { gemeente: { waarde: { code: g.code, naam: g.naam }, bron: 'open data' as const, toelichting }, provincie: g.provincie ? { waarde: g.provincie, bron: 'open data' as const, toelichting } : omgeving.provincie } : {}),
  };
}

/** Het profiel van de wegbeheerder op de plek van een werkvak. */
function profielVoor(omgeving: Omgeving, werkvak: Fase['werkvak'] | undefined, bronnen: ProfielBronnen, vandaag?: string): OpgelostProfiel {
  return losProfielOp(
    {
      gemeentecode: omgeving.gemeente.waarde.code,
      gemeentenaam: omgeving.gemeente.waarde.naam,
      provincie: omgeving.provincie.waarde,
      wegbeheerder: omgeving.wegbeheerder.waarde.soort,
      punt: werkvak?.length ? middenpunt(werkvak) : undefined,
      peildatum: vandaag,
    },
    bronnen,
  );
}

export interface FaseUitwerking {
  fase: Fase;
  /** Omgeving van deze fase (wijkt af van het project als de fase een eigen wegprofiel heeft). */
  omgeving: Omgeving;
  /** Regels van de wegbeheerder zoals ze voor deze fase gelden. */
  profiel: OpgelostProfiel;
  werkvakLengte: number;
  ruimte: RuimteResultaat;
  pakket: Maatregelpakket;
  keuze: { auto: string; fiets: string; voet: string };
  symbolen: Symbool[];
  materiaal: MateriaalRegel[];
  controles: Controle[];
  planning: Planningstoets;
}

export interface PlanUitwerking {
  omgeving: Omgeving;
  profiel: OpgelostProfiel;
  fasen: FaseUitwerking[];
}

/** Hoofdberekening: van project naar uitgewerkt plan per fase. Puur en deterministisch (behalve 'vandaag'). */
export function werkPlanUit(project: Project, klant: Klant | null, bronnen: ProfielBronnen = {}, vandaag?: string): PlanUitwerking {
  const omgeving = vulSchattingenAan(project.omgeving ?? legeOmgeving());
  const eersteWerkvak = project.fasen.find((f) => f.werkvak.length)?.werkvak;
  const profiel = profielVoor(omgeving, eersteWerkvak, bronnen, vandaag);
  // elke fase rekent met de regels van de gemeente en het gebied waarin zijn eigen werkvak ligt
  const fasen = project.fasen.map((fase) => werkFaseUit(fase, project.intake, omgeving, klant,
    fase.werkvak.length ? profielVoor(faseOmgeving(omgeving, fase), fase.werkvak, bronnen, vandaag) : profiel, vandaag));
  return { omgeving, profiel, fasen };
}

export function werkFaseUit(fase: Fase, intake: Intake, projectOmgeving: Omgeving, klant: Klant | null, profiel: OpgelostProfiel, vandaag?: string): FaseUitwerking {
  const pw = waarden(profiel);
  const omgeving = faseOmgeving(projectOmgeving, fase);
  const werkvakLengte = fase.werkvak.length >= 2 ? lengteWGS(fase.werkvak) : intake.werkvakLengte;
  const ruimte = berekenRuimte(omgeving, fase, pw);
  const basisPakket = genereerMaatregelen({ omgeving, intake, ruimte, profiel: pw, werkvakLengte });
  const keuze = {
    auto: fase.keuze.auto ?? basisPakket.keuze.auto,
    fiets: fase.keuze.fiets ?? basisPakket.keuze.fiets,
    voet: fase.keuze.voet ?? basisPakket.keuze.voet,
  };
  // Een tijdelijk voet- of fietspad ligt eerst op de parkeerstrook: daar mag dan niet geparkeerd worden, ook als het werkvak
  // zelf de strook niet raakt. Dit hangt aan de gekozen maatregel, dus ook aan een keuze die de opsteller zelf heeft gemaakt.
  const opParkeerstrook = ruimte.parkeer.rest > 0 && (keuze.voet === 'V2' || keuze.fiets === 'F3');
  const pakket = opParkeerstrook && !basisPakket.extra.some((e) => e.code === 'E1')
    ? { ...basisPakket, extra: [...basisPakket.extra, { code: 'E1', omschrijving: `Tijdelijk parkeerverbod langs het werkvak (RVV E1) met onderbord datum of periode: het tijdelijke ${keuze.voet === 'V2' ? 'voetpad' : 'fietspad'} ligt op de parkeerstrook. Minimaal 72 uur vooraf plaatsen en de plaatsing met foto vastleggen; controleer de lokale termijn.` }] }
    : basisPakket;
  const planning = planningstoets({
    intake: { ...intake, startdatum: fase.van || intake.startdatum, duurWerkdagen: faseDuur(fase, intake) },
    omgeving,
    profiel: pw,
    werkInRijbaan: ruimte.werkInRijbaan,
    ovBetrokken: omgeving.bushaltes.some((h) => h.afstand <= 50) || omgeving.busroute.waarde,
    vandaag,
  });
  const symbolen = fase.symbolenVergrendeld
    ? fase.symbolen
    : [
        ...plaatsSymbolen({ fase, keuze, extra: pakket.extra.map((e) => e.code), ruimte, omgeving, intake, profiel: pw, periode: { start: planning.start, eind: planning.eind } }),
        ...fase.symbolen.filter((s) => !s.automatisch),
      ];
  const faseMetSymbolen = { ...fase, symbolen };
  const controles = controleer({ fase: faseMetSymbolen, keuze, pakket, ruimte, omgeving, intake, klant, profiel, planning });
  return { fase: faseMetSymbolen, omgeving, profiel, werkvakLengte, ruimte, pakket, keuze, symbolen, materiaal: materiaalstaat(symbolen, fase, intake), controles, planning };
}

/** Werkdagen van een fase: van start tot einde fase als die is ingevuld, anders de duur uit de intake. */
export function faseDuur(fase: Fase, intake: Intake): number {
  const start = fase.van || intake.startdatum;
  if (!fase.tot || fase.tot < start) return intake.duurWerkdagen;
  let n = 1;
  while (n < 400 && eindNaWerkdagen(start, n) < fase.tot) n++;
  return eindNaWerkdagen(start, n) > fase.tot ? Math.max(1, n - 1) : n;
}
