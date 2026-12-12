// Procedurele materiaaltexturen (op ware schaal) en bordafbeeldingen voor de 3D-weergave.
import * as THREE from 'three';
import { BORDEN } from '../../core';

function willekeur(zaad: number) {
  let s = zaad >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function doek(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

function ruis(ctx: CanvasRenderingContext2D, w: number, h: number, sterkte: number, r: () => number, korrel = 1) {
  const d = ctx.getImageData(0, 0, w, h);
  for (let y = 0; y < h; y += korrel) for (let x = 0; x < w; x += korrel) {
    const n = (r() - 0.5) * 2 * sterkte;
    for (let dy = 0; dy < korrel; dy++) for (let dx = 0; dx < korrel; dx++) {
      const i = ((y + dy) * w + x + dx) * 4;
      d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n;
    }
  }
  ctx.putImageData(d, 0, 0);
}

/** meters: afmeting van één tegel van de textuur in de werkelijkheid. */
function alsTextuur(c: HTMLCanvasElement, meters: [number, number] | null, kleur = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (kleur) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (meters) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / meters[0], 1 / meters[1]);
  }
  return t;
}

const rgb = (k: [number, number, number], f = 1) => `rgb(${k.map((v) => Math.max(0, Math.min(255, Math.round(v * f)))).join(',')})`;

function vlek(basis: [number, number, number], sterkte: number, meters: number, zaad: number, vlekken = 0): THREE.CanvasTexture {
  const [c, ctx] = doek(512, 512);
  const r = willekeur(zaad);
  ctx.fillStyle = rgb(basis);
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < vlekken; i++) {
    const x = r() * 512, y = r() * 512, s = 20 + r() * 70;
    const g = ctx.createRadialGradient(x, y, 0, x, y, s);
    const f = 0.93 + r() * 0.14;
    g.addColorStop(0, rgb(basis, f)); g.addColorStop(1, rgb(basis, f).replace('rgb(', 'rgba(').replace(')', ',0)'));
    ctx.fillStyle = g;
    for (const [ox, oy] of [[0, 0], [512, 0], [-512, 0], [0, 512], [0, -512]]) { ctx.setTransform(1, 0, 0, 1, ox, oy); ctx.fillRect(x - s, y - s, 2 * s, 2 * s); }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  ruis(ctx, 512, 512, sterkte, r);
  ruis(ctx, 512, 512, sterkte * 0.6, r, 4);
  return alsTextuur(c, [meters, meters]);
}

/** Stenen in halfsteensverband. Geeft kleur- en reliëftextuur. */
function stenen(opt: { lengte: number; hoogte: number; voeg: number; kol: number; rij: number; basis: [number, number, number]; variatie: number; voegKleur: string; zaad: number }): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const W = 512, H = 512;
  const [c, ctx] = doek(W, H);
  const [b, bctx] = doek(W, H);
  const r = willekeur(opt.zaad);
  const bw = W / opt.kol, bh = H / opt.rij;
  const vx = Math.max(1, (opt.voeg / opt.lengte) * bw), vy = Math.max(1, (opt.voeg / opt.hoogte) * bh);
  ctx.fillStyle = opt.voegKleur; ctx.fillRect(0, 0, W, H);
  bctx.fillStyle = '#404040'; bctx.fillRect(0, 0, W, H);
  for (let j = 0; j < opt.rij; j++) for (let i = -1; i < opt.kol; i++) {
    const x = (i + (j % 2 ? 0.5 : 0)) * bw, y = j * bh;
    const f = 1 - opt.variatie / 2 + r() * opt.variatie;
    const tint = (r() - 0.5) * opt.variatie * 40;
    ctx.fillStyle = rgb([opt.basis[0] * f + tint, opt.basis[1] * f, opt.basis[2] * f - tint]);
    ctx.fillRect(x + vx / 2, y + vy / 2, bw - vx, bh - vy);
    bctx.fillStyle = rgb([200, 200, 200], 0.9 + r() * 0.2);
    bctx.fillRect(x + vx / 2, y + vy / 2, bw - vx, bh - vy);
  }
  ruis(ctx, W, H, 9, r);
  const m: [number, number] = [opt.kol * opt.lengte, opt.rij * opt.hoogte];
  return { map: alsTextuur(c, m), bump: alsTextuur(b, m, false) };
}

