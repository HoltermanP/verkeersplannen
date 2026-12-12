import { describe, expect, it } from 'vitest';
import { isExtern, isPubliek } from '../server/toegang';
import { klantPubliek, linkVerlopen, schoneIntake, schoonWerkvak } from '../server/intake';
import { legeIntake } from '../src/core';

describe('toegang: alleen de intake is van buiten bereikbaar', () => {
  const lokaal = { ip: '127.0.0.1', headers: { host: 'localhost:5173' } };
  it('herkent verzoeken van de eigen computer', () => {
    expect(isExtern(lokaal)).toBe(false);
    expect(isExtern({ ip: '::1', headers: { host: '127.0.0.1:5174' } })).toBe(false);
  });
  it('ziet een ander IP, een tunnel en een vreemde hostnaam als extern', () => {
    expect(isExtern({ ip: '192.168.1.20', headers: { host: 'localhost:5173' } })).toBe(true);
    expect(isExtern({ ...lokaal, headers: { host: 'localhost:5173', 'x-forwarded-for': '8.8.8.8' } })).toBe(true);
    expect(isExtern({ ip: '127.0.0.1', headers: { host: 'abc.trycloudflare.com' } })).toBe(true);
    expect(isExtern({ ip: '127.0.0.1', headers: {} })).toBe(true);
  });
  it('laat van buiten alleen de webapp en de intake toe', () => {
    expect(isPubliek('/intake/abc')).toBe(true);
    expect(isPubliek('/assets/index.js')).toBe(true);
    expect(isPubliek('/api/intake/abc')).toBe(true);
    expect(isPubliek('/api/projecten')).toBe(false);
    expect(isPubliek('/api/facturen?project=1')).toBe(false);
  });
});

describe('intake van de klant', () => {
  const basis = legeIntake('huisaansluiting-trottoir', '2026-12-12');
  it('neemt alleen bekende velden van het juiste type over', () => {
    const uit = schoneIntake(basis, { omschrijving: 'Kabel leggen', duurWerkdagen: '5', werkvakBreedte: 2, vreemd: 'x', flexibiliteit: { nachtwerk: true, hack: 1 }, zijde: 'boven', startdatum: 'morgen' });
    expect(uit.omschrijving).toBe('Kabel leggen');
    expect(uit.werkvakBreedte).toBe(2);
    expect(uit.duurWerkdagen).toBe(basis.duurWerkdagen);
    expect(uit.flexibiliteit.nachtwerk).toBe(true);
    expect('vreemd' in uit).toBe(false);
    expect('hack' in uit.flexibiliteit).toBe(false);
    expect(uit.zijde).toBe(basis.zijde);
    expect(uit.startdatum).toBe(basis.startdatum);
  });
  it('accepteert alleen een lijn binnen Nederland als werkvak', () => {
    expect(schoonWerkvak([[6.1, 52.5], [6.101, 52.5]])).toHaveLength(2);
    expect(schoonWerkvak([[6.1, 52.5]])).toBeNull();
    expect(schoonWerkvak([[0, 0], [1, 1]])).toBeNull();
    expect(schoonWerkvak('lijn')).toBeNull();
  });
  it('geeft en neemt geen interne notities van de klant', () => {
    const k = klantPubliek({ bedrijf: 'Aannemer BV', notities: 'betaalt laat', brl9101: true } as never);
    expect(k.bedrijf).toBe('Aannemer BV');
    expect(k.brl9101).toBe(true);
    expect('notities' in k).toBe(false);
  });
  it('laat een link na 30 dagen verlopen', () => {
    const nu = Date.parse('2027-02-01T00:00:00Z');
    expect(linkVerlopen('2027-01-15T00:00:00Z', nu)).toBe(false);
    expect(linkVerlopen('2026-12-15T00:00:00Z', nu)).toBe(true);
  });
});
