// Eenvoudig Excel-bestand (.xlsx): één werkblad met tekst en getallen, vette koprij en kolombreedtes.
import { maakZip } from './zip';

export type Cel = string | number | null | undefined;

const x = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const kolom = (i: number) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

export function maakXlsx(bladnaam: string, rijen: Cel[][], opties: { breedtes?: number[]; vet?: number[] } = {}): Uint8Array {
  const vet = new Set(opties.vet ?? [0]);
  const data = rijen.map((rij, r) => `<row r="${r + 1}">${rij.map((c, k) => {
    const ref = `${kolom(k)}${r + 1}`, stijl = vet.has(r) ? ' s="1"' : '';
    if (c === null || c === undefined || c === '') return '';
    return typeof c === 'number' && isFinite(c) ? `<c r="${ref}"${stijl}><v>${c}</v></c>` : `<c r="${ref}"${stijl} t="inlineStr"><is><t xml:space="preserve">${x(String(c))}</t></is></c>`;
  }).join('')}</row>`).join('');
  const cols = opties.breedtes?.length ? `<cols>${opties.breedtes.map((b, i) => `<col min="${i + 1}" max="${i + 1}" width="${b}" customWidth="1"/>`).join('')}</cols>` : '';
  const kop = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  return maakZip([
    { naam: '[Content_Types].xml', inhoud: `${kop}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
    { naam: '_rels/.rels', inhoud: `${kop}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { naam: 'xl/workbook.xml', inhoud: `${kop}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${x(bladnaam.slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { naam: 'xl/_rels/workbook.xml.rels', inhoud: `${kop}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { naam: 'xl/styles.xml', inhoud: `${kop}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>` },
    { naam: 'xl/worksheets/sheet1.xml', inhoud: `${kop}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${data}</sheetData></worksheet>` },
  ]);
}
