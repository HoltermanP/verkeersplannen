// Eenvoudige login met rollen (opsteller, reviewer, beheerder) voor de tracéplannen.
// Wachtwoorden met scrypt, sessie in een HttpOnly-cookie. De bestaande routes voor losse verkeersplannen blijven open zoals ze waren.
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Gebruiker, Rol } from '../src/core/trace/types';
import { db, nu } from './db';
import './tracedb';

const COOKIE = 'vp_sessie';
const SESSIE_DAGEN = 14;
const ROLLEN: Rol[] = ['opsteller', 'reviewer', 'beheerder'];

function hash(wachtwoord: string): string {
  const zout = randomBytes(16);
  return `${zout.toString('hex')}:${scryptSync(wachtwoord, zout, 64).toString('hex')}`;
}
function klopt(wachtwoord: string, opgeslagen: string): boolean {
  const [zout, h] = opgeslagen.split(':');
  if (!zout || !h) return false;
  const a = scryptSync(wachtwoord, Buffer.from(zout, 'hex'), 64);
  const b = Buffer.from(h, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

interface Rij { id: string; email: string; naam: string; rollen: string; hash: string; actief: number }
const naarGebruiker = (r: Rij): Gebruiker => ({ id: r.id, email: r.email, naam: r.naam, rollen: JSON.parse(r.rollen) });
const aantalGebruikers = () => (db.prepare('SELECT COUNT(*) AS n FROM gebruikers').get() as { n: number }).n;

function cookieToken(req: FastifyRequest): string | null {
  const m = (req.headers.cookie ?? '').split(';').map((c) => c.trim()).find((c) => c.startsWith(COOKIE + '='));
  return m ? m.slice(COOKIE.length + 1) : null;
}

export function gebruikerVan(req: FastifyRequest): Gebruiker | null {
  const token = cookieToken(req);
  if (!token) return null;
  const r = db.prepare('SELECT g.* FROM sessies s JOIN gebruikers g ON g.id = s.gebruiker_id WHERE s.token = ? AND s.verloopt > ? AND g.actief = 1').get(token, nu()) as Rij | undefined;
  return r ? naarGebruiker(r) : null;
}

/** Geeft de ingelogde gebruiker met een van de rollen, of stuurt 401/403 en geeft null. */
export function eis(req: FastifyRequest, rep: FastifyReply, ...rollen: Rol[]): Gebruiker | null {
  const g = gebruikerVan(req);
  if (!g) { rep.code(401).send({ fout: 'Log in om tracéplannen te gebruiken.' }); return null; }
  if (rollen.length && !rollen.some((r) => g.rollen.includes(r))) {
    rep.code(403).send({ fout: `Geen rechten: hiervoor is de rol ${rollen.join(' of ')} nodig.` });
    return null;
  }
  return g;
}

function zetSessie(rep: FastifyReply, gebruikerId: string) {
  const token = randomBytes(32).toString('base64url');
  const verloopt = new Date(Date.now() + SESSIE_DAGEN * 86400_000).toISOString();
  db.prepare('INSERT INTO sessies (token, gebruiker_id, verloopt) VALUES (?, ?, ?)').run(token, gebruikerId, verloopt);
  db.prepare('DELETE FROM sessies WHERE verloopt < ?').run(nu());
  const veilig = process.env.NODE_ENV === 'production' && process.env.HOST === '0.0.0.0' ? '; Secure' : '';
  rep.header('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSIE_DAGEN * 86400}${veilig}`);
}

const geldigeRollen = (r: unknown): Rol[] => (Array.isArray(r) ? ROLLEN.filter((x) => r.includes(x)) : []);
function controleerInvoer(email: string, naam: string, wachtwoord: string | undefined, nieuw: boolean): string | null {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return 'Vul een geldig e-mailadres in.';
  if (!naam.trim()) return 'Vul een naam in.';
  if ((nieuw || wachtwoord) && (wachtwoord ?? '').length < 10) return 'Het wachtwoord moet minstens 10 tekens hebben.';
  return null;
}

// eenvoudige rem op raden van wachtwoorden: 5 pogingen per kwartier per e-mailadres
const pogingen = new Map<string, { n: number; t: number }>();

export function registreerAuth(app: FastifyInstance) {
  app.get('/api/auth/ik', async (req) => ({ gebruiker: gebruikerVan(req), eersteGebruik: aantalGebruikers() === 0 }));

  // Eerste gebruik: de eerste gebruiker wordt beheerder en krijgt alle rollen.
  app.post<{ Body: { email: string; naam: string; wachtwoord: string } }>('/api/auth/eerste', async (req, rep) => {
    if (aantalGebruikers() > 0) return rep.code(409).send({ fout: 'Er is al een beheerder. Log in of vraag de beheerder om een account.' });
    const email = String(req.body?.email ?? '').trim().toLowerCase(), naam = String(req.body?.naam ?? '').trim();
    const fout = controleerInvoer(email, naam, req.body?.wachtwoord, true);
    if (fout) return rep.code(400).send({ fout });
    const id = randomUUID();
    db.prepare('INSERT INTO gebruikers (id, email, naam, rollen, hash, aangemaakt) VALUES (?, ?, ?, ?, ?, ?)').run(id, email, naam, JSON.stringify(ROLLEN), hash(req.body.wachtwoord), nu());
    zetSessie(rep, id);
    return { gebruiker: { id, email, naam, rollen: ROLLEN } };
  });

  app.post<{ Body: { email: string; wachtwoord: string } }>('/api/auth/login', async (req, rep) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const p = pogingen.get(email);
    if (p && p.n >= 5 && Date.now() - p.t < 15 * 60_000) return rep.code(429).send({ fout: 'Te veel mislukte pogingen. Probeer het over een kwartier opnieuw.' });
    const r = db.prepare('SELECT * FROM gebruikers WHERE email = ? AND actief = 1').get(email) as Rij | undefined;
    if (!r || !klopt(String(req.body?.wachtwoord ?? ''), r.hash)) {
      pogingen.set(email, { n: p && Date.now() - p.t < 15 * 60_000 ? p.n + 1 : 1, t: Date.now() });
      return rep.code(401).send({ fout: 'E-mailadres of wachtwoord klopt niet.' });
    }
    pogingen.delete(email);
    zetSessie(rep, r.id);
    return { gebruiker: naarGebruiker(r) };
  });

  app.post('/api/auth/uit', async (req, rep) => {
    const token = cookieToken(req);
    if (token) db.prepare('DELETE FROM sessies WHERE token = ?').run(token);
    rep.header('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
    return { ok: true };
  });

  // ---------- Gebruikersbeheer (beheerder) ----------
  app.get('/api/gebruikers', async (req, rep) => {
    if (!eis(req, rep, 'beheerder')) return;
    return (db.prepare('SELECT * FROM gebruikers ORDER BY naam').all() as unknown as Rij[]).map((r) => ({ ...naarGebruiker(r), actief: r.actief === 1 }));
  });
  app.post<{ Body: { email: string; naam: string; wachtwoord: string; rollen: Rol[] } }>('/api/gebruikers', async (req, rep) => {
    if (!eis(req, rep, 'beheerder')) return;
    const email = String(req.body?.email ?? '').trim().toLowerCase(), naam = String(req.body?.naam ?? '').trim();
    const fout = controleerInvoer(email, naam, req.body?.wachtwoord, true);
    if (fout) return rep.code(400).send({ fout });
    if (db.prepare('SELECT 1 FROM gebruikers WHERE email = ?').get(email)) return rep.code(409).send({ fout: 'Er bestaat al een gebruiker met dit e-mailadres.' });
    const rollen = geldigeRollen(req.body.rollen);
    if (!rollen.length) return rep.code(400).send({ fout: 'Kies minstens één rol.' });
    const id = randomUUID();
    db.prepare('INSERT INTO gebruikers (id, email, naam, rollen, hash, aangemaakt) VALUES (?, ?, ?, ?, ?, ?)').run(id, email, naam, JSON.stringify(rollen), hash(req.body.wachtwoord), nu());
    return { id, email, naam, rollen, actief: true };
  });
  app.put<{ Params: { id: string }; Body: { naam: string; rollen: Rol[]; actief: boolean; wachtwoord?: string } }>('/api/gebruikers/:id', async (req, rep) => {
    const ik = eis(req, rep, 'beheerder');
    if (!ik) return;
    const r = db.prepare('SELECT * FROM gebruikers WHERE id = ?').get(req.params.id) as Rij | undefined;
    if (!r) return rep.code(404).send({ fout: 'Gebruiker niet gevonden.' });
    const rollen = geldigeRollen(req.body.rollen);
    const actief = req.body.actief !== false;
    const fout = controleerInvoer(r.email, String(req.body.naam ?? ''), req.body.wachtwoord, false);
    if (fout) return rep.code(400).send({ fout });
    if (!rollen.length) return rep.code(400).send({ fout: 'Kies minstens één rol.' });
    // de laatste actieve beheerder mag zichzelf niet buitensluiten
    const andereBeheerders = (db.prepare('SELECT rollen FROM gebruikers WHERE actief = 1 AND id != ?').all(r.id) as { rollen: string }[]).some((x) => JSON.parse(x.rollen).includes('beheerder'));
    if (!andereBeheerders && (!actief || !rollen.includes('beheerder'))) return rep.code(400).send({ fout: 'Dit is de enige beheerder; die kan de beheerdersrol niet kwijtraken.' });
    db.prepare('UPDATE gebruikers SET naam = ?, rollen = ?, actief = ? WHERE id = ?').run(req.body.naam.trim(), JSON.stringify(rollen), actief ? 1 : 0, r.id);
    if (req.body.wachtwoord) db.prepare('UPDATE gebruikers SET hash = ? WHERE id = ?').run(hash(req.body.wachtwoord), r.id);
    if (!actief || req.body.wachtwoord) db.prepare('DELETE FROM sessies WHERE gebruiker_id = ? AND gebruiker_id != ?').run(r.id, ik.id);
    return { id: r.id, email: r.email, naam: req.body.naam.trim(), rollen, actief };
  });
}
