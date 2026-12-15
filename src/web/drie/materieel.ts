// 3D-modellen van tijdelijk afzetmaterieel op ware grootte.
// Conventie: oorsprong op het maaiveld, voorkant (naar het verkeer) wijst naar +Z, breedte langs X.
import * as THREE from 'three';
import { RIJPLAAT_BREEDTE, rijplaatLengte, type Symbool } from '../../core';
import { bordbeeld, strepen } from './texturen';

const mat = (kleur: number, ruw = 0.7, metaal = 0, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: kleur, roughness: ruw, metalness: metaal, ...extra });

let M: ReturnType<typeof materialen> | null = null;
function materialen() {
  const gaas = strepen('gaas');
  return {
    rubber: mat(0x1b1b1c, 0.9),
    staal: mat(0xaab0b5, 0.45, 0.85),
    alu: mat(0x9a9fa3, 0.5, 0.6),
    rood: mat(0xc8102e, 0.5),
    wit: mat(0xf1f1ee, 0.5),
    geel: mat(0xf2b600, 0.5),
    zwart: mat(0x141414, 0.6),
    beton: mat(0x9b9a95, 0.9),
    hout: mat(0xb08a58, 0.85),
    plaat: mat(0x4a4744, 0.55, 0.7),
    keet: mat(0xe9eaec, 0.6, 0.1),
    keetBlauw: mat(0x1f4e8c, 0.6, 0.1),
    glas: mat(0x1c2a36, 0.08, 0.2),
    huid: mat(0xd9a989, 0.8),
    broek: mat(0x23272e, 0.9),
    hesje: mat(0xffffff, 0.7, 0, { map: strepen('hesje') }),
    baken: mat(0xffffff, 0.45, 0, { map: strepen('baken') }),
    schrikhek: mat(0xffffff, 0.45, 0, { map: strepen('schrikhek') }),
    pijl: mat(0xffffff, 0.6, 0, { map: strepen('pijl'), emissiveMap: strepen('pijl'), emissive: 0xffffff, emissiveIntensity: 1.6 }),
    gaas: new THREE.MeshStandardMaterial({ map: gaas, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.8 }),
    lampGeel: mat(0xffb000, 0.3, 0, { emissive: 0xffa000, emissiveIntensity: 2.2 }),
    lampRood: mat(0xff2a1a, 0.3, 0, { emissive: 0xff1a0a, emissiveIntensity: 2.5 }),
    lampUit: mat(0x2a2a2a, 0.3),
  };
}

