import type { ProvincieProfiel } from './types';

/**
 * Provinciale laag. Alleen documenten die bekend zijn; waarden worden ingevuld
 * zodra een richtlijn is uitgelezen. Tot die tijd valt de app terug op de landelijke basis.
 */
const leeg = (naam: string, documenten: ProvincieProfiel['documenten'] = []): ProvincieProfiel => ({
  naam,
  provincialeWegen: {},
  alleWegen: {},
  documenten,
});

export const PROVINCIES: Record<string, ProvincieProfiel> = {
  Groningen: leeg('Groningen'),
  Fryslân: leeg('Fryslân'),
  Drenthe: leeg('Drenthe'),
  Overijssel: leeg('Overijssel'),
  Flevoland: leeg('Flevoland'),
  Gelderland: leeg('Gelderland'),
  Utrecht: leeg('Utrecht'),
  'Noord-Holland': leeg('Noord-Holland'),
  'Zuid-Holland': leeg('Zuid-Holland', [
    { titel: 'TVM-richtlijn wegen provincie Zuid-Holland 5.0 (nog uit te lezen)' },
  ]),
  Zeeland: leeg('Zeeland'),
  'Noord-Brabant': leeg('Noord-Brabant'),
  Limburg: leeg('Limburg'),
};

/** Normaliseer provincienamen uit PDOK (bijv. "Friesland" vs "Fryslân"). */
export function normaliseerProvincie(naam?: string): string | undefined {
  if (!naam) return undefined;
  const n = naam.trim();
  if (/^fri(e)?sland$|^frysl[aâ]n$/i.test(n)) return 'Fryslân';
  const hit = Object.keys(PROVINCIES).find((p) => p.toLowerCase() === n.toLowerCase());
  return hit ?? n;
}
