import { describe, expect, it, vi } from 'vitest';
import { legeIntake, legeOmgeving, vulSchattingenAan, werkPlanUit, type LngLat, type Project } from '../src/core';

// De kaartbibliotheek werkt alleen in een browser. Voor de test staat er een kaart die niets tekent maar wel
// rekent zoals de echte (Web Mercator), zodat de tekeningbladen met borden, maatvoering en legenda worden opgebouwd.
vi.mock('maplibre-gl', () => {
  const merc = (p: LngLat, zoom: number): [number, number] => {
    const s = 512 * Math.pow(2, zoom);
    const y = Math.log(Math.tan(Math.PI / 4 + (p[1] * Math.PI) / 360));
    return [((p[0] + 180) / 360) * s, (0.5 - y / (2 * Math.PI)) * s];
  };
  class LngLatBounds {
    w = Infinity; s = Infinity; e = -Infinity; n = -Infinity;
    constructor(a?: LngLat, b?: LngLat) { if (a) this.extend(a); if (b) this.extend(b); }
    extend(p: LngLat) { this.w = Math.min(this.w, p[0]); this.e = Math.max(this.e, p[0]); this.s = Math.min(this.s, p[1]); this.n = Math.max(this.n, p[1]); return this; }
  }
  class Map {
    zoom = 17; midden: LngLat = [0, 0]; px: { w: number; h: number };
    constructor(o: { container: { style: { width: string; height: string } } }) { this.px = { w: parseInt(o.container.style.width, 10), h: parseInt(o.container.style.height, 10) }; }
    on(soort: string, f: () => void) { if (soort === 'load') queueMicrotask(f); }
    once(_soort: string, f: () => void) { queueMicrotask(f); }
    fitBounds(b: LngLatBounds, o: { padding: number; maxZoom: number }) {
      this.midden = [(b.w + b.e) / 2, (b.s + b.n) / 2];
      for (this.zoom = o.maxZoom; this.zoom > 1; this.zoom -= 0.25) {
        const a = merc([b.w, b.n], this.zoom), c = merc([b.e, b.s], this.zoom);
        if (c[0] - a[0] <= this.px.w - 2 * o.padding && c[1] - a[1] <= this.px.h - 2 * o.padding) break;
      }
    }
    getCenter() { return { lng: this.midden[0], lat: this.midden[1] }; }
    getZoom() { return this.zoom; }
    setZoom(z: number) { this.zoom = z; }
    addSource() {} addLayer() {} remove() {}
    getCanvas() { return { toDataURL: () => '' }; }
    project(p: LngLat) { const a = merc(p, this.zoom), m = merc(this.midden, this.zoom); return { x: a[0] - m[0] + this.px.w / 2, y: a[1] - m[1] + this.px.h / 2 }; }
  }
  return { Map, LngLatBounds };
});
// 1x1 PNG in plaats van de symboolafbeelding (die vraagt een canvas)
vi.mock('../src/web/symboolgrafiek', () => ({
  symboolPng: async () => ({ data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', w: 28, h: 28 }),
}));
vi.stubGlobal('document', { createElement: () => ({ style: {}, remove() {} }), body: { appendChild() {} } });

const V = '2026-12-12';
const klant = { id: 'k', bedrijf: 'Aannemer BV', contactpersoon: 'J. Jansen', telefoon: '010-1234567', calamiteitennummer: '06-12345678', email: 'info@example.nl', brl9101: true };
const basis = (): Project => ({
  id: 'p', klantId: null, naam: 'Proefproject', projectnummer: 'P-1', status: 'intake', aangemaakt: V, gewijzigd: V, opsteller: 'Ingenieur',
  intake: { ...legeIntake('huisaansluiting-trottoir', V), startdatum: '2027-03-01', omschrijving: 'Aansluiting leggen' },
  omgeving: vulSchattingenAan({ ...legeOmgeving(), straatnaam: { waarde: 'Dorpsstraat', bron: 'open data' } }),
  fasen: [{ id: 'f', naam: '1', werkvak: [], positie: 'rijbaan', zijde: 'rechts', werkvakBreedte: 1.5, keuze: {}, symbolenVergrendeld: false, symbolen: [], omleiding: [] }],
  versies: [],
});
const paginas = (tekst: string) => (tekst.match(/\/Type \/Page\b/g) ?? []).length;
const a3 = (tekst: string) => (tekst.match(/\/MediaBox \[0 0 1190\.\d+ 841\.\d+\]/g) ?? []).length;

describe('verkeersplan als PDF', () => {
  it('maakt voorblad en tekstpagina\'s voor een project zonder getekend werkvak', async () => {
    const { maakVerkeersplanPdf } = await import('../src/web/pdf');
    const project = basis();
    const blob = await maakVerkeersplanPdf(project, klant, werkPlanUit(project, klant, {}, V), { ondergrond: 'bgt', metBestaand: false });
    const tekst = Buffer.from(await blob.arrayBuffer()).toString('latin1');
    expect(tekst.startsWith('%PDF')).toBe(true);
    expect(paginas(tekst)).toBeGreaterThanOrEqual(4);
    expect(a3(tekst)).toBe(1); // alleen het voorblad
  });

  it('maakt tekeningbladen: bestaande situatie, maatregel per fase en omleiding', async () => {
    const { maakVerkeersplanPdf } = await import('../src/web/pdf');
    const project = basis();
    const werkvak: LngLat[] = [[4.2200, 51.9900], [4.2210, 51.9903]];
    project.fasen = [
      { ...project.fasen[0], werkvak, keuze: { auto: 'A6' }, omleiding: [[4.2195, 51.9899], [4.2190, 51.9910], [4.2215, 51.9912], [4.2216, 51.9904]] },
      { ...project.fasen[0], id: 'g', naam: '2', werkvak: [[4.2210, 51.9903], [4.2220, 51.9906]], keuze: { auto: 'A2' } },
    ];
    project.versies = [{ nummer: 1, datum: V, omschrijving: 'Eerste opzet' }, { nummer: 2, datum: V, omschrijving: 'Opmerkingen gemeente' }];
    const plan = werkPlanUit(project, klant, {}, V);
    expect(plan.fasen[0].symbolen.length).toBeGreaterThan(5);
    const blob = await maakVerkeersplanPdf(project, klant, plan, { ondergrond: 'bgt', metBestaand: true, wijzigingen: ['Fase 1: werkvak opnieuw getekend (40 m → 76 m)'] });
    const tekst = Buffer.from(await blob.arrayBuffer()).toString('latin1');
    // voorblad, bestaande situatie, twee maatregeltekeningen en één omleidingstekening op A3
    expect(a3(tekst)).toBe(5);
    expect(paginas(tekst)).toBeGreaterThanOrEqual(10);
  }, 30_000);

  it('bundelt het leverpakket: plan, bewonersbrief, DXF, materiaalstaat, aanvraaggegevens en leesmij', async () => {
    const { maakLeverpakket, leverMail, uitersteIndiendatum } = await import('../src/web/leverpakket');
    const { writeFileSync } = await import('node:fs');
    const project = basis();
    project.fasen = [{ ...project.fasen[0], werkvak: [[4.2200, 51.9900], [4.2210, 51.9903]], keuze: { auto: 'A2' } }];
    project.versies = [{ nummer: 1, datum: V, omschrijving: 'Eerste opzet' }];
    const plan = werkPlanUit(project, klant, {}, V);
    const blob = await maakLeverpakket(project, klant, plan, { ondergrond: 'bgt', metBestaand: false }, { 'Verkeersbord (alle typen)': 1.25 });
    const zip = Buffer.from(await blob.arrayBuffer());
    if (process.env.VP_PROEF_UIT) writeFileSync(process.env.VP_PROEF_UIT, zip);
    const namen: string[] = [];
    for (let p = 0; zip.readUInt32LE(p) === 0x04034b50;) { const n = zip.readUInt16LE(p + 26); namen.push(zip.subarray(p + 30, p + 30 + n).toString('utf8')); p += 30 + n + zip.readUInt32LE(p + 18); }
    expect(namen).toEqual(['P-1_v1_verkeersplan.pdf', 'P-1_v1_bewonersbrief_fase1.pdf', 'P-1_v1_tekening.dxf', 'P-1_v1_materiaalstaat.xlsx', 'P-1_v1_aanvraaggegevens.json', 'LEESMIJ.txt']);
    const u = uitersteIndiendatum(plan)!;
    expect(u.start).toBe('2027-03-01');
    expect(u.datum).toBe('2027-02-01'); // 28 dagen aanvraagtermijn voor werk in de rijbaan
    const mail = decodeURIComponent(leverMail(project, klant, plan));
    expect(mail.startsWith('mailto:info@example.nl?subject=Verkeersplan P-1 Proefproject, versie 1')).toBe(true);
    expect(mail).toContain('Beste J. Jansen,');
  }, 30_000);
});
