import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { Map as MLMap, LngLatBounds, type StyleSpecification } from 'maplibre-gl';
import {
  maakMaatOpmaak, maatTekst, maatvoering, vrijeRuimteStroken, type Maat, type MaatOpmaak, type VrijeRuimteStrook,
  aanvraaggegevens, afstandTekst, bbox, datumKort, periodeTekst, BORDEN, OMLEIDING_BORDCODES, routeNummer, bewonersbriefInhoud, OMLEIDING_KLEUR, omleidingLijnen, routeRegel, checklistUitvoering, Lijn, maatregel, maatvoeringLangs, middenpunt, naarWGS, PROFIEL_LABELS, stakeholders, symboolOmschrijving,
  tekeningOpmerkingen, toelichting, toetsPlaneisen, werktype, type FaseUitwerking, type Klant, type LngLat, type PlanUitwerking, type Project, type Sectie, type Symbool,
} from '../core';
import { ONDERGRONDEN, type Ondergrond } from './pdok';
import { symboolPng } from './symboolgrafiek';
import { maakBrief } from './brief';

export const A3 = { w: 420, h: 297 };
/** Breedte van de versietabel links van het tekenhoofd. */
const VERSIE_B = 62;
export const RAND = 10;

/**
 * Maten in de PDF met een decimale komma ("3,85 m"). De rekenkern levert getallen met een punt; hier wordt elke tekst
 * die het document in gaat omgezet, ook die van tabellen. Alleen getallen direct vóór "m" of "x", zodat versienummers
 * en datums ongemoeid blijven.
 */
const MAAT = /(\d)\.(\d{1,2})(?=\s?(?:m|x|km)\b)/g;
const nl = <T>(t: T): T => (typeof t === 'string' ? t.replace(MAAT, '$1,$2') : Array.isArray(t) ? t.map(nl) : t) as T;
export function nederlandseMaten(doc: jsPDF) {
  const d = doc as unknown as { text: (t: unknown, ...r: unknown[]) => unknown; splitTextToSize: (t: unknown, ...r: unknown[]) => unknown };
  const text = d.text.bind(doc), split = d.splitTextToSize.bind(doc);
  d.text = (t, ...r) => text(nl(t), ...r);
  d.splitTextToSize = (t, ...r) => split(nl(t), ...r);
}

export interface Opname { beeld: string; px: { w: number; h: number }; project: (p: LngLat) => [number, number]; mpp: number; /** Ronde schaal (1:n) als daar om gevraagd is. */ schaal?: number }
const SCHALEN = [100, 200, 250, 500, 750, 1000, 1500, 2000, 2500, 5000, 7500, 10000, 15000, 20000, 25000, 50000];

