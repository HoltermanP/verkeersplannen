// Opbouw van de 3D-scène uit echte data (zie data.ts) plus het verkeersplan (werkvak en materieel).
// Scène-assen: X = oost, Y = omhoog (NAP minus mediaan maaiveld), Z = zuid. 1 eenheid = 1 meter.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Lijn, naarRD, naarWGS, type Symbool } from '../../core';
import type { BgtVlak, Pand, Situatie, XY } from './data';
import { DWARS, LANGS, maakMaterieel } from './materieel';
import { maakTexturen, type Texturen } from './texturen';
import { zonnestand } from './zon';

export interface PlanInvoer {
  werkvak: XY[]; // RD
  breedte: number;
  zijde: 'links' | 'rechts' | 'midden';
  symbolen: Symbool[];
}

function willekeur(zaad: number) {
  let s = zaad >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
function hash(t: string): number {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  return h >>> 0;
}

type P2 = [number, number];
/** Knip een convex vlak langs alle lijnen f(p) = geheel getal. */
function knip(poly: P2[], f: (p: P2) => number): P2[][] {
  let rv = poly.map(f);
  const k0 = Math.floor(Math.min(...rv) + 1e-7) + 1, k1 = Math.ceil(Math.max(...rv) - 1e-7) - 1;
  if (k1 < k0) return [poly];
  const uit: P2[][] = [];
  let rest = poly;
  for (let k = k0; k <= k1 && rest.length >= 3; k++) {
    const onder: P2[] = [], boven: P2[] = [], bv: number[] = [];
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i], b = rest[(i + 1) % rest.length], fa = rv[i] - k, fb = rv[(i + 1) % rest.length] - k;
      if (fa <= 0) onder.push(a);
      if (fa >= 0) { boven.push(a); bv.push(rv[i]); }
      if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) {
        const t = fa / (fa - fb), q: P2 = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
        onder.push(q); boven.push(q); bv.push(k);
      }
    }
    if (onder.length >= 3) uit.push(onder);
    rest = boven; rv = bv;
  }
  if (rest.length >= 3) uit.push(rest);
  return uit;
}
const FAMILIES: ((p: P2) => number)[] = [(p) => p[0], (p) => p[1], (p) => p[0] + p[1]];

class Bak {
  pos: number[] = []; uv: number[] = []; kleur: number[] = []; norm: number[] = [];
  geometrie(): THREE.BufferGeometry | null {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    if (this.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.kleur.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.kleur, 3));
    if (this.norm.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3));
    else g.computeVertexNormals();
    return g;
  }
}

interface Vlaksoort { mat: string; op: number; rand?: number; struiken?: boolean }

/** Materiaal en hoogteverschil (trottoirband) per BGT-vlak. null = niet tekenen (luchtfoto blijft zichtbaar). */
function vlaksoort(v: BgtVlak): Vlaksoort | null {
  const vk = v.voorkomen.toLowerCase(), plus = v.plus.toLowerCase(), f = v.functie.toLowerCase();
  if (v.laag === 'waterdeel') return { mat: 'water', op: -0.3 };
  if (v.laag === 'ondersteunendwaterdeel') return { mat: 'gras', op: 0 };
  if (v.laag === 'scheiding_vlak') return f === 'muur' ? { mat: 'tuinmuur', op: 1.8, rand: 1.9 } : null;
  const verharding = (): string =>
    plus.includes('asfalt') || vk === 'gesloten verharding' ? 'asfalt'
    : plus.includes('tegels') ? 'tegels'
    : plus.includes('klinkers') || plus.includes('sier') ? 'klinkers'
    : vk === 'half verhard' ? 'halfverhard'
    : vk === 'onverhard' ? 'zand'
    : 'beton';
  if (v.laag === 'wegdeel') {
    const op = /voetpad|voetgangers/.test(f) ? 0.1 : f.includes('fietspad') ? 0.08 : f === 'inrit' ? 0.05 : 0;
    return { mat: verharding(), op, rand: op ? op + 0.08 : undefined };
  }
  if (vk === 'groenvoorziening' || v.laag === 'begroeidterreindeel') {
    const laag = !plus || plus.includes('gras') || vk.includes('gras');
    return { mat: laag && !/heesters|planten|struiken|bos/.test(plus + vk) ? 'gras' : 'beplanting', op: 0.08, rand: 0.16, struiken: /heesters|struiken|bos/.test(plus + vk) };
  }
  if (v.laag === 'ondersteunendwegdeel') return { mat: verharding(), op: 0.1, rand: 0.18 };
  if (vk === 'erf') return null;
  if (vk === 'zand' || vk === 'onverhard') return { mat: 'zand', op: 0.04, rand: 0.12 };
  return { mat: verharding(), op: 0.1, rand: 0.18 };
}

const GEVELS: [number, number[]][] = [
  [1930, [0x96503c, 0xa35e42, 0x84483a, 0x8f5440]],
  [1960, [0xab6648, 0xb88a60, 0x9c5a44, 0xa87552]],
  [1985, [0xbfa074, 0x9e664e, 0x8a6955, 0xc4a981]],
  [2005, [0xb5735a, 0xc4a988, 0x8f5d49, 0xa98567]],
  [9999, [0x74665f, 0xcdb99f, 0xa8644c, 0xdedad0, 0x8a7d74]],
];
const PANNEN = [0xb05a3e, 0x96503c, 0x4a4b50, 0x5c514a, 0xa3563c];
const PLAT = [0x5a5b5d, 0x6a6966, 0x7d7a74];
const DEUREN = [0x1f3a2c, 0x23344d, 0x4a2f20, 0x2b2b2d, 0xe8e6df];