function dakpannen(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const W = 256, H = 256, kol = 4, rij = 4;
  const [c, ctx] = doek(W, H);
  const [b, bctx] = doek(W, H);
  const r = willekeur(7);
  const pw = W / kol, ph = H / rij;
  for (let j = 0; j < rij; j++) for (let i = 0; i < kol; i++) {
    const x = i * pw, y = j * ph, f = 0.86 + r() * 0.2;
    const g = ctx.createLinearGradient(x, y, x + pw, y);
    g.addColorStop(0, rgb([150, 150, 150], f)); g.addColorStop(0.45, rgb([235, 235, 235], f)); g.addColorStop(0.85, rgb([200, 200, 200], f)); g.addColorStop(1, rgb([120, 120, 120], f));
    ctx.fillStyle = g; ctx.fillRect(x, y, pw, ph);
    const s = ctx.createLinearGradient(0, y, 0, y + ph);
    s.addColorStop(0, 'rgba(0,0,0,0.45)'); s.addColorStop(0.18, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,0.05)');
    ctx.fillStyle = s; ctx.fillRect(x, y, pw, ph);
    const bg = bctx.createLinearGradient(x, y, x + pw, y);
    bg.addColorStop(0, '#444'); bg.addColorStop(0.45, '#eee'); bg.addColorStop(1, '#333');
    bctx.fillStyle = bg; bctx.fillRect(x, y, pw, ph);
    bctx.fillStyle = 'rgba(0,0,0,0.5)'; bctx.fillRect(x, y, pw, ph * 0.12);
  }
  ruis(ctx, W, H, 8, r);
  const m: [number, number] = [kol * 0.26, rij * 0.34];
  return { map: alsTextuur(c, m), bump: alsTextuur(b, m, false) };
}

export interface Texturen {
  asfalt: THREE.CanvasTexture;
  beton: ReturnType<typeof stenen>;
  klinkers: ReturnType<typeof stenen>;
  tegels: ReturnType<typeof stenen>;
  gras: THREE.CanvasTexture;
  beplanting: THREE.CanvasTexture;
  zand: THREE.CanvasTexture;
  grond: THREE.CanvasTexture;
  halfverhard: THREE.CanvasTexture;
  metselwerk: ReturnType<typeof stenen>;
  dakpannen: ReturnType<typeof dakpannen>;
  bitumen: THREE.CanvasTexture;
}

export function maakTexturen(): Texturen {
  return {
    asfalt: vlek([70, 71, 74], 9, 6, 1, 40),
    beton: stenen({ lengte: 0.21, hoogte: 0.105, voeg: 0.004, kol: 8, rij: 16, basis: [142, 141, 136], variatie: 0.16, voegKleur: '#5b5a55', zaad: 2 }),
    klinkers: stenen({ lengte: 0.2, hoogte: 0.1, voeg: 0.004, kol: 8, rij: 16, basis: [140, 78, 58], variatie: 0.3, voegKleur: '#4c3a33', zaad: 3 }),
    tegels: stenen({ lengte: 0.3, hoogte: 0.3, voeg: 0.004, kol: 4, rij: 4, basis: [165, 164, 158], variatie: 0.1, voegKleur: '#6a6964', zaad: 4 }),
    gras: vlek([84, 116, 52], 16, 4, 5, 60),
    beplanting: vlek([52, 84, 44], 22, 3, 6, 80),
    zand: vlek([196, 172, 122], 12, 3, 8, 40),
    grond: vlek([92, 70, 50], 16, 2, 9, 40),
    halfverhard: vlek([170, 158, 132], 16, 2, 10, 30),
    metselwerk: stenen({ lengte: 0.22, hoogte: 0.0625, voeg: 0.012, kol: 8, rij: 16, basis: [228, 228, 228], variatie: 0.11, voegKleur: '#c9c5bc', zaad: 11 }),
    dakpannen: dakpannen(),
    bitumen: vlek([210, 210, 210], 18, 2, 12, 40),
  };
}

// ---------- Borden ----------

const ROOD = '#c8102e', BLAUW = '#0b4ea2', GEEL = '#ffd400', ZWART = '#111';

function pijl(ctx: CanvasRenderingContext2D, x: number, y1: number, y2: number, breedte: number, kleur: string) {
  const omhoog = y2 < y1, kop = breedte * 1.6, r = omhoog ? 1 : -1;
  ctx.fillStyle = kleur;
  ctx.beginPath();
  ctx.moveTo(x - breedte / 2, y1); ctx.lineTo(x - breedte / 2, y2 + r * kop); ctx.lineTo(x - kop, y2 + r * kop);
  ctx.lineTo(x, y2); ctx.lineTo(x + kop, y2 + r * kop); ctx.lineTo(x + breedte / 2, y2 + r * kop); ctx.lineTo(x + breedte / 2, y1);
  ctx.closePath(); ctx.fill();
}

function lijn(ctx: CanvasRenderingContext2D, pts: number[][], dikte: number, kleur: string) {
  ctx.strokeStyle = kleur; ctx.lineWidth = dikte; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
}

