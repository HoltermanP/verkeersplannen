import { describe, expect, it } from 'vitest';
import { naarWGS } from '../src/core/geo';
import { standaardBeslistabel } from '../src/core/trace/beslistabel';
import { POST_OPSTART, POST_PLAATSEN, POST_TRANSPORT, POST_VERPLAATSEN, traceOfferte, uitvoeringskosten } from '../src/core/trace/kosten';
import { verwerkTrace } from '../src/core/trace/verwerk';
import { standaardInvoer, type BeslistabelVersie, type Trace } from '../src/core/trace/types';
import { STANDAARD_INSTELLINGEN } from '../src/core/tarieven';
import type { LngLat } from '../src/core/types';
import { hattemBrondata, hattemTrace } from './trace-hulp';
import { kruisingVan, lijnUitPunten, routeLangsWeg, type GelezenPdf } from '../server/pdftrace';
import { rechteWeg, wegvak, X0, Y0 } from './trace-hulp';
import type { XY } from '../src/core/geo';

const tabel: BeslistabelVersie = { versie: 1, aangemaakt: '', door: 'test', omschrijving: '', vergrendeld: false, regels: standaardBeslistabel() };
let n = 0;
function plan() {
  const trace: Trace = { id: 't', naam: 'Test Hattem', projectnummer: 'TP2027-001', klantId: null, aangemaakt: '', gewijzigd: '', opsteller: { id: 'u', naam: 'Test' }, lijn: hattemTrace().map(naarWGS) as LngLat[], invoer: standaardInvoer('2027-01-11'), methodes: {} };
  const r = verwerkTrace(trace, hattemBrondata(), tabel, undefined, () => `id${++n}`);
  trace.verwerking = r.verwerking;
  return { trace, wegvakken: r.wegvakken, knelpunten: r.knelpunten, fasen: r.fasen };
}

describe('kostenadvies uitvoering en offerte voor een tracéplan', () => {
  const p = plan();
  const k = uitvoeringskosten(p);
  it('rekent per weekfase huur, verplaatsen en plaatsen, en telt alles op', () => {
    expect(k.regels.length).toBeGreaterThan(10);
    expect(k.perFase).toHaveLength(p.fasen.length);
    expect(k.totaal).toBeCloseTo(k.regels.reduce((s, r) => s + r.kosten, 0), 1);
    expect(k.totaal).toBeCloseTo(k.perPost.reduce((s, r) => s + r.kosten, 0), 1);
    for (const r of k.regels) expect(r.kosten).toBeCloseTo(r.aantal * (r.dagen ?? 1) * r.prijs, 1);
    // elke werkdag wordt het werkvak verplaatst; één keer plaatsen voor het werkvak plus één keer per knelpunt met afzetting
    const verplaatst = k.regels.filter((r) => r.omschrijving === POST_VERPLAATSEN).reduce((s, r) => s + r.aantal, 0);
    expect(verplaatst).toBeLessThanOrEqual(p.fasen.reduce((s, f) => s + f.werkdagen, 0));
    expect(verplaatst).toBeGreaterThan(0);
    expect(k.regels.filter((r) => r.omschrijving === POST_PLAATSEN).reduce((s, r) => s + r.aantal, 0)).toBeGreaterThan(1);
  });
  it('rekent de eenmalige kosten: één keer opstart en ritten voor aan- en afvoer', () => {
    const som = (post: string) => k.regels.filter((r) => r.omschrijving === post).reduce((s, r) => s + r.aantal, 0);
    expect(som(POST_OPSTART)).toBe(1);
    expect(k.regels.find((r) => r.omschrijving === POST_OPSTART)!.fase).toBe(k.perFase[0].fase);
    // twee ritten voor de set van het werkvak, plus twee per week met een eigen knelpuntafzetting
    expect(som(POST_TRANSPORT)).toBeGreaterThanOrEqual(2);
    expect(som(POST_TRANSPORT) % 2).toBe(0);
    const zonder = uitvoeringskosten(p, { [POST_OPSTART]: 500 });
    expect(zonder.totaal).toBeCloseTo(k.totaal + 250, 1);
  });
  it('gebruikt eigen prijzen waar die zijn ingevuld en meldt richtprijzen', () => {
    expect(k.richtprijzen).toContain('Verkeersbord (alle typen)');
    expect(k.regels.every((r) => r.richtprijs)).toBe(true);
    const eigen = uitvoeringskosten(p, { 'Verkeersbord (alle typen)': 10 });
    expect(eigen.richtprijzen).not.toContain('Verkeersbord (alle typen)');
    const bord = eigen.regels.find((r) => r.omschrijving === 'Verkeersbord (alle typen)')!;
    expect(bord).toMatchObject({ prijs: 10, richtprijs: false });
    expect(eigen.totaal).toBeGreaterThan(k.totaal);
  });
  it('maakt de offerte uit lengte en knelpunten met btw', () => {
    const o = traceOfferte(p, null, STANDAARD_INSTELLINGEN, { perKilometer: 400, perKnelpunt: 50 }, '2027-01-04');
    const km = Math.round(p.trace.verwerking!.lengte / 10) / 100;
    expect(o.regels[0]).toMatchObject({ aantal: km, prijs: 400 });
    expect(o.regels[1]).toMatchObject({ aantal: p.knelpunten.length, prijs: 50 });
    expect(o.subtotaal).toBeCloseTo(km * 400 + p.knelpunten.length * 50, 1);
    expect(o.totaal).toBeCloseTo(o.subtotaal * 1.21, 1);
    expect(o).toMatchObject({ nummer: 'OFF-TP2027-001', geldigTot: '2027-02-03' });
  });
});

