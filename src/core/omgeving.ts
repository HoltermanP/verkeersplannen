import type { Bronwaarde, Omgeving, Wegcategorie } from './types';

const g = <T,>(waarde: T, toelichting?: string): Bronwaarde<T> => ({ waarde, bron: 'geschat', toelichting });

export function legeOmgeving(): Omgeving {
  return {
    gemeente: { waarde: { code: '', naam: '' }, bron: 'handmatig' },
    provincie: { waarde: '', bron: 'handmatig' },
    straatnaam: { waarde: '', bron: 'handmatig' },
    woonplaats: { waarde: '', bron: 'handmatig' },
    wegbeheerder: { waarde: { soort: 'onbekend', naam: '' }, bron: 'handmatig' },
    binnenBebouwdeKom: g(true),
    wegcategorie: g<Wegcategorie>('erftoegangsweg'),
    maxSnelheid: g(30),
    intensiteitMvtPerUur: g(100),
    vrachtAandeel: g(0.05),
    fietsintensiteit: g<'laag' | 'gemiddeld' | 'hoog'>('gemiddeld'),
    profiel: {
      rijbaanBreedte: g(5.5),
      rijstroken: g(2),
      fietsvoorziening: g<'geen' | 'fietsstrook' | 'vrijliggend fietspad'>('geen'),
      fietspadBreedte: g(0),
      trottoirBreedte: g(1.8),
      parkeerstrookBreedte: g(0),
      bermBreedte: g(0),
    },
    busroute: g(false),
    hoofdfietsroute: g(false),
    aanrijrouteHulpdiensten: g(false),
    winkelgebied: g(false),
    bushaltes: [],
    scholen: [],
    gevoeligeObjecten: [],
    adressenInWerkvak: 0,
    andereWerken: [],
    evenementen: [],
    waarschuwingen: [],
  };
}

/** Schattingen voor waarden die niet uit open data komen. Overschrijft alleen waarden met bron 'geschat'. */
export function vulSchattingenAan(o: Omgeving): Omgeving {
  const kom = o.binnenBebouwdeKom.waarde;
  const cat = o.wegcategorie.waarde;
  const schat = <T,>(b: Bronwaarde<T>, w: T, t: string): Bronwaarde<T> => (b.bron === 'geschat' ? { waarde: w, bron: 'geschat', toelichting: t } : b);
  const snelheid = kom ? (cat === 'erftoegangsweg' ? 30 : 50) : cat === 'erftoegangsweg' ? 60 : cat === 'stroomweg' ? 100 : 80;
  // Intensiteit maatgevend uur beide richtingen; grove kentallen (aanname)
  const int: Record<string, number> = { 'true-erftoegangsweg': 100, 'true-gebiedsontsluitingsweg': 700, 'true-stroomweg': 1500, 'false-erftoegangsweg': 60, 'false-gebiedsontsluitingsweg': 600, 'false-stroomweg': 2500 };
  return {
    ...o,
    maxSnelheid: schat(o.maxSnelheid, snelheid, `Geschat uit ${kom ? 'binnen' : 'buiten'} bebouwde kom en ${cat}`),
    intensiteitMvtPerUur: schat(o.intensiteitMvtPerUur, int[`${kom}-${cat}`], 'Kental per wegcategorie (aanname); vervang door telling of NDW-meetpunt'),
    vrachtAandeel: schat(o.vrachtAandeel, cat === 'erftoegangsweg' ? 0.03 : 0.08, 'Kental (aanname)'),
  };
}

/** Wegcategorie uit NWB-kenmerken (frc = functional road class, wegbeheerdersoort). */
export function categorieUitNWB(wegbehsrt: string, frc?: string | number): Wegcategorie {
  if (wegbehsrt === 'R') return 'stroomweg';
  if (wegbehsrt === 'P') return 'gebiedsontsluitingsweg';
  const f = Number(frc);
  if (!isNaN(f) && f <= 4) return 'gebiedsontsluitingsweg';
  return 'erftoegangsweg';
}

export const WEGBEHEERDER_NAMEN: Record<string, string> = { G: 'Gemeente', P: 'Provincie', R: 'Rijkswaterstaat', W: 'Waterschap', T: 'Overig (particulier/terrein)' };
