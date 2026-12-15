// Routes voor tracéplannen.
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { lengteWGS } from '../src/core/geo';
import { standaardInvoer, type KruisingMethode, type Trace, type TraceInvoer } from '../src/core/trace/types';
import type { LngLat } from '../src/core/types';
import { ik } from './ik';
import { nu } from './db';
import { auditVan, fasen, knelpunten, log, traces, transactie, wegvakken } from './tracedb';

export const MAX_TRACE_KM = 25;

export function controleerLijn(lijn: unknown): string | null {
  if (!Array.isArray(lijn) || lijn.length < 2) return 'Het tracé moet een lijn van minstens twee punten zijn.';
  if (!lijn.every((p) => Array.isArray(p) && p.length >= 2 && p[0] > 3 && p[0] < 7.5 && p[1] > 50.5 && p[1] < 53.8)) return 'Het tracé ligt (deels) buiten Nederland of heeft ongeldige coördinaten.';
  const l = lengteWGS(lijn as LngLat[]);
  if (l < 20) return 'Het tracé is korter dan 20 m.';
  if (l > MAX_TRACE_KM * 1000) return `Het tracé is ${(l / 1000).toFixed(1)} km; maximaal ${MAX_TRACE_KM} km per tracéplan. Splits het in delen.`;
  return null;
}

export function controleerInvoer(i: TraceInvoer): string | null {
  const pos = (n: unknown) => typeof n === 'number' && isFinite(n) && n > 0;
  if (!pos(i.sleufBreedte) || i.sleufBreedte > 5) return 'Sleufbreedte moet tussen 0 en 5 m liggen.';
  if (i.werkruimte !== undefined && (typeof i.werkruimte !== 'number' || !(i.werkruimte >= 0) || i.werkruimte > 10)) return 'Werkruimte naast de sleuf moet tussen 0 en 10 m liggen.';
  if (!pos(i.dagproductie)) return 'Dagproductie moet groter dan 0 zijn.';
  if (!pos(i.maxWerkvakLengte)) return 'Maximale werkvaklengte moet groter dan 0 zijn.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.startdatum)) return 'Startdatum ontbreekt of is ongeldig.';
  if (!['links', 'rechts'].includes(i.zijde)) return 'Kies de zijde van de weg.';
  for (const [veld, max] of [['perskuipLengte', 20], ['ontvangstkuipLengte', 20], ['kuipBreedte', 10]] as const) {
    if (i[veld] !== undefined && (!pos(i[veld]) || i[veld]! > max)) return `De maten van de pers- en ontvangstkuip moeten groter dan 0 zijn (lengte tot 20 m, breedte tot 10 m).`;
  }
  return null;
}

/** Het hele plan zoals de webapp het toont. */
export function planVan(id: string) {
  const trace = traces.een(id);
  if (!trace) return null;
  return { trace, wegvakken: wegvakken.van(id), knelpunten: knelpunten.van(id), fasen: fasen.van(id) };
}

export function registreerTrace(app: FastifyInstance) {
  app.get('/api/traces', async (req, rep) => {
    return traces.alle().map((t) => ({ id: t.id, naam: t.naam, projectnummer: t.projectnummer, gewijzigd: t.gewijzigd, opsteller: t.opsteller.naam, lengte: t.lijn.length >= 2 ? Math.round(lengteWGS(t.lijn)) : 0, startdatum: t.invoer.startdatum }));
  });

  app.post<{ Body: { naam: string; klantId?: string | null } }>('/api/traces', async (req, rep) => {
    const g = ik();
    const naam = String(req.body?.naam ?? '').trim();
    if (!naam) return rep.code(400).send({ fout: 'Geef het tracéplan een naam.' });
    const jaar = new Date().getFullYear();
    const t: Trace = {
      id: randomUUID(), naam, projectnummer: `TP${jaar}-${String(traces.alle().length + 1).padStart(3, '0')}`, klantId: req.body.klantId ?? null,
      aangemaakt: nu(), gewijzigd: nu(), opsteller: { id: g.id, naam: g.naam }, lijn: [], invoer: standaardInvoer(), methodes: {},
    };
    traces.bewaar(t);
    log(t.id, g, 'aangemaakt', 'tracéplan', null, { naam });
    return t;
  });

  app.get<{ Params: { id: string } }>('/api/traces/:id', async (req, rep) => {
    return planVan(req.params.id) ?? rep.code(404).send({ fout: 'Tracéplan niet gevonden.' });
  });

  // Wijzigen van naam, tracé, projectgegevens en methodes per kruising.
  interface Wijziging { naam?: string; klantId?: string | null; omschrijving?: string; lijn?: LngLat[]; bron?: Trace['bron']; invoer?: TraceInvoer; methodes?: Record<string, KruisingMethode> }
  app.put<{ Params: { id: string }; Body: Wijziging }>('/api/traces/:id', async (req, rep) => {
    const g = ik();
    const t = traces.een(req.params.id);
    if (!t) return rep.code(404).send({ fout: 'Tracéplan niet gevonden.' });
    const b = req.body ?? {};
    return transactie(() => {
      if (b.naam !== undefined && b.naam.trim() && b.naam !== t.naam) { log(t.id, g, 'gewijzigd', 'naam', t.naam, b.naam); t.naam = b.naam.trim(); }
      if (b.klantId !== undefined) t.klantId = b.klantId;
      if (b.omschrijving !== undefined) t.omschrijving = String(b.omschrijving).slice(0, 2000);
      if (b.invoer) {
        const fout = controleerInvoer(b.invoer);
        if (fout) return rep.code(400).send({ fout });
        if (JSON.stringify(b.invoer) !== JSON.stringify(t.invoer)) log(t.id, g, 'gewijzigd', 'projectgegevens', t.invoer, b.invoer);
        t.invoer = { ...standaardInvoer(), ...b.invoer };
      }
      if (b.methodes) {
        if (JSON.stringify(b.methodes) !== JSON.stringify(t.methodes)) log(t.id, g, 'gewijzigd', 'methode per wegkruising', t.methodes, b.methodes);
        t.methodes = b.methodes;
      }
      if (b.lijn) {
        const fout = controleerLijn(b.lijn);
        if (fout) return rep.code(400).send({ fout });
        if (JSON.stringify(b.lijn) !== JSON.stringify(t.lijn)) {
          log(t.id, g, t.lijn.length ? 'tracé vervangen' : 'tracé ingevoerd', 'tracé', t.lijn.length ? { punten: t.lijn.length, lengte: Math.round(lengteWGS(t.lijn)) } : null, { punten: b.lijn.length, lengte: Math.round(lengteWGS(b.lijn)), bestand: b.bron?.bestand ?? 'getekend op de kaart' });
          t.lijn = b.lijn;
          t.bron = b.bron;
          // een ander tracé maakt de eerdere verwerking ongeldig
          t.verwerking = undefined;
          t.methodes = {};
          wegvakken.vervang(t.id, []);
          knelpunten.vervang(t.id, []);
          fasen.vervang(t.id, []);
        }
      }
      traces.bewaar(t);
      return planVan(t.id);
    });
  });

  app.delete<{ Params: { id: string } }>('/api/traces/:id', async (req, rep) => {
    const g = ik();
    if (!traces.een(req.params.id)) return rep.code(404).send({ fout: 'Tracéplan niet gevonden.' });
    traces.archiveer(req.params.id);
    log(req.params.id, g, 'gearchiveerd', 'tracéplan');
    return { ok: true };
  });

  app.get<{ Params: { id: string } }>('/api/traces/:id/audit', async (req, rep) => {
    return auditVan(req.params.id);
  });
}
