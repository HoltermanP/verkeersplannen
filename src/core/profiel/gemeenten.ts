import type { GemeenteProfiel } from './types';

/**
 * Gemeentelijke laag die met de app wordt meegeleverd. Overige gemeenten krijgen
 * automatisch een profiel uit de landelijke en provinciale laag (status 'afgeleid').
 * Aanvullingen per gemeente worden in de database opgeslagen via het scherm Gemeenteprofielen.
 */
const westlandBron = {
  titel: 'Richtlijn verkeersmaatregelen gemeente Westland 2.0 (Gemeenteblad 2024, 521755)',
  url: 'https://zoek.officielebekendmakingen.nl/gmb-2024-521755.html',
  datum: '2026-12-11', // datum van uitlezen; richtlijn gepubliceerd december 2024
};
const uit = <T,>(waarde: T, notitie?: string) => ({ waarde, status: 'uitgelezen' as const, bron: westlandBron, notitie });

export const MEEGELEVERDE_GEMEENTEN: Record<string, GemeenteProfiel> = {
  '1783': {
    code: '1783',
    naam: 'Westland',
    provincie: 'Zuid-Holland',
    documenten: [westlandBron],
    regels: {
      aanvraagtermijnBuitenRijbaanDagen: uit(14, '2 weken voor berm, voetpad, fietspad of halve rijbaan.'),
      aanvraagtermijnRijbaanDagen: uit(28, '4 weken voor een hele rijbaan.'),
      werkbareUrenWerkdag: uit<[string, string][]>([['09:00', '16:00'], ['19:00', '07:00']], 'Materiaal alleen binnen deze tijden plaatsen of verwijderen.'),
      spitstijden: uit<[string, string][]>([['07:00', '09:00'], ['16:00', '19:00']]),
      hulpdienstVrijeBreedte: uit(3.5),
      hulpdienstVrijeHoogte: uit(4.2),
      maxOpenSleuf: uit(40),
      maxOpenSleufTweeKanten: uit(80),
      voetgangerMinBreedte: uit(1.0),
      voetgangerDraaicirkel: uit(1.5),
      hellingbaanVanafHoogteverschilCm: uit(2),
      bordenMaxDagenVooraf: uit(3, 'Uiterlijk de eerstvolgende werkdag na afloop verwijderen.'),
      decemberstop: uit({ van: '11-15', tot: '12-31', alleenWinkelgebied: true }, 'Geen civiel werk in winkelgebieden van 15 november tot 1 januari.'),
      verkeersbesluitVanafMaanden: uit(4, 'Verkeersbesluit wordt gepubliceerd.'),
      ovAfstemmingTermijnDagen: uit(90, 'Termijn per vervoerder 10 dagen tot 3 maanden; strengste aangehouden.'),
      evenementenTermijnWeken: uit(12, 'Evenementenvergunning 3 tot 12 weken.'),
    },
  },
};
