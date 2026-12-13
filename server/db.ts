import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const DB_PAD = resolve(process.env.VP_DATABASE ?? 'data/verkeersplannen.db');
mkdirSync(dirname(DB_PAD), { recursive: true });

export const db = new DatabaseSync(DB_PAD);
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS klanten (id TEXT PRIMARY KEY, data TEXT NOT NULL, gewijzigd TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS projecten (id TEXT PRIMARY KEY, data TEXT NOT NULL, gewijzigd TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS intake_links (token TEXT PRIMARY KEY, project_id TEXT NOT NULL, aangemaakt TEXT NOT NULL, ingevuld TEXT);
  CREATE TABLE IF NOT EXISTS gemeente_profielen (code TEXT PRIMARY KEY, data TEXT NOT NULL, gewijzigd TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS gebied_profielen (id TEXT PRIMARY KEY, gemeentecode TEXT NOT NULL, data TEXT NOT NULL, gewijzigd TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS instellingen (sleutel TEXT PRIMARY KEY, data TEXT NOT NULL, gewijzigd TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS facturen (id TEXT PRIMARY KEY, nummer TEXT NOT NULL UNIQUE, project_id TEXT NOT NULL, data TEXT NOT NULL, gewijzigd TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS project_versies (project_id TEXT NOT NULL, nummer INTEGER NOT NULL, data TEXT NOT NULL, vastgelegd TEXT NOT NULL, PRIMARY KEY (project_id, nummer));
  CREATE TABLE IF NOT EXISTS project_historie (id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL, data TEXT NOT NULL, opgeslagen TEXT NOT NULL);
`);

const nu = () => new Date().toISOString();

// Verwijderen is naar de prullenbak: de rij blijft staan met het tijdstip van verwijderen.
for (const t of ['klanten', 'projecten']) {
  const kolommen = db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[];
  if (!kolommen.some((k) => k.name === 'verwijderd')) db.exec(`ALTER TABLE ${t} ADD COLUMN verwijderd TEXT`);
}

/** Tussenversies: één per kwartier per project (de laatste stand binnen dat kwartier), de laatste 200 blijven staan. */
const HISTORIE_VENSTER_MS = 15 * 60_000;
const HISTORIE_BEWAREN = 200;

export function tabel<T extends { id: string }>(naam: 'klanten' | 'projecten') {
  const lees = (rijen: unknown[]) => (rijen as { data: string }[]).map((r) => JSON.parse(r.data) as T);
  return {
    alle(): T[] {
      return lees(db.prepare(`SELECT data FROM ${naam} WHERE verwijderd IS NULL ORDER BY gewijzigd DESC`).all());
    },
    /** Wat in de prullenbak ligt, met het tijdstip van verwijderen. */
    prullenbak(): (T & { verwijderd: string })[] {
      return (db.prepare(`SELECT data, verwijderd FROM ${naam} WHERE verwijderd IS NOT NULL ORDER BY verwijderd DESC`).all() as { data: string; verwijderd: string }[]).map((r) => ({ ...JSON.parse(r.data), verwijderd: r.verwijderd }));
    },
    een(id: string): T | undefined {
      const r = db.prepare(`SELECT data FROM ${naam} WHERE id = ? AND verwijderd IS NULL`).get(id) as { data: string } | undefined;
      return r ? JSON.parse(r.data) : undefined;
    },
    bewaar(obj: T): T {
      db.prepare(`INSERT INTO ${naam} (id, data, gewijzigd) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, gewijzigd = excluded.gewijzigd`).run(obj.id, JSON.stringify(obj), nu());
      if (naam === 'projecten') {
        const laatste = db.prepare('SELECT id, opgeslagen FROM project_historie WHERE project_id = ? ORDER BY id DESC LIMIT 1').get(obj.id) as { id: number; opgeslagen: string } | undefined;
        if (laatste && Date.now() - new Date(laatste.opgeslagen).getTime() < HISTORIE_VENSTER_MS) {
          db.prepare('UPDATE project_historie SET data = ? WHERE id = ?').run(JSON.stringify(obj), laatste.id);
        } else {
          db.prepare('INSERT INTO project_historie (project_id, data, opgeslagen) VALUES (?, ?, ?)').run(obj.id, JSON.stringify(obj), nu());
          db.prepare('DELETE FROM project_historie WHERE project_id = ? AND id NOT IN (SELECT id FROM project_historie WHERE project_id = ? ORDER BY id DESC LIMIT ?)').run(obj.id, obj.id, HISTORIE_BEWAREN);
        }
      }
      return obj;
    },
    verwijder(id: string) {
      db.prepare(`UPDATE ${naam} SET verwijderd = ? WHERE id = ? AND verwijderd IS NULL`).run(nu(), id);
    },
    herstel(id: string): boolean {
      return db.prepare(`UPDATE ${naam} SET verwijderd = NULL WHERE id = ?`).run(id).changes > 0;
    },
  };
}

export { nu };
