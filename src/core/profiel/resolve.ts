import { puntInPolygoon } from '../geo';
import { landelijkeLaag } from './landelijk';
import { MEEGELEVERDE_GEMEENTEN } from './gemeenten';
import { GEMEENTE_OP_CODE } from './gemeentelijst';
import { PROVINCIES, normaliseerProvincie } from './provincies';
import type {
  GebiedProfiel,
  GemeenteProfiel,
  LaagNiveau,
  OpgelostProfiel,
  ProfielContext,
  ProfielLaagData,
  ProfielWaarde,
} from './types';

export interface ProfielBronnen {
  /** Gemeenteprofielen uit de database (overschrijven/aanvullen de meegeleverde). */
  gemeenten?: Record<string, GemeenteProfiel>;
  gebieden?: GebiedProfiel[];
}

export const GELDIGHEID_JAREN = 2;

function isVerouderd(w: ProfielWaarde<unknown>, peildatum: Date): boolean {
  const d = w.bron?.datum;
  if (!d) return false;
  const t = new Date(d);
  if (isNaN(t.getTime())) return false;
  const grens = new Date(peildatum);
  grens.setFullYear(grens.getFullYear() - GELDIGHEID_JAREN);
  return t < grens;
}

/** Combineer meegeleverde en opgeslagen gemeenteprofielen. Opgeslagen waarden winnen per sleutel. */
export function gemeenteProfiel(code: string | undefined, bronnen: ProfielBronnen = {}): GemeenteProfiel | undefined {
  if (!code) return undefined;
  const mee = MEEGELEVERDE_GEMEENTEN[code];
  const db = bronnen.gemeenten?.[code];
  const basis = GEMEENTE_OP_CODE[code];
  if (!mee && !db && !basis) return undefined;
  // dezelfde regeling kan in de lijst en bij de uitgelezen waarden staan: één keer tonen
  const documenten = [...(mee?.documenten ?? []), ...(db?.documenten ?? []), ...(basis?.documenten ?? [])];
  return {
    code,
    naam: db?.naam || mee?.naam || basis?.naam || code,
    provincie: db?.provincie || mee?.provincie || basis?.provincie,
    regels: { ...(mee?.regels ?? {}), ...(db?.regels ?? {}) },
    documenten: documenten.filter((d, i) => documenten.findIndex((x) => (x.url ?? x.titel) === (d.url ?? d.titel)) === i),
    laatstGecontroleerd: db?.laatstGecontroleerd ?? mee?.laatstGecontroleerd,
  };
}

/**
 * Bepaal per regel de meest specifieke waarde: gebied > gemeente > provincie > landelijk.
 * Bij een provinciale weg geldt de provinciale laag in plaats van de gemeentelijke.
 */
/** Hoe ver is het profiel van een gemeente ingevuld? */
export function profielStand(code: string, bronnen: ProfielBronnen = {}): { eigenRegels: number; documenten: number; tvm: boolean; handboek: boolean } {
  const gp = gemeenteProfiel(code, bronnen);
  const docs = gp?.documenten ?? [];
  return { eigenRegels: Object.keys(gp?.regels ?? {}).length, documenten: docs.length, tvm: docs.some((d) => d.soort === 'tvm'), handboek: docs.some((d) => d.soort === 'handboek') };
}

