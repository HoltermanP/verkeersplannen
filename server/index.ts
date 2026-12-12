import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import type { Factuur, GebiedProfiel, GemeenteProfiel, Instellingen, Intake, Klant, LngLat, Project } from '../src/core';
import { db, DB_PAD, nu, tabel } from './db';
import { registreerAuth } from './auth';
import { registreerTrace } from './trace';
import { registreerReview } from './review';

const app = Fastify({ logger: { level: 'warn' }, bodyLimit: 20 * 1024 * 1024 });
const klanten = tabel<Klant>('klanten');
const projecten = tabel<Project>('projecten');

app.get('/api/gezondheid', async () => ({ ok: true, database: DB_PAD }));

// ---------- Klanten ----------
app.get('/api/klanten', async () => klanten.alle());
app.post<{ Body: Partial<Klant> }>('/api/klanten', async (req) => klanten.bewaar({ ...(req.body as Klant), id: randomUUID() }));
app.put<{ Params: { id: string }; Body: Klant }>('/api/klanten/:id', async (req) => klanten.bewaar({ ...req.body, id: req.params.id }));
app.delete<{ Params: { id: string } }>('/api/klanten/:id', async (req) => {
  klanten.verwijder(req.params.id);
  return { ok: true };
});

// ---------- Projecten ----------
app.get('/api/projecten', async () => projecten.alle());
app.get<{ Params: { id: string } }>('/api/projecten/:id', async (req, rep) => projecten.een(req.params.id) ?? rep.code(404).send({ fout: 'Project niet gevonden' }));
app.post<{ Body: Project }>('/api/projecten', async (req) => projecten.bewaar({ ...req.body, id: randomUUID(), aangemaakt: nu(), gewijzigd: nu() }));
app.put<{ Params: { id: string }; Body: Project }>('/api/projecten/:id', async (req) => projecten.bewaar({ ...req.body, id: req.params.id, gewijzigd: nu() }));
app.delete<{ Params: { id: string } }>('/api/projecten/:id', async (req) => {
  projecten.verwijder(req.params.id);
  db.prepare('DELETE FROM intake_links WHERE project_id = ?').run(req.params.id);
  return { ok: true };
});
app.get<{ Params: { id: string } }>('/api/projecten/:id/historie', async (req) =>
  (db.prepare('SELECT id, opgeslagen FROM project_historie WHERE project_id = ? ORDER BY id DESC').all(req.params.id)),
);
app.get<{ Params: { id: string; hid: string } }>('/api/projecten/:id/historie/:hid', async (req, rep) => {
  const r = db.prepare('SELECT data FROM project_historie WHERE project_id = ? AND id = ?').get(req.params.id, Number(req.params.hid)) as { data: string } | undefined;
  return r ? JSON.parse(r.data) : rep.code(404).send({ fout: 'Versie niet gevonden' });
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

function projectVoorToken(token: string): Project | undefined {
  const r = db.prepare('SELECT project_id FROM intake_links WHERE token = ?').get(token) as { project_id: string } | undefined;
  return r ? projecten.een(r.project_id) : undefined;
}

// Publieke intake: geeft alleen wat de klant nodig heeft
app.get<{ Params: { token: string } }>('/api/intake/:token', async (req, rep) => {
  const p = projectVoorToken(req.params.token);
  if (!p) return rep.code(404).send({ fout: 'Deze intakelink is ongeldig of verlopen.' });
  const k = p.klantId ? klanten.een(p.klantId) : undefined;
  return { projectnaam: p.naam, intake: p.intake, werkvak: p.fasen[0]?.werkvak ?? [], klant: k ?? null };
});

interface IntakeInzending { intake: Intake; werkvak: LngLat[]; klant?: Partial<Klant> }
app.put<{ Params: { token: string }; Body: IntakeInzending }>('/api/intake/:token', async (req, rep) => {
  const p = projectVoorToken(req.params.token);
  if (!p) return rep.code(404).send({ fout: 'Deze intakelink is ongeldig of verlopen.' });
  const { intake, werkvak, klant } = req.body;
  p.intake = { ...p.intake, ...intake };
  if (Array.isArray(werkvak) && werkvak.length >= 2) {
    if (!p.fasen.length) {
      p.fasen.push({ id: randomUUID(), naam: '1', werkvak, positie: p.intake.positie, zijde: p.intake.zijde, werkvakBreedte: p.intake.werkvakBreedte, keuze: {}, symbolenVergrendeld: false, symbolen: [], omleiding: [] });
    } else p.fasen[0].werkvak = werkvak;
  }
  if (klant) {
    const bestaand = p.klantId ? klanten.een(p.klantId) : undefined;
    const nieuw: Klant = { brl9101: false, bedrijf: '', contactpersoon: '', telefoon: '', calamiteitennummer: '', email: '', ...bestaand, ...klant, id: bestaand?.id ?? randomUUID() };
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
    return data;
  } catch {
    return rep.code(502).send({ fout: `OpenStreetMap (Overpass) niet bereikbaar: ${fouten.join('; ')}. Probeer het later opnieuw of vul snelheid, OV en scholen handmatig in.` });
  }
});

// ---------- Tracéplannen en login ----------
registreerAuth(app);
registreerTrace(app);
registreerReview(app);

// ---------- Webapp (productie) ----------
const dist = resolve('dist');
if (process.env.NODE_ENV === 'production' && existsSync(dist)) {
  await app.register(fastifyStatic, { root: dist });
  app.setNotFoundHandler((req, rep) => (req.url.startsWith('/api/') ? rep.code(404).send({ fout: 'Niet gevonden' }) : rep.sendFile('index.html')));
}

const port = Number(process.env.PORT ?? (process.env.NODE_ENV === 'production' ? 5173 : 5174));
await app.listen({ port, host: process.env.HOST ?? '127.0.0.1' });
console.log(`Verkeersplannen-server op http://localhost:${port} (database: ${DB_PAD})`);