describe('tracé uit punten van een PDF', () => {
  // hoofdweg langs de x-as in twee wegvakken, met een zijstraat naar het zuiden op x=500
  const a = { ...wegvak(0, 500), jteBegin: 1, jteEind: 2 }, b = { ...wegvak(500, 1000), jteBegin: 2, jteEind: 3 };
  const z = { ...wegvak(0, 1, { straat: 'Zijstraat' }), lijn: [[X0 + 500, Y0], [X0 + 500, Y0 - 300]] as XY[], jteBegin: 2, jteEind: 4 };
  const net = [a, b, z];
  it('vindt de kruising van twee straten en de route langs de weg', () => {
    expect(kruisingVan(net, 'teststraat', 'Zijstraat', null)).toEqual([X0 + 500, Y0]);
    expect(kruisingVan(net, 'Teststraat', 'Onbekend', null)).toBeNull();
    const r = routeLangsWeg(net, [X0 + 100, Y0 + 5], [X0 + 500, Y0 - 200])!;
    expect(r[0]).toEqual([X0 + 100, Y0]);
    expect(r[r.length - 1]).toEqual([X0 + 500, Y0 - 200]);
    expect(r.some((p) => p[0] === X0 + 500 && p[1] === Y0)).toBe(true);
    expect(routeLangsWeg(net, [X0 + 100, Y0], [X0 + 400, Y0])).toEqual([[X0 + 100, Y0], [X0 + 400, Y0]]);
    expect(routeLangsWeg(net, [X0 + 100, Y0 + 900], [X0 + 400, Y0])).toBeNull(); // te ver van de weg
  });
  it('maakt een lijn langs de weg, verschoven naar de opgegeven zijde, en meldt wat onzeker is', async () => {
    const punt = (straat: string, kruisendeStraat: string | null, huisnummer: string | null) => ({ straat, kruisendeStraat, huisnummer, plaats: 'Testdorp', toelichting: '' });
    const g: GelezenPdf['trace'] = { punten: [punt('Teststraat', null, '1'), punt('Teststraat', 'Zijstraat', null), punt('Zijstraat', null, '20')], boringen: [], zekerheid: 'middel', toelichting: 'lijn op de kaart' };
    const zoek = async (q: string, type: 'adres' | 'weg'): Promise<XY | null> => (type === 'weg' ? [X0 + 500, Y0] : q.startsWith('Teststraat 1 ') ? [X0 + 100, Y0 + 8] : [X0 + 508, Y0 - 250]);
    const r = await lijnUitPunten(g, 'rechts', 4, zoek, async () => net);
    expect(r.meldingen[0]).toContain('zekerheid middel');
    expect(r.lijn.length).toBeGreaterThanOrEqual(3);
    // rechts van de tekenrichting (oost): 4 m ten zuiden van de wegas
    const eerste = r.lijn[0], verwacht = naarWGS([X0 + 100, Y0 - 4]);
    expect(eerste[0]).toBeCloseTo(verwacht[0], 5);
    expect(eerste[1]).toBeCloseTo(verwacht[1], 5);
    await expect(lijnUitPunten({ ...g, punten: [g.punten[0]] }, 'rechts', 4, zoek, async () => net)).rejects.toThrow('geen tracé af te leiden');
  });
  void rechteWeg;
});
