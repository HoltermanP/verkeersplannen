import { jsPDF } from 'jspdf';
import { middenpunt, type BriefInhoud, type LngLat } from '../core';

/** Kaartopname voor de brief: beeld plus de omrekening van coördinaat naar pixel. */
export interface BriefKaart {
  beeld: string;
  px: { w: number; h: number };
  project: (p: LngLat) => [number, number];
  /** Meters per pixel in het midden van de kaart. */
  mpp: number;
  attributie: string;
}
export interface BriefGeo { werkvak: LngLat[]; omleiding: LngLat[] }

type Rgb = [number, number, number];
const L = 22, B = 166, R = L + B, ONDER = 282;
const ACCENT: Rgb = [24, 62, 110];
const ROOD: Rgb = [200, 30, 40];
const ORANJE: Rgb = [246, 165, 0];
const VLAK: Rgb = [238, 243, 249];
const GRIJS = 100;
const PT = 10.3, LH = 4.7;
// Een kaart met omleidingsroute heeft hoogte nodig; past dat niet op pagina 1, dan krijgt hij een eigen pagina.
const KAART_MIN = 45, KAART_MIN_OMLEIDING = 70, KAART_MAX = 92, TUSSEN = 5.5;

interface Blok { h: number; teken: (y: number) => void }

/**
 * Bewonersbrief op A4: briefhoofd, kernkader, kaart van de locatie, gevolgen en contact.
 * De kaart krijgt de ruimte die op pagina 1 overblijft; is dat te weinig, dan komt hij groot op pagina 2.
 */