/** Maak een kaartopname buiten beeld met de gekozen ondergrond, werkvakken en omleiding. */
export async function kaartOpname(pts: LngLat[], ondergrond: Ondergrond, lagen: { werkvakken: { lijn: LngLat[]; breedte: number }[]; omleidingen: LngLat[][]; omleidingenVracht?: LngLat[][]; /** Vrije ruimte tussen werkruimte en langsafzetting, als witte strook met stippellijn. */ vrijeRuimte?: LngLat[][] }, px = { w: 1800, h: 1150 }, extra: { maxZoom?: number; padding?: number; hartlijn?: boolean; pixelRatio?: number; lijnen?: { lijn: LngLat[]; kleur: string; breedte?: number }[]; punten?: { positie: LngLat; kleur: string }[]; /** mm op papier per kaartpixel: de kaart wordt dan op een ronde schaal gezet. */ mmPerPx?: number } = {}): Promise<Opname> {
  const div = document.createElement('div');
  Object.assign(div.style, { position: 'fixed', left: '-20000px', top: '0', width: px.w + 'px', height: px.h + 'px', background: '#fff' });
  document.body.appendChild(div);
  const b = ONDERGRONDEN[ondergrond];
  const style: StyleSpecification = {
    version: 8,
    sources: { o: { type: 'raster', tiles: [b.url], tileSize: 256, maxzoom: b.max } },
    layers: [{ id: 'achtergrond', type: 'background', paint: { 'background-color': '#ffffff' } }, { id: 'o', type: 'raster', source: 'o', paint: ondergrond === 'luchtfoto'
      ? { 'raster-saturation': 0, 'raster-fade-duration': 0 }
      // Kaartondergronden licht en grijs, zodat de maatregelen (rood, oranje, geel) eruit springen zoals op een gangbare WIU-tekening.
      : { 'raster-saturation': -1, 'raster-opacity': ondergrond === 'grijs' ? 0.7 : 0.45, 'raster-fade-duration': 0 } }],
  };
  const m = new MLMap({ container: div, style, canvasContextAttributes: { preserveDrawingBuffer: true }, attributionControl: false, interactive: false, pixelRatio: extra.pixelRatio ?? 1, fadeDuration: 0 } as never);
  try {
    m.on('error', (e) => console.error('KAARTFOUT', e));
    await new Promise<void>((res) => m.on('load', () => res()));
    const bb = new LngLatBounds(pts[0], pts[0]);
    pts.forEach((p) => bb.extend(p));
    m.fitBounds(bb, { padding: extra.padding ?? 80, maxZoom: extra.maxZoom ?? 20, duration: 0 });
    let schaal: number | undefined;
    if (extra.mmPerPx) {
      // uitzoomen naar de eerstvolgende ronde schaal, zodat op de tekening gemeten kan worden
      const mpp0 = (40075016.686 * Math.cos((m.getCenter().lat * Math.PI) / 180)) / (512 * Math.pow(2, m.getZoom()));
      const ruw = (mpp0 * 1000) / extra.mmPerPx;
      schaal = SCHALEN.find((x) => x >= ruw * 0.999) ?? Math.ceil(ruw / 10000) * 10000;
      m.setZoom(m.getZoom() - Math.log2(schaal / ruw));
    }
    const vlakken = lagen.werkvakken.filter((w) => w.lijn.length >= 2).map((w) => {
      const l = Lijn.vanWGS(w.lijn);
      const links = l.cum.map((s) => naarWGS(l.offset(s, w.breedte / 2)));
      const rechts = l.cum.map((s) => naarWGS(l.offset(s, -w.breedte / 2))).reverse();
      return { type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [[...links, ...rechts, links[0]]] } };
    });
    m.addSource('wv', { type: 'geojson', data: { type: 'FeatureCollection', features: vlakken } });
    m.addLayer({ id: 'wv', type: 'fill', source: 'wv', paint: { 'fill-color': '#e01b24', 'fill-opacity': 0.4 } });
    m.addLayer({ id: 'wv-r', type: 'line', source: 'wv', paint: { 'line-color': '#a51d2d', 'line-width': 2 } });
    if (lagen.vrijeRuimte?.length) {
      m.addSource('vr', { type: 'geojson', data: { type: 'FeatureCollection', features: lagen.vrijeRuimte.map((v) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [v] } })) } });
      m.addLayer({ id: 'vr', type: 'fill', source: 'vr', paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.9 } });
      m.addLayer({ id: 'vr-r', type: 'line', source: 'vr', paint: { 'line-color': '#0b2e59', 'line-width': 1, 'line-dasharray': [2, 2] } });
    }
    m.addSource('om', { type: 'geojson', data: { type: 'FeatureCollection', features: lagen.omleidingen.filter((l) => l.length >= 2).map((l) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } })) } });
    m.addLayer({ id: 'om', type: 'line', source: 'om', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': OMLEIDING_KLEUR.alle, 'line-width': 8, 'line-opacity': 0.85 } });
    m.addSource('omv', { type: 'geojson', data: { type: 'FeatureCollection', features: (lagen.omleidingenVracht ?? []).filter((l) => l.length >= 2).map((l) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } })) } });
    m.addLayer({ id: 'omv', type: 'line', source: 'omv', layout: { 'line-join': 'round' }, paint: { 'line-color': OMLEIDING_KLEUR.vracht, 'line-width': 4, 'line-dasharray': [2.5, 1.5] } });
    if (extra.hartlijn) {
      // op buurtschaal is een smal werkvak nauwelijks zichtbaar: teken de hartlijn er dik overheen
      m.addSource('hl', { type: 'geojson', data: { type: 'FeatureCollection', features: lagen.werkvakken.filter((w) => w.lijn.length >= 2).map((w) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: w.lijn } })) } });
      m.addLayer({ id: 'hl', type: 'line', source: 'hl', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#c81e28', 'line-width': 5, 'line-opacity': 0.9 } });
    }
    if (extra.lijnen?.length) {
      m.addSource('vl', { type: 'geojson', data: { type: 'FeatureCollection', features: extra.lijnen.filter((l) => l.lijn.length >= 2).map((l) => ({ type: 'Feature', properties: { kleur: l.kleur, breedte: l.breedte ?? 5 }, geometry: { type: 'LineString', coordinates: l.lijn } })) } });
      m.addLayer({ id: 'vl', type: 'line', source: 'vl', layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': ['get', 'kleur'], 'line-width': ['get', 'breedte'] } });
    }
    if (extra.punten?.length) {
      m.addSource('vp', { type: 'geojson', data: { type: 'FeatureCollection', features: extra.punten.map((p) => ({ type: 'Feature', properties: { kleur: p.kleur }, geometry: { type: 'Point', coordinates: p.positie } })) } });
      m.addLayer({ id: 'vp', type: 'circle', source: 'vp', paint: { 'circle-radius': 7, 'circle-color': ['get', 'kleur'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
    }
    await new Promise<void>((res) => {
      const t = setTimeout(res, 20000);
      m.once('idle', () => { clearTimeout(t); res(); });
    });
    let beeld = '';
    try { beeld = m.getCanvas().toDataURL('image/jpeg', 0.9); } catch { beeld = ''; }
    const c = m.getCenter();
    const mpp = (40075016.686 * Math.cos((c.lat * Math.PI) / 180)) / (512 * Math.pow(2, m.getZoom()));
    const proj = (p: LngLat): [number, number] => { const q = m.project(p); return [q.x, q.y]; };
    // project moet voor verwijderen worden uitgevoerd; geef een vaste functie terug op basis van de huidige transformatie
    const cache = new Map<string, [number, number]>();
    const project = (p: LngLat) => { const k = p.join(','); if (!cache.has(k)) cache.set(k, proj(p)); return cache.get(k)!; };
    return { beeld, px, project, mpp, schaal, ...{ _m: m } } as Opname & { _m: MLMap };
  } finally {
    // kaart pas na tekenen opruimen (zie ruimOp)
    opruimen.push(() => { m.remove(); div.remove(); });
  }
}
const opruimen: (() => void)[] = [];
export const ruimOp = () => { while (opruimen.length) opruimen.pop()!(); };

export function niceLengte(m: number) {
  for (const x of [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000]) if (x >= m) return x;
  return 5000;
}

export interface Kop { project: Pick<Project, 'naam' | 'projectnummer' | 'opsteller'> & Partial<Pick<Project, 'versies'>>; klant: Klant | null; titel: string; nummer: string; schaal?: string; datum: string; versie: number; fase?: string; periode?: string; locatie?: string; wegbeheerder?: string; blad?: string; /** Statusregel rechtsboven in het tekenhoofd; standaard de tekst voor losse verkeersplannen. */ status?: string }

/** Tekenhoofd met de velden die wegbeheerders eisen: project, fase, versie, datum, tekeningnummer, opdrachtgever en een akkoordvak. */
export function tekenhoofd(doc: jsPDF, k: Kop) {
  const w = 190, h = 42, x = A3.w - RAND - w, y = A3.h - RAND - h;
  const k2 = x + 74, k3 = x + 138; // kolomgrenzen
  doc.setDrawColor(0); doc.setLineWidth(0.4); doc.setFillColor(255, 255, 255);
  doc.rect(x, y, w, h, 'FD');
  doc.line(x, y + 10, x + w, y + 10);
  doc.line(k2, y + 10, k2, y + h);
  doc.line(k3, y + 10, k3, y + h);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
  doc.text(k.titel, x + 3, y + 7);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7);
  doc.text(k.status ?? 'Status: CONCEPT, ter beoordeling door de wegbeheerder', x + w - 3, y + 7, { align: 'right' });
  const links = [
    ['Project', k.project.naam],
    ['Projectnr.', k.project.projectnummer || '-'],
    ['Locatie', k.locatie || '-'],
    ['Opdrachtgever', k.klant?.bedrijf ?? '-'],
    ['Opsteller', k.project.opsteller || '-'],
    ['Gecontroleerd', '................'],
  ];
  const midden = [
    ['Tekeningnr.', k.nummer],
    ['Blad', k.blad ?? '-'],
    ['Fase', k.fase ?? 'alle'],
    ['Periode', k.periode ?? '-'],
    ['Datum / versie', `${k.datum} / v${k.versie}`],
    ['Schaal / formaat', `${k.schaal ?? '-'}`],
  ];
  links.forEach(([a, b], i) => { doc.text(a, x + 3, y + 14.5 + i * 5); doc.text(doc.splitTextToSize(b, 48)[0], x + 24, y + 14.5 + i * 5); });
  midden.forEach(([a, b], i) => { doc.text(a, k2 + 2, y + 14.5 + i * 5); doc.text(doc.splitTextToSize(b, 38)[0], k2 + 25, y + 14.5 + i * 5); });
  if (k.project.versies) versietabel(doc, k.project.versies, x - 4 - VERSIE_B, VERSIE_B); // het tracéplan heeft geen versietabel
  doc.setFont('helvetica', 'bold'); doc.text('Akkoord wegbeheerder', k3 + 2, y + 15); doc.setFont('helvetica', 'normal');
  doc.text(doc.splitTextToSize(k.wegbeheerder || '-', 48)[0], k3 + 2, y + 20);
  doc.text('Naam:', k3 + 2, y + 27); doc.text('Datum:', k3 + 2, y + 33); doc.text('Paraaf:', k3 + 2, y + 39);
  doc.setDrawColor(150); doc.setLineWidth(0.15);
  for (const yy of [27.6, 33.6, 39.6]) doc.line(k3 + 13, y + yy, x + w - 3, y + yy);
  doc.setDrawColor(0);
}

/** Schematisch dwarsprofiel aan de werkzijde met maten: stroken, werkvak, veiligheidsruimte en resterende breedte. */
export function dwarsprofielBlok(doc: jsPDF, f: Pick<FaseUitwerking, 'fase' | 'ruimte'>, x: number, y: number, w: number) {
  const r = f.ruimte;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.text('Dwarsprofiel werkzijde (schematisch)', x, y); doc.setFont('helvetica', 'normal');
  const stroken = [
    { naam: 'Berm', s: r.berm, kleur: [200, 225, 190] },
    { naam: 'Trottoir', s: r.voet, kleur: [225, 225, 225] },
    { naam: 'Fietspad', s: r.fiets.voorziening === 'vrijliggend fietspad' ? r.fiets : { origineel: 0, inname: 0, rest: 0 }, kleur: [235, 190, 180] },
    { naam: 'Parkeren', s: r.parkeer, kleur: [205, 215, 230] },
    { naam: 'Rijbaan', s: r.rijbaan, kleur: [185, 190, 198] },
  ].filter((k) => k.s.origineel > 0);
  const totaal = stroken.reduce((a, k) => a + k.s.origineel, 0);
  if (!totaal) return;
  const mm = w / totaal, by = y + 3, bh = 9;
  const g = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',');
  let cx = x;
  const laatsteMetInname = stroken.map((k) => k.s.inname > 0).lastIndexOf(true);
  stroken.forEach((k, i) => {
    const bw = k.s.origineel * mm;
    doc.setFillColor(k.kleur[0], k.kleur[1], k.kleur[2]); doc.setDrawColor(90); doc.setLineWidth(0.15);
    doc.rect(cx, by, bw, bh, 'FD');
    if (k.s.inname > 0) {
      const rijbaan = k.naam === 'Rijbaan';
      const vr = rijbaan && r.werkInRijbaan ? Math.min(r.veiligheidsruimte * (f.fase.zijde === 'midden' ? 2 : 1), k.s.inname) : 0;
      const werk = k.s.inname - vr;
      // werkvak ligt aan de buitenzijde van de strook, behalve in de eerste strook van een doorlopend werkvak
      const binnenkant = i < laatsteMetInname;
      const wx = binnenkant ? cx + bw - werk * mm : cx;
      if (werk > 0) { doc.setFillColor(224, 27, 36); doc.rect(wx, by, werk * mm, bh, 'F'); }
      if (vr > 0) { doc.setFillColor(246, 200, 60); doc.rect(cx + werk * mm, by, vr * mm, bh, 'F'); }
    }
    doc.setFontSize(5.5); doc.setTextColor(0);
    doc.text(k.naam, cx + bw / 2, by + bh + 3, { align: 'center' });
    doc.text(`${g(k.s.origineel)} m`, cx + bw / 2, by + bh + 5.6, { align: 'center' });
    doc.text(k.naam === 'Rijbaan' ? `rest ${g(r.restRijbaan)}` : k.s.inname > 0 ? `rest ${g(k.s.rest)}` : '', cx + bw / 2, by + bh + 8.2, { align: 'center' });
    cx += bw;
  });
  let ly = by + bh + 12.5;
  doc.setFontSize(6);
  doc.setFillColor(224, 27, 36); doc.rect(x, ly - 2, 4, 2.2, 'F'); doc.text(`Werkvak ${g(f.fase.werkvakBreedte)} m`, x + 5.5, ly);
  doc.setFillColor(246, 200, 60); doc.rect(x + 36, ly - 2, 4, 2.2, 'F'); doc.text(`Veiligheidsruimte ${g(r.veiligheidsruimte)} m`, x + 41.5, ly);
  ly += 3.4;
  doc.setFont('helvetica', 'bold');
  doc.text(`Resterende rijbaan ${g(r.restRijbaan)} m (was ${g(r.rijbaan.origineel)} m)${f.fase.zijde === 'midden' && r.werkInRijbaan ? ' per zijde' : ''}`, x, ly);
  doc.setFont('helvetica', 'normal');
}

/** Opmerkingenblok links onder de tekening. */
export function opmerkingenBlok(doc: jsPDF, regels: string[], x: number, y: number, breedte: number, maxY: number) {
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.text('Opmerkingen', x, y); doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  let yy = y + 4;
  regels.forEach((t, i) => {
    const s = doc.splitTextToSize(`${i + 1}. ${t}`, breedte) as string[];
    for (const regel of s) { if (yy > maxY) return; doc.text(regel, x, yy); yy += 2.9; }
  });
}

/** Straatnaam op de kaart bij het werkvak (BGT heeft zelf geen straatnamen). */
export function straatnaamLabel(doc: jsPDF, naam: string, punt: LngLat, op: Opname, kader: { x: number; y: number; w: number; h: number }, mijd: Vak[] = []) {
  if (!naam) return;
  const [px, py] = op.project(punt);
  const x0 = kader.x + (px * kader.w) / op.px.w, y0 = kader.y + (py * kader.h) / op.px.h;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8);
  const tw = doc.getTextWidth(naam);
  // boven het werkvak; ligt daar al iets (maatvoering, borden), dan eronder of verder opzij
  const plaatsen = [[0, -9], [0, 12], [-18, -4], [-tw / 2 - 14, 6], [0, -18], [0, 20]].map(([dx, dy]) => [x0 + dx, y0 + dy]);
  const vrij = plaatsen.find(([x, y]) => !mijd.some((v) => raakt(v, { x: x - tw / 2 - 1.2, y: y - 3.2, w: tw + 2.4, h: 4.4 })));
  const [x, y] = vrij ?? plaatsen[0];
  if (x < kader.x + 10 || y < kader.y + 6 || x > kader.x + kader.w - 10 || y > kader.y + kader.h - 6) return;
  doc.setFillColor(255, 255, 255); doc.setDrawColor(120); doc.setLineWidth(0.15);
  doc.rect(x - tw / 2 - 1.2, y - 3.2, tw + 2.4, 4.4, 'FD');
  doc.text(naam, x, y, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setDrawColor(0);
}

export function noordpijl(doc: jsPDF, x: number, y: number) {
  doc.setFillColor(0, 0, 0);
  doc.triangle(x, y - 8, x - 3.5, y + 4, x + 3.5, y + 4, 'F');
  doc.setFontSize(9); doc.setFont('helvetica', 'bold');
  doc.text('N', x, y - 10, { align: 'center' });
  doc.setFont('helvetica', 'normal');
}

export function schaalbalk(doc: jsPDF, x: number, y: number, mmPerMeter: number) {
  const meters = niceLengte(40 / mmPerMeter);
  const len = meters * mmPerMeter;
  doc.setFillColor(0, 0, 0); doc.setDrawColor(0); doc.setLineWidth(0.3);
  doc.rect(x, y, len / 2, 2, 'F');
  doc.rect(x + len / 2, y, len / 2, 2, 'S');
  doc.setFontSize(7);
  doc.text('0', x, y + 5.5, { align: 'center' });
  doc.text(`${meters} m`, x + len, y + 5.5, { align: 'center' });
}

export interface Vak { x: number; y: number; w: number; h: number }
const raakt = (a: Vak, b: Vak, m = 0.8) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
/** mm op papier per SVG-eenheid van een bord: een RVV-bord wordt 7 mm, tekst op tekstborden ca. 4 pt. */
const BORD_MM = 0.25;

/**
 * Teken de symbolen. Afzetmateriaal staat op zijn plaats; borden en tekstnotities staan vergroot naast de weg
 * met een aanhaallijn naar de plaats van het bord, zodat ze leesbaar blijven en elkaar niet overlappen.
 */
export async function tekenSymbolen(doc: jsPDF, symbolen: Symbool[], op: Opname, kader: Vak, opties: { lijnen?: LngLat[][]; gereserveerd?: Vak[] } = {}) {
  const sx = kader.w / op.px.w, sy = kader.h / op.px.h;
  const naarMm = (p: LngLat): [number, number] => { const [px, py] = op.project(p); return [kader.x + px * sx, kader.y + py * sy]; };
  const volgorde: Record<string, number> = { afzethek: 0, barrier: 0, schrikhek: 1, baken: 2, rijplaat: 1, loopplank: 1, flitslicht: 3, verkeerslicht: 4, verkeersregelaar: 4, pijlwagen: 4, keet: 1 };
  const zichtbaar = symbolen.map((s) => ({ s, p: naarMm(s.positie) })).filter(({ p: [x, y] }) => x >= kader.x && y >= kader.y && x <= kader.x + kader.w && y <= kader.y + kader.h);
  const zwevend = (s: Symbool) => s.type === 'bord' || s.type === 'tekst';

  for (const { s, p: [x, y] } of zichtbaar.filter((z) => !zwevend(z.s)).sort((a, b) => (volgorde[a.s.type] ?? 0) - (volgorde[b.s.type] ?? 0))) {
    const png = await symboolPng(s.type, s.code, s.label);
    const hoogte = s.type === 'baken' ? 2.6 : ['afzethek', 'barrier', 'schrikhek'].includes(s.type) ? 2.4 : 4.5;
    const breedte = (hoogte * png.w) / png.h;
    doc.addImage(png.data, 'PNG', x - breedte / 2, y - hoogte / 2, breedte, hoogte);
  }

  // obstakels waar geen bord overheen mag vallen: plaatsen van symbolen, werkvak en route
  const obstakels: [number, number][] = zichtbaar.map((z) => z.p);
  for (const l of opties.lijnen ?? []) {
    const q = l.map(naarMm);
    for (let i = 1; i < q.length; i++) {
      const d = Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]), n = Math.max(1, Math.ceil(d / 2.5));
      for (let k = 0; k <= n; k++) obstakels.push([q[i - 1][0] + ((q[i][0] - q[i - 1][0]) * k) / n, q[i - 1][1] + ((q[i][1] - q[i - 1][1]) * k) / n]);
    }
  }
  const vakken: Vak[] = [...(opties.gereserveerd ?? [])];
  const RICHTINGEN = [0, 4, 1, -1, 2, -2, 3, -3], AFSTANDEN = [4, 8, 13, 19, 26, 34];
  for (const { s, p: [x, y] } of zichtbaar.filter((z) => zwevend(z.s))) {
    const bord = s.type === 'bord';
    const png = bord ? await symboolPng(s.type, s.code, s.label, s) : null;
    const tekst = s.label ?? 'tekst';
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5);
    const w = png ? png.w * BORD_MM : doc.getTextWidth(tekst) + 2.4;
    const h = png ? png.h * BORD_MM : 3.8;
    const codeTekst = bord && s.code && BORDEN[s.code]?.rvv ? s.code : '';
    const hTotaal = h + (codeTekst ? 2.2 : 0);
    // voorkeur: rechts van de rijrichting, dan de overzijde, dan schuin
    const basis = ((s.rotatie ?? 0) * Math.PI) / 180;
    let beste: { vak: Vak; score: number } | null = null;
    AFSTANDEN.forEach((g, gi) => RICHTINGEN.forEach((k, ki) => {
      const hoek = basis + (k * Math.PI) / 4, dx = Math.cos(hoek), dy = Math.sin(hoek);
      const r = g + (Math.abs(dx) * w) / 2 + (Math.abs(dy) * hTotaal) / 2;
      const vak = { x: x + dx * r - w / 2, y: y + dy * r - hTotaal / 2, w, h: hTotaal };
      if (vak.x < kader.x + 1 || vak.y < kader.y + 1 || vak.x + w > kader.x + kader.w - 1 || vak.y + hTotaal > kader.y + kader.h - 1) return;
      if (vakken.some((v) => raakt(v, vak))) return;
      const geraakt = obstakels.filter(([ox, oy]) => ox > vak.x - 0.8 && ox < vak.x + w + 0.8 && oy > vak.y - 0.8 && oy < vak.y + hTotaal + 0.8).length;
      const score = geraakt * 3 + gi * 1.5 + ki * 0.3;
      if (!beste || score < beste.score) beste = { vak, score };
    }));
    const vak: Vak = (beste as { vak: Vak } | null)?.vak ?? { x: x - w / 2, y: y - hTotaal / 2, w, h: hTotaal };
    vakken.push(vak);
    // aanhaallijn van de plaats van het bord naar de rand van de afbeelding
    const rx = Math.min(Math.max(x, vak.x), vak.x + w), ry = Math.min(Math.max(y, vak.y), vak.y + h);
    doc.setDrawColor(30); doc.setLineWidth(0.18); doc.line(x, y, rx, ry);
    doc.setFillColor(30, 30, 30); doc.circle(x, y, 0.45, 'F');
    if (png) doc.addImage(png.data, 'PNG', vak.x, vak.y, w, h);
    else {
      doc.setFillColor(255, 255, 255); doc.setDrawColor(90); doc.setLineWidth(0.12); doc.rect(vak.x, vak.y, w, h, 'FD');
      doc.setTextColor(0); doc.text(tekst, vak.x + 1.2, vak.y + 2.7);
    }
    if (codeTekst) { doc.setFontSize(4.5); doc.setTextColor(40); doc.text(codeTekst, vak.x + w / 2, vak.y + h + 1.7, { align: 'center' }); doc.setTextColor(0); }
  }
  doc.setDrawColor(0);
  return vakken;
}


