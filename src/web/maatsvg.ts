// Maatketting als SVG over de kaart in de app.
import type { MaatOpmaak, P2 } from '../core';

const KLEUR = '#0b2e59';
const pad = (pts: P2[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');

export function maatSvg({ tekeningen }: MaatOpmaak): string {
  // eerst alle lijnen, dan de labels: zo loopt er nooit een lijn door een getal
  const lijnen = tekeningen.map((t) => {
    const d = [...t.hulplijnen.map(pad), pad(t.lijn), ...(t.verwijzing ? [pad(t.verwijzing)] : [])].join(' ');
    return `<path d="${d}" fill="none" stroke="#fff" stroke-width="3.5" stroke-opacity=".8"/><path d="${d}" fill="none" stroke="${KLEUR}" stroke-width="1.2"/>`
      + t.pijlen.map((p) => `<path d="${pad(p)}Z" fill="${KLEUR}"/>`).join('');
  });
  const labels = tekeningen.map(({ label: l, soort }) =>
    `<g transform="translate(${l.x.toFixed(1)} ${l.y.toFixed(1)}) rotate(${((l.hoek * 180) / Math.PI).toFixed(1)})">`
    + `<rect x="${-l.w / 2}" y="${-l.h / 2}" width="${l.w}" height="${l.h}" rx="3" fill="#fff" stroke="${soort === 'werkvak' ? KLEUR : '#c3ccd8'}"/>`
    + `<text text-anchor="middle" dominant-baseline="central" font-size="11" font-weight="${soort === 'afstand' ? 500 : 700}" fill="${KLEUR}">${l.tekst}</text></g>`);
  return lijnen.join('') + labels.join('');
}

/** Dwarsmaat die te kort is voor pijlen: streepje over de gemeten breedte met een label ernaast, van het werkvak af. */
export function dwarsmaatSvg(a: P2, b: P2, tekst: string): string {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, r: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  const w = tekst.length * 6.2 + 10, h = 16, uit = 26 + Math.abs(r[0]) * w / 2 + Math.abs(r[1]) * h / 2;
  const p: P2 = [b[0] + r[0] * uit, b[1] + r[1] * uit];
  const d = `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
  return `<path d="${d}" fill="none" stroke="#fff" stroke-width="3.5" stroke-opacity=".8"/><path d="${d}" fill="none" stroke="${KLEUR}" stroke-width="1.2"/>`
    + [a, b].map((q) => `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="2.2" fill="${KLEUR}"/>`).join('')
    + `<g transform="translate(${p[0].toFixed(1)} ${p[1].toFixed(1)})"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="3" fill="#fff" stroke="${KLEUR}"/>`
    + `<text text-anchor="middle" dominant-baseline="central" font-size="11" font-weight="700" fill="${KLEUR}">${tekst}</text></g>`;
}