export class Scene3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(48, 1, 0.3, 9000);
  readonly controls: OrbitControls;
  private zon = new THREE.DirectionalLight(0xffffff, 3);
  private hemel = new THREE.HemisphereLight(0xbfd4ff, 0x6b6558, 0.35);
  private sky = new Sky();
  private pmrem: THREE.PMREMGenerator;
  private omgevingsdoel: THREE.WebGLRenderTarget | null = null;
  private tex: Texturen = maakTexturen();
  private mats: Record<string, THREE.Material> = {};
  private omgeving = new THREE.Group();
  private bgtGroep = new THREE.Group();
  private planGroep = new THREE.Group();
  private basisMat = new THREE.MeshStandardMaterial({ color: 0x8b9082, roughness: 1 });
  private sit: Situatie | null = null;
  private cx = 0; private cy = 0; private h0 = 0;
  /** Hoogteraster van het maaiveldvlak (rijen van noord naar zuid), gelijk aan de hoekpunten van het terrein. */
  private raster = { nx: 0, ny: 0, d: 2, w: 0, h: 0, y: new Float32Array(0) };
  private waterpeil = new Map<BgtVlak, number>();
  private opIndex: { bb: [number, number, number, number]; ringen: XY[][]; op: number }[] = [];
  private wegIndex: { bb: [number, number, number, number]; ringen: XY[][] }[] = [];
  private gevraagd = false;
  private weg = false;
  private waarnemer: ResizeObserver;
  private plan: PlanInvoer | null = null;

  constructor(private houder: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.6;
    houder.appendChild(this.renderer.domElement);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);

    this.sky.scale.setScalar(8000);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 2.5; u.rayleigh.value = 2.2; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.8;
    this.scene.add(this.sky);
    this.scene.fog = new THREE.Fog(0xc4d2e0, 350, 3200);

    this.zon.castShadow = true;
    this.zon.shadow.mapSize.set(4096, 4096);
    this.zon.shadow.bias = -0.0003;
    this.zon.shadow.normalBias = 0.04;
    this.scene.add(this.zon, this.zon.target, this.hemel);

    const buiten = new THREE.Mesh(new THREE.CircleGeometry(5000, 48), new THREE.MeshStandardMaterial({ color: 0x75806a, roughness: 1 }));
    buiten.rotation.x = -Math.PI / 2;
    buiten.position.y = -0.6;
    buiten.receiveShadow = true;
    this.scene.add(buiten, this.omgeving, this.planGroep);
    this.omgeving.add(this.bgtGroep);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.maxPolarAngle = Math.PI / 2 - 0.015;
    this.controls.minDistance = 2;
    this.controls.maxDistance = 1500;
    this.controls.zoomSpeed = 1.4;
    this.controls.addEventListener('change', () => this.vraagRender());
    this.camera.position.set(0, 120, 160);

    this.maakMaterialen();
    this.zetTijd(new Date());
    this.waarnemer = new ResizeObserver(() => this.pasMaatAan());
    this.waarnemer.observe(houder);
    this.pasMaatAan();
  }

  private maakMaterialen() {
    const t = this.tex;
    const s = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);
    this.mats = {
      asfalt: s({ map: t.asfalt, roughness: 0.92 }),
      beton: s({ map: t.beton.map, bumpMap: t.beton.bump, bumpScale: 0.6, roughness: 0.9 }),
      klinkers: s({ map: t.klinkers.map, bumpMap: t.klinkers.bump, bumpScale: 0.6, roughness: 0.85 }),
      tegels: s({ map: t.tegels.map, bumpMap: t.tegels.bump, bumpScale: 0.5, roughness: 0.9 }),
      gras: s({ map: t.gras, roughness: 1 }),
      beplanting: s({ map: t.beplanting, roughness: 1 }),
      zand: s({ map: t.zand, roughness: 1 }),
      grond: s({ map: t.grond, roughness: 1 }),
      halfverhard: s({ map: t.halfverhard, roughness: 1 }),
      water: s({ color: 0x2c4a52, roughness: 0.06, metalness: 0.2 }),
      band: s({ color: 0xa3a29c, roughness: 0.9, side: THREE.DoubleSide }),
      tuinmuur: s({ map: t.metselwerk.map, color: 0x8a5a44, roughness: 0.9, side: THREE.DoubleSide }),
      hek: s({ color: 0x4a4f48, roughness: 0.8, side: THREE.DoubleSide }),
      muur: s({ map: t.metselwerk.map, bumpMap: t.metselwerk.bump, bumpScale: 0.5, vertexColors: true, roughness: 0.92 }),
      pannen: s({ map: t.dakpannen.map, bumpMap: t.dakpannen.bump, bumpScale: 1.2, vertexColors: true, roughness: 0.75 }),
      plat: s({ map: t.bitumen, vertexColors: true, roughness: 0.95 }),
      kozijn: s({ color: 0xecebe6, roughness: 0.6 }),
      glas: s({ color: 0x18222c, roughness: 0.05, metalness: 0.35 }),
      deur: s({ vertexColors: true, roughness: 0.5 }),
      stam: s({ color: 0x6e5c49, roughness: 1 }),
      blad: s({ vertexColors: true, roughness: 0.95 }),
      mast: s({ color: 0x8d9296, roughness: 0.5, metalness: 0.6 }),
      armatuur: s({ color: 0x2c2e30, roughness: 0.5 }),
      paaltje: s({ color: 0x2f3133, roughness: 0.6 }),
      afvalbak: s({ color: 0x2f4a3a, roughness: 0.6, metalness: 0.3 }),
    };
  }

  // ---------- coördinaten ----------
  private p(x: number, y: number, z: number): [number, number, number] { return [x - this.cx, z - this.h0, -(y - this.cy)]; }
  /** Hoogte van het terreinvlak: exact dezelfde driehoeken als het getekende maaiveld, zodat vlakken er niet doorheen steken. */
  private maaiveldY(x: number, y: number): number {
    const r = this.raster;
    if (!r.y.length) return 0;
    const u = Math.min(Math.max((x - this.cx + r.w / 2) / r.d, 0), r.nx), v = Math.min(Math.max((this.cy + r.h / 2 - y) / r.d, 0), r.ny);
    const ix = Math.min(Math.floor(u), r.nx - 1), iy = Math.min(Math.floor(v), r.ny - 1), fx = u - ix, fy = v - iy;
    const i = iy * (r.nx + 1) + ix, a = r.y[i], dd = r.y[i + 1], b = r.y[i + r.nx + 1], c = r.y[i + r.nx + 2];
    return fx + fy <= 1 ? a + fx * (dd - a) + fy * (b - a) : c + (1 - fx) * (b - c) + (1 - fy) * (dd - c);
  }
  /** Hoogte van het loopvlak (maaiveld plus trottoirband) op een RD-punt. */
  private grondY(x: number, y: number): number {
    let op = 0;
    for (const v of this.opIndex) {
      if (x < v.bb[0] || x > v.bb[2] || y < v.bb[1] || y > v.bb[3]) continue;
      if (inRing([x, y], v.ringen[0]) && !v.ringen.slice(1).some((g) => inRing([x, y], g))) { op = v.op; break; }
    }
    return this.maaiveldY(x, y) + op;
  }

  // ---------- omgeving ----------
  zetSituatie(sit: Situatie) {
    this.sit = sit;
    const e = sit.extent;
    this.cx = (e.minx + e.maxx) / 2; this.cy = (e.miny + e.maxy) / 2; this.h0 = sit.hoogte.mediaan;
    wis(this.omgeving, [this.bgtGroep]);
    wis(this.bgtGroep);
    this.opIndex = [];
    this.wegIndex = [];
    this.bouwBasis(sit);
    this.bouwVlakken(sit);
    this.bouwPanden(sit.panden);
    this.bouwBomenEnMeubilair(sit);
    if (this.plan) this.zetPlan(this.plan);
    this.vraagRender();
  }

  private voegToe(groep: THREE.Group, bak: Bak, mat: THREE.Material, schaduw = true) {
    const g = bak.geometrie();
    if (!g) return;
    const m = new THREE.Mesh(g, mat);
    m.castShadow = schaduw; m.receiveShadow = true;
    groep.add(m);
  }

  /** Maaiveld uit het AHN met de luchtfoto als textuur. */
  private bouwBasis(sit: Situatie) {
    const e = sit.extent, w = e.maxx - e.minx, h = e.maxy - e.miny;
    const nx = Math.ceil(w / 2), ny = Math.ceil(h / 2), dx = w / nx, dy = h / ny;
    const ry = new Float32Array((nx + 1) * (ny + 1));
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) ry[j * (nx + 1) + i] = sit.hoogte.maaiveld(e.minx + i * dx, e.maxy - j * dy) - this.h0;
    // water: het AHN heeft daar geen maaiveld; leg de bodem onder het waterpeil zodat het water zichtbaar blijft
    this.waterpeil.clear();
    for (const v of sit.vlakken) {
      if (v.laag !== 'waterdeel' || v.ringen[0].length < 3) continue;
      const ring = v.ringen[0];
      const peil = Math.min(...ring.map(([x, y]) => sit.hoogte.maaiveld(x, y) - this.h0)) - 0.3;
      this.waterpeil.set(v, peil);
      const xs = ring.map((q) => q[0]), ys = ring.map((q) => q[1]), m = 0.75 * dx;
      const i0 = Math.max(0, Math.floor((Math.min(...xs) - m - e.minx) / dx)), i1 = Math.min(nx, Math.ceil((Math.max(...xs) + m - e.minx) / dx));
      const j0 = Math.max(0, Math.floor((e.maxy - Math.max(...ys) - m) / dy)), j1 = Math.min(ny, Math.ceil((e.maxy - Math.min(...ys) + m) / dy));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const q: XY = [e.minx + i * dx, e.maxy - j * dy];
        let raak = inRing(q, ring) && !v.ringen.slice(1).some((g) => inRing(q, g));
        for (let k = 0; !raak && k < ring.length; k++) raak = afstandTotSegment(q, ring[k], ring[(k + 1) % ring.length]) < m;
        if (raak) ry[j * (nx + 1) + i] = Math.min(ry[j * (nx + 1) + i], peil - 0.4);
      }
    }
    this.raster = { nx, ny, d: dx, w, h, y: ry };
    const g = new THREE.PlaneGeometry(w, h, nx, ny);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i), ry[i] - 0.05, -pos.getY(i));
    g.computeVertexNormals();
    const [c, ctx] = (() => { const c = document.createElement('canvas'); c.width = sit.luchtfoto[0].w * 2; c.height = sit.luchtfoto[0].h * 2; return [c, c.getContext('2d')!] as const; })();
    ctx.fillStyle = '#8b9082'; ctx.fillRect(0, 0, c.width, c.height);
    const textuur = new THREE.CanvasTexture(c);
    textuur.colorSpace = THREE.SRGBColorSpace;
    textuur.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.basisMat.dispose();
    this.basisMat = new THREE.MeshStandardMaterial({ map: textuur, color: 0xc4c4c4, roughness: 1 });
    for (const t of sit.luchtfoto) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (this.sit !== sit) return;
        ctx.drawImage(img, t.i * t.w, (1 - t.j) * t.h, t.w, t.h);
        textuur.needsUpdate = true;
        this.vraagRender();
      };
      img.onerror = () => console.warn('Luchtfoto niet geladen', t.url);
      img.src = t.url;
    }
    const m = new THREE.Mesh(g, this.basisMat);
    m.receiveShadow = true;
    this.omgeving.add(m);
  }

  /** Trianguleer een vlak (RD-ringen) en leg het op de hoogte die hoogteFn geeft. De driehoeken worden langs het
   *  terreinraster geknipt, zodat het vlak het maaiveld overal volgt. Geeft de ongeknipte driehoeken terug (scène x, z). */
  private vlak(ringen: XY[][], bak: Bak, hoogteFn: (x: number, y: number) => number, rand?: { bak: Bak; diepte: number }, plat = false): number[] {
    const schoon = ringen.map((r) => (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r)).filter((r) => r.length >= 3);
    if (!schoon.length) return [];
    const v2 = schoon.map((r) => r.map(([x, y]) => new THREE.Vector2(x - this.cx, -(y - this.cy))));
    const tris = THREE.ShapeUtils.triangulateShape(v2[0], v2.slice(1));
    const vlak2 = v2.flat();
    const R = this.raster, d = R.d || 2, ox = R.w / 2, oz = R.h / 2;
    const naarRaster = (p: THREE.Vector2): P2 => [(p.x + ox) / d, (p.y + oz) / d];
    const yVan = (x: number, z: number) => hoogteFn(x + this.cx, this.cy - z);
    const punt = (q: P2) => { const x = q[0] * d - ox, z = q[1] * d - oz; bak.pos.push(x, yVan(x, z), z); bak.uv.push(x, z); };
    const uit: number[] = [];
    for (const [a, b0, c0] of tris) {
      const A = vlak2[a];
      let b = b0, c = c0;
      // normaal omhoog
      if ((vlak2[b].y - A.y) * (vlak2[c].x - A.x) - (vlak2[b].x - A.x) * (vlak2[c].y - A.y) < 0) { b = c0; c = b0; }
      for (const i of [a, b, c]) uit.push(vlak2[i].x, vlak2[i].y);
      let delen: P2[][] = [[naarRaster(A), naarRaster(vlak2[b]), naarRaster(vlak2[c])]];
      if (!plat) for (const f of FAMILIES) delen = delen.flatMap((p) => knip(p, f));
      for (const p of delen) for (let i = 1; i < p.length - 1; i++) {
        if (Math.abs((p[i][0] - p[0][0]) * (p[i + 1][1] - p[0][1]) - (p[i + 1][0] - p[0][0]) * (p[i][1] - p[0][1])) < 1e-9) continue;
        punt(p[0]); punt(p[i]); punt(p[i + 1]);
      }
    }
    if (rand) {
      for (const r of v2) {
        for (let i = 0; i < r.length; i++) {
          const p = naarRaster(r[i]), q = naarRaster(r[(i + 1) % r.length]);
          // knippunten van deze zijde met de rasterlijnen
          const ts = [0, 1];
          if (!plat) for (const f of FAMILIES) {
            const fp = f(p), fq = f(q);
            for (let k = Math.floor(Math.min(fp, fq) + 1e-7) + 1; k <= Math.ceil(Math.max(fp, fq) - 1e-7) - 1; k++) ts.push((k - fp) / (fq - fp));
          }
          ts.sort((m, n) => m - n);
          for (let k = 1; k < ts.length; k++) {
            if (ts[k] - ts[k - 1] < 1e-9) continue;
            const x0 = (p[0] + ts[k - 1] * (q[0] - p[0])) * d - ox, z0 = (p[1] + ts[k - 1] * (q[1] - p[1])) * d - oz;
            const x1 = (p[0] + ts[k] * (q[0] - p[0])) * d - ox, z1 = (p[1] + ts[k] * (q[1] - p[1])) * d - oz;
            const y0 = yVan(x0, z0), y1 = yVan(x1, z1);
            rand.bak.pos.push(x0, y0, z0, x1, y1, z1, x1, y1 - rand.diepte, z1, x0, y0, z0, x1, y1 - rand.diepte, z1, x0, y0 - rand.diepte, z0);
            const u0 = x0 + z0, u1 = x1 + z1;
            rand.bak.uv.push(u0, y0, u1, y1, u1, y1 - rand.diepte, u0, y0, u1, y1 - rand.diepte, u0, y0 - rand.diepte);
          }
        }
      }
    }
    return uit;
  }

  private bouwVlakken(sit: Situatie) {
    const bakken: Record<string, Bak> = {};
    const bak = (k: string) => (bakken[k] ??= new Bak());
    const struikPunten: number[] = [];
    const r = willekeur(42);
    for (const v of sit.vlakken) {
      const soort = vlaksoort(v);
      if (!soort) continue;
      let hoogteFn = (x: number, y: number) => this.maaiveldY(x, y) + soort.op;
      if (soort.mat === 'water') {
        const peil = this.waterpeil.get(v) ?? Math.min(...v.ringen[0].map(([x, y]) => this.maaiveldY(x, y))) + soort.op;
        hoogteFn = () => peil;
      }
      const tris = this.vlak(v.ringen, bak(soort.mat), hoogteFn, soort.rand ? { bak: bak(soort.mat === 'tuinmuur' ? 'tuinmuur' : 'band'), diepte: soort.rand } : undefined, soort.mat === 'water');
      if (v.laag === 'wegdeel' && !/voetpad|voetgangers/.test(v.functie.toLowerCase())) {
        const xs = v.ringen[0].map((q) => q[0]), ys = v.ringen[0].map((q) => q[1]);
        this.wegIndex.push({ bb: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], ringen: v.ringen });
      }
      if (soort.op > 0 && soort.mat !== 'tuinmuur') {
        const xs = v.ringen[0].map((q) => q[0]), ys = v.ringen[0].map((q) => q[1]);
        this.opIndex.push({ bb: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], ringen: v.ringen, op: soort.op });
      }
      if (soort.struiken) {
        for (let i = 0; i < tris.length && struikPunten.length < 3 * 5000; i += 6) {
          const [ax, az, bx, bz, cx, cz] = tris.slice(i, i + 6);
          const opp = Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) / 2;
          for (let n = opp / 1.1 + r(); n >= 1; n--) {
            let s = r(), t = r();
            if (s + t > 1) { s = 1 - s; t = 1 - t; }
            struikPunten.push(ax + (bx - ax) * s + (cx - ax) * t, 0, az + (bz - az) * s + (cz - az) * t);
          }
        }
      }
    }
    for (const [k, b] of Object.entries(bakken)) this.voegToe(this.bgtGroep, b, this.mats[k], k === 'tuinmuur');

    if (struikPunten.length) {
      const geo = blobGeo([[0, 0.38, 0, 0.5]], 5, 0.35);
      const inst = new THREE.InstancedMesh(geo, this.mats.blad, struikPunten.length / 3);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), kleur = new THREE.Color();
      for (let i = 0; i < struikPunten.length / 3; i++) {
        const x = struikPunten[i * 3], z = struikPunten[i * 3 + 2], s = 0.8 + r() * 0.9;
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, r() * 6.28);
        m.compose(new THREE.Vector3(x, this.maaiveldY(x + this.cx, this.cy - z) + 0.05, z), q, new THREE.Vector3(s * (0.9 + r() * 0.5), s, s * (0.9 + r() * 0.5)));
        inst.setMatrixAt(i, m);
        inst.setColorAt(i, kleur.setHSL(0.26 + r() * 0.08, 0.4 + r() * 0.2, 0.2 + r() * 0.1));
      }
      inst.castShadow = true; inst.receiveShadow = true;
      this.bgtGroep.add(inst);
    }

    // erfafscheidingen
    const muur = new Bak(), hek = new Bak();
    for (const l of sit.lijnen) {
      const s = l.soort.toLowerCase();
      const doel = s === 'muur' ? { b: muur, h: 1.7, d: 0.11 } : s === 'hek' ? { b: hek, h: 1.1, d: 0.025 } : null;
      if (!doel) continue;
      for (let i = 1; i < l.pts.length; i++) {
        const a = l.pts[i - 1], b = l.pts[i];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 0.05) continue;
        const nx = (-(b[1] - a[1]) / len) * doel.d, ny = ((b[0] - a[0]) / len) * doel.d;
        const hoek = [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]].map(([x, y]) => {
          const g = this.maaiveldY(x, y);
          return [this.p(x, y, this.h0 + g - 0.1), this.p(x, y, this.h0 + g + doel.h)];
        });
        const vier = (p0: number[], p1: number[], p2: number[], p3: number[]) => doel.b.pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
        vier(hoek[0][0], hoek[1][0], hoek[1][1], hoek[0][1]);
        vier(hoek[2][0], hoek[3][0], hoek[3][1], hoek[2][1]);
        vier(hoek[0][1], hoek[1][1], hoek[2][1], hoek[3][1]);
      }
    }
    this.voegToe(this.bgtGroep, muur, this.mats.tuinmuur);
    this.voegToe(this.bgtGroep, hek, this.mats.hek);
  }

  private bouwPanden(panden: Pand[]) {
    const muur = new Bak(), pannen = new Bak(), plat = new Bak(), kozijn = new Bak(), glas = new Bak(), deur = new Bak();
    const kleur = new THREE.Color();
    const Y = new THREE.Vector3(0, 1, 0);
    for (const pand of panden) {
      const h = hash(pand.id);
      const palet = (GEVELS.find(([jaar]) => pand.bouwjaar < jaar) ?? GEVELS[2])[1];
      const gevel = palet[h % palet.length];
      const pan = PANNEN[(h >>> 4) % PANNEN.length], platKleur = PLAT[(h >>> 8) % PLAT.length];
      const grond = pand.maaiveld - this.h0;
      const metRamen = pand.goot - pand.maaiveld >= 4;
      const deurKleur = new THREE.Color(DEUREN[(h >>> 12) % DEUREN.length]);
      for (const v of pand.vlakken) {
        const ringen = v.ringen.map((r) => r.map(([x, y, z]) => new THREE.Vector3(...this.p(x, y, z))));
        const buiten = ringen[0];
        if (buiten.length < 3) continue;
        const n = new THREE.Vector3();
        for (let i = 0; i < buiten.length; i++) {
          const a = buiten[i], b = buiten[(i + 1) % buiten.length];
          n.x += (a.y - b.y) * (a.z + b.z); n.y += (a.z - b.z) * (a.x + b.x); n.z += (a.x - b.x) * (a.y + b.y);
        }
        if (n.lengthSq() < 1e-10) continue;
        n.normalize();
        const U = Math.abs(n.y) > 0.999 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3().crossVectors(Y, n).normalize();
        const V = new THREE.Vector3().crossVectors(n, U);
        const twee = ringen.map((r) => r.map((q) => new THREE.Vector2(q.dot(U), q.dot(V))));
        const drie = ringen.flat(), vlak2 = twee.flat();
        const dak = v.type === 'dak';
        const b = dak ? (v.helling > 12 ? pannen : plat) : muur;
        kleur.setHex(dak ? (v.helling > 12 ? pan : platKleur) : gevel);
        let tris: number[][];
        try { tris = THREE.ShapeUtils.triangulateShape(twee[0], twee.slice(1)); } catch { continue; }
        for (const [i0, i1, i2] of tris) {
          const A = vlak2[i0], B = vlak2[i1], C = vlak2[i2];
          const volgorde = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) >= 0 ? [i0, i1, i2] : [i0, i2, i1];
          for (const i of volgorde) {
            b.pos.push(drie[i].x, drie[i].y, drie[i].z);
            b.norm.push(n.x, n.y, n.z);
            b.uv.push(vlak2[i].x, dak ? vlak2[i].y : drie[i].y - grond);
            b.kleur.push(kleur.r, kleur.g, kleur.b);
          }
        }
        // gevelindeling (indicatief): ramen en deuren op de buitengevels
        if (dak || !metRamen || !v.buitenmuur || Math.abs(n.y) > 0.08 || ringen.length > 1) continue;
        const poly = buiten.map((q) => [q.dot(U), q.y - grond] as [number, number]);
        const us = poly.map((q) => q[0]);
        const uMin = Math.min(...us), breedte = Math.max(...us) - uMin;
        const vakken = breedte >= 2.5 ? Math.floor(breedte / 2.5) : breedte >= 1.7 ? 1 : 0;
        if (!vakken) continue;
        const p0 = buiten[0], u0 = poly[0][0];
        const rechthoek = (doel: Bak, uA: number, uB: number, vA: number, vB: number, uit: number, k?: THREE.Color) => {
          const punt = (u: number, vv: number) => [p0.x + U.x * (u - u0) + n.x * uit, grond + vv, p0.z + U.z * (u - u0) + n.z * uit];
          const [a, bq, c, d] = [punt(uA, vA), punt(uB, vA), punt(uB, vB), punt(uA, vB)];
          doel.pos.push(...a, ...bq, ...c, ...a, ...c, ...d);
          for (let i = 0; i < 6; i++) { doel.norm.push(n.x, n.y, n.z); if (k) doel.kleur.push(k.r, k.g, k.b); }
        };
        const bw = breedte / vakken;
        for (let i = 0; i < vakken; i++) {
          const uc = uMin + (i + 0.5) * bw, ww = Math.min(1.4, bw * 0.5);
          const l = bereik(poly, uc - ww / 2 - 0.2), rr = bereik(poly, uc + ww / 2 + 0.2);
          if (!l || !rr) continue;
          const onder = Math.max(l[0], rr[0]), boven = Math.min(l[1], rr[1]);
          for (let laag = 0; laag < 30; laag++) {
            const isDeur = laag === 0 && i === 0 && breedte >= 4 && onder < 0.4;
            const dorpel = isDeur ? 0.06 : (laag === 0 ? 0.7 : 0.95) + laag * 2.9;
            const hoog = isDeur ? 2.15 : laag === 0 ? 1.7 : 1.45;
            if (dorpel + hoog + 0.3 > boven) break;
            if (dorpel - 0.05 < onder) continue;
            const half = isDeur ? 0.5 : ww / 2;
            rechthoek(kozijn, uc - half - 0.07, uc + half + 0.07, dorpel - 0.07, dorpel + hoog + 0.07, 0.02);
            if (isDeur) rechthoek(deur, uc - half, uc + half, dorpel, dorpel + hoog, 0.035, deurKleur);
            else {
              rechthoek(glas, uc - half, uc - 0.03, dorpel, dorpel + hoog, 0.035);
              rechthoek(glas, uc + 0.03, uc + half, dorpel, dorpel + hoog, 0.035);
            }
          }
        }
      }
    }
    const g = new THREE.Group();
    this.voegToe(g, muur, this.mats.muur);
    this.voegToe(g, pannen, this.mats.pannen);
    this.voegToe(g, plat, this.mats.plat);
    this.voegToe(g, kozijn, this.mats.kozijn, false);
    this.voegToe(g, glas, this.mats.glas, false);
    this.voegToe(g, deur, this.mats.deur, false);
    this.omgeving.add(g);
  }

  private bouwBomenEnMeubilair(sit: Situatie) {
    const r = willekeur(7);
    const e = sit.extent;
    const binnen = (p: XY) => p[0] >= e.minx && p[0] <= e.maxx && p[1] >= e.miny && p[1] <= e.maxy;
    const plaats = (geo: THREE.BufferGeometry, mat: THREE.Material, punten: { p: XY; s: [number, number, number]; kleur?: THREE.Color; rot: number }[]) => {
      if (!punten.length) return;
      const inst = new THREE.InstancedMesh(geo, mat, punten.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion();
      punten.forEach((b, i) => {
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, b.rot);
        m.compose(new THREE.Vector3(b.p[0] - this.cx, this.grondY(b.p[0], b.p[1]), -(b.p[1] - this.cy)), q, new THREE.Vector3(...b.s));
        inst.setMatrixAt(i, m);
        if (b.kleur) inst.setColorAt(i, b.kleur);
      });
      inst.castShadow = true; inst.receiveShadow = true;
      this.omgeving.add(inst);
    };

    // bomen: plek uit de BGT, hoogte uit het AHN
    const bomen = sit.punten.filter((b) => b.soort === 'boom' && binnen(b.p)).map((b) => {
      const gemeten = sit.hoogte.objecthoogte(b.p[0], b.p[1], 2.5);
      const h = gemeten && gemeten > 2.5 ? Math.min(gemeten, 35) : 6 + r() * 3;
      const breed = h * (0.6 + r() * 0.3);
      return { p: b.p, s: [breed, h, breed] as [number, number, number], rot: r() * 6.28, kleur: new THREE.Color().setHSL(0.24 + r() * 0.09, 0.42 + r() * 0.2, 0.2 + r() * 0.1), variant: Math.floor(r() * 3) };
    });
    const stam = new THREE.CylinderGeometry(0.012, 0.022, 0.5, 8);
    stam.translate(0, 0.25, 0);
    plaats(stam, this.mats.stam, bomen.map((b) => ({ ...b, s: [b.s[1], b.s[1], b.s[1]] as [number, number, number], kleur: undefined })));
    for (let variant = 0; variant < 3; variant++) {
      const rv = willekeur(100 + variant);
      const blobs: number[][] = [[0, 0.64, 0, 0.19], [0, 0.82, 0, 0.13]];
      for (let i = 0; i < 16; i++) {
        const a = rv() * 6.28, hoogte = 0.44 + rv() * 0.42, wijd = 0.22 * Math.sin(Math.PI * Math.min(1, (hoogte - 0.38) / 0.56)) + 0.03;
        blobs.push([Math.cos(a) * wijd, hoogte, Math.sin(a) * wijd, 0.075 + rv() * 0.05]);
      }
      plaats(blobGeo(blobs, 20 + variant, 0.22), this.mats.blad, bomen.filter((b) => b.variant === variant));
    }

    const van = (soort: string) => sit.punten.filter((x) => x.soort === soort && binnen(x.p)).map((x) => ({ p: x.p, s: [1, 1, 1] as [number, number, number], rot: 0 }));
    const mast = new THREE.CylinderGeometry(0.04, 0.07, 6, 10); mast.translate(0, 3, 0);
    const kap = new THREE.CylinderGeometry(0.28, 0.1, 0.22, 14); kap.translate(0, 6.1, 0);
    plaats(mast, this.mats.mast, van('lichtmast'));
    plaats(kap, this.mats.armatuur, van('lichtmast'));
    const paaltje = new THREE.CylinderGeometry(0.06, 0.075, 0.85, 10); paaltje.translate(0, 0.425, 0);
    plaats(paaltje, this.mats.paaltje, van('afsluitpaal'));
    const afvalbak = new THREE.CylinderGeometry(0.21, 0.19, 0.85, 14); afvalbak.translate(0, 0.5, 0);
    plaats(afvalbak, this.mats.afvalbak, van('afvalbak'));
  }

  // ---------- verkeersplan ----------
  /** Het deel van de werkvaklijn (stations) dat binnen het geladen gebied ligt, rond het midden van de scène. */
  private zichtDeel(lijn: Lijn): [number, number] {
    const e = this.sit!.extent, L = lijn.lengte, m = 12;
    const binnen = (s: number) => { const q = lijn.punt(s); return q[0] > e.minx + m && q[0] < e.maxx - m && q[1] > e.miny + m && q[1] < e.maxy - m; };
    let sc = 0, best = Infinity;
    for (let s = 0; s <= L; s += 2) { const q = lijn.punt(s), dd = Math.hypot(q[0] - this.cx, q[1] - this.cy); if (dd < best) { best = dd; sc = s; } }
    let s0 = sc, s1 = sc;
    while (s0 - 2 >= 0 && binnen(s0 - 2)) s0 -= 2;
    while (s1 + 2 <= L && binnen(s1 + 2)) s1 += 2;
    return [s0 < 2 ? 0 : s0, s1 > L - 2 ? L : s1];
  }
  private opWeg(q: XY): boolean {
    return this.wegIndex.some((v) => q[0] >= v.bb[0] && q[0] <= v.bb[2] && q[1] >= v.bb[1] && q[1] <= v.bb[3] && inRing(q, v.ringen[0]) && !v.ringen.slice(1).some((g) => inRing(q, g)));
  }
  private inGebied(q: XY): boolean { const e = this.sit!.extent; return q[0] > e.minx && q[0] < e.maxx && q[1] > e.miny && q[1] < e.maxy; }

  zetPlan(plan: PlanInvoer) {
    this.plan = plan;
    wis(this.planGroep);
    if (!this.sit) return;
    const lijn = plan.werkvak.length >= 2 ? new Lijn(plan.werkvak) : null;

    if (lijn) {
      const [s0, s1] = this.zichtDeel(lijn);
      const stations = [s0, ...lijn.cum.filter((c) => c > s0 + 0.01 && c < s1 - 0.01), s1];
      const strook = (halfL: number, halfR: number): XY[][] => [[...stations.map((s) => lijn.offset(s, halfL)), ...[...stations].reverse().map((s) => lijn.offset(s, halfR))]];
      const zand = new Bak(), grond = new Bak();
      const b = plan.breedte;
      this.vlak(strook(b / 2, -b / 2), zand, (x, y) => this.grondY(x, y) + 0.03);
      // sleuf met ontgraven grond ernaast
      const sleuf = Math.min(0.9, b * 0.35), kant = plan.zijde === 'links' ? 1 : -1;
      this.vlak(strook(kant * (b * 0.12) + sleuf / 2, kant * (b * 0.12) - sleuf / 2), grond, (x, y) => this.grondY(x, y) + 0.045);
      if (b >= 1.4) {
        const r = willekeur(5), bult = Math.min(1.2, b * 0.3), midden = -kant * (b / 2 - bult / 2 - 0.12);
        const profiel = [[-0.5, 0], [-0.28, 0.55], [0, 1], [0.28, 0.6], [0.5, 0]];
        let vorige: number[][] | null = null;
        for (let s = s0 + 0.4; s <= s1 - 0.4; s += 0.6) {
          const top = bult * (0.33 + r() * 0.16) * Math.min(1, s / 1.2, (lijn.lengte - s) / 1.2);
          const rij = profiel.map(([o, hh]) => {
            const q = lijn.offset(s, midden + o * bult + (r() - 0.5) * 0.08);
            return [q[0] - this.cx, this.grondY(q[0], q[1]) + 0.03 + hh * top, -(q[1] - this.cy)];
          });
          if (vorige) for (let i = 0; i < profiel.length - 1; i++) {
            const [a, bb, c, d] = [vorige[i], vorige[i + 1], rij[i + 1], rij[i]];
            const tri = kant < 0 ? [a, bb, c, a, c, d] : [a, c, bb, a, d, c];
            for (const q of tri) { grond.pos.push(...q); grond.uv.push(q[0], q[2]); }
          }
          vorige = rij;
        }
      }
      this.voegToe(this.planGroep, zand, this.mats.zand, false);
      const gm = grond.geometrie();
      if (gm) {
        const samen = mergeVertices(gm, 1e-3);
        samen.computeVertexNormals();
        const m = new THREE.Mesh(samen, this.mats.grond);
        m.castShadow = true; m.receiveShadow = true;
        this.planGroep.add(m);
      }
    }

    // borden op (vrijwel) dezelfde plek delen één paal
    const bordGroepen = new Map<string, Symbool[]>();
    for (const sym of plan.symbolen) {
      if (sym.type !== 'bord') continue;
      const q = naarRD(sym.positie), k = `${Math.round(q[0] / 0.6)}|${Math.round(q[1] / 0.6)}`;
      bordGroepen.set(k, [...(bordGroepen.get(k) ?? []), sym]);
    }
    const eerste = new Map([...bordGroepen.values()].map((g) => [g[0].id, g.slice(1)]));
    for (const sym of plan.symbolen) {
      if (sym.type === 'bord' && !eerste.has(sym.id)) continue;
      const q = naarRD(sym.positie) as XY;
      if (!this.inGebied(q)) continue;
      const obj = maakMaterieel(sym, eerste.get(sym.id), plan.breedte);
      if (!obj) continue;
      let rx = 0, ry = 1, s = 0, L = 0;
      if (lijn) { L = lijn.lengte; s = station(lijn, q); [rx, ry] = lijn.richting(Math.min(Math.max(s, 0), L)); }
      // scène-richting van de lijn: (rx, -ry)
      if (LANGS[sym.type]) {
        const dwars = DWARS[sym.type] || (sym.type === 'afzethek' && (s < -0.05 || s > L + 0.05));
        obj.rotation.y = dwars ? Math.atan2(rx, -ry) : Math.atan2(ry, rx);
      } else {
        const weg = s < L / 2 ? -1 : 1; // voorkant van het werkvak af, naar het naderende verkeer
        obj.rotation.y = Math.atan2(weg * rx, weg * -ry);
      }
      obj.position.set(q[0] - this.cx, this.grondY(q[0], q[1]) + (lijn && Math.abs(s - L / 2) <= L / 2 && afstandTotLijn(lijn, q) <= plan.breedte / 2 ? 0.03 : 0), -(q[1] - this.cy));
      this.planGroep.add(obj);
    }
    this.vraagRender();
  }

  // ---------- licht ----------
  /** Zet zon en hemel naar de werkelijke zonnestand op dit moment en deze plek. */
  zetTijd(moment: Date): { hoogte: number } {
    const [lon, lat] = naarWGS([this.cx || 155000, this.cy || 463000]);
    const { azimut, hoogte } = zonnestand(moment, lat, lon);
    const h = Math.max(hoogte, -0.05);
    const richting = new THREE.Vector3(Math.sin(azimut) * Math.cos(h), Math.sin(h), -Math.cos(azimut) * Math.cos(h));
    this.zon.userData.richting = richting;
    this.sky.material.uniforms.sunPosition.value.copy(richting);
    const kracht = Math.max(0, Math.min(1, Math.sin(Math.max(hoogte, 0)) * 3.2));
    this.zon.intensity = 5.5 * kracht;
    // lage (winter)zon: sluitertijd omhoog, anders wordt het maaiveld te donker
    this.renderer.toneMappingExposure = 0.6 * Math.pow(0.84 / Math.max(0.2, Math.sin(Math.max(hoogte, 0))), 0.35);
    this.zon.color.setHSL(0.09, 0.75 * (1 - kracht) + 0.12, 0.5 + 0.45 * kracht);
    this.hemel.intensity = 0.1 + 0.3 * kracht;
    (this.scene.fog as THREE.Fog).color.setHSL(0.58, 0.25, 0.12 + 0.68 * Math.max(0.05, kracht));
    // omgevingslicht en spiegelingen uit de hemel
    const hemelScene = new THREE.Scene();
    const kopie = new Sky();
    kopie.scale.setScalar(8000);
    for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG', 'sunPosition'] as const) {
      const bron = this.sky.material.uniforms[k].value;
      kopie.material.uniforms[k].value = bron instanceof THREE.Vector3 ? bron.clone() : bron;
    }
    hemelScene.add(kopie);
    const vorige = this.omgevingsdoel;
    const belichting = this.renderer.toneMappingExposure;
    this.omgevingsdoel = this.pmrem.fromScene(hemelScene, 0, 1, 20000);
    this.renderer.toneMappingExposure = belichting;
    this.scene.environment = this.omgevingsdoel.texture;
    this.scene.environmentIntensity = 0.08;
    // glas en water spiegelen de hemel op volle sterkte
    for (const k of ['glas', 'water']) { const m = this.mats[k] as THREE.MeshStandardMaterial; m.envMap = this.omgevingsdoel.texture; m.envMapIntensity = k === 'glas' ? 0.45 : 0.8; m.needsUpdate = true; }
    vorige?.dispose();
    kopie.material.dispose();
    this.vraagRender();
    return { hoogte };
  }

  zetOndergrond(soort: 'bgt' | 'luchtfoto') {
    this.bgtGroep.visible = soort === 'bgt';
    this.vraagRender();
  }

  // ---------- camera ----------
  /** Overzicht schuin van boven, met de zon in de rug waar dat kan. */
  overzicht() {
    const plan = this.plan;
    if (!plan || plan.werkvak.length < 2 || !this.sit) { this.controls.target.set(0, 0, 0); this.camera.position.set(0, 110, 150); this.controls.update(); return; }
    const lijn = new Lijn(plan.werkvak);
    const [s0, s1] = this.zichtDeel(lijn), sm = (s0 + s1) / 2;
    const m = lijn.punt(sm), [rx, ry] = lijn.richting(sm);
    let nx = -ry, ny = rx;
    if (ny > 0) { nx = -nx; ny = -ny; } // camera aan de zuidkant
    const d = Math.max(45, (s1 - s0) * 0.75 + 30);
    this.controls.target.set(m[0] - this.cx, this.grondY(m[0], m[1]), -(m[1] - this.cy));
    this.camera.position.set(m[0] + nx * d * 0.75 - this.cx + rx * d * 0.3, this.controls.target.y + d * 0.95, -(m[1] + ny * d * 0.75 - this.cy) - ry * d * 0.3);
    this.controls.update();
    this.vraagRender();
  }

  /** Ooghoogte van een bestuurder die het werkvak nadert (kant 0 = vanaf het begin van de lijn, 1 = vanaf het eind). */
  nadering(kant: 0 | 1, afstand = 45) {
    const plan = this.plan;
    if (!plan || plan.werkvak.length < 2) return;
    const lijn = new Lijn(plan.werkvak);
    const t = plan.zijde === 'links' ? -1 : 1;
    const o = t * (plan.breedte / 2 + 1.6);
    // bij een werkvak dat langer is dan het geladen gebied: kijk vanaf de rand van het zichtbare deel
    const [s0, s1] = this.sit ? this.zichtDeel(lijn) : [0, lijn.lengte];
    const buiten = kant ? s1 >= lijn.lengte : s0 <= 0, rand = kant ? s1 : s0, naarBuiten = kant ? 1 : -1;
    // standplaats op de weg zoeken: in het verlengde van de lijn ligt niet altijd een rijbaan (T-kruising, bocht)
    let sOog = rand + (buiten ? naarBuiten * afstand : 0), oo = o;
    zoek: for (const a of buiten ? [afstand, 30, 18, 8, 0, -15] : [0, -15, -30]) for (const zij of [o, -o, 0]) {
      if (this.opWeg(lijn.offset(rand + naarBuiten * a, zij) as XY)) { sOog = rand + naarBuiten * a; oo = zij; break zoek; }
    }
    const oog = lijn.offset(sOog, oo), doel = lijn.offset(sOog - naarBuiten * 30, oo * 0.4);
    this.camera.position.set(oog[0] - this.cx, this.grondY(oog[0], oog[1]) + 1.25, -(oog[1] - this.cy));
    this.controls.target.set(doel[0] - this.cx, this.grondY(doel[0], doel[1]) + 1.0, -(doel[1] - this.cy));
    this.controls.update();
    this.vraagRender();
  }

  // ---------- renderen ----------
  vraagRender() {
    if (this.gevraagd || this.weg) return;
    this.gevraagd = true;
    requestAnimationFrame(() => { this.gevraagd = false; if (!this.weg) this.render(); });
  }

  private render() {
    // schaduwgebied volgt het beeld: scherp dichtbij, ruim van veraf
    const doel = this.controls.target;
    const afstand = this.camera.position.distanceTo(doel);
    const near = Math.min(8, Math.max(0.3, afstand * 0.012));
    if (Math.abs(near - this.camera.near) > 0.01) { this.camera.near = near; this.camera.updateProjectionMatrix(); }
    const bereikS = Math.min(320, Math.max(45, afstand * 1.3));
    const richting: THREE.Vector3 = this.zon.userData.richting ?? new THREE.Vector3(0.3, 0.8, 0.3);
    this.zon.target.position.copy(doel);
    this.zon.position.copy(doel).addScaledVector(richting, 600);
    const sc = this.zon.shadow.camera;
    sc.left = -bereikS; sc.right = bereikS; sc.top = bereikS; sc.bottom = -bereikS; sc.near = 50; sc.far = 1400;
    sc.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
  }

  private pasMaatAan() {
    const w = this.houder.clientWidth || 800, h = this.houder.clientHeight || 500;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.vraagRender();
  }

  /** Render op hoge resolutie en geef een PNG (data-URL). */
  afbeelding(breedte = 2560): string {
    const el = this.renderer.domElement, w = el.clientWidth, h = el.clientHeight, pr = this.renderer.getPixelRatio();
    const gl = this.renderer.getContext();
    this.renderer.setPixelRatio(1);
    // de grafische kaart begrenst de buffergrootte: neem de grootste maat die volledig past
    for (const b of [breedte, 1920, w]) {
      const hoog = Math.round((b * h) / w);
      this.renderer.setSize(b, hoog, false);
      if (gl.drawingBufferWidth === b && gl.drawingBufferHeight === hoog) break;
    }
    this.render();
    const url = el.toDataURL('image/png');
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    this.render();
    return url;
  }

  dispose() {
    this.weg = true;
    this.waarnemer.disconnect();
    this.controls.dispose();
    wis(this.scene);
    this.omgevingsdoel?.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

function wis(groep: THREE.Object3D, behoud: THREE.Object3D[] = []) {
  for (const kind of [...groep.children]) {
    if (behoud.includes(kind)) continue;
    groep.remove(kind);
    kind.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.dispose(); });
  }
}

