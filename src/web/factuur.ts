import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { euro, type Factuur } from '../core';

const L = 20, R = 190;
const ACCENT: [number, number, number] = [24, 62, 110];
const datumNL = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
// jsPDF kent in de standaardfonts geen harde spatie
const geld = (x: number) => euro(x).replace(/ | /g, ' ');

/** Factuur op A4 met de wettelijk verplichte gegevens (afzender, KvK, btw-nummer, nummer, datum, btw-uitsplitsing). */
export function maakFactuurPdf(f: Factuur): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const font = (stijl: 'normal' | 'bold', pt = 10, kleur: number | [number, number, number] = 20) => {
    doc.setFont('helvetica', stijl); doc.setFontSize(pt);
    if (typeof kleur === 'number') doc.setTextColor(kleur); else doc.setTextColor(...kleur);
  };
  const a = f.afzender;

  font('bold', 16, ACCENT); doc.text(a.naam || 'Bedrijfsnaam ontbreekt', L, 24);
  font('normal', 9, 90);
  [a.adres, a.postcodePlaats, [a.telefoon, a.email].filter(Boolean).join(' · ')].filter(Boolean).forEach((r, i) => doc.text(r, L, 30 + i * 4.4));
  font('bold', 20, ACCENT); doc.text(f.status === 'concept' ? 'CONCEPTFACTUUR' : 'FACTUUR', R, 24, { align: 'right' });
  doc.setDrawColor(...ACCENT); doc.setLineWidth(0.7); doc.line(L, 46, R, 46);

  font('normal', 8.5, 110); doc.text('Factuur aan', L, 56);
  font('bold', 10.5); doc.text(f.klant.bedrijf || 'Klant ontbreekt', L, 61.5);
  font('normal', 10);
  [f.klant.contactpersoon && `t.a.v. ${f.klant.contactpersoon}`, f.klant.adres, f.klant.postcodePlaats].filter(Boolean).forEach((r, i) => doc.text(r as string, L, 66.5 + i * 4.8));

  const meta: [string, string][] = [
    ['Factuurnummer', f.nummer], ['Factuurdatum', datumNL(f.datum)], ['Vervaldatum', datumNL(f.vervaldatum)], ['Project', f.projectnummer],
    ...(f.referentie ? [['Uw referentie', f.referentie] as [string, string]] : []),
  ];
  meta.forEach(([k, v], i) => {
    font('normal', 8.5, 110); doc.text(k, 125, 56 + i * 5.2);
    font(i === 0 ? 'bold' : 'normal', 10); doc.text(doc.splitTextToSize(v, 38)[0], 152, 56 + i * 5.2);
  });

  font('bold', 11); doc.text(doc.splitTextToSize(`Verkeersplan ${f.projectnaam}`, R - L)[0], L, 94);
  font('normal', 9, 90); doc.text(`Tijdelijke verkeersmaatregelen (CROW 96b), versie ${f.planVersie}. Geleverd op ${datumNL(f.datum)}.`, L, 99.2);

  autoTable(doc, {
    startY: 105,
    head: [['Omschrijving', 'Aantal', 'Prijs', 'Bedrag']],
    body: f.regels.map((r) => [r.omschrijving, String(r.aantal), geld(r.prijs), geld(r.bedrag)]),
    margin: { left: L, right: 210 - R },
    styles: { fontSize: 9.5, cellPadding: 2, overflow: 'linebreak', textColor: 20 },
    headStyles: { fillColor: ACCENT, textColor: 255 },
    columnStyles: { 1: { halign: 'right', cellWidth: 18 }, 2: { halign: 'right', cellWidth: 28 }, 3: { halign: 'right', cellWidth: 30 } },
    didParseCell: (d) => { if (d.section === 'head' && d.column.index > 0) d.cell.styles.halign = 'right'; },
    theme: 'striped',
  });
  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  if (y > 225) { doc.addPage(); y = 25; }

  const totaal = (label: string, bedrag: number, vet = false) => {
    font(vet ? 'bold' : 'normal', vet ? 11 : 10); doc.text(label, 125, y); doc.text(geld(bedrag), R - 2, y, { align: 'right' }); y += vet ? 7 : 5.4;
  };
  totaal('Subtotaal excl. btw', f.subtotaal);
  totaal(`Btw ${f.btwPercentage}%`, f.btw);
  doc.setDrawColor(120); doc.setLineWidth(0.3); doc.line(125, y - 2.6, R, y - 2.6); y += 2.4;
  totaal('Totaal incl. btw', f.totaal, true);

  y += 8;
  font('normal', 10);
  const betaal = `Wij verzoeken u ${geld(f.totaal)} binnen ${f.betaaltermijnDagen} dagen, uiterlijk ${datumNL(f.vervaldatum)}, over te maken op ${a.iban || '[IBAN ontbreekt]'} ten name van ${a.tenaamstelling || a.naam || '[tenaamstelling ontbreekt]'}, onder vermelding van factuurnummer ${f.nummer}.`;
  doc.text(doc.splitTextToSize(betaal, R - L), L, y, { lineHeightFactor: 1.35 });

  const voet = [a.naam, a.kvk && `KvK ${a.kvk}`, a.btwNummer && `Btw ${a.btwNummer}`, a.iban && `IBAN ${a.iban}`].filter(Boolean).join('  ·  ');
  for (let p = 1; p <= doc.getNumberOfPages(); p++) {
    doc.setPage(p);
    doc.setDrawColor(200); doc.setLineWidth(0.2); doc.line(L, 281, R, 281);
    font('normal', 8, 110); doc.text(voet, 105, 286, { align: 'center' });
  }
  return doc;
}