/** Bereid de maatketting voor op papier: borden blijven uit de vrije vlakken, tekenen gebeurt na de borden. */
export function maatOpmaakPdf(doc: jsPDF, maten: Maat[], symbolen: Symbool[], op: Opname, kader: Vak, kant: 1 | -1 = 1): MaatOpmaak {
  const sx = kader.w / op.px.w, sy = kader.h / op.px.h;
  const naarMm = (p: LngLat): [number, number] => { const [px, py] = op.project(p); return [kader.x + px * sx, kader.y + py * sy]; };
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7);
  const opmaak = maakMaatOpmaak(maten.map((m) => ({ ...m, lijn: m.lijn.map(naarMm) })), {
    u: 1, kant, tekstBreedte: (t) => doc.getTextWidth(t),
    mijd: symbolen.filter((s) => s.type !== 'tekst').map((s) => naarMm(s.positie)),
  });
  doc.setFont('helvetica', 'normal');
  const binnen = ([x, y]: [number, number]) => x > kader.x + 1 && y > kader.y + 1 && x < kader.x + kader.w - 1 && y < kader.y + kader.h - 1;
  return { ...opmaak, tekeningen: opmaak.tekeningen.filter((t) => t.lijn.every(binnen) && binnen([t.label.x, t.label.y])) };
}

