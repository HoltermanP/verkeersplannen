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

export interface FaseUitwerking {
  fase: Fase;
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
  const profiel = losProfielOp(
    {
      gemeentecode: omgeving.gemeente.waarde.code,
      gemeentenaam: omgeving.gemeente.waarde.naam,
      provincie: omgeving.provincie.waarde,
      wegbeheerder: omgeving.wegbeheerder.waarde.soort,
      punt: eersteWerkvak ? middenpunt(eersteWerkvak) : undefined,
      peildatum: vandaag,
    },
    bronnen,
  );
  const fasen = project.fasen.map((fase) => werkFaseUit(fase, project.intake, omgeving, klant, profiel, vandaag));
  return { omgeving, profiel, fasen };
}

export function werkFaseUit(fase: Fase, intake: Intake, omgeving: Omgeving, klant: Klant | null, profiel: OpgelostProfiel, vandaag?: string): FaseUitwerking {
  const pw = waarden(profiel);
  const werkvakLengte = fase.werkvak.length >= 2 ? lengteWGS(fase.werkvak) : intake.werkvakLengte;
  const ruimte = berekenRuimte(omgeving, fase, pw);
  const pakket = genereerMaatregelen({ omgeving, intake, ruimte, profiel: pw, werkvakLengte });
  const keuze = {
    auto: fase.keuze.auto ?? pakket.keuze.auto,
    fiets: fase.keuze.fiets ?? pakket.keuze.fiets,
    voet: fase.keuze.voet ?? pakket.keuze.voet,
  };
  const symbolen = fase.symbolenVergrendeld
    ? fase.symbolen
    : [
        ...plaatsSymbolen({ fase, keuze, extra: pakket.extra.map((e) => e.code), ruimte, omgeving, intake, profiel: pw }),
        ...fase.symbolen.filter((s) => !s.automatisch),
      ];
  const faseMetSymbolen = { ...fase, symbolen };
  const planning = planningstoets({
    intake: { ...intake, startdatum: fase.van || intake.startdatum, duurWerkdagen: faseDuur(fase, intake) },
    omgeving,
    profiel: pw,
    werkInRijbaan: ruimte.werkInRijbaan,
    ovBetrokken: omgeving.bushaltes.some((h) => h.afstand <= 50) || omgeving.busroute.waarde,
    vandaag,
  });
  const controles = controleer({ fase: faseMetSymbolen, keuze, pakket, ruimte, omgeving, intake, klant, profiel, planning });
  return { fase: faseMetSymbolen, werkvakLengte, ruimte, pakket, keuze, symbolen, materiaal: materiaalstaat(symbolen, fase, intake), controles, planning };
}

/** Werkdagen van een fase: van start tot einde fase als die is ingevuld, anders de duur uit de intake. */
export function faseDuur(fase: Fase, intake: Intake): number {
  const start = fase.van || intake.startdatum;
  if (!fase.tot || fase.tot < start) return intake.duurWerkdagen;
  let n = 1;
  while (n < 400 && eindNaWerkdagen(start, n) < fase.tot) n++;
  return eindNaWerkdagen(start, n) > fase.tot ? Math.max(1, n - 1) : n;
}
