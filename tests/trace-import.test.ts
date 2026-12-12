import { describe, expect, it } from 'vitest';
import { importeerTrace, ImportFout, lengteWGS, naarRD } from '../src/core';

// Vaste testgeometrie: een lijn van 300 m in RD bij Zwolle.
const RD = [[202000, 502000], [202100, 502000], [202100, 502200]];

describe('import van een tracé', () => {
  it('leest GeoJSON in RD en rekent om naar WGS84', () => {
    const r = importeerTrace(JSON.stringify({ type: 'Feature', geometry: { type: 'LineString', coordinates: RD } }), 'trace.geojson');
    expect(r.formaat).toBe('geojson');
    expect(lengteWGS(r.lijn)).toBeCloseTo(300, 0);
    expect(naarRD(r.lijn[0])[0]).toBeCloseTo(202000, 0);
    expect(r.meldingen.join(' ')).toContain('RD New');
  });

  it('leest GeoJSON in WGS84 en slaat punten over', () => {
    const fc = { type: 'FeatureCollection', features: [
      { type: 'Feature', geometry: { type: 'Point', coordinates: [6.1, 52.5] } },
      { type: 'Feature', geometry: { type: 'LineString', coordinates: [[6.1, 52.5], [6.101, 52.5]] } },
    ] };
    const r = importeerTrace(JSON.stringify(fc), 'x.json');
    expect(r.lijn).toHaveLength(2);
    expect(r.meldingen.join(' ')).toContain('overgeslagen');
  });

  it('rijgt losse stukken in willekeurige volgorde en richting aan elkaar', () => {
    const stukken = [[[202100, 502000], [202100, 502200]], [[202100, 502000], [202000, 502000]], [[202100, 502210], [202300, 502210]]];
    const r = importeerTrace(JSON.stringify({ type: 'MultiLineString', coordinates: stukken }), 'x.geojson');
    expect(lengteWGS(r.lijn)).toBeCloseTo(100 + 200 + 10 + 200, 0);
    expect(r.meldingen.join(' ')).toContain('aan elkaar geregen');
  });

  it('weigert losse stukken met een groot gat in plaats van te gokken', () => {
    const stukken = [[[202000, 502000], [202100, 502000]], [[202500, 502000], [202600, 502000]]];
    expect(() => importeerTrace(JSON.stringify({ type: 'MultiLineString', coordinates: stukken }), 'x.geojson')).toThrow(/niet op elkaar aansluiten/);
  });

  it('leest KML', () => {
    const kml = '<?xml version="1.0"?><kml><Document><Placemark><LineString><coordinates>6.1,52.5,0 6.101,52.5,0\n6.102,52.501,0</coordinates></LineString></Placemark></Document></kml>';
    const r = importeerTrace(kml, 'trace.kml');
    expect(r.formaat).toBe('kml');
    expect(r.lijn).toEqual([[6.1, 52.5], [6.101, 52.5], [6.102, 52.501]]);
  });

  it('leest DXF met LWPOLYLINE, POLYLINE en LINE', () => {
    const lw = ['0', 'LWPOLYLINE', '8', 'TRACE', '90', '2', '70', '0', '10', '202000', '20', '502000', '10', '202100', '20', '502000'];
    const pl = ['0', 'POLYLINE', '8', 'TRACE', '66', '1', '0', 'VERTEX', '10', '202100.0', '20', '502000.0', '0', 'VERTEX', '10', '202100.0', '20', '502200.0', '0', 'SEQEND'];
    const ln = ['0', 'LINE', '8', 'TRACE', '10', '202100', '20', '502200', '11', '202300', '21', '502200'];
    const dxf = ['0', 'SECTION', '2', 'ENTITIES', ...lw, ...pl, ...ln, '0', 'ARC', '10', '1', '20', '1', '0', 'ENDSEC', '0', 'EOF'].join('\n');
    const r = importeerTrace(dxf, 'trace.dxf');
    expect(r.formaat).toBe('dxf');
    expect(lengteWGS(r.lijn)).toBeCloseTo(500, 0);
    expect(r.meldingen.join(' ')).toContain('boog/spline');
  });

  it('geeft een duidelijke fout bij onbekende coördinaten of een leeg bestand', () => {
    expect(() => importeerTrace(JSON.stringify({ type: 'LineString', coordinates: [[1, 2], [3, 4]] }), 'x.geojson')).toThrow(ImportFout);
    expect(() => importeerTrace('{"type":"FeatureCollection","features":[]}', 'x.geojson')).toThrow(/Geen lijn/);
    expect(() => importeerTrace('hallo', 'x.txt')).toThrow(/niet herkend/);
  });
});
