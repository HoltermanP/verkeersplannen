import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import type { Factuur, GebiedProfiel, GemeenteProfiel, Instellingen, Intake, Klant, LngLat, Project } from '../src/core';
import { db, DB_PAD, nu, tabel } from './db';
import { registreerTrace } from './trace';
import { registreerBewerking } from './tracebewerking';
import { isExtern, isPubliek } from './toegang';
import { klantPubliek, linkVerlopen, schoneIntake, schoonWerkvak } from './intake';
import { BACKUP_MAP, backups, laatsteBackup, maakBackup, planBackups, zetBackupTerug } from './backup';
import { ndwIndex, zoekWerken } from './ndw';
import { wegkenmerkenLangs } from './wegkenmerken';

const app = Fastify({ logger: { level: 'warn' }, bodyLimit: 20 * 1024 * 1024 });
const klanten = tabel<Klant>('klanten');
const projecten = tabel<Project>('projecten');

// Alleen de intake via een link is van buiten bereikbaar; de rest alleen vanaf deze computer.
app.addHook('onRequest', async (req, rep) => {
  if (!isPubliek(req.url) && isExtern(req)) return rep.code(403).send({ fout: 'Deze app is alleen op de eigen computer te gebruiken.' });
});

app.get('/api/gezondheid', async () => ({ ok: true, database: DB_PAD, backupMap: BACKUP_MAP, laatsteBackup: laatsteBackup() }));

// ---------- Back-ups ----------
app.get('/api/backups', async () => ({ map: BACKUP_MAP, backups: backups() }));
app.post('/api/backups', async (_req, rep) => (maakBackup(true) ? { ok: true } : rep.code(409).send({ fout: 'Er is deze minuut al een back-up gemaakt, of de back-upmap is niet beschrijfbaar.' })));
app.post<{ Params: { bestand: string } }>('/api/backups/:bestand/herstel', async (req, rep) => {
  try { return { ok: true, ...zetBackupTerug(req.params.bestand) }; } catch (e) { return rep.code(400).send({ fout: `Terugzetten mislukt: ${(e as Error).message} Er is niets gewijzigd.` }); }
});

// ---------- Klanten ----------
app.get('/api/klanten', async () => klanten.alle());
app.post<{ Body: Partial<Klant> }>('/api/klanten', async (req) => klanten.bewaar({ ...(req.body as Klant), id: randomUUID() }));
app.put<{ Params: { id: string }; Body: Klant }>('/api/klanten/:id', async (req) => klanten.bewaar({ ...req.body, id: req.params.id }));
app.delete<{ Params: { id: string } }>('/api/klanten/:id', async (req, rep) => {
  const inGebruik = projecten.alle().filter((p) => p.klantId === req.params.id);
  if (inGebruik.length) return rep.code(409).send({ fout: `Deze klant hoort bij ${inGebruik.length} project(en): ${inGebruik.slice(0, 5).map((p) => p.naam).join(', ')}. Koppel die eerst aan een andere klant.` });
  klanten.verwijder(req.params.id);
  return { ok: true };
});

// ---------- Prullenbak ----------
// Verwijderen is terug te draaien; definitief weggooien kan alleen buiten de app om.
app.get('/api/prullenbak', async () => ({ projecten: projecten.prullenbak(), klanten: klanten.prullenbak() }));
app.post<{ Params: { soort: string; id: string } }>('/api/prullenbak/:soort/:id/herstel', async (req, rep) => {
  const t = req.params.soort === 'projecten' ? projecten : req.params.soort === 'klanten' ? klanten : null;
  return t?.herstel(req.params.id) ? { ok: true } : rep.code(404).send({ fout: 'Niet gevonden in de prullenbak.' });
});

