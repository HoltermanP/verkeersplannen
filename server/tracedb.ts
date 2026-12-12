// Tabellen en opslagfuncties voor tracéplannen, gebruikers en de beslistabel.
// Bewust in een eigen bestand: de bestaande tabellen voor losse verkeersplannen blijven ongemoeid.
import type { Brondata } from '../src/core/trace/brondata';
import type { AuditRegel, BeslistabelVersie, Knelpunt, Prijsinstelling, Trace, TraceFase, Wegvak } from '../src/core/trace/types';
import { db, nu } from './db';

db.exec(`
  CREATE TABLE IF NOT EXISTS gebruikers (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, naam TEXT NOT NULL, rollen TEXT NOT NULL, hash TEXT NOT NULL, actief INTEGER NOT NULL DEFAULT 1, aangemaakt TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessies (token TEXT PRIMARY KEY, gebruiker_id TEXT NOT NULL, verloopt TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS traces (id TEXT PRIMARY KEY, data TEXT NOT NULL, gewijzigd TEXT NOT NULL, gearchiveerd TEXT);
  CREATE TABLE IF NOT EXISTS trace_wegvakken (id TEXT PRIMARY KEY, trace_id TEXT NOT NULL, volgorde INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS trace_knelpunten (id TEXT PRIMARY KEY, trace_id TEXT NOT NULL, volgorde INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS trace_fasen (id TEXT PRIMARY KEY, trace_id TEXT NOT NULL, volgorde INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS trace_wegvakken_trace ON trace_wegvakken (trace_id);
  CREATE INDEX IF NOT EXISTS trace_knelpunten_trace ON trace_knelpunten (trace_id);
  CREATE INDEX IF NOT EXISTS trace_fasen_trace ON trace_fasen (trace_id);
  CREATE TABLE IF NOT EXISTS beslistabel_versies (versie INTEGER PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, trace_id TEXT NOT NULL, op TEXT NOT NULL, door TEXT NOT NULL, naam TEXT NOT NULL, actie TEXT NOT NULL, onderwerp TEXT NOT NULL, oud TEXT, nieuw TEXT, toelichting TEXT NOT NULL DEFAULT '');
  CREATE INDEX IF NOT EXISTS audit_log_trace ON audit_log (trace_id);
  CREATE TABLE IF NOT EXISTS review_tijd (trace_id TEXT NOT NULL, soort TEXT NOT NULL, onderwerp_id TEXT NOT NULL, gebruiker TEXT NOT NULL, seconden REAL NOT NULL DEFAULT 0, bijgewerkt TEXT NOT NULL, PRIMARY KEY (trace_id, soort, onderwerp_id, gebruiker));
  CREATE TABLE IF NOT EXISTS trace_brondata (trace_id TEXT PRIMARY KEY, sleutel TEXT NOT NULL, data TEXT NOT NULL, opgehaald TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS trace_instellingen (sleutel TEXT PRIMARY KEY, data TEXT NOT NULL, gewijzigd TEXT NOT NULL);
`);

type Deel = 'trace_wegvakken' | 'trace_knelpunten' | 'trace_fasen';

/** perTrace: de id is alleen binnen een tracé uniek (fasen heten naar hun week), dus de sleutel in de tabel krijgt het tracé erbij. */
function delen<T extends { id: string }>(tabel: Deel, perTrace = false) {
  return {
    van(traceId: string): T[] {
      return (db.prepare(`SELECT data FROM ${tabel} WHERE trace_id = ? ORDER BY volgorde`).all(traceId) as { data: string }[]).map((r) => JSON.parse(r.data));
    },
    een(id: string): T | undefined {
      const r = db.prepare(`SELECT data FROM ${tabel} WHERE id = ?`).get(id) as { data: string } | undefined;
      return r ? JSON.parse(r.data) : undefined;
    },
    vervang(traceId: string, rijen: T[]) {
      db.prepare(`DELETE FROM ${tabel} WHERE trace_id = ?`).run(traceId);
      const ins = db.prepare(`INSERT INTO ${tabel} (id, trace_id, volgorde, data) VALUES (?, ?, ?, ?)`);
      rijen.forEach((r, i) => ins.run(perTrace ? `${traceId}/${r.id}` : r.id, traceId, i, JSON.stringify(r)));
    },
    bewaar(r: T) {
      db.prepare(`UPDATE ${tabel} SET data = ? WHERE id = ?`).run(JSON.stringify(r), r.id);
    },
  };
}

export const wegvakken = delen<Wegvak>('trace_wegvakken');
export const knelpunten = delen<Knelpunt>('trace_knelpunten');
export const fasen = delen<TraceFase>('trace_fasen', true);

export const traces = {
  alle(): Trace[] {
    return (db.prepare('SELECT data FROM traces WHERE gearchiveerd IS NULL ORDER BY gewijzigd DESC').all() as { data: string }[]).map((r) => JSON.parse(r.data));
  },
  een(id: string): Trace | undefined {
    const r = db.prepare('SELECT data FROM traces WHERE id = ?').get(id) as { data: string } | undefined;
    return r ? JSON.parse(r.data) : undefined;
  },
  bewaar(t: Trace): Trace {
    t.gewijzigd = nu();
    db.prepare('INSERT INTO traces (id, data, gewijzigd) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, gewijzigd = excluded.gewijzigd').run(t.id, JSON.stringify(t), t.gewijzigd);
    return t;
  },
  /** Niets wordt definitief verwijderd: een tracé gaat naar het archief. */
  archiveer(id: string) {
    db.prepare('UPDATE traces SET gearchiveerd = ? WHERE id = ?').run(nu(), id);
  },
};

