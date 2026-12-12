import { describe, expect, it, vi } from 'vitest';
import { legeIntake, legeOmgeving, vulSchattingenAan, werkPlanUit, type Project } from '../src/core';

// de kaartbibliotheek werkt alleen in een browser; voorblad en tekstpagina's hebben hem niet nodig
vi.mock('maplibre-gl', () => ({ Map: class {}, LngLatBounds: class {} }));

describe('verkeersplan als PDF', () => {
  it('maakt voorblad en tekstpagina\'s voor een project zonder getekend werkvak', async () => {
    const { maakVerkeersplanPdf } = await import('../src/web/pdf');
    const V = '2026-12-12';
    const project: Project = {
      id: 'p', klantId: null, naam: 'Proefproject', projectnummer: 'P-1', status: 'intake', aangemaakt: V, gewijzigd: V, opsteller: 'Ingenieur',
      intake: { ...legeIntake('huisaansluiting-trottoir', V), startdatum: '2027-03-01', omschrijving: 'Aansluiting leggen' },
      omgeving: vulSchattingenAan({ ...legeOmgeving(), straatnaam: { waarde: 'Dorpsstraat', bron: 'open data' } }),
      fasen: [{ id: 'f', naam: '1', werkvak: [], positie: 'rijbaan', zijde: 'rechts', werkvakBreedte: 1.5, keuze: {}, symbolenVergrendeld: false, symbolen: [], omleiding: [] }],
      versies: [],
    };
    const klant = { id: 'k', bedrijf: 'Aannemer BV', contactpersoon: 'J. Jansen', telefoon: '010-1234567', calamiteitennummer: '06-12345678', email: 'info@example.nl', brl9101: true };
    const blob = await maakVerkeersplanPdf(project, klant, werkPlanUit(project, klant, {}, V), { ondergrond: 'bgt', metBestaand: false });
    const tekst = Buffer.from(await blob.arrayBuffer()).toString('latin1');
    expect(tekst.startsWith('%PDF')).toBe(true);
    expect((tekst.match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThanOrEqual(4);
  });
});