function inRing(p: XY, ring: XY[]): boolean {
  let binnen = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) binnen = !binnen;
  }
  return binnen;
}

/** Laagste en hoogste punt van een veelhoek (u, v) op de verticale lijn u. */
function bereik(poly: [number, number][], u: number): [number, number] | null {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [u1, v1] = poly[i], [u2, v2] = poly[(i + 1) % poly.length];
    if ((u1 <= u && u2 > u) || (u2 <= u && u1 > u)) {
      const v = v1 + ((u - u1) / (u2 - u1)) * (v2 - v1);
      lo = Math.min(lo, v); hi = Math.max(hi, v);
    }
  }
  return hi > lo ? [lo, hi] : null;
}

/** Afstand langs de lijn van de loodrechte projectie van p; negatief vóór het begin, groter dan de lengte voorbij het eind. */
function afstandTotSegment(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

function station(l: Lijn, p: XY): number {
  let best = Infinity, s = 0;
  for (let i = 1; i < l.pts.length; i++) {
    const a = l.pts[i - 1], b = l.pts[i], len = l.cum[i] - l.cum[i - 1];
    const tRuw = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (len * len);
    const t = Math.max(0, Math.min(1, tRuw));
    const d = Math.hypot(p[0] - (a[0] + (b[0] - a[0]) * t), p[1] - (a[1] + (b[1] - a[1]) * t));
    if (d < best - 1e-9) {
      best = d;
      const vrij = (i === 1 && tRuw < 0) || (i === l.pts.length - 1 && tRuw > 1) ? tRuw : t;
      s = l.cum[i - 1] + vrij * len;
    }
  }
  return s;
}

function afstandTotLijn(l: Lijn, p: XY): number {
  const s = Math.max(0, Math.min(l.lengte, station(l, p))), q = l.punt(s);
  return Math.hypot(p[0] - q[0], p[1] - q[1]);
}

/** Onregelmatige bolvormen (boomkruin, struik): [x, y, z, straal] per bol, met donkere onderkant. */
function blobGeo(blobs: number[][], zaad: number, ruwheid: number): THREE.BufferGeometry {
  const delen = blobs.map(([x, y, z, straal], n) => {
    const g = mergeVertices(new THREE.IcosahedronGeometry(straal, 2));
    const pos = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const f = 1 + ruwheid * (Math.sin(v.x * 23 / straal * 0.3 + zaad + n) * Math.sin(v.y * 19 / straal * 0.3 + zaad * 2) * Math.sin(v.z * 17 / straal * 0.3 + n * 3) + 0.5 * Math.sin((v.x + v.y + v.z) * 9 / straal + zaad));
      v.multiplyScalar(f);
      pos.setXYZ(i, v.x + x, v.y * 0.9 + y, v.z + z);
    }
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    return g;
  });
  const g = mergeGeometries(delen)!;
  g.computeVertexNormals();
  g.computeBoundingBox();
  const pos = g.attributes.position, lo = g.boundingBox!.min.y, hi = g.boundingBox!.max.y;
  const kleur = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - lo) / (hi - lo), k = 0.55 + 0.6 * t + 0.12 * Math.sin(i * 12.9898);
    kleur[i * 3] = k; kleur[i * 3 + 1] = k; kleur[i * 3 + 2] = k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(kleur, 3));
  return g;
}