export function transactie<T>(f: () => T): T {
  db.exec('BEGIN');
  try {
    const r = f();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// ---------- Audit ----------
export function log(traceId: string, wie: { id: string; naam: string }, actie: string, onderwerp: string, oud: unknown = null, nieuw: unknown = null, toelichting = '') {
  db.prepare('INSERT INTO audit_log (trace_id, op, door, naam, actie, onderwerp, oud, nieuw, toelichting) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(traceId, nu(), wie.id, wie.naam, actie, onderwerp, oud === null ? null : JSON.stringify(oud), nieuw === null ? null : JSON.stringify(nieuw), toelichting);
}
export function auditVan(traceId: string): AuditRegel[] {
  return (db.prepare('SELECT * FROM audit_log WHERE trace_id = ? ORDER BY id DESC').all(traceId) as Record<string, string | number | null>[]).map((r) => ({
    id: r.id as number, traceId: r.trace_id as string, op: r.op as string, door: r.door as string, naam: r.naam as string, actie: r.actie as string, onderwerp: r.onderwerp as string,
    oud: r.oud ? JSON.parse(r.oud as string) : null, nieuw: r.nieuw ? JSON.parse(r.nieuw as string) : null, toelichting: (r.toelichting as string) ?? '',
  }));
}

// ---------- Reviewtijd ----------
export function telReviewtijd(traceId: string, soort: 'wegvak' | 'knelpunt', onderwerpId: string, gebruiker: string, seconden: number) {
  db.prepare(`INSERT INTO review_tijd (trace_id, soort, onderwerp_id, gebruiker, seconden, bijgewerkt) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(trace_id, soort, onderwerp_id, gebruiker) DO UPDATE SET seconden = seconden + excluded.seconden, bijgewerkt = excluded.bijgewerkt`).run(traceId, soort, onderwerpId, gebruiker, seconden, nu());
}
export function reviewtijdVan(traceId: string) {
  return db.prepare('SELECT soort, onderwerp_id AS onderwerpId, gebruiker, seconden FROM review_tijd WHERE trace_id = ?').all(traceId) as { soort: 'wegvak' | 'knelpunt'; onderwerpId: string; gebruiker: string; seconden: number }[];
}

// ---------- Beslistabel ----------
export const beslistabel = {
  versies(): BeslistabelVersie[] {
    return (db.prepare('SELECT data FROM beslistabel_versies ORDER BY versie DESC').all() as { data: string }[]).map((r) => JSON.parse(r.data));
  },
  versie(n: number): BeslistabelVersie | undefined {
    const r = db.prepare('SELECT data FROM beslistabel_versies WHERE versie = ?').get(n) as { data: string } | undefined;
    return r ? JSON.parse(r.data) : undefined;
  },
  laatste(): BeslistabelVersie | undefined {
    const r = db.prepare('SELECT data FROM beslistabel_versies ORDER BY versie DESC LIMIT 1').get() as { data: string } | undefined;
    return r ? JSON.parse(r.data) : undefined;
  },
  bewaar(v: BeslistabelVersie) {
    db.prepare('INSERT INTO beslistabel_versies (versie, data) VALUES (?, ?) ON CONFLICT(versie) DO UPDATE SET data = excluded.data').run(v.versie, JSON.stringify(v));
  },
};

// ---------- Instellingen ----------
export const PRIJS_STANDAARD: Prijsinstelling = { perKilometer: 0, perKnelpunt: 0 };
export function instelling<T>(sleutel: string, standaard: T): T {
  const r = db.prepare('SELECT data FROM trace_instellingen WHERE sleutel = ?').get(sleutel) as { data: string } | undefined;
  return r ? { ...standaard, ...JSON.parse(r.data) } : standaard;
}
export function zetInstelling(sleutel: string, waarde: unknown) {
  db.prepare('INSERT INTO trace_instellingen (sleutel, data, gewijzigd) VALUES (?, ?, ?) ON CONFLICT(sleutel) DO UPDATE SET data = excluded.data, gewijzigd = excluded.gewijzigd').run(sleutel, JSON.stringify(waarde), nu());
}

// ---------- Opgehaalde brondata per tracé ----------
// Bewaard zodat een andere methode per kruising of een override opnieuw kan worden doorgerekend zonder de bronnen
// opnieuw te bevragen, en zodat vaststaat op welke gegevens het plan is gemaakt.
export const brondata = {
  van(traceId: string, sleutel: string): Brondata | undefined {
    const r = db.prepare('SELECT data FROM trace_brondata WHERE trace_id = ? AND sleutel = ?').get(traceId, sleutel) as { data: string } | undefined;
    return r ? JSON.parse(r.data) : undefined;
  },
  bewaar(traceId: string, sleutel: string, d: Brondata) {
    db.prepare('INSERT INTO trace_brondata (trace_id, sleutel, data, opgehaald) VALUES (?, ?, ?, ?) ON CONFLICT(trace_id) DO UPDATE SET sleutel = excluded.sleutel, data = excluded.data, opgehaald = excluded.opgehaald').run(traceId, sleutel, JSON.stringify(d), d.opgehaald);
  },
};