// ---------- Projecten ----------
app.get('/api/projecten', async () => projecten.alle());
app.get<{ Params: { id: string } }>('/api/projecten/:id', async (req, rep) => projecten.een(req.params.id) ?? rep.code(404).send({ fout: 'Project niet gevonden' }));
app.post<{ Body: Project }>('/api/projecten', async (req) => projecten.bewaar({ ...req.body, id: randomUUID(), aangemaakt: nu(), gewijzigd: nu() }));
app.put<{ Params: { id: string }; Body: Project }>('/api/projecten/:id', async (req, rep) => {
  const oud = projecten.een(req.params.id);
  if (!oud) return rep.code(404).send({ fout: 'Project niet gevonden' });
  // de inzender werkte op een oudere stand (ander tabblad, of de klant heeft de intake ingestuurd): niet overschrijven
  if (req.body.gewijzigd !== oud.gewijzigd) return rep.code(409).send({ fout: 'Dit project is intussen ergens anders gewijzigd. Herlaad de pagina om verder te werken.' });
  return projecten.bewaar({ ...req.body, id: req.params.id, gewijzigd: nu() });
});
app.delete<{ Params: { id: string } }>('/api/projecten/:id', async (req) => {
  projecten.verwijder(req.params.id);
  return { ok: true };
});
app.get<{ Params: { id: string } }>('/api/projecten/:id/historie', async (req) =>
  (db.prepare('SELECT id, opgeslagen FROM project_historie WHERE project_id = ? ORDER BY id DESC').all(req.params.id)),
);
app.get<{ Params: { id: string; hid: string } }>('/api/projecten/:id/historie/:hid', async (req, rep) => {
  const r = db.prepare('SELECT data FROM project_historie WHERE project_id = ? AND id = ?').get(req.params.id, Number(req.params.hid)) as { data: string } | undefined;
  return r ? JSON.parse(r.data) : rep.code(404).send({ fout: 'Versie niet gevonden' });
});

// Stand van het plan bij het afsluiten van een versie: basis voor de wijzigingslijst van de volgende versie.
app.get<{ Params: { id: string; nummer: string } }>('/api/projecten/:id/versies/:nummer', async (req, rep) => {
  const r = db.prepare('SELECT data FROM project_versies WHERE project_id = ? AND nummer = ?').get(req.params.id, Number(req.params.nummer)) as { data: string } | undefined;
  return r ? JSON.parse(r.data) : rep.code(404).send({ fout: 'Van deze versie is geen stand vastgelegd.' });
});
app.put<{ Params: { id: string; nummer: string }; Body: Project }>('/api/projecten/:id/versies/:nummer', async (req, rep) => {
  const nummer = Number(req.params.nummer);
  if (!projecten.een(req.params.id) || !Number.isInteger(nummer) || nummer < 1) return rep.code(404).send({ fout: 'Project niet gevonden' });
  db.prepare('INSERT INTO project_versies (project_id, nummer, data, vastgelegd) VALUES (?, ?, ?, ?) ON CONFLICT(project_id, nummer) DO UPDATE SET data = excluded.data, vastgelegd = excluded.vastgelegd').run(req.params.id, nummer, JSON.stringify(req.body), nu());
  return { ok: true };
});

// ---------- Klantintake via link ----------
app.post<{ Params: { id: string } }>('/api/projecten/:id/intake-link', async (req, rep) => {
  if (!projecten.een(req.params.id)) return rep.code(404).send({ fout: 'Project niet gevonden' });
  const token = randomBytes(18).toString('base64url');
  db.prepare('INSERT INTO intake_links (token, project_id, aangemaakt) VALUES (?, ?, ?)').run(token, req.params.id, nu());
  return { token };
});
app.get<{ Params: { id: string } }>('/api/projecten/:id/intake-links', async (req) =>
  db.prepare('SELECT token, aangemaakt, ingevuld FROM intake_links WHERE project_id = ? ORDER BY aangemaakt DESC').all(req.params.id),
);

/** Project bij een intakelink. Een link is 30 dagen geldig en vervalt zodra de klant heeft ingestuurd. */
function projectVoorToken(token: string): { project?: Project; fout?: string } {
  const r = db.prepare('SELECT project_id, aangemaakt, ingevuld FROM intake_links WHERE token = ?').get(token) as { project_id: string; aangemaakt: string; ingevuld: string | null } | undefined;
  const project = r ? projecten.een(r.project_id) : undefined;
  if (!r || !project) return { fout: 'Deze intakelink is ongeldig.' };
  if (r.ingevuld) return { fout: 'Deze intake is al ingestuurd. Neem contact op als u iets wilt wijzigen.' };
  if (linkVerlopen(r.aangemaakt)) return { fout: 'Deze intakelink is verlopen. Vraag een nieuwe link aan.' };
  return { project };
}

