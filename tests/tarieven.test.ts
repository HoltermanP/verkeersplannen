import { describe, expect, it } from 'vitest';
import {
  bepaalComplexiteit, factuurOnvolledig, legeIntake, legeOmgeving, STANDAARD_INSTELLINGEN, stelFactuurOp, vulInstellingenAan, vulSchattingenAan, werkPlanUit,
  type Fase, type Omgeving, type Project,
} from '../src/core';

const VANDAAG = '2026-12-11';
const h = <T,>(waarde: T) => ({ waarde, bron: 'handmatig' as const });

function fase(naam: string, positie: Fase['positie'], auto?: string): Fase {
  return { id: naam, naam, werkvak: [[5.9, 52.9], [5.9003, 52.9]], positie, zijde: 'rechts', werkvakBreedte: 1.2, keuze: auto ? { auto } : {}, symbolenVergrendeld: false, symbolen: [], omleiding: [] };
}
const basis = vulSchattingenAan(legeOmgeving());
function project(fasen: Fase[], omg: Partial<Omgeving> = {}, over: Partial<Project> = {}): Project {
  return {
    id: 'p', klantId: 'k', naam: 'Dorpsstraat', projectnummer: 'VP2026-001', status: 'in uitwerking', aangemaakt: VANDAAG, gewijzigd: VANDAAG, opsteller: 'PH',
    intake: { ...legeIntake('huisaansluiting-trottoir', VANDAAG), startdatum: '2027-03-01' },
    omgeving: { ...basis, profiel: { ...basis.profiel, trottoirBreedte: h(4) }, wegbeheerder: h({ soort: 'G' as const, naam: 'Zwolle' }), ...omg },
    fasen, versies: [{ nummer: 1, datum: VANDAAG, omschrijving: 'Eerste opzet' }], ...over,
  };
}
const klant = { id: 'k', bedrijf: 'Aannemer BV', contactpersoon: 'J. Jansen', telefoon: '', calamiteitennummer: '', email: 'info@example.nl', brl9101: true, adres: 'Kade 1', postcodePlaats: '8000 AA Zwolle' };
const klasse = (p: Project) => bepaalComplexiteit(werkPlanUit(p, null, {}, VANDAAG));
const factuur = (p: Project, inst = STANDAARD_INSTELLINGEN) => stelFactuurOp(p, klant, werkPlanUit(p, klant, {}, VANDAAG), inst, VANDAAG);

describe('complexiteit', () => {
  it('werk in het trottoir zonder gevolgen voor de rijbaan is klasse A', () => {
    const p = project([fase('1', 'trottoir')]);
    expect(werkPlanUit(p, null, {}, VANDAAG).fasen[0].keuze.auto).toBe('A0');
    expect(klasse(p).klasse).toBe('A');
  });
  it('de automaatregel bepaalt de basisklasse', () => {
    expect(klasse(project([fase('1', 'rijbaan', 'A2')])).klasse).toBe('B');
    expect(klasse(project([fase('1', 'rijbaan', 'A3')])).klasse).toBe('C');
    expect(klasse(project([fase('1', 'rijbaan', 'A6')])).klasse).toBe('C');
  });
  it('een verzwarende omstandigheid tilt één klasse op, nooit meer', () => {
    const provincie = { wegbeheerder: h({ soort: 'P' as const, naam: 'Overijssel' }) };
    expect(klasse(project([fase('1', 'trottoir')], provincie)).klasse).toBe('B');
    const zwaar = klasse(project([fase('1', 'rijbaan', 'A6')], { ...provincie, busroute: h(true), wegcategorie: h('gebiedsontsluitingsweg' as const) }));
    expect(zwaar.klasse).toBe('D');
    expect(zwaar.redenen.filter((r) => r.includes('één klasse zwaarder'))).toHaveLength(3);
    // busroute telt alleen bij een afsluiting
    expect(klasse(project([fase('1', 'rijbaan', 'A2')], { busroute: h(true) })).klasse).toBe('B');
  });
  it('de zwaarste fase bepaalt de klasse van het project', () => {
    const r = klasse(project([fase('1', 'trottoir'), fase('2', 'rijbaan', 'A6')]));
    expect(r.klasse).toBe('C');
    expect(r.perFase.map((x) => x.klasse)).toEqual(['A', 'C']);
  });
});

describe('factuur', () => {
  it('rekent het vaste tarief met btw', () => {
    const f = factuur(project([fase('1', 'trottoir')]));
    expect(f.regels).toHaveLength(1);
    expect(f).toMatchObject({ klasse: 'A', subtotaal: 195, btw: 40.95, totaal: 235.95, datum: VANDAAG, vervaldatum: '2027-01-10', status: 'concept' });
    expect(factuurOnvolledig(f)).toEqual(['eigen bedrijfsnaam', 'eigen adres', 'eigen postcode en plaats', 'eigen KvK-nummer', 'eigen btw-nummer', 'eigen IBAN']);
  });
  it('extra fasen, spoed, bewonersbrief en revisies komen als aparte regels', () => {
    const p = project([fase('1', 'trottoir'), fase('2', 'rijbaan', 'A6'), fase('3', 'rijbaan', 'A6')], {}, {
      facturatie: { bewonersbrieven: 2, spoed: true, referentie: 'PO-77' },
      versies: [1, 2, 3, 4].map((nummer) => ({ nummer, datum: VANDAAG, omschrijving: '' })),
    });
    const f = factuur(p);
    // C 695 + extra fase A 40% van 195 = 78 + extra fase C 40% van 695 = 278 → plan 1051
    expect(f.regels.map((r) => r.bedrag)).toEqual([695, 78, 278, 262.75, 90, 150]);
    expect(f.subtotaal).toBe(1553.75);
    expect(f.btw).toBe(326.29);
    expect(f.totaal).toBe(1880.04);
    expect(f.referentie).toBe('PO-77');
  });
  it('spoed wordt voorgesteld als de start binnen de aanvraagtermijn ligt en is uit te zetten', () => {
    const vroeg = project([fase('1', 'trottoir')]);
    vroeg.intake.startdatum = '2026-12-14';
    expect(factuur(vroeg).regels.map((r) => r.bedrag)).toEqual([195, 48.75]);
    expect(factuur({ ...vroeg, facturatie: { spoed: false } }).regels).toHaveLength(1);
  });
  it('een handmatige klasse gaat voor het voorstel', () => {
    const f = factuur(project([fase('1', 'trottoir')], {}, { facturatie: { klasse: 'D' } }));
    expect(f).toMatchObject({ klasse: 'D', klasseHandmatig: true, subtotaal: 1250 });
  });
  it('opgeslagen instellingen worden aangevuld met de voorstellen', () => {
    const inst = vulInstellingenAan({ tarieven: [{ ...STANDAARD_INSTELLINGEN.tarieven[0], bedrag: 225 }], toeslagen: { ...STANDAARD_INSTELLINGEN.toeslagen, spoedPercentage: 50 } });
    expect(inst.tarieven.map((t) => t.bedrag)).toEqual([225, 345, 695, 1250]);
    expect(inst.btwPercentage).toBe(21);
    expect(factuur(project([fase('1', 'trottoir')]), inst).subtotaal).toBe(225);
    expect(vulInstellingenAan({})).toEqual(STANDAARD_INSTELLINGEN);
  });
});
