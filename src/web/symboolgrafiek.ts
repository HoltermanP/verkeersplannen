import { BORDEN, type SymboolType } from '../core';

/** SVG-weergave van symbolen, gebruikt op de kaart en (als PNG) in de PDF. */
export function symboolSvg(type: SymboolType, code?: string, label?: string, grootte = 28): string {
  const s = grootte;
  const wrap = (inner: string, w = s, h = s) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`;
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  switch (type) {
    case 'bord': {
      const b = code ? BORDEN[code] : undefined;
      let tekst = b?.tekst ?? code ?? '?';
      if (code === 'A1' && label) tekst = label.match(/(\d+)\s*km/)?.[1] ?? tekst;
      const ft = tekst.length > 4 ? 5 : tekst.length > 2 ? 8 : 11;
      switch (b?.vorm) {
        case 'driehoek':
          return wrap(`<polygon points="${s / 2},2 ${s - 2},${s - 3} 2,${s - 3}" fill="#fff" stroke="#d0021b" stroke-width="3" stroke-linejoin="round"/><text x="${s / 2}" y="${s - 7}" font-size="${ft - 1}" font-family="Arial" font-weight="bold" text-anchor="middle">${esc(tekst)}</text>`);
        case 'rond':
          return wrap(`<circle cx="${s / 2}" cy="${s / 2}" r="${s / 2 - 2}" fill="#fff" stroke="#d0021b" stroke-width="3.5"/>${code === 'C2' ? `<rect x="${s * 0.22}" y="${s * 0.42}" width="${s * 0.56}" height="${s * 0.16}" fill="#fff"/><circle cx="${s / 2}" cy="${s / 2}" r="${s / 2 - 4}" fill="#d0021b"/><rect x="${s * 0.22}" y="${s * 0.42}" width="${s * 0.56}" height="${s * 0.16}" fill="#fff"/>` : `<text x="${s / 2}" y="${s / 2 + ft / 3}" font-size="${ft}" font-family="Arial" font-weight="bold" text-anchor="middle">${esc(tekst)}</text>`}`);
        case 'rond-blauw':
          return wrap(`<circle cx="${s / 2}" cy="${s / 2}" r="${s / 2 - 2}" fill="#1a5fb4" stroke="#d0021b" stroke-width="3"/>${code === 'E1' ? `<line x1="${s * 0.25}" y1="${s * 0.25}" x2="${s * 0.75}" y2="${s * 0.75}" stroke="#d0021b" stroke-width="3"/>` : ''}<text x="${s / 2}" y="${s / 2 + ft / 3}" font-size="${ft}" font-family="Arial" font-weight="bold" fill="#fff" text-anchor="middle">${esc(code === 'E1' ? 'P' : tekst)}</text>`);
        case 'vierkant':
          return wrap(`<rect x="2" y="2" width="${s - 4}" height="${s - 4}" fill="#1a5fb4" stroke="#fff" stroke-width="1.5"/><text x="${s / 2}" y="${s / 2 + 4}" font-size="11" font-family="Arial" font-weight="bold" fill="#fff" text-anchor="middle">${esc(tekst)}</text>`);
        case 'rechthoek-blauw':
          return wrap(`<rect x="1" y="${s * 0.3}" width="${s * 1.6 - 2}" height="${s * 0.4}" fill="#1a5fb4" stroke="#fff"/><text x="${s * 0.8}" y="${s * 0.56}" font-size="5" font-family="Arial" font-weight="bold" fill="#fff" text-anchor="middle">${esc(tekst)}</text>`, s * 1.6, s);
        default:
          return wrap(`<rect x="1" y="${s * 0.2}" width="${s * 1.8 - 2}" height="${s * 0.6}" fill="#ffd400" stroke="#111" stroke-width="1"/><text x="${s * 0.9}" y="${s * 0.56}" font-size="${tekst.length > 12 ? 4.2 : 5.5}" font-family="Arial" font-weight="bold" text-anchor="middle">${esc(tekst)}</text>`, s * 1.8, s);
      }
    }
    case 'baken':
      return wrap(`<rect x="4" y="2" width="6" height="12" fill="#d0021b" stroke="#111" stroke-width=".6"/><rect x="4" y="5" width="6" height="2.5" fill="#fff"/><rect x="4" y="9.5" width="6" height="2.5" fill="#fff"/>`, 14, 16);
    case 'schrikhek':
      return wrap(`<rect x="1" y="5" width="22" height="6" fill="#fff" stroke="#d0021b" stroke-width="1"/><path d="M3 5 l4 6 M9 5 l4 6 M15 5 l4 6" stroke="#d0021b" stroke-width="2"/>`, 24, 16);
    case 'afzethek':
      return wrap(`<rect x="1" y="6" width="18" height="4" fill="#ff7a00" stroke="#111" stroke-width=".6"/>`, 20, 16);
    case 'barrier':
      return wrap(`<rect x="1" y="5" width="18" height="6" fill="#d0021b" stroke="#111" stroke-width=".6"/><rect x="7" y="5" width="6" height="6" fill="#fff"/>`, 20, 16);
    case 'verkeerslicht':
      return wrap(`<rect x="6" y="1" width="10" height="24" rx="2" fill="#222"/><circle cx="11" cy="6" r="3" fill="#e01b24"/><circle cx="11" cy="13" r="3" fill="#f6d32d"/><circle cx="11" cy="20" r="3" fill="#2ec27e"/>`, 22, 26);
    case 'verkeersregelaar':
      return wrap(`<circle cx="12" cy="12" r="10" fill="#ff7a00" stroke="#111"/><text x="12" y="16" font-size="9" font-family="Arial" font-weight="bold" text-anchor="middle">VR</text>`, 24, 24);
    case 'pijlwagen':
      return wrap(`<rect x="1" y="1" width="26" height="18" fill="#111"/><path d="M5 10 h14 m-5 -5 l6 5 l-6 5" stroke="#f6d32d" stroke-width="2.5" fill="none"/>`, 28, 20);
    case 'flitslicht':
      return wrap(`<circle cx="8" cy="8" r="6" fill="#f6d32d" stroke="#111"/><circle cx="8" cy="8" r="2" fill="#fff"/>`, 16, 16);
    case 'rijplaat':
      return wrap(`<rect x="1" y="1" width="22" height="14" fill="#9a9996" stroke="#111"/><path d="M3 4 h18 M3 8 h18 M3 12 h18" stroke="#5e5c64"/>`, 24, 16);
    case 'loopplank':
      return wrap(`<rect x="1" y="5" width="22" height="6" fill="#c69c6d" stroke="#111"/><path d="M1 4 h22 M1 12 h22" stroke="#d0021b" stroke-width="1.5"/>`, 24, 16);
    case 'keet':
      return wrap(`<rect x="1" y="3" width="26" height="14" fill="#fff" stroke="#111"/><text x="14" y="13" font-size="7" font-family="Arial" text-anchor="middle">KEET</text>`, 28, 20);
    case 'tekst':
      return wrap(`<text x="2" y="12" font-size="10" font-family="Arial">${esc(label ?? 'tekst')}</text>`, Math.max(30, (label ?? 'tekst').length * 6), 16);
  }
}

const cache = new Map<string, Promise<{ data: string; w: number; h: number }>>();

/** SVG naar PNG (data-URL) voor de PDF. */
export function symboolPng(type: SymboolType, code?: string, label?: string): Promise<{ data: string; w: number; h: number }> {
  const key = `${type}|${code ?? ''}|${type === 'bord' && code === 'A1' ? label : ''}|${type === 'tekst' ? label : ''}`;
  if (!cache.has(key)) {
    cache.set(key, new Promise((resolve, reject) => {
      const svg = symboolSvg(type, code, label);
      const w = Number(svg.match(/width="([\d.]+)"/)?.[1] ?? 28), h = Number(svg.match(/height="([\d.]+)"/)?.[1] ?? 28);
      const img = new Image();
      img.onload = () => {
        const schaal = 4;
        const c = document.createElement('canvas');
        c.width = w * schaal; c.height = h * schaal;
        const ctx = c.getContext('2d')!;
        ctx.scale(schaal, schaal);
        ctx.drawImage(img, 0, 0, w, h);
        resolve({ data: c.toDataURL('image/png'), w, h });
      };
      img.onerror = reject;
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }));
  }
  return cache.get(key)!;
}
