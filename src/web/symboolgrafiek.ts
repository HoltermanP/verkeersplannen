import { BORDEN, type SymboolType } from '../core';

/** SVG-weergave van symbolen, gebruikt op de kaart en (als PNG) in de PDF. */
export interface BordInhoud { tekst?: string; nummer?: string; pijl?: 'rechtdoor' | 'links' | 'rechts' }

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const GEEL = '#ffd400';

/** Tekstbord: lange tekst op twee regels en het bord zo breed als de langste regel, zodat de tekst leesbaar blijft. */
function tekstbord(s: number, tekst: string, vulling: string, rand: string, inkt: string): { inner: string; w: number; h: number } {
  let regels = [tekst];
  if (tekst.length > 12 && tekst.includes(' ')) {
    const woorden = tekst.split(' ');
    let beste = 1;
    for (let i = 1; i < woorden.length; i++) {
      const langste = (n: number) => Math.max(woorden.slice(0, n).join(' ').length, woorden.slice(n).join(' ').length);
      if (langste(i) < langste(beste)) beste = i;
    }
    regels = [woorden.slice(0, beste).join(' '), woorden.slice(beste).join(' ')];
  }
  const fs = s * 0.2, lh = fs * 1.2;
  const w = Math.max(s * 1.6, Math.max(...regels.map((r) => r.length)) * fs * 0.72 + fs * 1.5);
  const hBord = regels.length * lh + fs * 0.9, y0 = (s - hBord) / 2;
  return {
    w, h: s,
    inner: `<rect x="1" y="${y0}" width="${w - 2}" height="${hBord}" rx="1.5" fill="${vulling}" stroke="${rand}" stroke-width="1"/>`
      + regels.map((r, i) => `<text x="${w / 2}" y="${y0 + fs * 0.45 + (i + 1) * lh - lh * 0.25}" font-size="${fs}" font-family="Arial" font-weight="bold" fill="${inkt}" text-anchor="middle">${esc(r)}</text>`).join(''),
  };
}