export function losProfielOp(ctx: ProfielContext, bronnen: ProfielBronnen = {}): OpgelostProfiel {
  const peildatum = ctx.peildatum ? new Date(ctx.peildatum) : new Date();
  const lagen: { niveau: LaagNiveau; naam: string; data: ProfielLaagData; status?: 'afgeleid' }[] = [];
  lagen.push({ niveau: 'landelijk', naam: 'Landelijke basis', data: landelijkeLaag() });

  const prov = normaliseerProvincie(ctx.provincie);
  const pp = prov ? PROVINCIES[prov] : undefined;
  if (pp) {
    lagen.push({ niveau: 'provincie', naam: `Provincie ${pp.naam}`, data: pp.alleWegen });
    if (ctx.wegbeheerder === 'P') lagen.push({ niveau: 'provincie', naam: `Provincie ${pp.naam} (provinciale wegen)`, data: pp.provincialeWegen });
  }

  // Gemeentelijke regels gelden voor gemeentelijke wegen (en als de beheerder onbekend is).
  if (ctx.wegbeheerder === 'G' || ctx.wegbeheerder === 'onbekend') {
    const gp = gemeenteProfiel(ctx.gemeentecode, bronnen);
    if (gp) lagen.push({ niveau: 'gemeente', naam: `Gemeente ${gp.naam}`, data: gp.regels });
    if (ctx.punt && bronnen.gebieden) {
      for (const g of bronnen.gebieden.filter((x) => x.gemeentecode === ctx.gemeentecode)) {
        if (g.polygoon.length < 3) continue;
        if (puntInPolygoon(ctx.punt, g.polygoon)) {
          lagen.push({ niveau: 'gebied', naam: `Gebied ${g.naam}`, data: g.regels });
        }
      }
    }
  }

  const out: Record<string, unknown> = {};
  for (const laag of lagen) {
    for (const [k, v] of Object.entries(laag.data)) {
      if (!v) continue;
      const w = v as ProfielWaarde<unknown>;
      out[k] = { ...w, laag: laag.niveau, laagNaam: laag.naam };
    }
  }
  for (const v of Object.values(out) as (ProfielWaarde<unknown> & { laag: LaagNiveau })[]) {
    if (v.laag === 'landelijk') v.status = 'afgeleid';
    if (v.status !== 'afgeleid' && isVerouderd(v, peildatum)) v.status = 'verouderd';
  }
  return out as OpgelostProfiel;
}

/** Platte waarden voor rekenwerk. */
export type ProfielWaarden = { [K in keyof OpgelostProfiel]: OpgelostProfiel[K]['waarde'] };
export function waarden(p: OpgelostProfiel): ProfielWaarden {
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) o[k] = v.waarde;
  return o as ProfielWaarden;
}

export const PROFIEL_LABELS: Record<keyof ProfielWaarden, string> = {
  aanvraagtermijnBuitenRijbaanDagen: 'Aanvraagtermijn buiten rijbaan (dagen)',
  aanvraagtermijnRijbaanDagen: 'Aanvraagtermijn rijbaan (dagen)',
  werkbareUrenWerkdag: 'Werkbare uren werkdag',
  werkbareUrenWeekend: 'Werkbare uren weekend',
  spitstijden: 'Spitstijden',
  hulpdienstVrijeBreedte: 'Hulpdiensten vrije breedte (m)',
  hulpdienstVrijeHoogte: 'Hulpdiensten vrije hoogte (m)',
  maxOpenSleuf: 'Max. lengte open sleuf (m)',
  maxOpenSleufTweeKanten: 'Max. open sleuf, adres van twee kanten bereikbaar (m)',
  voetgangerMinBreedte: 'Voetgangers min. vrije breedte (m)',
  voetgangerDraaicirkel: 'Voetgangers draaicirkel (m)',
  hellingbaanVanafHoogteverschilCm: 'Hellingbaan vanaf hoogteverschil (cm)',
  fietserMinBreedteEenrichting: 'Fietsers min. breedte eenrichting (m)',
  fietserMinBreedteTweerichting: 'Fietsers min. breedte tweerichting (m)',
  rijbaanMinTweerichting: 'Rijbaan min. tweerichting (m)',
  rijbaanMinTweerichtingBus: 'Rijbaan min. tweerichting met bus (m)',
  rijbaanMinEenStrook: 'Rijbaan min. één rijstrook (m)',
  bordenMaxDagenVooraf: 'Tijdelijke borden max. dagen vooraf',
  decemberstop: 'Decemberstop',
  verkeersbesluitVanafMaanden: 'Verkeersbesluit vanaf (maanden)',
  ovAfstemmingTermijnDagen: 'Termijn afstemming OV (dagen)',
  evenementenTermijnWeken: 'Termijn evenementen (weken)',
  loket: 'Loket / indienen',
  verkeersregelaarsVerplichtBijVerkeerslichten: 'Verkeersregelaars verplicht bij verkeerslichten',
  tekeningformaat: 'Tekeningformaat',
  evenementen: 'Bekende evenementen',
  bijzonderheden: 'Bijzonderheden',
};
