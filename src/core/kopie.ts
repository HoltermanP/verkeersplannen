import type { Fase, Project } from './types';

export interface KopieOpties {
  naam: string;
  projectnummer: string;
  /** Werkvakken, omgeving, tekening en datums meenemen (kopie van hetzelfde werk) of leeg beginnen (ander werk, zelfde opzet). */
  metLocatie: boolean;
  sjabloon?: boolean;
  nu: string; // ISO-tijdstip
  nieuweId: () => string;
  omschrijving?: string;
}

/**
 * Kopie van een project als nieuw project. Wat bij het oude plan hoort (status, versies, levering, factuurkeuzes,
 * reactie van de wegbeheerder) gaat niet mee. Zonder locatie blijven intake, klant en fase-indeling over.
 */
export function kopieerProject(bron: Project, o: KopieOpties): Project {
  const p: Project = structuredClone(bron);
  const fasen: Fase[] = p.fasen.map((f) => (o.metLocatie
    ? { ...f, id: o.nieuweId(), routeToets: undefined }
    : { id: o.nieuweId(), naam: f.naam, werkvak: [], positie: f.positie, zijde: f.zijde, werkvakBreedte: f.werkvakBreedte, keuze: {}, symbolenVergrendeld: false, symbolen: [], omleiding: [] }));
  return {
    id: '', klantId: p.klantId, naam: o.naam, projectnummer: o.projectnummer, status: 'intake', aangemaakt: o.nu, gewijzigd: o.nu, opsteller: p.opsteller,
    intake: o.metLocatie ? p.intake : { ...p.intake, adres: '', startdatum: '', klicMeldnummer: '', instemmingsbesluitNummer: '' },
    omgeving: o.metLocatie ? p.omgeving : null,
    fasen: fasen.length ? fasen : [],
    versies: [{ nummer: 1, datum: o.nu.slice(0, 10), omschrijving: o.omschrijving ?? 'Eerste opzet' }],
    ...(o.sjabloon ? { sjabloon: true } : {}),
  };
}

/** Volgend vrij projectnummer van het jaar (VPjjjj-nnn), ook als er projecten zijn verwijderd. */
export function volgendProjectnummer(bestaand: string[], jaar: number): string {
  const prefix = `VP${jaar}-`;
  const hoogste = Math.max(0, ...bestaand.filter((n) => n.startsWith(prefix)).map((n) => parseInt(n.slice(prefix.length), 10)).filter((n) => !isNaN(n)));
  return prefix + String(hoogste + 1).padStart(3, '0');
}