/** Bord zonder onderbord: inhoud en afmeting in SVG-eenheden. */
function bordBasis(s: number, code: string | undefined, label: string | undefined, inhoud: BordInhoud): { inner: string; w: number; h: number } {
  const b = code ? BORDEN[code] : undefined;
  let tekst = b?.tekst ?? code ?? '?';
  if ((code === 'A1' || code === 'A2') && label) tekst = label.match(/(\d+)\s*km/)?.[1] ?? tekst;
  if (code === 'A2') {
    // einde maximumsnelheid: wit bord, grijs getal, schuine strepen
    const c = s / 2, r = s / 2 - 2, k = r * 0.62;
    return { w: s, h: s, inner: `<circle cx="${c}" cy="${c}" r="${r}" fill="#fff" stroke="#111" stroke-width="1.2"/><text x="${c}" y="${c + s * 0.13}" font-size="${s * 0.36}" font-family="Arial" font-weight="bold" fill="#8a8a8a" text-anchor="middle">${esc(tekst)}</text>`
      + [-0.14, 0, 0.14].map((v) => `<line x1="${c - k + v * s}" y1="${c + k + v * s}" x2="${c + k + v * s}" y2="${c - k + v * s}" stroke="#111" stroke-width="${s * 0.035}"/>`).join('') };
  }
  const ft = tekst.length > 4 ? 5 : tekst.length > 2 ? 8 : 11;
  if (code === 'WIU-ROUTE') {
    const hoek = inhoud.pijl === 'links' ? -90 : inhoud.pijl === 'rechts' ? 90 : 0;
    return { w: s, h: s, inner: `<rect x="1" y="1" width="${s - 2}" height="${s - 2}" rx="2" fill="${GEEL}" stroke="#111" stroke-width="1.2"/>`
      + `<g transform="translate(${s / 2} ${s * 0.3}) rotate(${hoek})"><path d="M0 ${s * 0.2} V${-s * 0.16} M${-s * 0.14} ${-s * 0.03} L0 ${-s * 0.2} L${s * 0.14} ${-s * 0.03}" stroke="#111" stroke-width="${s * 0.09}" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`
      + `<rect x="${s * 0.25}" y="${s * 0.57}" width="${s * 0.5}" height="${s * 0.35}" fill="#fff" stroke="#111" stroke-width=".8"/><text x="${s / 2}" y="${s * 0.855}" font-size="${s * 0.3}" font-family="Arial" font-weight="bold" text-anchor="middle">${esc(inhoud.nummer ?? '?')}</text>` };
  }
  const geel = !b || b.vorm === 'rechthoek-geel';
  if (geel && (inhoud.tekst || inhoud.nummer)) {
    // geel tekstbord: regels, daaronder het routenummer in een kader en (bij een afsluiting) "omleiding"
    const fs = s * 0.2, lh = fs * 1.22, pad = fs * 0.7;
    const regels = inhoud.tekst ? inhoud.tekst.split('\n') : code === 'WIU-EINDE' ? ['einde', 'omleiding'] : [];
    const na = inhoud.nummer && code !== 'WIU-EINDE' ? ['omleiding'] : [];
    const nrH = inhoud.nummer ? fs * 2.1 : 0;
    const w = Math.max(s * 1.3, Math.max(...[...regels, ...na].map((r) => r.length)) * fs * 0.56 + pad * 2);
    const h = pad * 1.6 + (regels.length + na.length) * lh + nrH;
    let y = pad * 0.8, inner = `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="2" fill="${GEEL}" stroke="#111" stroke-width="1.2"/>`;
    const regel = (r: string) => { y += lh; inner += `<text x="${w / 2}" y="${y - lh * 0.22}" font-size="${fs}" font-family="Arial" font-weight="bold" text-anchor="middle">${esc(r)}</text>`; };
    regels.forEach(regel);
    if (inhoud.nummer) {
      const bw = Math.max(fs * 2, inhoud.nummer.length * fs * 1.0 + fs);
      inner += `<rect x="${w / 2 - bw / 2}" y="${y + fs * 0.15}" width="${bw}" height="${fs * 1.75}" fill="#fff" stroke="#111" stroke-width=".8"/><text x="${w / 2}" y="${y + fs * 1.52}" font-size="${fs * 1.5}" font-family="Arial" font-weight="bold" text-anchor="middle">${esc(inhoud.nummer)}</text>`;
      y += nrH;
    }
    na.forEach(regel);
    return { inner, w, h };
  }
  switch (b?.vorm) {
    case 'driehoek':
      return { w: s, h: s, inner: `<polygon points="${s / 2},2 ${s - 2},${s - 3} 2,${s - 3}" fill="#fff" stroke="#d0021b" stroke-width="3" stroke-linejoin="round"/><text x="${s / 2}" y="${s - 7}" font-size="${ft - 1}" font-family="Arial" font-weight="bold" text-anchor="middle">${esc(tekst)}</text>` };
    case 'rond':
      return { w: s, h: s, inner: `<circle cx="${s / 2}" cy="${s / 2}" r="${s / 2 - 2}" fill="#fff" stroke="#d0021b" stroke-width="3.5"/>${code === 'C2' ? `<circle cx="${s / 2}" cy="${s / 2}" r="${s / 2 - 4}" fill="#d0021b"/><rect x="${s * 0.22}" y="${s * 0.42}" width="${s * 0.56}" height="${s * 0.16}" fill="#fff"/>` : `<text x="${s / 2}" y="${s / 2 + ft / 3}" font-size="${ft}" font-family="Arial" font-weight="bold" text-anchor="middle">${esc(tekst)}</text>`}` };
    case 'rond-blauw':
      return { w: s, h: s, inner: `<circle cx="${s / 2}" cy="${s / 2}" r="${s / 2 - 2}" fill="#1a5fb4" stroke="#d0021b" stroke-width="3"/>${code === 'E1' ? `<line x1="${s * 0.25}" y1="${s * 0.25}" x2="${s * 0.75}" y2="${s * 0.75}" stroke="#d0021b" stroke-width="3"/>` : ''}<text x="${s / 2}" y="${s / 2 + ft / 3}" font-size="${ft}" font-family="Arial" font-weight="bold" fill="#fff" text-anchor="middle">${esc(code === 'E1' ? 'P' : tekst)}</text>` };
    case 'vierkant':
      return { w: s, h: s, inner: `<rect x="2" y="2" width="${s - 4}" height="${s - 4}" fill="#1a5fb4" stroke="#fff" stroke-width="1.5"/><text x="${s / 2}" y="${s / 2 + 4}" font-size="11" font-family="Arial" font-weight="bold" fill="#fff" text-anchor="middle">${esc(tekst)}</text>` };
    case 'rechthoek-blauw':
      return tekstbord(s, tekst, '#1a5fb4', '#fff', '#fff');
    default:
      return tekstbord(s, tekst, GEEL, '#111', '#111');
  }
}

