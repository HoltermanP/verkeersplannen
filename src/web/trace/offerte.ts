// Offerte voor het tracéplan en het kostenadvies voor de uitvoering, als PDF op A4.
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { euro, type TraceOfferte, type Uitvoeringskosten } from '../../core';

const L = 20, R = 190;
const ACCENT: [number, number, number] = [24, 62, 110];
const datumNL = (iso: string) => new Date(iso.slice(0, 10) + 'T00:00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
// jsPDF kent in de standaardfonts geen harde spatie
const geld = (x: number) => euro(x).replace(/ | /g, ' ');
const getal = (x: number) => x.toLocaleString('nl-NL', { maximumFractionDigits: 2 });
const eindY = (doc: jsPDF) => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

function maak() {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const font = (stijl: 'normal' | 'bold', pt = 10, kleur: number | [number, number, number] = 20) => {
    doc.setFont('helvetica', stijl); doc.setFontSize(pt);
    if (typeof kleur === 'number') doc.setTextColor(kleur); else doc.setTextColor(...kleur);
  };
  return { doc, font };
}

export function maakOffertePdf(o: TraceOfferte): jsPDF {
  const { doc, font } = maak();
  const a = o.afzender;
  font('bold', 16, ACCENT); doc.text(a.naam || 'Bedrijfsnaam ontbreekt', L, 24);
  font('normal', 9, 90);
  [a.adres, a.postcodePlaats, [a.telefoon, a.email].filter(Boolean).join(' · ')].filter(Boolean).forEach((r, i) => doc.text(r, L, 30 + i * 4.4));
  font('bold', 20, ACCENT); doc.text('OFFERTE', R, 24, { align: 'right' });
  doc.setDrawColor(...ACCENT); doc.setLineWidth(0.7); doc.line(L, 46, R, 46);

  font('normal', 8.5, 110); doc.text('Offerte aan', L, 56);
  font('bold', 10.5); doc.text(o.klant.bedrijf || 'Klant nog niet gekozen', L, 61.5);
  font('normal', 10);
  [o.klant.contactpersoon && `t.a.v. ${o.klant.contactpersoon}`, o.klant.adres, o.klant.postcodePlaats].filter(Boolean).forEach((r, i) => doc.text(r as string, L, 66.5 + i * 4.8));
  ([['Offertenummer', o.nummer], ['Datum', datumNL(o.datum)], ['Geldig tot', datumNL(o.geldigTot)], ['Project', o.projectnummer]] as [string, string][]).forEach(([k, v], i) => {
    font('normal', 8.5, 110); doc.text(k, 125, 56 + i * 5.2);
    font(i === 0 ? 'bold' : 'normal', 10); doc.text(v, 152, 56 + i * 5.2);
  });

  font('bold', 11); doc.text(doc.splitTextToSize(`Tracéplan ${o.projectnaam}`, R - L)[0], L, 94);
  font('normal', 9, 90); doc.text('Verkeersplan voor graafwerk langs de weg: tijdelijke verkeersmaatregelen volgens CROW 96b.', L, 99.2);

  autoTable(doc, {
    startY: 105,
    head: [['Omschrijving', 'Aantal', 'Prijs', 'Bedrag']],
    body: o.regels.map((r) => [r.omschrijving, getal(r.aantal), geld(r.prijs), geld(r.bedrag)]),
    margin: { left: L, right: 210 - R },
    styles: { fontSize: 9.5, cellPadding: 2, overflow: 'linebreak', textColor: 20 },
    headStyles: { fillColor: ACCENT, textColor: 255 },
    columnStyles: { 1: { halign: 'right', cellWidth: 18 }, 2: { halign: 'right', cellWidth: 28 }, 3: { halign: 'right', cellWidth: 30 } },
    didParseCell: (d) => { if (d.section === 'head' && d.column.index > 0) d.cell.styles.halign = 'right'; },
    theme: 'striped',
  });
  let y = eindY(doc) + 8;
  const totaal = (label: string, bedrag: number, vet = false) => {
    font(vet ? 'bold' : 'normal', vet ? 11 : 10); doc.text(label, 125, y); doc.text(geld(bedrag), R - 2, y, { align: 'right' }); y += vet ? 7 : 5.4;
  };
  totaal('Subtotaal excl. btw', o.subtotaal);
  totaal(`Btw ${o.btwPercentage}%`, o.btw);
  doc.setDrawColor(120); doc.setLineWidth(0.3); doc.line(125, y - 2.6, R, y - 2.6); y += 2.4;
  totaal('Totaal incl. btw', o.totaal, true);

  y += 6;
  font('bold', 10); doc.text('Wat u krijgt', L, y); y += 5.5;
  font('normal', 9.5);
  for (const r of o.inbegrepen) {
    const regels = doc.splitTextToSize(r, R - L - 5) as string[];
    doc.text('-', L, y); doc.text(regels, L + 4, y, { lineHeightFactor: 1.3 }); y += regels.length * 4.6 + 1;
  }
  y += 4;
  doc.text(doc.splitTextToSize(`Deze offerte is geldig tot ${datumNL(o.geldigTot)}. Facturering na levering van het plan, betaling binnen ${o.betaaltermijnDagen} dagen. Aantallen volgen uit het verwerkte tracé; wijzigt het tracé, dan wijzigt de prijs naar rato.`, R - L), L, y, { lineHeightFactor: 1.35 });

  const voet = [a.naam, a.kvk && `KvK ${a.kvk}`, a.btwNummer && `Btw ${a.btwNummer}`, a.iban && `IBAN ${a.iban}`].filter(Boolean).join('  ·  ');
  doc.setDrawColor(200); doc.setLineWidth(0.2); doc.line(L, 281, R, 281);
  font('normal', 8, 110); doc.text(voet, 105, 286, { align: 'center' });
  return doc;
}

export function maakKostenadviesPdf(k: Uitvoeringskosten, project: { nummer: string; naam: string; afzender: string }): jsPDF {
  const { doc, font } = maak();
  font('bold', 15, ACCENT); doc.text('Kostenadvies uitvoering verkeersmaatregelen', L, 22);
  font('normal', 10); doc.text(`${project.nummer}  ${project.naam}`, L, 29);
  font('normal', 9, 90); doc.text(`${project.afzender ? project.afzender + ', ' : ''}${datumNL(new Date().toISOString())}. Advies, geen aanbieding. Bedragen exclusief btw.`, L, 34);

  autoTable(doc, {
    startY: 40, head: [['Post', 'Kosten']],
    body: [...k.perPost.map((p) => [p.post, geld(p.kosten)]), ['Totaal', geld(k.totaal)]],
    margin: { left: L, right: 210 - R }, styles: { fontSize: 9.5, cellPadding: 1.8, textColor: 20 }, headStyles: { fillColor: ACCENT, textColor: 255 },
    columnStyles: { 1: { halign: 'right', cellWidth: 35 } }, theme: 'striped',
    didParseCell: (d) => { if (d.section === 'body' && d.row.index === k.perPost.length) d.cell.styles.fontStyle = 'bold'; if (d.section === 'head' && d.column.index > 0) d.cell.styles.halign = 'right'; },
  });
  autoTable(doc, {
    startY: eindY(doc) + 6, head: [['Fase', 'Periode', 'Kosten']],
    body: k.perFase.map((f) => [f.fase, f.periode, geld(f.kosten)]),
    margin: { left: L, right: 210 - R }, styles: { fontSize: 9, cellPadding: 1.5, textColor: 20 }, headStyles: { fillColor: ACCENT, textColor: 255 },
    columnStyles: { 2: { halign: 'right', cellWidth: 35 } }, theme: 'striped',
    didParseCell: (d) => { if (d.section === 'head' && d.column.index === 2) d.cell.styles.halign = 'right'; },
  });
  autoTable(doc, {
    startY: eindY(doc) + 6, head: [['Fase', 'Post', 'Omschrijving', 'Aantal', 'Dagen', 'Prijs', 'Kosten']],
    body: k.regels.map((r) => [r.fase, r.post, r.omschrijving + (r.richtprijs ? ' *' : ''), `${getal(r.aantal)} ${r.eenheid}`, r.dagen ?? '', geld(r.prijs), geld(r.kosten)]),
    margin: { left: L, right: 210 - R }, styles: { fontSize: 7.5, cellPadding: 1.1, textColor: 20, overflow: 'linebreak' }, headStyles: { fillColor: ACCENT, textColor: 255 },
    columnStyles: { 0: { cellWidth: 24 }, 1: { cellWidth: 26 }, 3: { halign: 'right', cellWidth: 17 }, 4: { halign: 'right', cellWidth: 11 }, 5: { halign: 'right', cellWidth: 18 }, 6: { halign: 'right', cellWidth: 21 } }, theme: 'striped',
  });
  let y = eindY(doc) + 7;
  if (y > 240) { doc.addPage(); y = 22; }
  font('bold', 9.5); doc.text('Uitgangspunten', L, y); y += 5;
  font('normal', 8.5);
  for (const u of [...k.uitgangspunten, ...(k.richtprijzen.length ? [`* Gerekend met een richtprijs van de app (aanname) omdat er geen eigen prijs is ingevuld: ${k.richtprijzen.join(', ')}.`] : [])]) {
    const regels = doc.splitTextToSize(u, R - L - 5) as string[];
    if (y + regels.length * 4 > 285) { doc.addPage(); y = 22; }
    doc.text('-', L, y); doc.text(regels, L + 4, y, { lineHeightFactor: 1.25 }); y += regels.length * 4 + 1;
  }
  return doc;
}