/** Dwarsmaat van de vrije ruimte: label met aanhaallijn, want de maat zelf is op papier maar enkele millimeters. */
export function tekenDwarsmaten(doc: jsPDF, stroken: VrijeRuimteStrook[], op: Opname, kader: Vak) {
  const sx = kader.w / op.px.w, sy = kader.h / op.px.h;
  const naarMm = (p: LngLat): [number, number] => { const [px, py] = op.project(p); return [kader.x + px * sx, kader.y + py * sy]; };
  const kleur = [11, 46, 89] as const;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7);
  for (const s of stroken) {
    const a = naarMm(s.maat[0]), b = naarMm(s.maat[1]);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, r = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const tekst = `vrije ruimte ${maatTekst(s.meter)}`, w = doc.getTextWidth(tekst) + 2, h = 3.4;
    const uit = 7 + Math.abs(r[0]) * w / 2 + Math.abs(r[1]) * h / 2;
    const p: [number, number] = [b[0] + r[0] * uit, b[1] + r[1] * uit];
    if (p[0] - w / 2 < kader.x + 1 || p[0] + w / 2 > kader.x + kader.w - 1 || p[1] - h / 2 < kader.y + 1 || p[1] + h / 2 > kader.y + kader.h - 1) continue;
    doc.setDrawColor(255, 255, 255); doc.setLineWidth(0.7); doc.line(a[0], a[1], p[0], p[1]);
    doc.setDrawColor(...kleur); doc.setLineWidth(0.18); doc.line(a[0], a[1], p[0], p[1]);
    doc.setFillColor(...kleur); doc.circle(a[0], a[1], 0.35, 'F'); doc.circle(b[0], b[1], 0.35, 'F');
    doc.setFillColor(255, 255, 255); doc.rect(p[0] - w / 2, p[1] - h / 2, w, h, 'FD');
    doc.setTextColor(...kleur); doc.text(tekst, p[0] - (w - 2) / 2, p[1] + 0.9);
  }
  doc.setDrawColor(0); doc.setTextColor(0); doc.setFillColor(0, 0, 0); doc.setFont('helvetica', 'normal');
}

export function tekenMaatvoering(doc: jsPDF, { tekeningen }: MaatOpmaak) {
  const kleur = [11, 46, 89] as const;
  type Pad = [number, number][];
  const pad = (pts: Pad) => { for (let i = 1; i < pts.length; i++) doc.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]); };
  const lijnen = (t: (typeof tekeningen)[number]) => { t.hulplijnen.forEach(pad); pad(t.lijn); if (t.verwijzing) pad(t.verwijzing); };
  doc.setLineCap('round');
  // eerst een witte rand, zodat de lijnen ook op donkere ondergrond of luchtfoto zichtbaar zijn
  doc.setDrawColor(255, 255, 255); doc.setLineWidth(0.7); tekeningen.forEach(lijnen);
  doc.setDrawColor(...kleur); doc.setLineWidth(0.18); tekeningen.forEach(lijnen);
  doc.setFillColor(...kleur);
  for (const t of tekeningen) for (const [a, b, c] of t.pijlen) doc.triangle(a[0], a[1], b[0], b[1], c[0], c[1], 'F');
  // de getallen als laatste, elk op een eigen wit vlak
  for (const { label: l, soort } of tekeningen) {
    const c = Math.cos(l.hoek), s = Math.sin(l.hoek);
    const hoek = (dx: number, dy: number): [number, number] => [l.x + dx * c - dy * s, l.y + dx * s + dy * c];
    const [p1, p2, p3, p4] = [hoek(-l.w / 2, -l.h / 2), hoek(l.w / 2, -l.h / 2), hoek(l.w / 2, l.h / 2), hoek(-l.w / 2, l.h / 2)];
    doc.setFillColor(255, 255, 255);
    doc.triangle(...p1, ...p2, ...p3, 'F'); doc.triangle(...p1, ...p3, ...p4, 'F');
    doc.setLineWidth(soort === 'werkvak' ? 0.22 : 0.1); doc.setDrawColor(...kleur);
    pad([p1, p2, p3, p4, p1]);
    doc.setFont('helvetica', soort === 'afstand' ? 'normal' : 'bold'); doc.setFontSize(7); doc.setTextColor(...kleur);
    const w = doc.getTextWidth(l.tekst);
    const [tx, ty] = hoek(-w / 2, 0.9);
    doc.text(l.tekst, tx, ty, { angle: (-l.hoek * 180) / Math.PI });
  }
  doc.setLineCap('butt'); doc.setDrawColor(0); doc.setTextColor(0); doc.setFillColor(0, 0, 0); doc.setFont('helvetica', 'normal');
}

export async function legenda(doc: jsPDF, symbolen: Symbool[], x: number, y: number, breedte: number, maxY = Infinity, opties: { omleiding?: boolean } = {}): Promise<number> {
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text('Legenda', x, y); doc.setFont('helvetica', 'normal');
  y += 4;
  const soorten = new Map<string, Symbool>();
  const aantallen = new Map<string, number>();
  for (const s of symbolen) { if (s.type === 'tekst') continue; const k = `${s.type}|${s.code ?? ''}`; soorten.set(k, s); aantallen.set(k, (aantallen.get(k) ?? 0) + (s.aantal ?? 1)); }
  doc.setFillColor(224, 27, 36); doc.rect(x, y, 6, 3, 'F'); doc.setFontSize(7); doc.text('Werkvak', x + 8, y + 2.5); y += 5;
  if (opties.omleiding !== false) { doc.setDrawColor(246, 165, 0); doc.setLineWidth(1.2); doc.line(x, y + 1.5, x + 6, y + 1.5); doc.setLineWidth(0.2); doc.setDrawColor(0); doc.text('Omleidingsroute', x + 8, y + 2.5); y += 5; }
  for (const [k, s] of soorten) {
    if (y > maxY - 5) { doc.text('... overige symbolen: zie materiaallijst in de toelichting', x, y + 2.3); y += 5; break; }
    const png = await symboolPng(s.type, s.code, s.label, s.code === 'WIU-ROUTE' ? { nummer: s.nummer, pijl: 'rechtdoor' } : {});
    const h = 4, w = Math.min(8, (h * png.w) / png.h);
    doc.addImage(png.data, 'PNG', x, y - 0.5, w, (w * png.h) / png.w);
    const naam = s.type === 'bord' && (s.code === 'A1' || s.code === 'A2') && s.label ? s.label : symboolOmschrijving(s.type, s.code);
    const t = doc.splitTextToSize(`${aantallen.get(k)}x ${naam}${s.nummer && s.code?.startsWith('WIU-') ? `, route ${s.nummer}` : ''}`, breedte - 10);
    doc.text(t, x + 10, y + 2.3);
    y += Math.max(5, t.length * 3.2);
  }
  return y;
}