function tekstPassend(ctx: CanvasRenderingContext2D, t: string, w: number, h: number, kleur: string) {
  const woorden = t.split(' ');
  let regels = [t];
  if (woorden.length > 1 && t.length > 10) {
    let best = Infinity;
    for (let i = 1; i < woorden.length; i++) {
      const a = woorden.slice(0, i).join(' '), b = woorden.slice(i).join(' ');
      if (Math.max(a.length, b.length) < best) { best = Math.max(a.length, b.length); regels = [a, b]; }
    }
  }
  let px = Math.floor((h * 0.8) / regels.length);
  ctx.font = `bold ${px}px Arial, Helvetica, sans-serif`;
  const breedst = Math.max(...regels.map((x) => ctx.measureText(x).width));
  if (breedst > w * 0.88) px = Math.floor((px * w * 0.88) / breedst);
  ctx.font = `bold ${px}px Arial, Helvetica, sans-serif`;
  ctx.fillStyle = kleur; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  regels.forEach((x, i) => ctx.fillText(x, w / 2, h / 2 + (i - (regels.length - 1) / 2) * px * 1.08));
}

export interface Bordbeeld { textuur: THREE.CanvasTexture; vorm: 'driehoek' | 'rond' | 'vierkant' | 'rechthoek'; breedte: number; hoogte: number }

const bordCache = new Map<string, Bordbeeld>();

/** Bordafbeelding volgens RVV-bijlage 1 (vereenvoudigde pictogrammen) op de gangbare maat voor tijdelijke maatregelen. */
export function bordbeeld(code: string | undefined, label: string | undefined): Bordbeeld {
  const def = code ? BORDEN[code] : undefined;
  const snelheid = code === 'A1' ? label?.match(/(\d+)\s*km/)?.[1] ?? '30' : '';
  const sleutel = `${code}|${snelheid}|${def ? '' : label}`;
  const bestaand = bordCache.get(sleutel);
  if (bestaand) return bestaand;
  let uit: Bordbeeld;
  const vorm = def?.vorm ?? 'rechthoek-geel';
  if (vorm === 'rechthoek-geel' || vorm === 'rechthoek-blauw') {
    const onderbord = vorm === 'rechthoek-blauw';
    const [c, ctx] = doek(512, onderbord ? 160 : 208);
    ctx.fillStyle = onderbord ? '#fff' : GEEL; ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = ZWART; ctx.lineWidth = 8; ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
    tekstPassend(ctx, (def?.tekst ?? code ?? label ?? '').toUpperCase().replace('OML.', 'OMLEIDING').replace('UITGEZ.', 'UITGEZONDERD'), c.width, c.height, ZWART);
    uit = { textuur: alsTextuur(c, null), vorm: 'rechthoek', breedte: onderbord ? 0.6 : 1.0, hoogte: onderbord ? 0.19 : 0.4 };
  } else {
    const [c, ctx] = doek(256, 256);
    if (vorm === 'driehoek') {
      ctx.lineJoin = 'round';
      ctx.fillStyle = ROOD; ctx.strokeStyle = ROOD; ctx.lineWidth = 14;
      ctx.beginPath(); ctx.moveTo(128, 17); ctx.lineTo(239, 231); ctx.lineTo(17, 231); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(128, 62); ctx.lineTo(202, 209); ctx.lineTo(54, 209); ctx.closePath(); ctx.fill(); ctx.stroke();
      if (code === 'J17') {
        lijn(ctx, [[104, 205], [104, 170], [116, 140], [116, 100]], 9, ZWART);
        lijn(ctx, [[152, 205], [152, 170], [140, 140], [140, 100]], 9, ZWART);
      } else {
        // J16: werker met schop en zandhoop
        ctx.fillStyle = ZWART;
        ctx.beginPath(); ctx.moveTo(136, 207); ctx.quadraticCurveTo(162, 150, 192, 207); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.arc(112, 112, 10, 0, 7); ctx.fill();
        lijn(ctx, [[108, 128], [96, 164]], 13, ZWART);
        lijn(ctx, [[96, 164], [82, 204]], 10, ZWART);
        lijn(ctx, [[96, 164], [112, 204]], 10, ZWART);
        lijn(ctx, [[108, 132], [128, 152]], 8, ZWART);
        lijn(ctx, [[120, 130], [146, 186]], 5, ZWART);
      }
      uit = { textuur: alsTextuur(c, null), vorm: 'driehoek', breedte: 0.9, hoogte: 0.9 };
    } else if (vorm === 'vierkant') {
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = BLAUW; ctx.fillRect(8, 8, 240, 240);
      pijl(ctx, 96, 70, 190, 18, ROOD);
      pijl(ctx, 160, 200, 50, 28, '#fff');
      uit = { textuur: alsTextuur(c, null), vorm: 'vierkant', breedte: 0.6, hoogte: 0.6 };
    } else {
      const blauw = vorm === 'rond-blauw';
      ctx.fillStyle = code === 'E1' || !blauw ? ROOD : '#fff';
      ctx.beginPath(); ctx.arc(128, 128, 126, 0, 7); ctx.fill();
      ctx.fillStyle = code === 'C2' ? ROOD : blauw ? BLAUW : '#fff';
      ctx.beginPath(); ctx.arc(128, 128, code === 'E1' ? 100 : blauw ? 120 : 96, 0, 7); ctx.fill();
      if (code === 'A1') {
        ctx.font = `bold ${snelheid.length > 2 ? 84 : 112}px Arial, Helvetica, sans-serif`;
        ctx.fillStyle = ZWART; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(snelheid, 128, 136);
      } else if (code === 'C2') {
        ctx.fillStyle = '#fff'; ctx.fillRect(44, 106, 168, 44);
      } else if (code === 'F5') {
        pijl(ctx, 100, 62, 196, 26, ZWART);
        pijl(ctx, 160, 190, 72, 16, ROOD);
      } else if (code === 'E1') {
        lijn(ctx, [[57, 57], [199, 199]], 24, ROOD);
      } else if (code === 'G11') {
        const w = '#fff';
        ctx.strokeStyle = w; ctx.lineWidth = 8;
        for (const x of [76, 180]) { ctx.beginPath(); ctx.arc(x, 156, 30, 0, 7); ctx.stroke(); }
        lijn(ctx, [[76, 156], [124, 156], [108, 106], [76, 156]], 8, w);
        lijn(ctx, [[108, 112], [162, 112], [124, 156]], 8, w);
        lijn(ctx, [[180, 156], [160, 100], [144, 96]], 8, w);
        lijn(ctx, [[96, 102], [118, 102]], 9, w);
      } else if (code !== 'C1') {
        tekstPassend(ctx, def?.tekst ?? code ?? '', 180, 110, blauw ? '#fff' : ZWART);
      }
      uit = { textuur: alsTextuur(c, null), vorm: 'rond', breedte: 0.6, hoogte: 0.6 };
    }
  }
  bordCache.set(sleutel, uit);
  return uit;
}

