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
  CREATE TABLE IF NOT EXISTS project_historie (id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL, data TEXT NOT NULL, opgeslagen TEXT NOT NULL);
`);

const nu = () => new Date().toISOString();

export function tabel<T extends { id: string }>(naam: 'klanten' | 'projecten') {
  return {
    alle(): T[] {
      return (db.prepare(`SELECT data FROM ${naam} ORDER BY gewijzigd DESC`).all() as { data: string }[]).map((r) => JSON.parse(r.data));
    },
    een(id: string): T | undefined {
      const r = db.prepare(`SELECT data FROM ${naam} WHERE id = ?`).get(id) as { data: string } | undefined;
      return r ? JSON.parse(r.data) : undefined;
    },
    bewaar(obj: T): T {
      db.prepare(`INSERT INTO ${naam} (id, data, gewijzigd) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, gewijzigd = excluded.gewijzigd`).run(obj.id, JSON.stringify(obj), nu());
      if (naam === 'projecten') {
        db.prepare('INSERT INTO project_historie (project_id, data, opgeslagen) VALUES (?, ?, ?)').run(obj.id, JSON.stringify(obj), nu());
        // bewaar de laatste 50 versies per project
        db.prepare('DELETE FROM project_historie WHERE project_id = ? AND id NOT IN (SELECT id FROM project_historie WHERE project_id = ? ORDER BY id DESC LIMIT 50)').run(obj.id, obj.id);
      }
      return obj;
    },
    verwijder(id: string) {
      db.prepare(`DELETE FROM ${naam} WHERE id = ?`).run(id);
    },
  };
}

export { nu };
