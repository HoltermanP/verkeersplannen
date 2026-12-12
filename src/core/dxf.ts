import { naarRD } from './geo';
import { omleidingLijnen } from './omleiding';
import { symboolOmschrijving } from './symbolen';
import type { FaseUitwerking } from './plan';

/** Eenvoudige DXF (R12, ASCII) in RD-coördinaten (meters) met lagen per objectsoort. */
export function naarDXF(fasen: { fase: Pick<FaseUitwerking['fase'], 'werkvak' | 'naam' | 'werkvakBreedte' | 'omleiding' | 'omleidingAdvies'>; symbolen: FaseUitwerking['symbolen'] }[]): string {
  const out: string[] = [];
  const g = (code: number, v: string | number) => out.push(String(code), String(v));
  const lagen = ['WERKVAK', 'OMLEIDING', 'BORDEN', 'BAKENS', 'AFZETTING', 'OVERIG', 'TEKST', 'OMLEIDING_VRACHT'];
  g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$INSUNITS'); g(70, 6); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'TABLES'); g(0, 'TABLE'); g(2, 'LAYER'); g(70, lagen.length);
  lagen.forEach((l, i) => { g(0, 'LAYER'); g(2, l); g(70, 0); g(62, i + 1); g(6, 'CONTINUOUS'); });
  g(0, 'ENDTAB'); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'ENTITIES');
  const polyline = (laag: string, pts: [number, number][]) => {
    g(0, 'POLYLINE'); g(8, laag); g(66, 1); g(70, 0);
    for (const p of pts) { g(0, 'VERTEX'); g(8, laag); g(10, p[0].toFixed(3)); g(20, p[1].toFixed(3)); g(30, 0); }
    g(0, 'SEQEND'); g(8, laag);
  };
  const tekst = (laag: string, p: [number, number], t: string, h = 0.6) => {
    g(0, 'TEXT'); g(8, laag); g(10, p[0].toFixed(3)); g(20, p[1].toFixed(3)); g(30, 0); g(40, h); g(1, t.replace(/[^\x20-\x7E]/g, '?'));
  };
  for (const f of fasen) {
    if (f.fase.werkvak.length >= 2) {
      const pts = f.fase.werkvak.map(naarRD);
      polyline('WERKVAK', pts);
      tekst('TEKST', pts[0], `Werkvak ${f.fase.naam} (${f.fase.werkvakBreedte} m)`);
    }
    const oml = omleidingLijnen(f.fase as FaseUitwerking['fase']);
    for (const l of oml.alle) polyline('OMLEIDING', l.map(naarRD));
    for (const l of oml.vracht) polyline('OMLEIDING_VRACHT', l.map(naarRD));
    for (const s of f.symbolen) {
      const p = naarRD(s.positie);
      const laag = s.type === 'bord' ? 'BORDEN' : s.type === 'baken' ? 'BAKENS' : ['afzethek', 'schrikhek', 'barrier'].includes(s.type) ? 'AFZETTING' : 'OVERIG';
      g(0, 'CIRCLE'); g(8, laag); g(10, p[0].toFixed(3)); g(20, p[1].toFixed(3)); g(30, 0); g(40, s.type === 'bord' ? 0.5 : 0.2);
      if (s.type === 'bord') tekst('TEKST', [p[0] + 0.7, p[1]], `${s.code ?? symboolOmschrijving(s.type)}${s.nummer ? ' route ' + s.nummer : ''}${s.pijl ? ' ' + s.pijl : ''}${s.tekst ? ' ' + s.tekst.replace(/\n/g, ' ') : ''}`, 0.5);
      if (s.type === 'tekst' && s.label) tekst('TEKST', [p[0] + 0.7, p[1]], s.label, 0.5);
    }
  }
  g(0, 'ENDSEC'); g(0, 'EOF');
  return out.join('\r\n');
}
