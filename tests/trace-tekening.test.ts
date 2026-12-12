import { describe, expect, it } from 'vitest';
import { lengteWGS, naarWGS } from '../src/core/geo';
import { naarDXF } from '../src/core/dxf';
import { standaardBeslistabel } from '../src/core/trace/beslistabel';
import { knelpuntSymbolen, principetypes, tekenbasis } from '../src/core/trace/tekening';
import { verwerkTrace } from '../src/core/trace/verwerk';
import { geldendType, moetHandmatig, standaardInvoer, typeCode, type BeslistabelVersie, type Trace } from '../src/core/trace/types';
import { hattemBrondata, hattemTrace } from './trace-hulp';

const tabel: BeslistabelVersie = { versie: 1, aangemaakt: '', door: '', omschrijving: '', vergrendeld: false, regels: standaardBeslistabel() };
const trace: Trace = { id: 't', naam: 'Test', projectnummer: 'TP', klantId: null, status: 'concept', aangemaakt: '', gewijzigd: '', opsteller: { id: 'u', naam: 'U' }, lijn: hattemTrace().map(naarWGS), invoer: standaardInvoer('2027-01-11'), methodes: {} };
const plan = verwerkTrace(trace, hattemBrondata(), tabel);

describe('tekeningen van het tracéplan', () => {
  const types = principetypes(plan.wegvakken, trace.invoer);

  it('maakt één principetekening per maatregeltype en snelheid, zonder handmatige wegvakken', () => {
    const verwacht = new Set(plan.wegvakken.filter((w) => !moetHandmatig(w)).map((w) => `${typeCode(geldendType(w)!)} bij ${w.kenmerken.maxSnelheid.waarde} km/u`));
    expect(new Set(types.map((t) => t.sleutel))).toEqual(verwacht);
    expect(types.flatMap((t) => t.wegvakken).some(moetHandmatig)).toBe(false);
    // samen dekken de types precies de niet-handmatige wegvakken
    expect(types.reduce((s, t) => s + t.wegvakken.length, 0)).toBe(plan.wegvakken.filter((w) => !moetHandmatig(w)).length);
  });

  it('tekent het voortschrijdende werkvak niet langer dan de ingestelde lengte, binnen het maatgevende wegvak', () => {
    for (const t of types) {
      expect(lengteWGS(t.werkvak)).toBeLessThanOrEqual(trace.invoer.maxWerkvakLengte + 0.5);
      expect(lengteWGS(t.werkvak)).toBeLessThanOrEqual(t.wegvak.tot - t.wegvak.van + 0.5);
      expect(t.wegvakken).toContain(t.wegvak);
    }
  });

  it('plaatst de symbolen met de bestaande plaatsing: elk type krijgt in elk geval bord J16', () => {
    for (const t of types) {
      const b = tekenbasis(t.wegvak, trace.invoer, t.werkvak, t.type, t.sleutel);
      expect(b, t.sleutel).not.toBeNull();
      expect(b!.symbolen.some((s) => s.code === 'J16'), t.sleutel).toBe(true);
      expect(b!.symbolen.every((s) => s.automatisch)).toBe(true);
    }
  });

  it('geeft geen symbolen voor een knelpunt zonder wegvak en schrijft knelpunten naar de bestaande DXF', () => {
    const k = plan.knelpunten.find((x) => x.soort === 'rotonde')!;
    expect(knelpuntSymbolen(k, undefined, trace.invoer, { auto: 'A1', fiets: 'F0', voet: 'V0' })).toEqual([]);
    const w = plan.wegvakken.find((x) => x.id === k.wegvakId)!;
    const sym = knelpuntSymbolen(k, w, trace.invoer, { auto: 'A3', fiets: 'F0', voet: 'V0' });
    expect(sym.some((s) => s.type === 'verkeerslicht')).toBe(true);
    const dxf = naarDXF([{ fase: { werkvak: k.werkvak, naam: k.naam, werkvakBreedte: 0.6, omleiding: [] }, symbolen: sym }]);
    expect(dxf).toContain('WERKVAK');
    expect(dxf.match(/CIRCLE/g)!.length).toBe(sym.length);
  });
});
