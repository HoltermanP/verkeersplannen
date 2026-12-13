// Zip-bestand zonder compressie (methode 'stored'). Genoeg om een paar documenten te bundelen en om een
// Excel-bestand te schrijven; scheelt een afhankelijkheid.
const TABEL = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = TABEL[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipBestand { naam: string; inhoud: Uint8Array | string }

export function maakZip(bestanden: ZipBestand[], datum = new Date()): Uint8Array {
  const enc = new TextEncoder();
  const tijd = (datum.getHours() << 11) | (datum.getMinutes() << 5) | (datum.getSeconds() >> 1);
  const dag = ((datum.getFullYear() - 1980) << 9) | ((datum.getMonth() + 1) << 5) | datum.getDate();
  const delen: Uint8Array[] = [], centraal: Uint8Array[] = [];
  let offset = 0;
  for (const b of bestanden) {
    const naam = enc.encode(b.naam);
    const data = typeof b.inhoud === 'string' ? enc.encode(b.inhoud) : b.inhoud;
    const crc = crc32(data);
    const kop = new DataView(new ArrayBuffer(30));
    kop.setUint32(0, 0x04034b50, true); kop.setUint16(4, 20, true); kop.setUint16(6, 0x0800, true); kop.setUint16(8, 0, true);
    kop.setUint16(10, tijd, true); kop.setUint16(12, dag, true); kop.setUint32(14, crc, true); kop.setUint32(18, data.length, true); kop.setUint32(22, data.length, true);
    kop.setUint16(26, naam.length, true); kop.setUint16(28, 0, true);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, tijd, true); c.setUint16(14, dag, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
    c.setUint16(28, naam.length, true); c.setUint32(42, offset, true);
    delen.push(new Uint8Array(kop.buffer), naam, data);
    centraal.push(new Uint8Array(c.buffer), naam);
    offset += 30 + naam.length + data.length;
  }
  const lengteCentraal = centraal.reduce((s, x) => s + x.length, 0);
  const eind = new DataView(new ArrayBuffer(22));
  eind.setUint32(0, 0x06054b50, true); eind.setUint16(8, bestanden.length, true); eind.setUint16(10, bestanden.length, true);
  eind.setUint32(12, lengteCentraal, true); eind.setUint32(16, offset, true);
  const alles = [...delen, ...centraal, new Uint8Array(eind.buffer)];
  const uit = new Uint8Array(alles.reduce((s, x) => s + x.length, 0));
  let p = 0;
  for (const x of alles) { uit.set(x, p); p += x.length; }
  return uit;
}
