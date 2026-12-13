import { plusDagen } from './kalender';
import { maatregel } from './maatregelen';
import type { FaseUitwerking, PlanUitwerking } from './plan';
import type { Klant, Project } from './types';

/**
 * Vaste tarieven per complexiteitsklasse en de factuur die daaruit volgt.
 * De klasse wordt per fase afgeleid uit de gekozen maatregelen en de omgeving; het project
 * krijgt de zwaarste klasse, elke volgende fase telt als toeslag. De bedragen zijn voorstellen
 * en zijn aan te passen op de pagina Tarieven.
 */

export type Complexiteit = 'A' | 'B' | 'C' | 'D';
export const KLASSEN: Complexiteit[] = ['A', 'B', 'C', 'D'];

export interface Tarief {
  klasse: Complexiteit;
  naam: string;
  /** Soort situatie waarvoor dit tarief geldt. */
  situatie: string;
  /** Vast bedrag per verkeersplan, exclusief btw. */
  bedrag: number;
  /** Uren waarop het voorstel is gebaseerd (onderbouwing, komt niet op de factuur). */
  richturen: number;
}

export interface Toeslagen {
  /** Elke fase na de eerste: percentage van het tarief van de klasse van die fase. */
  extraFasePercentage: number;
  /** Bewonersbrief opstellen, per brief. */
  bewonersbrief: number;
  /** Revisie na reactie van de wegbeheerder, per revisie boven het inbegrepen aantal. */
  extraRevisie: number;
  revisiesInbegrepen: number;
  /** Spoed (start binnen de aanvraagtermijn): percentage over het plantarief. */
  spoedPercentage: number;
}

export interface Bedrijfsgegevens {
  naam: string;
  adres: string;
  postcodePlaats: string;
  kvk: string;
  btwNummer: string;
  iban: string;
  tenaamstelling: string;
  email: string;
  telefoon: string;
}

export interface Instellingen {
  bedrijf: Bedrijfsgegevens;
  tarieven: Tarief[];
  toeslagen: Toeslagen;
  btwPercentage: number;
  betaaltermijnDagen: number;
  /** Huurprijs van materiaal per stuk per dag, exclusief btw; leeg = nog geen prijs. */
  materiaalprijzen: Record<string, number>;
}

/** Uurtarief waarmee de voorgestelde bedragen zijn onderbouwd. */
export const RICHT_UURTARIEF = 95;

export const STANDAARD_INSTELLINGEN: Instellingen = {
  bedrijf: { naam: '', adres: '', postcodePlaats: '', kvk: '', btwNummer: '', iban: '', tenaamstelling: '', email: '', telefoon: '' },
  tarieven: [
    { klasse: 'A', naam: 'Eenvoudig', situatie: 'Werk buiten de rijbaan (trottoir, berm, parkeerstrook) op een gemeentelijke erftoegangsweg. Autoverkeer houdt het volledige profiel; voetgangers of fietsers passeren langs het werkvak.', bedrag: 195, richturen: 2 },
    { klasse: 'B', naam: 'Standaard', situatie: 'Werk dat de rijbaan raakt terwijl het verkeer blijft rijden: versmalling of wisselstrook met voorrangsregeling. Ook: fietsers op de rijbaan, tijdelijk fiets- of voetpad of een fietsomleiding.', bedrag: 345, richturen: 3.5 },
    { klasse: 'C', naam: 'Uitgebreid', situatie: 'Wisselstrook met verkeerslichten of verkeersregelaars, eenrichtingsverkeer of volledige afsluiting met omleiding, of werk op een kruispunt.', bedrag: 695, richturen: 7.5 },
    { klasse: 'D', naam: 'Complex', situatie: 'Een uitgebreide situatie met een verzwarende omstandigheid: gebiedsontsluitingsweg, weg van provincie of waterschap, afsluiting op een busroute of aanrijroute van hulpdiensten, of een aparte omleiding voor vrachtverkeer.', bedrag: 1250, richturen: 13 },
  ],
  toeslagen: { extraFasePercentage: 40, bewonersbrief: 45, extraRevisie: 75, revisiesInbegrepen: 1, spoedPercentage: 25 },
  btwPercentage: 21,
  betaaltermijnDagen: 30,
  materiaalprijzen: {},
};

/** Vul opgeslagen instellingen aan met de voorstellen, zodat nieuwe velden altijd een waarde hebben. */
export function vulInstellingenAan(opgeslagen: Partial<Instellingen> | null | undefined): Instellingen {
  const s = STANDAARD_INSTELLINGEN;
  const o = opgeslagen ?? {};
  return {
    bedrijf: { ...s.bedrijf, ...o.bedrijf },
    tarieven: s.tarieven.map((t) => ({ ...t, ...o.tarieven?.find((x) => x.klasse === t.klasse) })),
    toeslagen: { ...s.toeslagen, ...o.toeslagen },
    btwPercentage: o.btwPercentage ?? s.btwPercentage,
    betaaltermijnDagen: o.betaaltermijnDagen ?? s.betaaltermijnDagen,
    materiaalprijzen: { ...o.materiaalprijzen },
  };
}