/** Versietabel links van het tekenhoofd: de laatste versies met datum en omschrijving. */
function versietabel(doc: jsPDF, versies: Project['versies'], x: number, w: number) {
  const rijen = versies.slice(-4);
  const rh = 4, h = (rijen.length + 1) * rh, y = A3.h - RAND - h;
  doc.setDrawColor(0); doc.setLineWidth(0.25); doc.setFillColor(255, 255, 255); doc.rect(x, y, w, h, 'FD');
  doc.setLineWidth(0.12);
  for (let i = 1; i <= rijen.length; i++) doc.line(x, y + i * rh, x + w, y + i * rh);
  doc.line(x + 10, y, x + 10, y + h); doc.line(x + 28, y, x + 28, y + h);
  doc.setFontSize(6); doc.setFont('helvetica', 'bold');
  doc.text('Versie', x + 1, y + 2.9); doc.text('Datum', x + 11, y + 2.9); doc.text('Omschrijving', x + 29, y + 2.9);
  doc.setFont('helvetica', 'normal');
  rijen.forEach((v, i) => {
    const yy = y + (i + 1) * rh + 2.9;
    const d = /^\d{4}-\d{2}-\d{2}/.test(v.datum) ? v.datum.slice(0, 10).split('-').reverse().join('-') : v.datum;
    doc.text(String(v.nummer), x + 1, yy); doc.text(d, x + 11, yy); doc.text((doc.splitTextToSize(v.omschrijving || '-', w - 30) as string[])[0], x + 29, yy);
  });
}

type Rgb = [number, number, number];
/** Kleuren van de tekstdelen; het accent is dat van de bewonersbrief. */
export const STIJL = {
  inkt: [31, 35, 40] as Rgb, accent: [24, 62, 110] as Rgb, zacht: [100, 108, 120] as Rgb, lijn: [214, 219, 226] as Rgb, vlak: [245, 247, 250] as Rgb,
  groen: [30, 127, 60] as Rgb, oranje: [182, 92, 0] as Rgb, rood: [192, 28, 40] as Rgb,
};
const STATUS: Record<string, { tekst: string; kleur: Rgb }> = {
  ok: { tekst: 'Voldaan', kleur: STIJL.groen }, voldaan: { tekst: 'Voldaan', kleur: STIJL.groen },
  waarschuwing: { tekst: 'Aandacht', kleur: STIJL.oranje }, handmatig: { tekst: 'Handmatig', kleur: STIJL.oranje },
  fout: { tekst: 'Niet voldaan', kleur: STIJL.rood }, ontbreekt: { tekst: 'Ontbreekt', kleur: STIJL.rood },
  info: { tekst: 'Info', kleur: STIJL.zacht }, 'n.v.t.': { tekst: 'N.v.t.', kleur: STIJL.zacht },
};
/** Leesbare status voor in een tabel; de kleur volgt in tabel() via statusKolom. */
export const statusTekst = (s: string) => STATUS[s]?.tekst ?? s;
const STATUS_KLEUR = new Map(Object.values(STATUS).map((x) => [x.tekst, x.kleur]));

export interface TabelOpties {
  x?: number; breedte?: number; fontSize?: number;
  /** Kolom met een status (Voldaan, Aandacht, ...): krijgt de kleur van die status. */
  statusKolom?: number;
  /** Vaste kolombreedtes in mm; undefined = verdeel de rest. */
  breedtes?: (number | undefined)[];
  /** Bovenmarge op vervolgpagina's en wat daar eerst getekend moet worden (paginakop). */
  boven?: number; opNieuwePagina?: () => void;
}

export function tabel(doc: jsPDF, startY: number, kop: string[], rijen: (string | number)[][], opties: TabelOpties = {}) {
  const x = opties.x ?? 15;
  autoTable(doc, {
    startY, head: [kop], body: rijen.map((r) => r.map(String)),
    margin: { left: x, right: opties.breedte ? doc.internal.pageSize.getWidth() - x - opties.breedte : x, top: opties.boven ?? 15, bottom: 16 },
    theme: 'plain',
    styles: { fontSize: opties.fontSize ?? 8, cellPadding: { top: 1.5, bottom: 1.5, left: 2, right: 2 }, overflow: 'linebreak', textColor: STIJL.inkt, lineColor: STIJL.lijn, lineWidth: { bottom: 0.15 } },
    headStyles: { fillColor: STIJL.accent, textColor: 255, fontStyle: 'bold', lineWidth: 0 },
    alternateRowStyles: { fillColor: STIJL.vlak },
    columnStyles: Object.fromEntries((opties.breedtes ?? []).flatMap((b, i) => (b ? [[i, { cellWidth: b }]] : []))),
    rowPageBreak: 'avoid',
    didParseCell: (d) => {
      if (d.section !== 'body' || d.column.index !== opties.statusKolom) return;
      const kleur = STATUS_KLEUR.get(String(d.cell.raw));
      if (kleur) { d.cell.styles.textColor = kleur; d.cell.styles.fontStyle = 'bold'; }
    },
    didDrawPage: (d) => { if (d.pageNumber > 1) opties.opNieuwePagina?.(); },
  });
  return (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
}

/** Tekstpagina's op A4 staand: paginakop, kopjes, kerngegevens, opsommingen en tabellen in één opmaak. */
export class TekstPagina {
  static readonly L = 18;
  static readonly B = 174;
  private static readonly BOVEN = 33;
  private static readonly ONDER = 278;
  y = TekstPagina.BOVEN;
  constructor(public doc: jsPDF, public kop: string, public voet: string) {
    doc.addPage('a4', 'portrait');
    this.header();
  }
  private font(stijl: 'normal' | 'bold', pt: number, kleur: Rgb = STIJL.inkt) {
    this.doc.setFont('helvetica', stijl); this.doc.setFontSize(pt); this.doc.setTextColor(...kleur);
  }
  private header() {
    const d = this.doc, { L, B } = TekstPagina;
    d.setFillColor(...STIJL.accent); d.rect(L, 12, 12, 1.4, 'F');
    this.font('bold', 15); d.text(this.kop, L, 21.5);
    d.setDrawColor(...STIJL.lijn); d.setLineWidth(0.25); d.line(L, 25.5, L + B, 25.5); d.line(L, 284, L + B, 284);
    this.font('normal', 7, STIJL.zacht); d.text(this.voet, L, 288.5);
    this.font('normal', 9.5);
    this.y = TekstPagina.BOVEN;
  }
  ruimte(h: number) {
    if (this.y + h > TekstPagina.ONDER) { this.doc.addPage('a4', 'portrait'); this.header(); }
  }
  kopje(t: string) {
    this.ruimte(18);
    if (this.y > TekstPagina.BOVEN) this.y += 3;
    this.doc.setFillColor(...STIJL.accent); this.doc.rect(TekstPagina.L, this.y - 3.3, 1.3, 4.3, 'F');
    this.font('bold', 10.5, STIJL.accent); this.doc.text(t, TekstPagina.L + 3.6, this.y);
    this.y += 6.5;
  }
  /** Lopende tekst; x en breedte voor ingesprongen tekst. */
  alinea(t: string, grootte = 9.5, x = TekstPagina.L, breedte = TekstPagina.B, kleur: Rgb = STIJL.inkt) {
    this.font('normal', grootte, kleur);
    const lh = grootte * 0.46;
    for (const r of this.doc.splitTextToSize(t, breedte) as string[]) { this.ruimte(lh); this.font('normal', grootte, kleur); this.doc.text(r, x, this.y); this.y += lh; }
    this.y += 1.8;
  }
  /** Kerngegevens: label links in grijs, waarde rechts, met een dunne lijn tussen de regels. */
  feiten(rijen: [string, string][], labelBreedte = 40) {
    const d = this.doc, { L, B } = TekstPagina, lh = 4.3;
    rijen.forEach(([label, waarde], i) => {
      this.font('normal', 9.5);
      const regels = d.splitTextToSize(waarde || '-', B - labelBreedte) as string[];
      this.font('normal', 8.5, STIJL.zacht);
      const labels = d.splitTextToSize(label, labelBreedte - 3) as string[];
      const h = Math.max(regels.length, labels.length) * lh + 2.2;
      const voor = this.y;
      this.ruimte(h);
      if (i > 0 && this.y >= voor) { d.setDrawColor(...STIJL.lijn); d.setLineWidth(0.12); d.line(L, this.y - 3.9, L + B, this.y - 3.9); }
      this.font('normal', 8.5, STIJL.zacht); d.text(labels, L, this.y, { lineHeightFactor: lh / (8.5 * 0.3528) });
      this.font('normal', 9.5); d.text(regels, L + labelBreedte, this.y, { lineHeightFactor: lh / (9.5 * 0.3528) });
      this.y += h;
    });
    this.y += 1.5;
  }
  /** Opsomming met hangende inspringing; met vinkje = aankruisvakje in plaats van een punt. */
  punten(items: string[], opties: { vinkje?: boolean; grootte?: number } = {}) {
    const d = this.doc, { L, B } = TekstPagina, pt = opties.grootte ?? 9.5, lh = pt * 0.46, in_ = opties.vinkje ? 6 : 4.2;
    for (const item of items) {
      this.font('normal', pt);
      const regels = d.splitTextToSize(item, B - in_) as string[];
      this.ruimte(Math.min(regels.length, 3) * lh);
      if (opties.vinkje) { d.setDrawColor(...STIJL.zacht); d.setLineWidth(0.25); d.rect(L, this.y - 2.9, 3.1, 3.1, 'S'); }
      else { d.setFillColor(...STIJL.accent); d.circle(L + 1, this.y - 1.2, 0.6, 'F'); }
      for (const r of regels) { this.ruimte(lh); this.font('normal', pt); d.text(r, L + in_, this.y); this.y += lh; }
      this.y += opties.vinkje ? 1.6 : 1.1;
    }
    this.y += 1.5;
  }
  /** Een deel van de toelichting: kopje, kerngegevens, opsomming en lopende tekst. */
  sectie(s: Sectie) {
    this.kopje(s.kop);
    if (s.feiten?.length) this.feiten(s.feiten);
    if (s.punten?.length) this.punten(s.punten);
    s.alineas.forEach((a) => this.alinea(a));
  }
  tabel(kop: string[], rijen: (string | number)[][], opties: Pick<TabelOpties, 'statusKolom' | 'breedtes' | 'fontSize'> = {}) {
    this.ruimte(24);
    this.y = tabel(this.doc, this.y, kop, rijen, { ...opties, x: TekstPagina.L, breedte: TekstPagina.B, boven: TekstPagina.BOVEN, opNieuwePagina: () => this.header() }) + 6;
    this.font('normal', 9.5);
  }
}

/** Paginanummers op de tekstpagina's (A4 staand); de tekeningen hebben een bladnummer in het tekenhoofd. */
export function nummerPaginas(doc: jsPDF) {
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    const { width, height } = doc.internal.pageSize;
    if (width > height) continue;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...STIJL.zacht);
    doc.text(`Pagina ${i} van ${n}`, TekstPagina.L + TekstPagina.B, 288.5, { align: 'right' });
  }
  doc.setTextColor(0);
}