export function strepen(soort: 'baken' | 'schrikhek' | 'pijl' | 'gaas' | 'hesje'): THREE.CanvasTexture {
  if (soort === 'baken') {
    const [c, ctx] = doek(64, 256);
    ctx.fillStyle = ROOD; ctx.fillRect(0, 0, 64, 256);
    ctx.fillStyle = '#fff';
    for (let y = -64; y < 256; y += 85) { ctx.beginPath(); ctx.moveTo(0, y + 64); ctx.lineTo(64, y); ctx.lineTo(64, y + 42); ctx.lineTo(0, y + 106); ctx.closePath(); ctx.fill(); }
    return alsTextuur(c, null);
  }
  if (soort === 'schrikhek') {
    const [c, ctx] = doek(256, 32);
    for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? '#fff' : ROOD; ctx.fillRect((i * 256) / 6, 0, 256 / 6 + 1, 32); }
    return alsTextuur(c, null);
  }
  if (soort === 'pijl') {
    const [c, ctx] = doek(256, 256);
    ctx.fillStyle = '#0c0c0c'; ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#ffc61a';
    const stip = (x: number, y: number) => { ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.fill(); };
    // pijl schuin naar links-beneden: verkeer naar de vrije strook
    for (let i = 0; i < 5; i++) stip(200 - i * 36, 56 + i * 36);
    for (let i = 1; i < 4; i++) { stip(56 + i * 36, 200); stip(56, 200 - i * 36); }
    return alsTextuur(c, null);
  }
  if (soort === 'hesje') {
    const [c, ctx] = doek(64, 64);
    ctx.fillStyle = '#e6f000'; ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#d9d9d9'; ctx.fillRect(0, 18, 64, 8); ctx.fillRect(0, 36, 64, 8);
    return alsTextuur(c, null);
  }
  const [c, ctx] = doek(128, 128);
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = '#b9bdc1'; ctx.lineWidth = 3;
  for (let i = 0; i <= 128; i += 32) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 128); ctx.stroke(); }
  for (let i = 0; i <= 128; i += 64) { ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(128, i); ctx.stroke(); }
  const t = alsTextuur(c, [0.2, 0.4]);
  return t;
}
