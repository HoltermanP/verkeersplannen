import {
  aanvraaggegevens, datumKort, maakXlsx, maakZip, materiaalBlad, materiaalKosten, naarDXF, plusDagen,
  type Klant, type Materiaalprijzen, type PlanUitwerking, type Project, type ZipBestand,
} from '../core';
import { maakBewonersbriefPdf, maakVerkeersplanPdf, type PdfOpties } from './pdf';

const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

/** Uiterste datum waarop de aanvraag bij de wegbeheerder moet liggen: start van de eerste fase min de aanvraagtermijn. */
export function uitersteIndiendatum(plan: PlanUitwerking): { datum: string; termijn: number; start: string } | null {
  const f = [...plan.fasen].filter((x) => x.planning.start).sort((a, b) => a.planning.start.localeCompare(b.planning.start))[0];
  if (!f) return null;
  const termijn = Math.max(...plan.fasen.map((x) => x.planning.aanvraagtermijnDagen));
  return { datum: plusDagen(f.planning.start, -termijn), termijn, start: f.planning.start };
}

export function materiaalstaatXlsx(project: Project, plan: PlanUitwerking, prijzen: Materiaalprijzen): Blob {
  const blad = materiaalBlad(`${project.projectnummer} ${project.naam}`.trim(), materiaalKosten(plan, prijzen));
  return new Blob([maakXlsx('Materiaalstaat', blad, { breedtes: [8, 52, 14, 9, 10, 11, 22, 20, 44], vet: [0, 1, blad.length - 1] }) as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/** Alles wat de klant nodig heeft om in te dienen en uit te voeren, in één zip met vaste bestandsnamen. */
export async function maakLeverpakket(project: Project, klant: Klant | null, plan: PlanUitwerking, opties: PdfOpties, prijzen: Materiaalprijzen): Promise<Blob> {
  const v = project.versies.at(-1)?.nummer ?? 1;
  const basis = `${project.projectnummer || 'verkeersplan'}_v${v}`;
  const bestanden: ZipBestand[] = [{ naam: `${basis}_verkeersplan.pdf`, inhoud: await bytes(await maakVerkeersplanPdf(project, klant, plan, opties)) }];
  for (const f of plan.fasen) {
    if (f.fase.werkvak.length < 2) continue;
    bestanden.push({ naam: `${basis}_bewonersbrief_fase${f.fase.naam}.pdf`, inhoud: await bytes(await maakBewonersbriefPdf(project, klant, plan, f)) });
  }
  bestanden.push({ naam: `${basis}_tekening.dxf`, inhoud: naarDXF(plan.fasen) });
  bestanden.push({ naam: `${basis}_materiaalstaat.xlsx`, inhoud: await bytes(materiaalstaatXlsx(project, plan, prijzen)) });
  bestanden.push({ naam: `${basis}_aanvraaggegevens.json`, inhoud: JSON.stringify(aanvraaggegevens(project, plan, klant), null, 2) });
  const loket = plan.profiel.loket.waarde;
  const uiterst = uitersteIndiendatum(plan);
  bestanden.push({ naam: 'LEESMIJ.txt', inhoud: [
    `Verkeersplan ${project.projectnummer} ${project.naam}, versie ${v}`,
    '',
    'In dit pakket:',
    ...bestanden.map((b) => `- ${b.naam}`),
    '',
    `Indienen: ${loket.naam}${loket.url ? ' (' + loket.url + ')' : ''}.`,
    uiterst ? `Aanvraagtermijn ${uiterst.termijn} dagen: uiterlijk ${datumKort(uiterst.datum)} indienen voor een start op ${datumKort(uiterst.start)}.` : '',
    'De aanvraaggegevens (JSON) bevatten de velden die het loket vraagt; de DXF staat in RD-coördinaten.',
    'De bewonersbrief is een concept: controleer de datums en vul de eigen contactgegevens aan.',
  ].filter((r, i, a) => r !== '' || a[i - 1] !== '').join('\r\n') });
  return new Blob([maakZip(bestanden) as BlobPart], { type: 'application/zip' });
}

/** Conceptmail aan de klant bij de levering; de bijlage moet de gebruiker zelf toevoegen. */
export function leverMail(project: Project, klant: Klant | null, plan: PlanUitwerking): string {
  const v = project.versies.at(-1)?.nummer ?? 1;
  const loket = plan.profiel.loket.waarde;
  const uiterst = uitersteIndiendatum(plan);
  const regels = [
    `Beste ${klant?.contactpersoon || 'heer, mevrouw'},`,
    '',
    `Hierbij het verkeersplan voor ${project.naam} (${project.projectnummer}, versie ${v}). In de bijlage: het verkeersplan met tekeningen en toelichting, de bewonersbrief, de tekening als DXF, de materiaalstaat en de aanvraaggegevens.`,
    '',
    `Indienen gaat via ${loket.naam}${loket.url ? ' (' + loket.url + ')' : ''}.${uiterst ? ` De aanvraagtermijn is ${uiterst.termijn} dagen: dien uiterlijk ${datumKort(uiterst.datum)} in om op ${datumKort(uiterst.start)} te kunnen starten.` : ''}`,
    '',
    'Opmerkingen van de wegbeheerder verwerk ik graag in een nieuwe versie.',
    '',
    'Met vriendelijke groet,',
    project.opsteller || '',
  ];
  return `mailto:${encodeURIComponent(klant?.email ?? '')}?subject=${encodeURIComponent(`Verkeersplan ${project.projectnummer} ${project.naam}, versie ${v}`)}&body=${encodeURIComponent(regels.join('\r\n'))}`;
}
