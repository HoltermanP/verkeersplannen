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