/** Wat er op een geldige factuur van de afzender moet staan en nog ontbreekt. */
export function ontbrekendeBedrijfsgegevens(b: Bedrijfsgegevens): string[] {
  const nodig: [keyof Bedrijfsgegevens, string][] = [['naam', 'bedrijfsnaam'], ['adres', 'adres'], ['postcodePlaats', 'postcode en plaats'], ['kvk', 'KvK-nummer'], ['btwNummer', 'btw-nummer'], ['iban', 'IBAN']];
  return nodig.filter(([k]) => !b[k].trim()).map(([, naam]) => naam);
}

// ---------- Complexiteit ----------

export interface FaseComplexiteit {
  fase: string;
  klasse: Complexiteit;
  redenen: string[];
}

export interface ComplexiteitResultaat {
  klasse: Complexiteit;
  redenen: string[];
  perFase: FaseComplexiteit[];
}

const BASIS_AUTO: Record<string, number> = { A0: 0, A1: 1, A2: 1, A3: 2, A4: 2, A5: 2, A6: 2 };
const BASIS_LANGZAAM: Record<string, number> = { F2: 1, F3: 1, F4: 1, V2: 1 };

export function faseComplexiteit(fu: FaseUitwerking, _plan: PlanUitwerking): FaseComplexiteit {
  const o = fu.omgeving;
  let niveau = 0;
  const redenen: string[] = [];
  const stel = (n: number, reden: string) => { niveau = Math.max(niveau, n); redenen.push(reden); };

  const auto = maatregel(fu.keuze.auto);
  stel(BASIS_AUTO[fu.keuze.auto] ?? 0, auto ? auto.naam : 'Geen maatregel voor autoverkeer');
  for (const id of [fu.keuze.fiets, fu.keuze.voet]) {
    const m = maatregel(id);
    if (m && BASIS_LANGZAAM[id]) stel(BASIS_LANGZAAM[id], m.naam);
  }
  if (fu.ruimte.kruispunt) stel(2, 'Werk op een kruispunt');

  const zwaarder: string[] = [];
  const soort = o.wegbeheerder.waarde.soort;
  if (soort === 'P' || soort === 'R' || soort === 'W') zwaarder.push(`Weg in beheer bij ${{ P: 'de provincie', R: 'het Rijk', W: 'het waterschap' }[soort]}`);
  if (o.wegcategorie.waarde !== 'erftoegangsweg' && fu.ruimte.werkInRijbaan) zwaarder.push(`Werk in de rijbaan van een ${o.wegcategorie.waarde}`);
  if (auto?.omleiding && o.busroute.waarde) zwaarder.push('Afsluiting op een busroute');
  if (auto?.omleiding && o.aanrijrouteHulpdiensten.waarde) zwaarder.push('Afsluiting op een aanrijroute van hulpdiensten');
  if (fu.fase.omleidingAdvies?.vrachtApart) zwaarder.push('Aparte omleiding voor vrachtverkeer');
  if (zwaarder.length) { niveau = Math.min(3, niveau + 1); redenen.push(...zwaarder.map((z) => `${z} (één klasse zwaarder)`)); }

  return { fase: fu.fase.naam, klasse: KLASSEN[niveau], redenen };
}

/** Klasse van het project: de zwaarste fase bepaalt het tarief. */
export function bepaalComplexiteit(plan: PlanUitwerking): ComplexiteitResultaat {
  const perFase = plan.fasen.map((f) => faseComplexiteit(f, plan));
  if (!perFase.length) return { klasse: 'A', redenen: ['Nog geen fase uitgewerkt'], perFase };
  const zwaarste = perFase.reduce((a, b) => (KLASSEN.indexOf(b.klasse) > KLASSEN.indexOf(a.klasse) ? b : a));
  return { klasse: zwaarste.klasse, redenen: zwaarste.redenen, perFase };
}

// ---------- Factuur ----------

/** Keuzes per project voor de factuur; leeg = voorstel van de app volgen. */
export interface Facturatie {
  /** Handmatig gekozen klasse in plaats van de afgeleide. */
  klasse?: Complexiteit;
  bewonersbrieven?: number;
  spoed?: boolean;
  /** Inkoop- of opdrachtnummer van de klant. */
  referentie?: string;
}

export interface Factuurregel {
  omschrijving: string;
  aantal: number;
  prijs: number;
  bedrag: number;
}

export type FactuurStatus = 'concept' | 'verzonden' | 'betaald';

export interface Factuur {
  id: string;
  /** Doorlopend nummer, toegekend door de server. */
  nummer: string;
  status: FactuurStatus;
  projectId: string;
  projectnummer: string;
  projectnaam: string;
  planVersie: number;
  referentie: string;
  datum: string;
  vervaldatum: string;
  klasse: Complexiteit;
  klasseHandmatig: boolean;
  redenen: string[];
  afzender: Bedrijfsgegevens;
  klant: { id: string | null; bedrijf: string; contactpersoon: string; adres: string; postcodePlaats: string; email: string };
  regels: Factuurregel[];
  subtotaal: number;
  btwPercentage: number;
  btw: number;
  totaal: number;
  betaaltermijnDagen: number;
}