/** SVG-weergave van symbolen, gebruikt op de kaart en (als PNG) in de PDF. */
export function symboolSvg(type: SymboolType, code?: string, label?: string, grootte = 28, inhoud: BordInhoud = {}): string {
  const s = grootte;
  const wrap = (inner: string, w = s, h = s) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`;
  switch (type) {
    case 'bord': {
      const basis = bordBasis(s, code, label, inhoud);
      const b = code ? BORDEN[code] : undefined;
      if (!inhoud.tekst || !b || b.vorm === 'rechthoek-geel') return wrap(basis.inner, basis.w, basis.h);
      // RVV-bord met onderbord (afstand, periode, uitzondering)
      const regels = inhoud.tekst.split('\n');
      const fs = s * 0.19, lh = fs * 1.2;
      const w = Math.max(basis.w, Math.max(...regels.map((r) => r.length)) * fs * 0.56 + fs * 1.2);
      const oh = regels.length * lh + fs * 0.7;
      return wrap(`<g transform="translate(${(w - basis.w) / 2} 0)">${basis.inner}</g><rect x=".6" y="${basis.h + 0.5}" width="${w - 1.2}" height="${oh}" fill="#fff" stroke="#111" stroke-width=".8"/>`
        + regels.map((r, i) => `<text x="${w / 2}" y="${basis.h + 0.5 + fs * 0.3 + (i + 1) * lh - lh * 0.2}" font-size="${fs}" font-family="Arial" font-weight="bold" text-anchor="middle">${esc(r)}</text>`).join(''), w, basis.h + oh + 1.5);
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
    case 'tekst': {
      const t = label ?? 'tekst', w = Math.max(30, t.length * 5.6 + 8);
      return wrap(`<rect x=".5" y=".5" width="${w - 1}" height="15" fill="#fff" fill-opacity=".85" stroke="#555" stroke-width=".6"/><text x="4" y="11.5" font-size="10" font-family="Arial">${esc(t)}</text>`, w, 16);
    }
  }
}

const cache = new Map<string, Promise<{ data: string; w: number; h: number }>>();

/** SVG naar PNG (data-URL) voor de PDF. */
export function symboolPng(type: SymboolType, code?: string, label?: string, inhoud: BordInhoud = {}): Promise<{ data: string; w: number; h: number }> {
  const key = `${type}|${code ?? ''}|${type === 'bord' && (code === 'A1' || code === 'A2') ? label : ''}|${type === 'tekst' ? label : ''}|${inhoud.tekst ?? ''}|${inhoud.nummer ?? ''}|${inhoud.pijl ?? ''}`;
  if (!cache.has(key)) {
    cache.set(key, new Promise((resolve, reject) => {
      const svg = symboolSvg(type, code, label, 28, inhoud);
      const w = Number(svg.match(/width="([\d.]+)"/)?.[1] ?? 28), h = Number(svg.match(/height="([\d.]+)"/)?.[1] ?? 28);
      const img = new Image();
      img.onload = () => {
        const schaal = 8;
        const c = document.createElement('canvas');
        c.width = Math.ceil(w * schaal); c.height = Math.ceil(h * schaal);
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
