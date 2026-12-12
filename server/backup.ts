// Dagelijkse reservekopie van de database. De database staat buiten git; zonder kopie is één kapotte schijf
// of één vergissing genoeg om alle projecten kwijt te raken.
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { db, DB_PAD } from './db';

/** Map voor de kopieën; zet VP_BACKUP_DIR op een map buiten deze schijf (bijv. iCloud Drive) voor bescherming tegen schijfverlies. */
export const BACKUP_MAP = resolve(process.env.VP_BACKUP_DIR ?? join(dirname(DB_PAD), 'backups'));
const BEWAREN = 30;
const NAAM = /^verkeersplannen-\d{4}-\d{2}-\d{2}\.db$/;

export function laatsteBackup(): { bestand: string; gemaakt: string } | null {
  if (!existsSync(BACKUP_MAP)) return null;
  const l = readdirSync(BACKUP_MAP).filter((f) => NAAM.test(f)).sort();
  const f = l.at(-1);
  return f ? { bestand: join(BACKUP_MAP, f), gemaakt: statSync(join(BACKUP_MAP, f)).mtime.toISOString() } : null;
}

/** Maakt de kopie van vandaag als die er nog niet is en ruimt kopieën ouder dan de laatste 30 op. */
export function maakBackup(): string | null {
  try {
    mkdirSync(BACKUP_MAP, { recursive: true });
    const d = new Date();
    const dag = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const pad = join(BACKUP_MAP, `verkeersplannen-${dag}.db`);
    if (existsSync(pad)) return null;
    db.exec(`VACUUM INTO '${pad.replace(/'/g, "''")}'`);
    const alle = readdirSync(BACKUP_MAP).filter((f) => NAAM.test(f)).sort();
    for (const oud of alle.slice(0, Math.max(0, alle.length - BEWAREN))) unlinkSync(join(BACKUP_MAP, oud));
    return pad;
  } catch (e) {
    console.error(`Back-up van de database mislukt: ${(e as Error).message}`);
    return null;
  }
}

/** Bij het starten en daarna elke zes uur nagaan of de kopie van vandaag er is. */
export function planBackups() {
  const pad = maakBackup();
  if (pad) console.log(`Back-up gemaakt: ${pad}`);
  setInterval(maakBackup, 6 * 3600_000).unref();
}
