// Dagelijkse reservekopie van de database. De database staat buiten git; zonder kopie is één kapotte schijf
// of één vergissing genoeg om alle projecten kwijt te raken.
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { db, DB_PAD } from './db';

/** Map voor de kopieën; zet VP_BACKUP_DIR op een map buiten deze schijf (bijv. iCloud Drive) voor bescherming tegen schijfverlies. */
export const BACKUP_MAP = resolve(process.env.VP_BACKUP_DIR ?? join(dirname(DB_PAD), 'backups'));
const BEWAREN = 30;
const NAAM = /^verkeersplannen-\d{4}-\d{2}-\d{2}(-\d{4})?\.db$/;
/** Kopie van de stand vlak vóór het terugzetten van een back-up; wordt nooit automatisch opgeruimd. */
const VOOR_HERSTEL = /^voor-herstel-\d{4}-\d{2}-\d{2}-\d{6}(-\d+)?\.db$/;

export function laatsteBackup(): { bestand: string; gemaakt: string } | null {
  if (!existsSync(BACKUP_MAP)) return null;
  const l = readdirSync(BACKUP_MAP).filter((f) => NAAM.test(f)).sort();
  const f = l.at(-1);
  return f ? { bestand: join(BACKUP_MAP, f), gemaakt: statSync(join(BACKUP_MAP, f)).mtime.toISOString() } : null;
}

const twee = (n: number) => String(n).padStart(2, '0');
const dagTekst = (d: Date) => `${d.getFullYear()}-${twee(d.getMonth() + 1)}-${twee(d.getDate())}`;

/** Alle kopieën, nieuwste eerst. */
export function backups(): { bestand: string; gemaakt: string; grootte: number; soort: 'back-up' | 'voor herstel' }[] {
  if (!existsSync(BACKUP_MAP)) return [];
  return readdirSync(BACKUP_MAP).filter((f) => NAAM.test(f) || VOOR_HERSTEL.test(f)).map((f) => {
    const st = statSync(join(BACKUP_MAP, f));
    return { bestand: f, gemaakt: st.mtime.toISOString(), grootte: st.size, soort: NAAM.test(f) ? 'back-up' as const : 'voor herstel' as const };
  }).sort((a, b) => b.gemaakt.localeCompare(a.gemaakt));
}

/**
 * Zet een back-up terug in de draaiende database. Eerst gaat de huidige stand naar een eigen kopie
 * ('voor-herstel-...'), zodat ook het terugzetten zelf terug te draaien is. Daarna wordt de inhoud van elke
 * tabel vervangen door die uit de back-up, in één transactie: lukt het niet, dan verandert er niets.
 */
export function zetBackupTerug(bestand: string): { veiligheidskopie: string } {
  if (!NAAM.test(bestand) && !VOOR_HERSTEL.test(bestand)) throw new Error('Onbekende back-up.');
  const pad = join(BACKUP_MAP, bestand);
  if (!existsSync(pad)) throw new Error('Deze back-up bestaat niet meer.');
  const d = new Date();
  const stam = `voor-herstel-${dagTekst(d)}-${twee(d.getHours())}${twee(d.getMinutes())}${twee(d.getSeconds())}`;
  let veiligheidskopie = `${stam}.db`;
  for (let i = 2; existsSync(join(BACKUP_MAP, veiligheidskopie)); i++) veiligheidskopie = `${stam}-${i}.db`;
  const q = (x: string) => x.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${q(join(BACKUP_MAP, veiligheidskopie))}'`);
  db.exec(`ATTACH DATABASE '${q(pad)}' AS bron`);
  try {
    const tabellen = (schema: string) => (db.prepare(`SELECT name FROM ${schema}.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`).all() as { name: string }[]).map((r) => r.name);
    const kolommen = (schema: string, t: string) => (db.prepare(`PRAGMA ${schema}.table_info("${t}")`).all() as { name: string }[]).map((k) => k.name);
    const inBron = new Set(tabellen('bron'));
    if (!inBron.has('projecten')) throw new Error('Dit bestand is geen back-up van de verkeersplannen-app.');
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const t of tabellen('main')) {
        db.exec(`DELETE FROM main."${t}"`);
        // een tabel die in de back-up nog niet bestond, was toen leeg
        if (!inBron.has(t)) continue;
        const bronKolommen = new Set(kolommen('bron', t));
        const gedeeld = kolommen('main', t).filter((k) => bronKolommen.has(k)).map((k) => `"${k}"`).join(', ');
        db.exec(`INSERT INTO main."${t}" (${gedeeld}) SELECT ${gedeeld} FROM bron."${t}"`);
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  } finally {
    db.exec('DETACH DATABASE bron');
  }
  return { veiligheidskopie };
}

/** Maakt de kopie van vandaag als die er nog niet is en ruimt kopieën ouder dan de laatste 30 op. Met `nu` altijd een extra kopie met tijdstip. */
export function maakBackup(nu = false): string | null {
  try {
    mkdirSync(BACKUP_MAP, { recursive: true });
    const d = new Date();
    const pad = join(BACKUP_MAP, `verkeersplannen-${dagTekst(d)}${nu ? `-${twee(d.getHours())}${twee(d.getMinutes())}` : ''}.db`);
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
  setInterval(() => maakBackup(), 6 * 3600_000).unref();
}
