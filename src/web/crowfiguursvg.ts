// Tekent een voorbeeldfiguur (zie core/crowfiguur) als SVG: bovenaanzicht van een rechte weg met werkvak, afzetting,
// borden en maatketting. Niet op schaal: de dwarsrichting is vergroot, anders is de weg een streep.
import { maakMaatOpmaak, naarRD, snelheidsParameters, type P2, type Symbool, type Voorbeeldfiguur } from '../core';
import { maatSvg } from './maatsvg';
import { symboolSvg } from './symboolgrafiek';

const B = 1180, SY = 15, MARGE = 24;
const KLEUR = { rijbaan: '#b9bec5', trottoir: '#e6e0d4', fietspad: '#dba79d', parkeer: '#cdd2d9', gras: '#dcead0' };
const komma = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',');
interface Vak { x: number; y: number; w: number; h: number }
const raakt = (a: Vak, b: Vak, m = 3) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;

/** Icoon op een plek, geschaald; het midden van het icoon komt op (cx, cy). */
function icoon(svg: string, cx: number, cy: number, schaal: number): { tekst: string; w: number; h: number } {
  const m = /width="([\d.]+)" height="([\d.]+)"/.exec(svg);
  const w = Number(m?.[1] ?? 20) * schaal, h = Number(m?.[2] ?? 20) * schaal;
  return { w, h, tekst: svg.replace(/<svg xmlns="[^"]+" width="[\d.]+" height="[\d.]+"/, `<svg x="${(cx - w / 2).toFixed(1)}" y="${(cy - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}"`) };
}

export function figuurSvg(v: Voorbeeldfiguur): string {
  const { uitwerking: u, randen } = v;
  const f = u.fase, r = u.ruimte, wb = f.werkvakBreedte;
  const [x0, y0] = naarRD(f.werkvak[0]);
  const L = naarRD(f.werkvak[1])[0] - x0;
  const lokaal = (s: Symbool): P2 => { const [x, y] = naarRD(s.positie); return [x - x0, y - y0]; };
  const sym = u.symbolen.map((s) => ({ s, p: lokaal(s) }));

  // stroken in dwarsrichting (o in meters, positief = richting rijbaan)
  const p = u.omgeving.profiel;
  const stroken: { van: number; tot: number; kleur: string; naam: string }[] = [];
  let o = randen.werkzijde;
  const strook = (breedte: number, kleur: string, naam: string) => { if (breedte > 0) { stroken.push({ van: o - breedte, tot: o, kleur, naam }); o -= breedte; } };
  strook(p.parkeerstrookBreedte.waarde, KLEUR.parkeer, 'parkeerstrook');
  if (p.fietsvoorziening.waarde === 'vrijliggend fietspad') strook(p.fietspadBreedte.waarde, KLEUR.fietspad, 'fietspad');
  strook(p.trottoirBreedte.waarde, KLEUR.trottoir, 'trottoir');
  const oOnder = Math.min(o, -wb / 2) - 0.6;
  stroken.push({ van: randen.werkzijde, tot: randen.overzijde, kleur: KLEUR.rijbaan, naam: 'rijbaan' });
  const trottoirOver = p.trottoirBreedte.waarde || 1.5;
  stroken.push({ van: randen.overzijde, tot: randen.overzijde + trottoirOver, kleur: KLEUR.trottoir, naam: 'trottoir' });
  const oBoven = randen.overzijde + trottoirOver + 0.6;

  const sMin = Math.min(-12, ...sym.map((x) => x.p[0])) - 10, sMax = Math.max(L + 12, ...sym.map((x) => x.p[0])) + 10;
  const sx = (B - 2 * MARGE) / (sMax - sMin);
  const X = (s: number) => MARGE + (s - sMin) * sx;
  const Y = (oo: number) => (oBoven - oo) * SY;
  const yWegOnder = Y(oOnder);
  const uit: string[] = [];
  const rect = (x: number, y: number, w: number, h: number, attrs: string) => `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" ${attrs}/>`;

  uit.push(rect(0, 0, B, yWegOnder, `fill="${KLEUR.gras}"`));
  for (const st of stroken) uit.push(rect(0, Y(st.tot), B, (st.tot - st.van) * SY, `fill="${st.kleur}"`));
  // fietsstrook op de rijbaan
  if (p.fietsvoorziening.waarde === 'fietsstrook') {
    const fb = p.fietspadBreedte.waarde;
    uit.push(rect(0, Y(randen.werkzijde + fb), B, fb * SY, `fill="${KLEUR.fietspad}" fill-opacity=".8"`), rect(0, Y(randen.overzijde), B, fb * SY, `fill="${KLEUR.fietspad}" fill-opacity=".8"`));
  }
  const midden = (randen.werkzijde + randen.overzijde) / 2;
  uit.push(`<line x1="0" x2="${B}" y1="${Y(midden)}" y2="${Y(midden)}" stroke="#fff" stroke-width="1.5" stroke-dasharray="14 12"/>`);
  for (const st of stroken) uit.push(`<text x="6" y="${(Y(st.tot) + Math.min(13, (st.tot - st.van) * SY - 3)).toFixed(1)}" font-size="10" fill="#444">${st.naam}</text>`);
  // rijrichtingen
  const pijl = (x: number, y: number, richting: 1 | -1) => `<path d="M${x - 16 * richting} ${y} H${x + 10 * richting} M${x + 4 * richting} ${y - 5} L${x + 12 * richting} ${y} L${x + 4 * richting} ${y + 5}" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
  const kwart = (randen.overzijde - randen.werkzijde) / 4;
  for (const xx of [X(sMin) + 70, X(sMax) - 70]) uit.push(pijl(xx, Y(midden - kwart), 1), pijl(xx, Y(midden + kwart), -1));

  // veiligheidsruimte en werkvak
  if (r.werkInRijbaan) {
    // de afgezette strook loopt door over de bufferruimte vóór en na het werkvak (het werk ligt in de voorbeelden rechts van de weg)
    const sp = snelheidsParameters(v.snelheid);
    uit.push(rect(X(-sp.bufferVoor), Y(wb / 2 + r.veiligheidsruimte), (L + sp.bufferVoor + sp.bufferNa) * sx, r.veiligheidsruimte * SY, 'fill="#ff9d00" fill-opacity=".28" stroke="#c96a00" stroke-dasharray="4 3" stroke-width="1"'));
    uit.push(`<text x="${(X(L / 2)).toFixed(1)}" y="${(Y(wb / 2 + r.veiligheidsruimte / 2) + 3.5).toFixed(1)}" font-size="10" text-anchor="middle" fill="#7a3e00">veiligheidsruimte ${komma(r.veiligheidsruimte)} m</text>`);
  }
  uit.push(rect(X(0), Y(wb / 2), L * sx, wb * SY, 'fill="url(#werkvak)" stroke="#b3000c" stroke-width="1.5"'));
  uit.push(`<text x="${X(L / 2).toFixed(1)}" y="${(Y(0) + 3.5).toFixed(1)}" font-size="10.5" font-weight="700" text-anchor="middle" fill="#7d0008" paint-order="stroke" stroke="#fff" stroke-width="3">werkvak ${komma(L)} x ${komma(wb)} m</text>`);
  // resterende breedte rijbaan, als dwarsmaat naast het werkvak
  if (r.werkInRijbaan && r.restRijbaan > 0.5) {
    const xa = X(L) + 18, ya = Y(randen.overzijde), yb = Y(wb / 2 + r.veiligheidsruimte);
    uit.push(`<path d="M${xa} ${ya} V${yb} M${xa - 4} ${ya} h8 M${xa - 4} ${yb} h8" stroke="#0b2e59" stroke-width="1.3" fill="none"/>`
      + `<text x="${xa + 6}" y="${(ya + yb) / 2 + 3.5}" font-size="10.5" font-weight="700" fill="#0b2e59" paint-order="stroke" stroke="#fff" stroke-width="3">rest ${komma(r.restRijbaan)} m</text>`);
  }

  // afzetmateriaal op zijn plaats
  const vast = sym.filter((x) => x.s.type !== 'bord' && x.s.type !== 'tekst');
  const schaal: Record<string, number> = { baken: 0.6, afzethek: 0.7, barrier: 0.7, schrikhek: 0.75, flitslicht: 0.7 };
  for (const { s, p: [a, b] } of vast) uit.push(icoon(symboolSvg(s.type, s.code, s.label), X(a), Y(b), schaal[s.type] ?? 0.85).tekst);

  // maatketting onder de weg
  const maten = v.maten.map((m) => ({ ...m, lijn: m.lijn.map((q): P2 => { const [x, y] = naarRD(q); return [X(x - x0), Y(y - y0)]; }) }));
  const rand: P2[] = [];
  for (let s = sMin; s <= sMax; s += 4) rand.push([X(s), yWegOnder]);
  const opmaak = maakMaatOpmaak(maten, { u: 3.6, kant: 1, tekstBreedte: (t) => t.length * 6.4 + 4, mijd: [...rand, ...sym.filter((x) => x.s.type !== 'tekst').map((x): P2 => [X(x.p[0]), Y(x.p[1])])] });
  const yMaat = Math.max(yWegOnder, ...opmaak.vrij.map((q) => q.y + q.h));

  // borden: vergroot boven of onder de weg, met een aanhaallijn naar hun plaats
  const vakken: Vak[] = [];
  const borden: string[] = [], lijnen: string[] = [];
  for (const { s, p: [a, b] } of sym.filter((x) => x.s.type === 'bord').sort((q, w) => q.p[0] - w.p[0])) {
    const boven = b > midden;
    const px = X(a), py = Y(b);
    const proef = icoon(symboolSvg('bord', s.code, s.label, 36, s), 0, 0, 1);
    let vak: Vak | null = null;
    for (let stap = 0; stap < 40 && !vak; stap++) {
      for (const dx of [0, -1, 1, -2, 2]) {
        const kandidaat: Vak = { x: px - proef.w / 2 + dx * (proef.w * 0.6 + 6), y: boven ? -10 - proef.h - stap * 14 : yMaat + 12 + stap * 14, w: proef.w, h: proef.h };
        if (kandidaat.x < 2 || kandidaat.x + kandidaat.w > B - 2) continue;
        if (!vakken.some((q) => raakt(q, kandidaat))) { vak = kandidaat; break; }
      }
    }
    vak ??= { x: px - proef.w / 2, y: boven ? -10 - proef.h : yMaat + 12, w: proef.w, h: proef.h };
    vakken.push(vak);
    lijnen.push(`<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${(vak.x + vak.w / 2).toFixed(1)}" y2="${(boven ? vak.y + vak.h : vak.y).toFixed(1)}" stroke="#222" stroke-width=".8"/><circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="2.2" fill="#222"/>`);
    borden.push(icoon(symboolSvg('bord', s.code, s.label, 36, s), vak.x + vak.w / 2, vak.y + vak.h / 2, 1).tekst);
  }
  uit.push(lijnen.join(''), maatSvg(opmaak), borden.join(''));

  const yMin = Math.min(0, ...vakken.map((q) => q.y)) - 10, yMax = Math.max(yMaat, ...vakken.map((q) => q.y + q.h)) + 10;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${yMin.toFixed(0)} ${B} ${(yMax - yMin).toFixed(0)}" width="100%" font-family="Arial, sans-serif" role="img" aria-label="Voorbeeldfiguur ${v.maatregel.id}">`
    + '<defs><pattern id="werkvak" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#ffd9d9"/><rect width="3" height="8" fill="#e01b24" fill-opacity=".75"/></pattern></defs>'
    + rect(0, yMin, B, yMax - yMin, 'fill="#fff"') + uit.join('') + '</svg>';
}