// Publieke intake: geeft alleen wat de klant nodig heeft
app.get<{ Params: { token: string } }>('/api/intake/:token', async (req, rep) => {
  const { project: p, fout } = projectVoorToken(req.params.token);
  if (!p) return rep.code(404).send({ fout });
  const k = p.klantId ? klanten.een(p.klantId) : undefined;
  return { projectnaam: p.naam, intake: p.intake, werkvak: p.fasen[0]?.werkvak ?? [], klant: k ? klantPubliek(k) : null };
});

interface IntakeInzending { intake: Intake; werkvak: LngLat[]; klant?: Partial<Klant> }
app.put<{ Params: { token: string }; Body: IntakeInzending }>('/api/intake/:token', async (req, rep) => {
  const { project: p, fout } = projectVoorToken(req.params.token);
  if (!p) return rep.code(404).send({ fout });
  p.intake = schoneIntake(p.intake, req.body?.intake);
  const werkvak = schoonWerkvak(req.body?.werkvak);
  if (werkvak) {
    if (!p.fasen.length) {
      p.fasen.push({ id: randomUUID(), naam: '1', werkvak, positie: p.intake.positie, zijde: p.intake.zijde, werkvakBreedte: p.intake.werkvakBreedte, keuze: {}, symbolenVergrendeld: false, symbolen: [], omleiding: [] });
    } else p.fasen[0].werkvak = werkvak;
  }
  if (req.body?.klant && typeof req.body.klant === 'object') {
    const bestaand = p.klantId ? klanten.een(p.klantId) : undefined;
    const nieuw: Klant = { ...bestaand, ...klantPubliek(req.body.klant), id: bestaand?.id ?? randomUUID() };
    klanten.bewaar(nieuw);
    p.klantId = nieuw.id;
  }
  p.gewijzigd = nu();
  projecten.bewaar(p);
  db.prepare('UPDATE intake_links SET ingevuld = ? WHERE token = ?').run(nu(), req.params.token);
  return { ok: true };
});

// ---------- Gemeenteprofielen ----------
app.get('/api/profielen', async () => {
  const gemeenten: Record<string, GemeenteProfiel> = {};
  for (const r of db.prepare('SELECT data FROM gemeente_profielen').all() as { data: string }[]) {
    const g = JSON.parse(r.data) as GemeenteProfiel;
    gemeenten[g.code] = g;
  }
  const gebieden = (db.prepare('SELECT data FROM gebied_profielen').all() as { data: string }[]).map((r) => JSON.parse(r.data) as GebiedProfiel);
  return { gemeenten, gebieden };
});
app.put<{ Params: { code: string }; Body: GemeenteProfiel }>('/api/profielen/gemeenten/:code', async (req) => {
  const g = { ...req.body, code: req.params.code };
  db.prepare('INSERT INTO gemeente_profielen (code, data, gewijzigd) VALUES (?, ?, ?) ON CONFLICT(code) DO UPDATE SET data = excluded.data, gewijzigd = excluded.gewijzigd').run(g.code, JSON.stringify(g), nu());
  return g;
});
app.put<{ Params: { id: string }; Body: GebiedProfiel }>('/api/profielen/gebieden/:id', async (req) => {
  const g = { ...req.body, id: req.params.id };
  db.prepare('INSERT INTO gebied_profielen (id, gemeentecode, data, gewijzigd) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, gemeentecode = excluded.gemeentecode, gewijzigd = excluded.gewijzigd').run(g.id, g.gemeentecode, JSON.stringify(g), nu());
  return g;
});
app.delete<{ Params: { id: string } }>('/api/profielen/gebieden/:id', async (req) => {
  db.prepare('DELETE FROM gebied_profielen WHERE id = ?').run(req.params.id);
  return { ok: true };
});

// ---------- Instellingen (tarieven en bedrijfsgegevens) ----------
app.get('/api/instellingen', async () => {
  const r = db.prepare("SELECT data FROM instellingen WHERE sleutel = 'algemeen'").get() as { data: string } | undefined;
  return r ? JSON.parse(r.data) : {};
});
app.put<{ Body: Instellingen }>('/api/instellingen', async (req) => {
  db.prepare("INSERT INTO instellingen (sleutel, data, gewijzigd) VALUES ('algemeen', ?, ?) ON CONFLICT(sleutel) DO UPDATE SET data = excluded.data, gewijzigd = excluded.gewijzigd").run(JSON.stringify(req.body), nu());
  return req.body;
});