const geoCache = new Map<string, THREE.BufferGeometry>();
function doos(w: number, h: number, d: number) {
  const k = `d${w}|${h}|${d}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(k)!;
}
function cil(r: number, h: number, seg = 10, rBoven = r) {
  const k = `c${r}|${h}|${seg}|${rBoven}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.CylinderGeometry(rBoven, r, h, seg));
  return geoCache.get(k)!;
}
function bol(r: number) {
  const k = `b${r}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.SphereGeometry(r, 14, 10));
  return geoCache.get(k)!;
}

function deel(g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, groep: THREE.Group, rot?: [number, number, number]) {
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z);
  if (rot) mesh.rotation.set(...rot);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  groep.add(mesh);
  return mesh;
}

function bordvlak(vorm: 'driehoek' | 'rond' | 'vierkant' | 'rechthoek'): THREE.BufferGeometry {
  const k = `bord-${vorm}`;
  if (!geoCache.has(k)) {
    const s = new THREE.Shape();
    if (vorm === 'driehoek') { s.moveTo(0.5, 1 - 8 / 256); s.lineTo(8 / 256, 1 - 238 / 256); s.lineTo(248 / 256, 1 - 238 / 256); s.closePath(); }
    else if (vorm === 'rond') s.absarc(0.5, 0.5, 0.5, 0, Math.PI * 2, false);
    else { s.moveTo(0, 0); s.lineTo(1, 0); s.lineTo(1, 1); s.lineTo(0, 1); s.closePath(); }
    const g = new THREE.ShapeGeometry(s, 24);
    g.translate(-0.5, 0, 0);
    geoCache.set(k, g);
  }
  return geoCache.get(k)!;
}

const bordMat = new Map<THREE.Texture, THREE.Material>();

/** Eén bordopstelling: borden op dezelfde plek hangen onder elkaar aan één paal, het hoofdbord boven. */
function borden(syms: Symbool[], g: THREE.Group, m: NonNullable<typeof M>) {
  const beelden = syms.map((sym) => bordbeeld(sym.code, sym.label)).sort((a, b) => Number(a.vorm === 'rechthoek') - Number(b.vorm === 'rechthoek'));
  const totaal = beelden.reduce((t, b) => t + b.hoogte + 0.04, 0);
  let boven = Math.max(1.1 + totaal, beelden.length === 1 && beelden[0].vorm === 'rechthoek' ? 1.75 : 2.3);
  deel(doos(0.8, 0.1, 0.4), m.rubber, 0, 0.05, 0, g);
  deel(cil(0.024, boven, 8), m.staal, 0, boven / 2, 0, g);
  for (const b of beelden) {
    const onder = boven - b.hoogte;
    if (!bordMat.has(b.textuur)) bordMat.set(b.textuur, new THREE.MeshStandardMaterial({ map: b.textuur, roughness: 0.35, metalness: 0.1, alphaTest: 0.5 }));
    const voor = deel(bordvlak(b.vorm), bordMat.get(b.textuur)!, 0, onder, 0.032, g);
    voor.scale.set(b.breedte, b.hoogte, 1);
    const achter = deel(bordvlak(b.vorm), m.alu, 0, onder, 0.028, g, [0, Math.PI, 0]);
    achter.scale.set(b.breedte, b.hoogte, 1);
    boven = onder - 0.04;
  }
}

function baken(g: THREE.Group, m: NonNullable<typeof M>) {
  deel(doos(0.4, 0.1, 0.75), m.rubber, 0, 0.05, 0, g);
  deel(doos(0.04, 0.3, 0.04), m.rubber, 0, 0.2, 0, g);
  deel(doos(0.25, 1.0, 0.03), m.baken, 0, 0.8, 0, g);
}

function lamp(g: THREE.Group, m: NonNullable<typeof M>, x: number, y: number, z = 0) {
  deel(doos(0.12, 0.16, 0.08), m.geel, x, y, z, g);
  deel(cil(0.09, 0.07, 14), m.lampGeel, x, y + 0.17, z, g, [Math.PI / 2, 0, 0]);
}

function schrikhek(g: THREE.Group, m: NonNullable<typeof M>) {
  for (const x of [-0.65, 0.65]) {
    deel(doos(0.1, 0.08, 0.7), m.rubber, x, 0.04, 0, g);
    deel(doos(0.04, 1.05, 0.04), m.staal, x, 0.55, 0, g);
  }
  deel(doos(1.6, 0.25, 0.03), m.schrikhek, 0, 0.95, 0.03, g);
  deel(doos(1.6, 0.25, 0.03), m.schrikhek, 0, 0.5, 0.03, g);
  lamp(g, m, -0.65, 1.16);
  lamp(g, m, 0.65, 1.16);
}

function afzethek(g: THREE.Group, m: NonNullable<typeof M>) {
  // bouwhek 3,5 x 2,0 m op betonvoeten
  const w = 3.45, h = 2.0;
  for (const x of [-w / 2, w / 2]) {
    deel(cil(0.021, h, 8), m.staal, x, h / 2 + 0.08, 0, g);
    deel(doos(0.22, 0.14, 0.7), m.beton, x, 0.07, 0, g);
  }
  for (const y of [0.2, h + 0.06]) deel(cil(0.015, w, 6), m.staal, 0, y, 0, g, [0, 0, Math.PI / 2]);
  const vlak = new THREE.PlaneGeometry(w, h - 0.14);
  const uv = vlak.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * (h - 0.14));
  const gaas = deel(vlak, m.gaas, 0, h / 2 + 0.13, 0, g);
  gaas.castShadow = false;
}

let barrierGeo: THREE.BufferGeometry | null = null;
function barrier(sym: Symbool, g: THREE.Group, m: NonNullable<typeof M>) {
  if (!barrierGeo) {
    const s = new THREE.Shape();
    s.moveTo(-0.25, 0); s.lineTo(0.25, 0); s.lineTo(0.25, 0.12); s.lineTo(0.1, 0.3); s.lineTo(0.07, 0.8); s.lineTo(-0.07, 0.8); s.lineTo(-0.1, 0.3); s.lineTo(-0.25, 0.12); s.closePath();
    barrierGeo = new THREE.ExtrudeGeometry(s, { depth: 1.96, bevelEnabled: false });
    barrierGeo.translate(0, 0, -0.98);
    barrierGeo.rotateY(Math.PI / 2);
  }
  let hash = 0;
  for (const ch of sym.id) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  deel(barrierGeo, hash & 1 ? m.rood : m.wit, 0, 0, 0, g);
}

function verkeerslicht(g: THREE.Group, m: NonNullable<typeof M>) {
  deel(doos(0.7, 0.55, 0.5), m.geel, 0, 0.4, 0, g);
  for (const x of [-0.28, 0.28]) deel(cil(0.13, 0.08, 14), m.rubber, x, 0.13, -0.1, g, [0, 0, Math.PI / 2]);
  deel(cil(0.035, 1.9, 8), m.staal, 0, 1.6, 0, g);
  deel(doos(0.3, 0.9, 0.22), m.zwart, 0, 2.55, 0.02, g);
  [m.lampRood, m.lampUit, m.lampUit].forEach((l, i) => {
    deel(cil(0.1, 0.04, 16), l, 0, 2.83 - i * 0.28, 0.14, g, [Math.PI / 2, 0, 0]);
    deel(doos(0.26, 0.02, 0.14), m.zwart, 0, 2.95 - i * 0.28, 0.19, g);
  });
}

function verkeersregelaar(g: THREE.Group, m: NonNullable<typeof M>) {
  for (const x of [-0.1, 0.1]) deel(cil(0.075, 0.86, 8), m.broek, x, 0.43, 0, g);
  const romp = deel(cil(0.19, 0.62, 12, 0.21), m.hesje, 0, 1.17, 0, g);
  romp.scale.z = 0.62;
  for (const x of [-0.26, 0.26]) deel(cil(0.05, 0.6, 8), m.hesje, x, 1.17, 0, g);
  deel(cil(0.05, 0.08, 8), m.huid, 0, 1.52, 0, g);
  deel(bol(0.11), m.huid, 0, 1.66, 0, g);
  const pet = deel(bol(0.115), m.geel, 0, 1.69, 0, g);
  pet.scale.y = 0.6;
}

function pijlwagen(g: THREE.Group, m: NonNullable<typeof M>) {
  deel(doos(1.9, 0.45, 2.6), m.geel, 0, 0.72, -0.6, g);
  for (const x of [-0.95, 0.95]) deel(cil(0.32, 0.22, 18), m.rubber, x, 0.32, -0.6, g, [0, 0, Math.PI / 2]);
  deel(doos(0.08, 0.08, 1.3), m.staal, 0, 0.55, -2.5, g);
  deel(doos(2.2, 0.3, 0.1), m.schrikhek, 0, 0.55, 0.72, g);
  deel(doos(0.12, 1.2, 0.12), m.staal, 0, 1.5, 0.5, g);
  deel(doos(2.3, 2.3, 0.12), m.zwart, 0, 3.0, 0.5, g);
  deel(new THREE.PlaneGeometry(2.2, 2.2), m.pijl, 0, 3.0, 0.565, g).castShadow = false;
  lamp(g, m, -0.95, 4.16, 0.5);
  lamp(g, m, 0.95, 4.16, 0.5);
}

function keet(g: THREE.Group, m: NonNullable<typeof M>) {
  // schaftkeet / container 6,0 x 2,45 x 2,6 m, lange zijde langs X
  deel(doos(6.0, 2.45, 2.45), m.keet, 0, 1.38, 0, g);
  deel(doos(6.04, 0.25, 2.49), m.keetBlauw, 0, 2.5, 0, g);
  deel(doos(6.04, 0.16, 2.49), m.keetBlauw, 0, 0.2, 0, g);
  for (const x of [-2.7, 2.7]) for (const z of [-1, 1]) deel(doos(0.3, 0.14, 0.3), m.beton, x, 0.07, z, g);
  deel(doos(0.95, 2.0, 0.04), m.keetBlauw, -2.0, 1.3, 1.235, g);
  deel(doos(1.3, 0.9, 0.04), m.glas, 0.3, 1.6, 1.235, g);
  deel(doos(1.3, 0.9, 0.04), m.glas, 2.0, 1.6, 1.235, g);
}

function loopplank(g: THREE.Group, m: NonNullable<typeof M>) {
  deel(doos(3.0, 0.06, 1.2), m.hout, 0, 0.06, 0, g);
  for (const z of [-0.58, 0.58]) {
    for (const x of [-1.4, 0, 1.4]) deel(doos(0.05, 1.0, 0.05), m.staal, x, 0.58, z, g);
    deel(doos(3.0, 0.12, 0.03), m.schrikhek, 0, 1.02, z, g);
    deel(doos(3.0, 0.1, 0.03), m.wit, 0, 0.55, z, g);
  }
}

/** Langwerpige objecten staan langs de lijn; de rest kijkt naar het naderende verkeer. */
export const LANGS: Partial<Record<Symbool['type'], true>> = { afzethek: true, barrier: true, rijplaat: true, loopplank: true, keet: true };
/** Liggen altijd dwars op de lijn: ze overbruggen de sleuf. */
export const DWARS: Partial<Record<Symbool['type'], true>> = { rijplaat: true, loopplank: true };

/** samen: andere borden op dezelfde plek, die aan dezelfde paal komen. */
export function maakMaterieel(sym: Symbool, samen: Symbool[] = [], sleufBreedte = 0): THREE.Group | null {
  M ??= materialen();
  const g = new THREE.Group();
  switch (sym.type) {
    case 'bord': borden([sym, ...samen], g, M); break;
    case 'baken': baken(g, M); break;
    case 'schrikhek': schrikhek(g, M); break;
    case 'afzethek': afzethek(g, M); break;
    case 'barrier': barrier(sym, g, M); break;
    case 'verkeerslicht': verkeerslicht(g, M); break;
    case 'verkeersregelaar': verkeersregelaar(g, M); break;
    case 'pijlwagen': pijlwagen(g, M); break;
    case 'flitslicht':
      deel(doos(0.4, 0.1, 0.4), M.rubber, 0, 0.05, 0, g);
      deel(cil(0.02, 1.0, 8), M.staal, 0, 0.55, 0, g);
      lamp(g, M, 0, 1.1);
      break;
    case 'rijplaat': deel(doos(rijplaatLengte(sleufBreedte) || 6, 0.025, RIJPLAAT_BREEDTE), M.plaat, 0, 0.0125, 0, g); break;
    case 'loopplank': loopplank(g, M); g.scale.x = (rijplaatLengte(sleufBreedte) || 6) / 3; break;
    case 'keet': keet(g, M); break;
    default: return null;
  }
  g.userData.symboolId = sym.id;
  return g;
}