export async function maakBrief(b: BriefInhoud, geo: BriefGeo, maakKaart: (mm: { w: number; h: number }) => Promise<BriefKaart | null>): Promise<jsPDF> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const font = (stijl: 'normal' | 'bold' | 'italic', pt = PT, kleur: Rgb | number = 20) => {
    doc.setFont('helvetica', stijl); doc.setFontSize(pt);
    if (typeof kleur === 'number') doc.setTextColor(kleur); else doc.setTextColor(...kleur);
  };
  const regels = (t: string, breedte: number, stijl: 'normal' | 'bold' | 'italic' = 'normal', pt = PT): string[] => { font(stijl, pt); return doc.splitTextToSize(t, breedte); };

  const alinea = (t: string, na = 2.4): Blok => {
    const r = regels(t, B);
    return { h: r.length * LH + na, teken: (y) => { font('normal'); doc.text(r, L, y + 3.6, { lineHeightFactor: LH / (PT * 0.3528) }); } };
  };
  const kopje = (t: string): Blok => ({ h: 6.4, teken: (y) => { font('bold', 11.5, ACCENT); doc.text(t, L, y + 4); } });
  const wit = (h: number): Blok => ({ h, teken: () => {} });
  const lhf = LH / (PT * 0.3528);

  // ---------- Briefhoofd (alleen pagina 1) ----------
  const briefhoofd = () => {
    font('bold', 15, ACCENT); doc.text(regels(b.afzender.bedrijf, 120, 'bold', 15)[0], L, 22);
    if (b.afzender.contactregel) { font('normal', 8.5, GRIJS); doc.text(b.afzender.contactregel, L, 27.2); }
    font('bold', 8.5, GRIJS); doc.text('BEWONERSBRIEF', R, 22, { align: 'right' });
    doc.setDrawColor(...ACCENT); doc.setLineWidth(0.7); doc.line(L, 31, R, 31);
    font('normal'); doc.text(b.aan[0], L, 41.5);
    font('bold'); doc.text(regels(b.aan.slice(1).join(' '), 105, 'bold')[0], L, 41.5 + LH);
    const meta = [['Datum', b.datum], ...(b.kenmerk ? [['Kenmerk', b.kenmerk]] : [])];
    meta.forEach(([k, v], i) => {
      font('normal', 8.5, GRIJS); doc.text(k, R - 52, 41.5 + i * LH);
      font('normal', PT); doc.text(regels(v, 36)[0], R - 36, 41.5 + i * LH);
    });
    return 54;
  };
  const vervolghoofd = () => {
    font('bold', 9.5, ACCENT); doc.text(b.afzender.bedrijf, L, 18);
    font('normal', 8.5, GRIJS); doc.text(regels(b.onderwerp, 90, 'normal', 8.5)[0], R, 18, { align: 'right' });
    doc.setDrawColor(...ACCENT); doc.setLineWidth(0.5); doc.line(L, 21, R, 21);
    return 28;
  };

  // ---------- Blokken ----------
  const onderwerp: Blok = (() => {
    const r = regels(b.onderwerp, B, 'bold', 13);
    return { h: r.length * 5.8 + 2.5, teken: (y) => { font('bold', 13); doc.text(r, L, y + 4.6, { lineHeightFactor: 5.8 / (13 * 0.3528) }); } };
  })();

  const kern: Blok = (() => {
    const kolB = B / 2, binnen = kolB - 10;
    const cellen = b.kern.map((k) => ({ label: k.label.toUpperCase(), r: regels(k.waarde, binnen, 'bold') }));
    const rijen: (typeof cellen)[] = [];
    for (let i = 0; i < cellen.length; i += 2) rijen.push(cellen.slice(i, i + 2));
    const rijH = rijen.map((rij) => 3.6 + Math.max(...rij.map((c) => c.r.length)) * LH + 2.6);
    const h = rijH.reduce((a, x) => a + x, 0) + 4;
    return {
      h: h + 1,
      teken: (y) => {
        doc.setFillColor(...VLAK); doc.rect(L, y, B, h, 'F');
        doc.setFillColor(...ACCENT); doc.rect(L, y, 1.3, h, 'F');
        let ry = y + 3;
        rijen.forEach((rij, i) => {
          rij.forEach((c, k) => {
            const x = L + 6 + k * kolB;
            font('bold', 7, ACCENT); doc.text(c.label, x, ry + 2.4);
            font('bold'); doc.text(c.r, x, ry + 7.2, { lineHeightFactor: lhf });
          });
          ry += rijH[i];
        });
      },
    };
  })();

  const gevolgen: Blok = (() => {
    const labelB = 31;
    const rijen = b.gevolgen.map((g) => ({ label: g.label, r: regels(g.tekst, B - labelB) }));
    const rijH = rijen.map((r) => r.r.length * LH + 2.8);
    return {
      h: rijH.reduce((a, x) => a + x, 0),
      teken: (y) => {
        rijen.forEach((r, i) => {
          if (i > 0) { doc.setDrawColor(215); doc.setLineWidth(0.15); doc.line(L, y, R, y); }
          font('bold'); doc.text(r.label, L, y + 4.6);
          font('normal'); doc.text(r.r, L + labelB, y + 4.6, { lineHeightFactor: lhf });
          y += rijH[i];
        });
      },
    };
  })();

  // Contact links, calamiteitennummer in een kader rechts
  const contact: Blok = (() => {
    const kaderB = 62, tekstB = B - kaderB - 8;
    const r = b.vragen.flatMap((t) => regels(t, tekstB));
    const lab = regels(b.calamiteiten.label, kaderB - 8, 'normal', 8);
    const kaderH = 4 + lab.length * 3.5 + 7.5;
    return {
      h: Math.max(6.4 + r.length * LH + 1, kaderH + 1),
      teken: (y) => {
        font('bold', 11.5, ACCENT); doc.text(b.vragenKop, L, y + 4);
        font('normal'); doc.text(r, L, y + 6.4 + 3.6, { lineHeightFactor: lhf });
        const x = R - kaderB;
        doc.setFillColor(255, 255, 255); doc.setDrawColor(...ACCENT); doc.setLineWidth(0.4); doc.roundedRect(x, y + 0.5, kaderB, kaderH, 1.4, 1.4, 'S');
        font('normal', 8, GRIJS); doc.text(lab, x + 4, y + 5.2, { lineHeightFactor: 3.5 / (8 * 0.3528) });
        font('bold', 13, ACCENT); doc.text(regels(b.calamiteiten.nummer, kaderB - 8, 'bold', 13)[0], x + 4, y + 4 + lab.length * 3.5 + 5.6);
      },
    };
  })();

  const ondertekening: Blok = {
    h: LH * b.ondertekening.length + 3,
    teken: (y) => {
      font('normal'); doc.text(b.ondertekening[0], L, y + 3.6);
      font('bold'); b.ondertekening.slice(1).forEach((t, i) => doc.text(t, L, y + 3.6 + 3 + LH * (i + 1)));
    },
  };

  const heeftGeo = geo.werkvak.length >= 2;
  const voor: Blok[] = [onderwerp, wit(1.5), alinea(b.aanhef, 2.6), ...b.inleiding.map((t) => alinea(t)), wit(1.6), kern];
  const na: Blok[] = [
    kopje(b.gevolgenKop), gevolgen, wit(TUSSEN - 1.5),
    contact, wit(TUSSEN - 1),
    ...b.slot.map((t) => alinea(t, 3)), ondertekening,
  ];
  const som = (l: Blok[]) => l.reduce((a, x) => a + x.h, 0);

  // ---------- Indeling: kaart op pagina 1 als er genoeg ruimte is ----------
  const start = 54;
  const kaartExtra = 5.5; // bijschrift onder de kaart
  const vrij = ONDER - start - som(voor) - som(na) - 2 * TUSSEN - kaartExtra;
  const kaartOp1 = heeftGeo && vrij >= (geo.omleiding.length >= 2 ? KAART_MIN_OMLEIDING : KAART_MIN);
  const kaartMm = { w: B, h: kaartOp1 ? Math.min(KAART_MAX, vrij) : 150 };
  let kaart: BriefKaart | null = null;
  if (heeftGeo) { try { kaart = await maakKaart(kaartMm); } catch { kaart = null; } }
  if (kaart && !kaart.beeld) kaart = null;

  const kaartBlok: Blok = { h: kaartMm.h + kaartExtra, teken: (y) => { if (kaart) tekenKaart(doc, b, geo, kaart, { x: L, y, w: kaartMm.w, h: kaartMm.h }, font); } };
  const verwijzing: Blok = { h: 5, teken: (y) => { font('italic', 9, GRIJS); doc.text('Een kaart van de locatie vindt u op de volgende pagina.', L, y + 3.4); } };

  const blokken: Blok[] = [...voor, wit(TUSSEN)];
  if (kaart && kaartOp1) blokken.push(kaartBlok, wit(TUSSEN));
  else if (kaart) blokken.push(verwijzing, wit(TUSSEN - 2));
  blokken.push(...na);

  let y = briefhoofd();
  for (const blok of blokken) {
    if (y + blok.h > ONDER + 0.5) { doc.addPage('a4', 'portrait'); y = vervolghoofd(); }
    blok.teken(y);
    y += blok.h;
  }
  if (kaart && !kaartOp1) {
    doc.addPage('a4', 'portrait');
    y = vervolghoofd();
    font('bold', 13); doc.text('Kaart van de werkzaamheden', L, y + 4.6);
    kaartBlok.teken(y + 10);
  }

  const n = doc.getNumberOfPages();
  if (n > 1) for (let i = 1; i <= n; i++) { doc.setPage(i); font('normal', 7.5, GRIJS); doc.text(`Pagina ${i} van ${n}`, R, 288, { align: 'right' }); }
  return doc;
}

