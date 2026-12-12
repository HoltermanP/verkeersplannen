// Controle van wat een klant via de intakelink instuurt. De inzending komt van buiten: alleen bekende velden
// van het juiste type gaan het project in.
import type { Intake, Klant, LngLat } from '../src/core';

/** Geldigheid van een intakelink in dagen. */
export const INTAKE_DAGEN = 30;
const MAX_TEKST = 4000;

export function linkVerlopen(aangemaakt: string, nu = Date.now()): boolean {
  return nu - new Date(aangemaakt).getTime() > INTAKE_DAGEN * 86400_000;
}

/** Neemt uit `nieuw` alleen de velden over die in `basis` bestaan en hetzelfde type hebben. */
function neemOver<T>(basis: T, nieuw: unknown): T {
  if (typeof basis !== 'object' || basis === null || Array.isArray(basis)) return basis;
  if (typeof nieuw !== 'object' || nieuw === null || Array.isArray(nieuw)) return basis;
  const uit: Record<string, unknown> = { ...(basis as Record<string, unknown>) };
  for (const [k, oud] of Object.entries(basis as Record<string, unknown>)) {
    const v = (nieuw as Record<string, unknown>)[k];
    if (v === undefined || v === null) continue;
    if (typeof oud === 'object' && oud !== null) uit[k] = neemOver(oud, v);
    else if (typeof oud === 'string' && typeof v === 'string') uit[k] = v.slice(0, MAX_TEKST);
    else if (typeof oud === 'number' && typeof v === 'number' && Number.isFinite(v)) uit[k] = v;
    else if (typeof oud === 'boolean' && typeof v === 'boolean') uit[k] = v;
  }
  return uit as T;
}

export function schoneIntake(bestaand: Intake, inzending: unknown): Intake {
  const uit = neemOver(bestaand, inzending);
  const i = (inzending ?? {}) as Partial<Intake>;
  if (typeof i.metersPerDag === 'number' && Number.isFinite(i.metersPerDag)) uit.metersPerDag = i.metersPerDag;
  if (!['links', 'rechts', 'midden'].includes(uit.zijde)) uit.zijde = bestaand.zijde;
  if (uit.startdatum && !/^\d{4}-\d{2}-\d{2}$/.test(uit.startdatum)) uit.startdatum = bestaand.startdatum;
  return uit;
}

/** Werkvak als lijn binnen Nederland, of null als de inzending geen bruikbare lijn bevat. */
export function schoonWerkvak(w: unknown): LngLat[] | null {
  if (!Array.isArray(w) || w.length < 2 || w.length > 500) return null;
  const goed = w.every((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'number' && typeof p[1] === 'number' && p[0] > 3 && p[0] < 7.5 && p[1] > 50.5 && p[1] < 53.8);
  return goed ? (w as LngLat[]).map((p) => [p[0], p[1]]) : null;
}

const KLANT_TEKST = ['bedrijf', 'contactpersoon', 'telefoon', 'calamiteitennummer', 'email', 'adres', 'postcodePlaats', 'factuurEmail'] as const;
export type KlantPubliek = Pick<Klant, (typeof KLANT_TEKST)[number] | 'brl9101'>;

/** Velden van de klant die de klant zelf mag zien en invullen (geen interne notities). */
export function klantPubliek(k: Partial<Klant> | null | undefined): KlantPubliek {
  const uit: Record<string, unknown> = { brl9101: k?.brl9101 === true };
  for (const v of KLANT_TEKST) uit[v] = typeof k?.[v] === 'string' ? (k[v] as string).slice(0, 300) : '';
  return uit as KlantPubliek;
}