export type FactuurVoorstel = Omit<Factuur, 'id' | 'nummer'>;

const cent = (x: number) => Math.round(x * 100) / 100;
const regel = (omschrijving: string, aantal: number, prijs: number): Factuurregel => ({ omschrijving, aantal, prijs: cent(prijs), bedrag: cent(aantal * cent(prijs)) });

export const euro = (x: number) => '€ ' + x.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Is de gewenste start binnen de aanvraagtermijn (voorstel voor de spoedtoeslag)? */
export const spoedVoorstel = (plan: PlanUitwerking) => plan.fasen.some((f) => f.planning.conflicten.some((c) => c.soort === 'aanvraagtermijn'));

/** Stel de factuur op uit het uitgewerkte plan en de tarieven. Puur: zelfde invoer geeft dezelfde factuur. */
export function stelFactuurOp(project: Project, klant: Klant | null, plan: PlanUitwerking, inst: Instellingen, datum = new Date().toISOString().slice(0, 10)): FactuurVoorstel {
  const f = project.facturatie ?? {};
  const afgeleid = bepaalComplexiteit(plan);
  const klasse = f.klasse ?? afgeleid.klasse;
  const tarief = (k: Complexiteit) => inst.tarieven.find((t) => t.klasse === k)!;
  const t = inst.toeslagen;

  const regels: Factuurregel[] = [regel(`Verkeersplan ${project.projectnummer} ${project.naam}: klasse ${klasse} (${tarief(klasse).naam.toLowerCase()})`, 1, tarief(klasse).bedrag)];

  // De zwaarste fase is het plan zelf; de overige fasen tellen als toeslag naar hun eigen klasse.
  // Bij een handmatige klasse telt elke extra fase tegen die klasse.
  const overige = [...afgeleid.perFase];
  const hoofd = overige.findIndex((x) => x.klasse === afgeleid.klasse);
  if (hoofd >= 0) overige.splice(hoofd, 1);
  for (const k of KLASSEN) {
    const n = overige.filter((x) => (f.klasse ?? x.klasse) === k).length;
    if (n) regels.push(regel(`Extra fase, klasse ${k} (${t.extraFasePercentage}% van ${euro(tarief(k).bedrag)})`, n, (tarief(k).bedrag * t.extraFasePercentage) / 100));
  }
  const planbedrag = cent(regels.reduce((s, r) => s + r.bedrag, 0));

  const spoed = f.spoed ?? spoedVoorstel(plan);
  if (spoed && t.spoedPercentage > 0) regels.push(regel(`Spoedtoeslag ${t.spoedPercentage}% (start binnen de aanvraagtermijn)`, 1, (planbedrag * t.spoedPercentage) / 100));
  const brieven = f.bewonersbrieven ?? 0;
  if (brieven > 0) regels.push(regel('Bewonersbrief opstellen', brieven, t.bewonersbrief));
  const revisies = Math.max(0, project.versies.length - 1 - t.revisiesInbegrepen);
  if (revisies > 0) regels.push(regel(`Revisie van het verkeersplan (${t.revisiesInbegrepen} inbegrepen)`, revisies, t.extraRevisie));

  const subtotaal = cent(regels.reduce((s, r) => s + r.bedrag, 0));
  const btw = cent((subtotaal * inst.btwPercentage) / 100);
  return {
    status: 'concept',
    projectId: project.id,
    projectnummer: project.projectnummer,
    projectnaam: project.naam,
    planVersie: project.versies.at(-1)?.nummer ?? 1,
    referentie: f.referentie ?? '',
    datum,
    vervaldatum: plusDagen(datum, inst.betaaltermijnDagen),
    klasse,
    klasseHandmatig: !!f.klasse && f.klasse !== afgeleid.klasse,
    redenen: afgeleid.redenen,
    afzender: inst.bedrijf,
    klant: { id: klant?.id ?? null, bedrijf: klant?.bedrijf ?? '', contactpersoon: klant?.contactpersoon ?? '', adres: klant?.adres ?? '', postcodePlaats: klant?.postcodePlaats ?? '', email: klant?.factuurEmail || klant?.email || '' },
    regels,
    subtotaal,
    btwPercentage: inst.btwPercentage,
    btw,
    totaal: cent(subtotaal + btw),
    betaaltermijnDagen: inst.betaaltermijnDagen,
  };
}

/** Wat nog ontbreekt om de factuur te kunnen versturen. */
export function factuurOnvolledig(f: Pick<Factuur, 'afzender' | 'klant'>): string[] {
  const mist = ontbrekendeBedrijfsgegevens(f.afzender).map((x) => `eigen ${x}`);
  if (!f.klant.bedrijf.trim()) mist.push('klant');
  else if (!f.klant.adres.trim() || !f.klant.postcodePlaats.trim()) mist.push('factuuradres van de klant');
  return mist;
}