function tekenKaart(
  doc: jsPDF, b: BriefInhoud, geo: BriefGeo, kaart: BriefKaart, k: { x: number; y: number; w: number; h: number },
  font: (stijl: 'normal' | 'bold' | 'italic', pt?: number, kleur?: Rgb | number) => void,
) {
  const sx = k.w / kaart.px.w, sy = k.h / kaart.px.h;
  const mm = (p: LngLat): [number, number] => { const [px, py] = kaart.project(p); return [k.x + px * sx, k.y + py * sy]; };
  const binnen = (x: number, y: number, marge = 0) => x >= k.x + marge && x <= k.x + k.w - marge && y >= k.y + marge && y <= k.y + k.h - marge;
  const klem = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  doc.addImage(kaart.beeld, 'JPEG', k.x, k.y, k.w, k.h);

  const afsluitbord = (x: number, y: number, r: number) => {
    doc.setFillColor(255, 255, 255); doc.setDrawColor(...ROOD); doc.setLineWidth(r * 0.42); doc.circle(x, y, r, 'FD');
  };
  const legenda = b.kaart.legenda;

  // Afsluiting: bord aan beide einden van het werkvak
  if (legenda.some((l) => l.soort === 'afsluiting')) {
    for (const p of [geo.werkvak[0], geo.werkvak[geo.werkvak.length - 1]]) { const [x, y] = mm(p); if (binnen(x, y, 3)) afsluitbord(x, y, 2.3); }
  }

  // Label bij het werkvak
  const [ax, ay] = mm(middenpunt(geo.werkvak));
  if (binnen(ax, ay)) {
    font('bold', 9.5);
    const b1 = doc.getTextWidth(b.kaart.label[0]);
    font('normal', 8);
    const rest = b.kaart.label.slice(1);
    const lb = Math.max(b1, ...rest.map((t) => doc.getTextWidth(t))) + 6, lh = 6.6 + rest.length * 3.7;
    const boven = ay - 10 - lh >= k.y + 2;
    const lx = klem(ax - lb / 2, k.x + 2, k.x + k.w - lb - 2);
    const ly = boven ? ay - 10 - lh : Math.min(ay + 10, k.y + k.h - lh - 2);
    doc.setDrawColor(...ROOD); doc.setLineWidth(0.6); doc.line(ax, ay, klem(ax, lx + 2, lx + lb - 2), boven ? ly + lh : ly);
    doc.setFillColor(...ROOD); doc.setDrawColor(255, 255, 255); doc.setLineWidth(0.5); doc.circle(ax, ay, 1.4, 'FD');
    doc.setFillColor(255, 255, 255); doc.setDrawColor(...ROOD); doc.setLineWidth(0.6); doc.roundedRect(lx, ly, lb, lh, 1.2, 1.2, 'FD');
    font('bold', 9.5, ROOD); doc.text(b.kaart.label[0], lx + 3, ly + 4.6);
    font('normal', 8); rest.forEach((t, i) => doc.text(t, lx + 3, ly + 8.4 + i * 3.7));
  }

  // Legenda linksonder
  font('normal', 8);
  const legB = Math.max(...legenda.map((l) => doc.getTextWidth(l.tekst))) + 15, legH = legenda.length * 4.6 + 2.6;
  const gx = k.x + 2.5, gy = k.y + k.h - legH - 2.5;
  doc.setFillColor(255, 255, 255); doc.setDrawColor(150); doc.setLineWidth(0.2); doc.roundedRect(gx, gy, legB, legH, 1, 1, 'FD');
  legenda.forEach((l, i) => {
    const y = gy + 3.6 + i * 4.6;
    if (l.soort === 'werkvak') { doc.setFillColor(236, 118, 124); doc.setDrawColor(165, 29, 45); doc.setLineWidth(0.4); doc.rect(gx + 2.5, y - 1.5, 7, 3, 'FD'); }
    if (l.soort === 'omleiding') { doc.setDrawColor(...ORANJE); doc.setLineWidth(1.5); doc.line(gx + 2.5, y, gx + 9.5, y); }
    if (l.soort === 'afsluiting') afsluitbord(gx + 6, y, 1.5);
    font('normal', 8); doc.text(l.tekst, gx + 12, y + 1);
  });

  // Noordpijl rechtsboven
  const nx = k.x + k.w - 8, ny = k.y + 8.5;
  doc.setFillColor(255, 255, 255); doc.setDrawColor(150); doc.setLineWidth(0.2); doc.circle(nx, ny, 5.6, 'FD');
  doc.setFillColor(30, 30, 30); doc.triangle(nx, ny - 1.8, nx - 2, ny + 3.6, nx + 2, ny + 3.6, 'F');
  font('bold', 7); doc.text('N', nx, ny - 2.5, { align: 'center' });

  // Schaalbalk rechtsonder
  const mmPerMeter = k.w / (kaart.px.w * kaart.mpp);
  const meters = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000].find((x) => x * mmPerMeter >= 18) ?? 5000;
  const len = meters * mmPerMeter;
  const bx = k.x + k.w - len - 6.5, by = k.y + k.h - 9.5;
  doc.setFillColor(255, 255, 255); doc.setDrawColor(150); doc.setLineWidth(0.2); doc.roundedRect(bx - 3, by, len + 7, 7.4, 1, 1, 'FD');
  doc.setFillColor(30, 30, 30); doc.setDrawColor(30); doc.setLineWidth(0.25);
  doc.rect(bx, by + 1.6, len / 2, 1.3, 'F'); doc.rect(bx + len / 2, by + 1.6, len / 2, 1.3, 'S');
  font('normal', 6.5); doc.text('0', bx, by + 6); doc.text(`${meters} m`, bx + len, by + 6, { align: 'right' });

  doc.setDrawColor(90); doc.setLineWidth(0.3); doc.rect(k.x, k.y, k.w, k.h);
  font('italic', 8, GRIJS); doc.text(b.kaart.bijschrift, k.x, k.y + k.h + 3.8);
  font('normal', 6.2, 130); doc.text(kaart.attributie, k.x + k.w, k.y + k.h + 3.6, { align: 'right' });
}