export interface PdfOpties { ondergrond: Ondergrond; metBestaand: boolean; /** Wat er in de huidige versie is gewijzigd ten opzichte van de vorige. */ wijzigingen?: string[] }
const ondergrondNaam = (o: Ondergrond) => (o === 'bgt' ? 'BGT' : o === 'luchtfoto' ? 'luchtfoto' : 'BRT-kaart');

/** Volledige tekeningenset met toelichting als PDF. */
export async function maakVerkeersplanPdf(project: Project, klant: Klant | null, plan: PlanUitwerking, opties: PdfOpties): Promise<Blob> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
  nederlandseMaten(doc);
  const versie = project.versies.at(-1)?.nummer ?? 1;
  const datum = new Date().toLocaleDateString('nl-NL');
  const voet = [project.naam, project.projectnummer, `versie ${versie}`, datum].filter(Boolean).join('  ·  ');
  const vanTot = (a: string, b: string) => (a === b ? datumKort(a) : `${datumKort(a)} t/m ${datumKort(b)}`);
  const periode = (f: FaseUitwerking) => vanTot(f.planning.start, f.planning.eind);
  const o = plan.omgeving;
  let nr = 1;
  const tnr = () => `${project.projectnummer || 'VP'}-T${String(nr++).padStart(2, '0')}`;
  const locatie = `${o.straatnaam.waarde || project.intake.adres}${o.woonplaats.waarde ? ', ' + o.woonplaats.waarde : ''}`;
  const wegbeheerder = o.wegbeheerder.waarde.naam || o.gemeente.waarde.naam || '';
  const schaalTekst = (mmPerMeter: number, op?: Opname) => (op?.schaal ? `1:${op.schaal} / A3` : `ca. 1:${Math.round(1000 / mmPerMeter / 10) * 10} / A3`);
  const getekend = plan.fasen.filter((f) => f.fase.werkvak.length >= 2);
  const bladen = (opties.metBestaand && getekend.length ? 1 : 0) + getekend.length + plan.fasen.filter((f) => f.fase.omleiding.length >= 2).length;
  let bladNr = 1;
  const blad = () => `${bladNr++} van ${bladen}`;
  /** Ruimte links onder de tekening, naast versietabel en tekenhoofd. */
  const tekstBreedte = A3.w - 2 * RAND - 198 - VERSIE_B - 4;
  try {
    // ---------- Voorblad ----------
    {
      const x0 = 34, breedte = A3.w - x0 - 24;
      doc.setFillColor(...STIJL.accent); doc.rect(0, 0, 14, A3.h, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...STIJL.accent);
      doc.text('TIJDELIJKE VERKEERSMAATREGELEN', x0, 38);
      doc.setFontSize(38); doc.setTextColor(...STIJL.inkt);
      doc.text('Verkeersplan', x0, 56);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(18);
      doc.text(doc.splitTextToSize(project.naam, breedte)[0], x0, 68);
      doc.setFontSize(11); doc.setTextColor(...STIJL.zacht);
      doc.text([locatie, o.gemeente.waarde.naam && `gemeente ${o.gemeente.waarde.naam}`].filter(Boolean).join(', '), x0, 76);
      doc.setDrawColor(...STIJL.lijn); doc.setLineWidth(0.3); doc.line(x0, 84, x0 + breedte, 84);
      // kerngegevens in vier kolommen
      const start = plan.fasen.map((f) => f.planning.start).filter(Boolean).sort()[0] ?? '';
      const eind = plan.fasen.map((f) => f.planning.eind).filter(Boolean).sort().at(-1) ?? '';
      const kern: [string, string][] = [
        ['Wegbeheerder', o.wegbeheerder.waarde.naam || '-'],
        ['Werk', werktype(project.intake.werktypeId).naam],
        ['Uitvoering', periodeTekst(start, eind)],
        ['Projectnummer', project.projectnummer || '-'],
        ['Opdrachtgever', `${klant?.bedrijf ?? '-'}${klant?.contactpersoon ? ', ' + klant.contactpersoon : ''}`],
        ['Calamiteiten, 24 uur per dag', klant?.calamiteitennummer || '-'],
        ['Opsteller', project.opsteller || '-'],
        ['Datum en versie', `${datum}, versie ${versie}`],
      ];
      const kb = breedte / 4;
      kern.forEach(([label, waarde], i) => {
        const x = x0 + (i % 4) * kb, y = 96 + Math.floor(i / 4) * 22;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...STIJL.zacht); doc.text(label.toUpperCase(), x, y);
        doc.setFontSize(11.5); doc.setTextColor(...STIJL.inkt); doc.text((doc.splitTextToSize(waarde, kb - 8) as string[]).slice(0, 2), x, y + 6.5);
      });
      doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...STIJL.accent); doc.text('Fasen en maatregelen', x0, 146);
      tabel(doc, 150, ['Fase', 'Periode', 'Autoverkeer', 'Fietsers', 'Voetgangers', 'Toets aan eisen'], plan.fasen.map((f) => {
        const fout = f.controles.filter((c) => c.status === 'fout').length, aandacht = f.controles.filter((c) => c.status === 'waarschuwing').length;
        return [f.fase.naam, periode(f), maatregel(f.keuze.auto)?.naam ?? '', maatregel(f.keuze.fiets)?.naam ?? '', maatregel(f.keuze.voet)?.naam ?? '',
          fout ? `${fout} niet voldaan, ${aandacht} aandacht` : aandacht ? `Voldaan, ${aandacht} aandacht` : 'Voldaan'];
      }), { x: x0, breedte, fontSize: 9.5, breedtes: [18, 62] });
      doc.setDrawColor(...STIJL.lijn); doc.setLineWidth(0.3); doc.line(x0, 262, x0 + breedte, 262);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...STIJL.zacht);
      doc.text(doc.splitTextToSize('Inhoud: tekeningen (bestaande situatie, maatregel per fase, omleiding waar van toepassing), toelichting met toets aan eisen, planning en afstemming, materiaallijst, controlechecklist en aanvraaggegevens. Ondergrond: PDOK (BGT, BRT, luchtfoto), CC BY 4.0. De codes A, F en V zijn codes van dit plan; het CROW 96b-nummer staat in de toelichting.', breedte - 12), x0, 268);
      doc.setTextColor(0); doc.setDrawColor(0);
    }

    const allePts = plan.fasen.flatMap((f) => [...f.fase.werkvak, ...f.symbolen.map((s) => s.positie)]);
    // ---------- Bestaande situatie ----------
    if (opties.metBestaand && allePts.length) {
      doc.addPage('a3', 'landscape');
      const kader = { x: RAND, y: RAND, w: A3.w - 2 * RAND, h: A3.h - 2 * RAND - 46 };
      const op = await kaartOpname(plan.fasen.flatMap((f) => f.fase.werkvak).length ? plan.fasen.flatMap((f) => f.fase.werkvak) : allePts, 'luchtfoto', { werkvakken: plan.fasen.map((f) => ({ lijn: f.fase.werkvak, breedte: f.fase.werkvakBreedte })), omleidingen: [] }, undefined, { mmPerPx: kader.w / 1800 });
      if (op.beeld) doc.addImage(op.beeld, 'JPEG', kader.x, kader.y, kader.w, kader.h);
      doc.rect(kader.x, kader.y, kader.w, kader.h);
      const mmPerMeter = kader.w / (op.px.w * op.mpp);
      noordpijl(doc, kader.x + kader.w - 12, kader.y + 16);
      schaalbalk(doc, kader.x + 6, kader.y + kader.h - 8, mmPerMeter);
      doc.setFontSize(9);
      doc.text(doc.splitTextToSize(`Bestaande situatie. Profiel: rijbaan ${o.profiel.rijbaanBreedte.waarde} m, trottoir ${o.profiel.trottoirBreedte.waarde} m, fietsvoorziening ${o.profiel.fietsvoorziening.waarde}, parkeerstrook ${o.profiel.parkeerstrookBreedte.waarde} m. Max. ${o.maxSnelheid.waarde} km/u. Werkvak in rood.`, tekstBreedte), RAND, A3.h - RAND - 36);
      tekenhoofd(doc, { project, klant, titel: 'Bestaande situatie', nummer: tnr(), blad: blad(), schaal: schaalTekst(mmPerMeter, op), datum, versie, locatie, wegbeheerder });
    }

    // ---------- Maatregeltekening per fase ----------
    for (const f of plan.fasen) {
      if (f.fase.werkvak.length < 2) continue;
      doc.addPage('a3', 'landscape');
      const legendaBreedte = 92;
      const kader = { x: RAND, y: RAND, w: A3.w - 2 * RAND - legendaBreedte - 4, h: A3.h - 2 * RAND - 46 };
      const symbolenBinnen = f.symbolen.filter((s) => !['WIU-OML', 'WIU-AFGESLOTEN', 'WIU-TEKST', 'WIU-ROUTE', 'WIU-EINDE'].includes(s.code ?? ''));
      const pts = [...f.fase.werkvak, ...symbolenBinnen.map((s) => s.positie)];
      const stroken = vrijeRuimteStroken(f.fase, f.ruimte.werkInRijbaan, f.keuze.auto);
      const op = await kaartOpname(pts, opties.ondergrond, { werkvakken: [{ lijn: f.fase.werkvak, breedte: f.fase.werkvakBreedte }], omleidingen: [], vrijeRuimte: stroken.map((s) => s.vlak) }, { w: Math.round(kader.w * 5), h: Math.round(kader.h * 5) }, { mmPerPx: 0.2, padding: 130 });
      if (op.beeld) doc.addImage(op.beeld, 'JPEG', kader.x, kader.y, kader.w, kader.h);
      const maten = maatOpmaakPdf(doc, maatvoering(f.fase.werkvak, f.symbolen, f.fase.aanloop), f.symbolen, op, kader, f.fase.zijde === 'links' ? -1 : 1);
      const bezet = await tekenSymbolen(doc, f.symbolen, op, kader, { lijnen: [f.fase.werkvak], gereserveerd: [...maten.vrij, { x: kader.x + kader.w - 19, y: kader.y + 2, w: 14, h: 20 }, { x: kader.x + 2, y: kader.y + kader.h - 12, w: 62, h: 11 }] });
      tekenMaatvoering(doc, maten);
      tekenDwarsmaten(doc, stroken, op, kader);
      straatnaamLabel(doc, f.omgeving.straatnaam.waarde, middenpunt(f.fase.werkvak), op, kader, bezet);
      doc.setLineWidth(0.4); doc.rect(kader.x, kader.y, kader.w, kader.h);
      const mmPerMeter = kader.w / (op.px.w * op.mpp);
      noordpijl(doc, kader.x + kader.w - 12, kader.y + 16);
      schaalbalk(doc, kader.x + 6, kader.y + kader.h - 8, mmPerMeter);
      // Rechterkolom: maatregel, maatvoering, legenda, materiaal
      const lx = A3.w - RAND - legendaBreedte;
      let y = RAND + 4;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text(`Fase ${f.fase.naam}`, lx, y); doc.setFont('helvetica', 'normal'); y += 5;
      doc.setFontSize(7.5);
      const r = f.ruimte;
      const info = [
        `Periode: ${periode(f)}`,
        `Auto: ${f.keuze.auto} ${maatregel(f.keuze.auto)?.naam}`,
        `Fiets: ${f.keuze.fiets} ${maatregel(f.keuze.fiets)?.naam}`,
        `Voet: ${f.keuze.voet} ${maatregel(f.keuze.voet)?.naam}`,
        `Werkvak: ${Math.round(f.werkvakLengte)} x ${f.fase.werkvakBreedte} m (${f.fase.positie})`,
        `Veiligheidsruimte: ${r.veiligheidsruimte} m`,
        `Rest rijbaan: ${r.restRijbaan} m (was ${r.rijbaan.origineel} m)`,
        `Rest trottoir: ${r.voet.rest} m, rest fiets: ${r.fiets.rest} m`,
        ...maatvoeringLangs(plan, f),
        ...f.pakket.extra.map((e) => e.omschrijving),
        `Ondergrond: ${ondergrondNaam(opties.ondergrond)} (PDOK)`,
      ];
      for (const t of info) { const s = doc.splitTextToSize(t, legendaBreedte); doc.text(s, lx, y); y += s.length * 3.1 + 0.6; }
      y += 3;
      // dwarsprofiel met maten onderaan de rechterkolom; de legenda vult de ruimte erboven
      const profielY = kader.y + kader.h - 32;
      await legenda(doc, f.symbolen, lx, y, legendaBreedte, profielY - 4, { omleiding: f.fase.omleiding.length >= 2 });
      dwarsprofielBlok(doc, f, lx, profielY, legendaBreedte - 2);
      // opmerkingen links onder de tekening, naast het tekenhoofd
      opmerkingenBlok(doc, tekeningOpmerkingen(plan, f), RAND, A3.h - RAND - 42, tekstBreedte, A3.h - RAND);
      tekenhoofd(doc, { project, klant, titel: `Maatregeltekening fase ${f.fase.naam}`, nummer: tnr(), blad: blad(), schaal: schaalTekst(mmPerMeter, op), datum, versie, fase: f.fase.naam, periode: periode(f), locatie, wegbeheerder });
    }

    // ---------- Omleidingstekeningen ----------
    for (const f of plan.fasen.filter((x) => x.fase.omleiding.length >= 2)) {
      doc.addPage('a3', 'landscape');
      const kader = { x: RAND, y: RAND, w: A3.w - 2 * RAND, h: A3.h - 2 * RAND - 46 };
      const oml = omleidingLijnen(f.fase);
      const pts = [...oml.alle.flat(), ...oml.vracht.flat(), ...f.fase.werkvak];
      const op = await kaartOpname(pts, 'brt', { werkvakken: [{ lijn: f.fase.werkvak, breedte: Math.max(6, f.fase.werkvakBreedte) }], omleidingen: oml.alle, omleidingenVracht: oml.vracht }, undefined, { mmPerPx: kader.w / 1800, padding: 110 });
      if (op.beeld) doc.addImage(op.beeld, 'JPEG', kader.x, kader.y, kader.w, kader.h);
      await tekenSymbolen(doc, f.symbolen.filter((s) => s.type === 'bord' && OMLEIDING_BORDCODES.includes(s.code ?? '')), op, kader, { lijnen: [...oml.alle, ...oml.vracht, f.fase.werkvak], gereserveerd: [{ x: kader.x + kader.w - 19, y: kader.y + 2, w: 14, h: 20 }, { x: kader.x + 2, y: kader.y + kader.h - 12, w: 62, h: 11 }] });
      doc.rect(kader.x, kader.y, kader.w, kader.h);
      const mmPerMeter = kader.w / (op.px.w * op.mpp);
      noordpijl(doc, kader.x + kader.w - 12, kader.y + 16);
      schaalbalk(doc, kader.x + 6, kader.y + kader.h - 8, mmPerMeter);
      // Legenda en routebeschrijving links van het tekenhoofd
      const adv = f.fase.omleidingAdvies;
      const regels = adv
        ? adv.routes.map((r) => ({ vracht: r.doelgroep === 'vracht', tekst: routeRegel(r) }))
        : [{ vracht: false, tekst: `Omleidingsroute, met de hand getekend, lengte ca. ${afstandTekst(Lijn.vanWGS(f.fase.omleiding).lengte)}.` }];
      doc.setFontSize(8);
      let ty = A3.h - RAND - 39;
      for (const r of regels.slice(0, 4)) {
        const [kr, kg, kb] = (r.vracht ? OMLEIDING_KLEUR.vracht : OMLEIDING_KLEUR.alle).match(/\w\w/g)!.map((h) => parseInt(h, 16));
        doc.setDrawColor(kr, kg, kb);
        doc.setLineWidth(r.vracht ? 0.8 : 1.6);
        if (r.vracht) doc.setLineDashPattern([2, 1.2], 0);
        doc.line(RAND, ty - 1, RAND + 9, ty - 1);
        doc.setLineDashPattern([], 0);
        const t = doc.splitTextToSize(r.tekst, tekstBreedte - 12).slice(0, 2) as string[];
        doc.text(t, RAND + 12, ty);
        ty += t.length * 3.4 + 1;
      }
      doc.setDrawColor(0);
      doc.setLineWidth(0.2);
      const slot = `${adv?.vrachtApart ? 'Vrachtverkeer heeft een eigen route (zie toelichting). ' : ''}Routenummer ${routeNummer(f.fase)} op alle omleidingsborden (afstemmen met de wegbeheerder, zelfde naam in Melvin). Tekstbord waar het verkeer de afgesloten weg verlaat, routebord vóór elke afslag, herhaling na tussenliggende kruispunten in het werk bepalen. Strijdige bewegwijzering afdekken. ${adv ? `Route automatisch bepaald (${adv.bron}); beperkingen en andere werken op de route controleren.` : 'Vrije hoogte en breedte, gewichtsbeperkingen en andere werken op de route controleren.'}`;
      doc.text((doc.splitTextToSize(slot, tekstBreedte) as string[]).slice(0, Math.max(1, Math.floor((A3.h - RAND - 2 - ty) / 3.4))), RAND, ty + 1);
      tekenhoofd(doc, { project, klant, titel: `Omleidingstekening fase ${f.fase.naam}`, nummer: tnr(), blad: blad(), schaal: schaalTekst(mmPerMeter, op), datum, versie, fase: f.fase.naam, periode: periode(f), locatie, wegbeheerder });
    }

    // ---------- Tekstdelen ----------
    for (const f of plan.fasen) {
      const t = new TekstPagina(doc, `Toelichting fase ${f.fase.naam}`, voet);
      for (const s of toelichting(project, plan, f, klant)) {
        t.sectie(s);
        if (s.kop === 'Toets aan eisen') {
          t.tabel(['Onderdeel', 'Status', 'Toelichting', 'Regel'], f.controles.map((c) => [c.titel, statusTekst(c.status), c.toelichting, c.regel ?? '']), { statusKolom: 1, breedtes: [38, 22, undefined, 34] });
          t.kopje('Planning');
          t.feiten([['Werkbare uren', f.planning.werkbareUren]]);
          if (f.planning.voorstellen.length) t.tabel(['Alternatieve start', 'Eind', 'Opmerkingen'], f.planning.voorstellen.map((v) => [datumKort(v.start), datumKort(v.eind), v.toelichting.join(' ') || 'Geen conflicten']), { breedtes: [30, 30] });
        }
        if (s.kop === 'Contact, communicatie en afstemming') t.tabel(['Partij', 'Waarom', 'Wanneer'], stakeholders(plan, f, klant).map((x) => [x.partij, x.reden, x.wanneer]), { breedtes: [58, undefined, 50] });
      }
      t.kopje('Indieningseisen van wegbeheerders');
      t.alinea('Getoetst aan de eisen uit openbare richtlijnen van gemeenten en provincies. Handmatig = door de opsteller na te gaan. De eisen van de eigen wegbeheerder gaan voor.', 8.5, undefined, undefined, STIJL.zacht);
      t.tabel(['Onderdeel', 'Eis', 'Status', 'Toelichting'], toetsPlaneisen(project, klant, plan, f, { ondergrond: opties.ondergrond }).map((x) => [x.eis.onderdeel === 'tekening' ? 'Tekening' : 'Aanvraag', x.eis.titel, statusTekst(x.status), x.toelichting]), { statusKolom: 2, breedtes: [20, 44, 22] });
      t.kopje('Materiaal- en plaatsingslijst');
      if (f.materiaal.length) t.tabel(['Aantal', 'Eenheid', 'Omschrijving', 'Code'], f.materiaal.map((m) => [m.aantal, m.eenheid, m.omschrijving, m.code ?? '']), { breedtes: [18, 22, undefined, 34] });
      else t.alinea('Geen materiaal: er zijn nog geen borden of afzetmaterialen geplaatst.');
      t.kopje('Controlechecklist plaatsen en schouwen');
      t.punten(checklistUitvoering(f), { vinkje: true, grootte: 9 });
    }
    const t = new TekstPagina(doc, 'Aanvraaggegevens en gebruikte lokale regels', voet);
    const a = aanvraaggegevens(project, plan, klant);
    if (project.versies.length > 1) {
      t.kopje('Versies en wijzigingen');
      t.tabel(['Versie', 'Datum', 'Omschrijving'], project.versies.map((x) => [`v${x.nummer}`, datumKort(x.datum), x.omschrijving]), { breedtes: [18, 30] });
      for (const x of project.versies.slice(1)) {
        const lijst = x.nummer === versie ? opties.wijzigingen ?? x.wijzigingen : x.wijzigingen;
        if (!lijst?.length) continue;
        t.alinea(`Gewijzigd in versie ${x.nummer}:`, 9, undefined, undefined, STIJL.zacht);
        t.punten(lijst.slice(0, 40), { grootte: 9 });
        if (lijst.length > 40) t.alinea(`... en ${lijst.length - 40} wijzigingen meer.`, 8.5, undefined, undefined, STIJL.zacht);
      }
    }
    t.kopje('Aanvraag');
    t.feiten([
      ['Loket', `${a.loket.naam}${a.loket.url ? ' (' + a.loket.url + ')' : ''}`],
      ['Aanvrager', a.aanvrager ? `${a.aanvrager.bedrijf}, ${a.aanvrager.contactpersoon}, ${a.aanvrager.telefoon}` : '-'],
      ['24/7 calamiteitennummer', a.aanvrager?.calamiteitennummer24uur || '-'],
      ['BRL 9101', a.aanvrager ? (a.aanvrager.brl9101 ? 'ja' : 'nee') : '-'],
      ['Locatie', `${a.locatie.straat}, ${a.locatie.woonplaats} (${a.locatie.gemeente})`],
      ['Werk', `${a.werk.soort}: ${a.werk.omschrijving}`],
      ['KLIC-meldnummer', a.werk.klicMeldnummer || '-'],
      ['Instemmingsbesluit', a.werk.instemmingsbesluit || '-'],
      ...a.fasen.map((f) => [`Fase ${f.naam}`, `${vanTot(f.start, f.eind)}, ${f.hinderklasse}${f.verkeersbesluitNodig ? ', verkeersbesluit nodig' : ''}`]),
    ].map(([k, v]) => [String(k), String(v)] as [string, string]), 46);
    t.kopje('Gebruikte lokale regels');
    t.tabel(['Regel', 'Waarde', 'Laag', 'Status', 'Bron'], Object.entries(plan.profiel).map(([k, v]) => [
      PROFIEL_LABELS[k as keyof typeof PROFIEL_LABELS], toonWaarde(v.waarde), v.laagNaam, v.status, v.bron?.titel ?? '',
    ]), { breedtes: [48, 28, 26, 18] });
    nummerPaginas(doc);
    return doc.output('blob');
  } finally {
    ruimOp();
  }
}