// ---------- Eigen invulling van de CROW 96b-regelset ----------
// Staat in de database en niet in de code: de waarden uit de publicatie vallen onder de CROW-licentie.
app.get('/api/crow', async () => {
  const r = db.prepare("SELECT data FROM instellingen WHERE sleutel = 'crow96b'").get() as { data: string } | undefined;
  return r ? JSON.parse(r.data) : {};
});
app.put<{ Body: Record<string, unknown> }>('/api/crow', async (req) => {
  db.prepare("INSERT INTO instellingen (sleutel, data, gewijzigd) VALUES ('crow96b', ?, ?) ON CONFLICT(sleutel) DO UPDATE SET data = excluded.data, gewijzigd = excluded.gewijzigd").run(JSON.stringify(req.body ?? {}), nu());
  return req.body ?? {};
});

// ---------- Facturen ----------
// Facturen krijgen een doorlopend nummer per jaar en worden niet verwijderd (bewaarplicht).
// Een concept mag opnieuw worden opgesteld; na verzending ligt de inhoud vast en wijzigt alleen de status.
const factuurRij = (id: string) => {
  const r = db.prepare('SELECT data FROM facturen WHERE id = ?').get(id) as { data: string } | undefined;
  return r ? (JSON.parse(r.data) as Factuur) : undefined;
};
const bewaarFactuur = (f: Factuur) => {
  db.prepare('INSERT INTO facturen (id, nummer, project_id, data, gewijzigd) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, gewijzigd = excluded.gewijzigd').run(f.id, f.nummer, f.projectId, JSON.stringify(f), nu());
  return f;
};
app.get<{ Querystring: { project?: string } }>('/api/facturen', async (req) => {
  const rijen = (req.query.project
    ? db.prepare('SELECT data FROM facturen WHERE project_id = ? ORDER BY nummer DESC').all(req.query.project)
    : db.prepare('SELECT data FROM facturen ORDER BY nummer DESC').all()) as { data: string }[];
  return rijen.map((r) => JSON.parse(r.data));
});
app.post<{ Body: Omit<Factuur, 'id' | 'nummer'> }>('/api/facturen', async (req, rep) => {
  const datum = String(req.body?.datum ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datum) || !Array.isArray(req.body.regels)) return rep.code(400).send({ fout: 'Ongeldige factuur' });
  const prefix = `F${datum.slice(0, 4)}-`;
  const laatste = db.prepare('SELECT nummer FROM facturen WHERE nummer LIKE ? ORDER BY nummer DESC LIMIT 1').get(prefix + '%') as { nummer: string } | undefined;
  const volgnummer = (laatste ? Number(laatste.nummer.slice(prefix.length)) : 0) + 1;
  return bewaarFactuur({ ...req.body, id: randomUUID(), nummer: prefix + String(volgnummer).padStart(4, '0'), status: 'concept' });
});
app.put<{ Params: { id: string }; Body: Factuur }>('/api/facturen/:id', async (req, rep) => {
  const oud = factuurRij(req.params.id);
  if (!oud) return rep.code(404).send({ fout: 'Factuur niet gevonden' });
  const status = req.body.status;
  if (!['concept', 'verzonden', 'betaald'].includes(status)) return rep.code(400).send({ fout: 'Ongeldige status' });
  if (oud.status !== 'concept') {
    if (status === 'concept') return rep.code(409).send({ fout: 'Een verzonden factuur kan niet terug naar concept. Corrigeer met een creditfactuur.' });
    return bewaarFactuur({ ...oud, status });
  }
  return bewaarFactuur({ ...req.body, id: oud.id, nummer: oud.nummer, projectId: oud.projectId });
});

