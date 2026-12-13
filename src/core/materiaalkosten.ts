// Materiaalstaat met huurdagen en kosten, voor de bestelling bij de verkeersdienst.
import type { PlanUitwerking } from './plan';
import type { MateriaalRegel } from './plaatsing';
import { SYMBOOL_NAMEN } from './symbolen';

/** Staan als symbool op de tekening, maar worden afgerekend via een eigen regel (per dienst of per set). */
const VIA_ANDERE_REGEL = new Set([SYMBOOL_NAMEN.verkeersregelaar, SYMBOOL_NAMEN.verkeerslicht]);

/** Prijs per stuk per dag (of per dienst voor verkeersregelaars), exclusief btw; sleutel = prijsgroep. */
export type Materiaalprijzen = Record<string, number>;

/** Alle borden vallen in één prijsgroep; de rest heeft een eigen regel. */
export const prijsgroep = (r: Pick<MateriaalRegel, 'omschrijving' | 'code'>) => (r.code ? 'Verkeersbord (alle typen)' : r.omschrijving);

export interface KostenRegel extends MateriaalRegel {
  fase: string;
  groep: string;
  /** Huurdagen: kalenderdagen van de fase. Bij een eenheid 'dienst' zit de duur al in het aantal. */
  dagen: number;
  prijs: number | null;
  kosten: number | null;
}

export interface Materiaalkosten { regels: KostenRegel[]; totaal: number; zonderPrijs: string[] }

export function materiaalKosten(plan: PlanUitwerking, prijzen: Materiaalprijzen = {}): Materiaalkosten {
  const regels: KostenRegel[] = [];
  for (const f of plan.fasen) {
    for (const m of f.materiaal) {
      const groep = prijsgroep(m);
      const dagen = m.eenheid === 'dienst' ? 1 : f.planning.kalenderdagen;
      const elders = VIA_ANDERE_REGEL.has(m.omschrijving);
      const prijs = !elders && prijzen[groep] > 0 ? prijzen[groep] : null;
      regels.push({ ...m, fase: f.fase.naam, groep, dagen, prijs, kosten: elders ? 0 : prijs === null ? null : Math.round(m.aantal * dagen * prijs * 100) / 100, opmerking: elders ? 'Prijs in de regel per dienst of per set' : m.opmerking });
    }
  }
  return {
    regels,
    totaal: Math.round(regels.reduce((s, r) => s + (r.kosten ?? 0), 0) * 100) / 100,
    zonderPrijs: [...new Set(regels.filter((r) => r.kosten === null).map((r) => r.groep))],
  };
}

/** Prijsgroepen die in de app kunnen voorkomen zonder dat er al een plan is: voor het invulscherm. */
export const VASTE_PRIJSGROEPEN = [
  'Verkeersbord (alle typen)', 'Bordvoet met ballast (zandzak of voetplaat)', 'Bakenlamp (geel, knipperend of continu)',
  'Verkeerslichtinstallatie (set, incl. accu/voeding en programmering)', 'Inzet verkeersregelaars (per dienst)',
];

/** Rijen voor het Excel-blad van de materiaalstaat: kop, regels per fase en totaal. */
export function materiaalBlad(projectnaam: string, mk: Materiaalkosten): (string | number | null)[][] {
  const rijen: (string | number | null)[][] = [
    [`Materiaalstaat ${projectnaam}`],
    ['Fase', 'Omschrijving', 'Code', 'Aantal', 'Eenheid', 'Huurdagen', 'Prijs per stuk per dag (€)', 'Kosten excl. btw (€)', 'Opmerking'],
    ...mk.regels.map((r) => [r.fase, r.omschrijving, r.code ?? '', r.aantal, r.eenheid, r.eenheid === 'dienst' ? null : r.dagen, r.prijs, r.kosten, r.opmerking ?? '']),
  ];
  if (mk.regels.some((r) => r.kosten !== null)) rijen.push(['Totaal', '', '', null, '', null, null, mk.totaal, mk.zonderPrijs.length ? `Zonder prijs: ${mk.zonderPrijs.join(', ')}` : '']);
  return rijen;
}

/** Prijsgroepen van los te huren materiaal op de tekening. */
export const SYMBOOL_PRIJSGROEPEN = (['baken', 'schrikhek', 'afzethek', 'barrier', 'pijlwagen', 'flitslicht', 'rijplaat', 'loopplank', 'keet'] as const).map((t) => SYMBOOL_NAMEN[t]);