export function toonWaarde(v: unknown): string {
  if (v === null || v === undefined) return 'geen';
  if (typeof v === 'boolean') return v ? 'ja' : 'nee';
  if (typeof v === 'number') return String(v).replace('.', ',');
  if (Array.isArray(v)) {
    if (v.length && Array.isArray(v[0])) return v.map((x) => (x as string[]).join('-')).join(', ');
    if (v.length && typeof v[0] === 'object') return v.map((x) => (x as { naam: string }).naam).join(', ');
    return v.join('; ') || 'geen';
  }
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if ('van' in o && 'tot' in o) return `${o.van} t/m ${o.tot}${o.alleenWinkelgebied ? ' (alleen winkelgebied)' : ''}`;
    if ('naam' in o) return `${o.naam}${o.viaMelvin ? ' (via Melvin)' : ''}`;
    return JSON.stringify(v);
  }
  return String(v);
}

/** Bewonersbrief als PDF, met een kaart van de locatie (werkvak, afsluiting en omleiding). */
export async function maakBewonersbriefPdf(project: Project, klant: Klant | null, plan: PlanUitwerking, fu: FaseUitwerking): Promise<Blob> {
  const inhoud = bewonersbriefInhoud(project, plan, fu, klant);
  const { werkvak, omleiding } = fu.fase;
  try {
    const doc = await maakBrief(inhoud, { werkvak, omleiding }, async (mm) => {
      // ruim om het werkvak heen, zodat bewoners de buurt herkennen; 4 px per mm met dubbele pixeldichtheid houdt straatnamen leesbaar
      const [w, z, o, n] = bbox(werkvak, 70);
      const pts: LngLat[] = [[w, z], [o, n], ...(omleiding.length >= 2 ? omleiding : [])];
      const op = await kaartOpname(pts, 'brt', { werkvakken: [{ lijn: werkvak, breedte: Math.max(4, fu.fase.werkvakBreedte) }], omleidingen: [omleiding] }, { w: Math.round(mm.w * 4), h: Math.round(mm.h * 4) }, { maxZoom: 18.5, padding: 20, hartlijn: true, pixelRatio: 2 });
      return { ...op, attributie: ONDERGRONDEN.brt.attributie };
    });
    return doc.output('blob');
  } finally {
    ruimOp();
  }
}

export function download(blob: Blob, naam: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = naam;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