// ---------- OpenStreetMap (Overpass) proxy ----------
// Overpass vraagt een herkenbare User-Agent; via de server gaat dat betrouwbaarder dan vanuit de browser.
const osmCache = new Map<string, { t: number; data: unknown }>();
app.post<{ Body: { query: string } }>('/api/osm', async (req, rep) => {
  const q = String(req.body?.query ?? '');
  if (!q.startsWith('[out:json]') || q.length > 4000) return rep.code(400).send({ fout: 'Ongeldige query' });
  const hit = osmCache.get(q);
  if (hit && Date.now() - hit.t < 6 * 3600_000) return hit.data;
  // Openbare Overpass-servers zijn geregeld overbelast of uit de lucht. Daarom gestaffeld meerdere proberen:
  // elke 6 s start de volgende, het eerste geldige antwoord wint en de rest wordt afgebroken.
  const bronnen = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.openstreetmap.fr/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ];
  const stop = new AbortController();
  const fouten: string[] = [];
  const vraag = async (url: string, wacht: number) => {
    try {
      await new Promise<void>((klaar, mis) => {
        const t = setTimeout(klaar, wacht);
        stop.signal.addEventListener('abort', () => { clearTimeout(t); mis(new Error('afgebroken')); }, { once: true });
      });
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'verkeersplannen-app/0.1 (intern ingenieurswerk)' },
        body: 'data=' + encodeURIComponent(q),
        signal: AbortSignal.any([stop.signal, AbortSignal.timeout(wacht + 45_000)]),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // een storing komt soms als HTML met status 200: alleen echte Overpass-JSON telt
      const data = JSON.parse(await res.text()) as { elements?: unknown };
      if (!Array.isArray(data.elements)) throw new Error('antwoord zonder elements');
      return data;
    } catch (e) {
      const m = (e as Error).message;
      if (m !== 'afgebroken' && !stop.signal.aborted) fouten.push(`${new URL(url).host}: ${m.startsWith('Unexpected token') ? 'geen JSON (storing)' : m}`);
      throw e;
    }
  };
  try {
    const data = await Promise.any(bronnen.map((url, i) => vraag(url, i * 6000)));
    stop.abort();
    osmCache.set(q, { t: Date.now(), data });
    if (osmCache.size > 200) osmCache.delete(osmCache.keys().next().value!);
    return data;
  } catch {
    return rep.code(502).send({ fout: `OpenStreetMap (Overpass) niet bereikbaar: ${fouten.join('; ')}. Probeer het later opnieuw of vul snelheid, OV en scholen handmatig in.` });
  }
});

// ---------- Werk en evenementen van anderen (NDW) ----------
app.post<{ Body: { lijnen: LngLat[][]; straal?: number } }>('/api/werken', async (req, rep) => {
  const lijnen = Array.isArray(req.body?.lijnen) ? req.body.lijnen.filter((l) => Array.isArray(l) && l.length && l.length <= 5000) : [];
  if (!lijnen.length) return rep.code(400).send({ fout: 'Geen lijn opgegeven' });
  const straal = Math.min(2000, Math.max(10, Number(req.body.straal) || 500));
  try {
    const idx = await ndwIndex();
    return { stand: idx.stand || idx.opgehaald, werken: zoekWerken(idx.situaties, lijnen, straal, new Date().toISOString().slice(0, 10)) };
  } catch (e) {
    return rep.code(502).send({ fout: `De planningsfeed van NDW is niet bereikbaar: ${(e as Error).message}. Voer bekende werken van anderen handmatig in.` });
  }
});

// ---------- Wegkenmerken bij een werkvak (NWB en Wegkenmerkendatabase) ----------
app.post<{ Body: { lijn: LngLat[] } }>('/api/wegkenmerken', async (req, rep) => {
  const lijn = Array.isArray(req.body?.lijn) ? req.body.lijn.filter((p) => Array.isArray(p) && p.length >= 2 && p[0] > 3 && p[0] < 7.5 && p[1] > 50.5 && p[1] < 53.8).slice(0, 2000) : [];
  if (!lijn.length) return rep.code(400).send({ fout: 'Geen werkvak opgegeven' });
  try {
    return await wegkenmerkenLangs(lijn);
  } catch (e) {
    return rep.code(502).send({ fout: `Het NWB is niet bereikbaar: ${(e as Error).message}. Vul snelheid en bebouwde kom handmatig in.` });
  }
});

// ---------- Tracéplannen ----------
registreerTrace(app);
registreerBewerking(app);

// ---------- Webapp (productie) ----------
const dist = resolve('dist');
if (process.env.NODE_ENV === 'production' && existsSync(dist)) {
  await app.register(fastifyStatic, { root: dist });
  app.setNotFoundHandler((req, rep) => (req.url.startsWith('/api/') ? rep.code(404).send({ fout: 'Niet gevonden' }) : rep.sendFile('index.html')));
}

const port = Number(process.env.PORT ?? (process.env.NODE_ENV === 'production' ? 5173 : 5174));
await app.listen({ port, host: process.env.HOST ?? '127.0.0.1' });
planBackups();
console.log(`Verkeersplannen-server op http://localhost:${port} (database: ${DB_PAD})`);
