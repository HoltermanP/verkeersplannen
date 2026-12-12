// Verwerking, beslistabel, reviewflow en prijsindicatie voor tracéplannen.
// Kern van de reviewflow: geen plan gaat naar buiten zonder vrijgave door een reviewer. De server legt vast
// wie wat wanneer wijzigt en geeft het vrijgavekenmerk alleen af bij status vrijgegeven.
import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { naarRD } from '../src/core/geo';
import { CATALOGUS } from '../src/core/maatregelen';
import { standaardBeslistabel, VELD_LABEL } from '../src/core/trace/beslistabel';
import { groepeer } from '../src/core/trace/classificatie';
import { faseer } from '../src/core/trace/fasering';
import { detecteerKnelpunten } from '../src/core/trace/knelpunten';
import { verwerkTrace } from '../src/core/trace/verwerk';
import {
  geldendType, moetHandmatig, typeCode, type Beslisregel, type BeslistabelVersie, type Gebruiker, type Maatregeltype, type Prijsinstelling, type Trace, type TraceStatus,
} from '../src/core/trace/types';
import type { OmleidingAdvies, LngLat, Symbool } from '../src/core/types';
import { eis } from './auth';
import { haalBrondata } from './bronnen';
import { nu } from './db';
import { beslistabel, brondata, fasen, instelling, knelpunten, log, PRIJS_STANDAARD, reviewtijdVan, telReviewtijd, traces, transactie, wegvakken, zetInstelling } from './tracedb';
import { planVan } from './trace';

const lijnSleutel = (t: Trace) => createHash('sha1').update(JSON.stringify(t.lijn)).digest('hex');
const wie = (g: Gebruiker) => ({ door: g.id, naam: g.naam, op: nu() });

function geldigType(t: unknown): t is Maatregeltype {
  const x = t as Maatregeltype;
  const ok = (code: string, m: string) => CATALOGUS.some((c) => c.id === code && c.modaliteit === m);
  return Boolean(x) && ok(x.auto, 'auto') && ok(x.fiets, 'fiets') && ok(x.voet, 'voet');
}

function controleerRegels(regels: unknown): string | null {
  if (!Array.isArray(regels) || !regels.length) return 'De beslistabel heeft geen regels.';
  const ids = new Set<string>();
  for (const r of regels as Beslisregel[]) {
    if (!r.id || ids.has(r.id)) return `Regel-id ontbreekt of komt dubbel voor: ${r.id}`;
    ids.add(r.id);
    const m = CATALOGUS.find((c) => c.id === r.maatregel);
    if (!m || m.modaliteit !== r.modaliteit) return `Regel ${r.id}: maatregel ${r.maatregel} staat niet in de catalogus van de app voor ${r.modaliteit}. Alleen bestaande maatregelen zijn toegestaan.`;
    if (typeof r.volgorde !== 'number') return `Regel ${r.id}: volgorde ontbreekt.`;
    if (!String(r.bron ?? '').trim()) return `Regel ${r.id}: bron is verplicht.`;
    if (!['nog te verifiëren', 'openbare bron', 'geverifieerd', 'aanname'].includes(r.status)) return `Regel ${r.id}: ongeldige status.`;
    for (const v of r.voorwaarden ?? []) {
      if (!(v.veld in VELD_LABEL)) return `Regel ${r.id}: onbekend veld ${v.veld}.`;
      if (!['=', '!=', '<', '<=', '>', '>='].includes(v.op)) return `Regel ${r.id}: onbekende vergelijking ${v.op}.`;
      if (!['number', 'string', 'boolean'].includes(typeof v.waarde)) return `Regel ${r.id}: waarde ontbreekt bij ${v.veld}.`;
    }
  }
  return null;
}

/** De eerste versie van de beslistabel komt uit de regels die al in de app zitten. */
function zorgVoorBeslistabel(): BeslistabelVersie {
  const l = beslistabel.laatste();
  if (l) return l;
  const v: BeslistabelVersie = { versie: 1, aangemaakt: nu(), door: 'systeem', omschrijving: 'Eerste vulling uit de bestaande beslisregels (maatregelen.ts) en de regelset (crow96b.ts)', vergrendeld: false, regels: standaardBeslistabel() };
  beslistabel.bewaar(v);
  return v;
}

export function registreerReview(app: FastifyInstance) {
  zorgVoorBeslistabel();
  const osm = async (query: string) => {
    const res = await app.inject({ method: 'POST', url: '/api/osm', payload: { query } });
    const j = res.json() as { elements?: never[]; fout?: string };
    if (res.statusCode !== 200 || !Array.isArray(j.elements)) throw new Error(j.fout ?? `HTTP ${res.statusCode}`);
    return j.elements;
  };
  type Rq<B = unknown> = FastifyRequest<{ Params: { id: string; oid?: string }; Body: B }>;
  /** Haal het tracé op en controleer rol en status. */
  function open(req: Rq, rep: FastifyReply, rollen: Parameters<typeof eis>[2][], statussen: TraceStatus[]): { g: Gebruiker; t: Trace } | null {
    const g = eis(req, rep, ...rollen);
    if (!g) return null;
    const t = traces.een(req.params.id);
    if (!t) { rep.code(404).send({ fout: 'Tracéplan niet gevonden.' }); return null; }
    if (!statussen.includes(t.status)) { rep.code(409).send({ fout: `Dit kan niet bij status "${t.status}" (wel bij: ${statussen.join(', ')}).` }); return null; }
    return { g, t };
  }
  /** Knelpunten en fasering opnieuw afleiden uit de bewaarde brondata (na een override of andere methode). */
  function herleid(t: Trace) {
    const d = brondata.van(t.id, lijnSleutel(t));
    const wv = groepeer(wegvakken.van(t.id));
    wegvakken.vervang(t.id, wv);
    const kp = d ? detecteerKnelpunten(t.lijn.map(naarRD), t.invoer, t.methodes, d, wv, knelpunten.van(t.id)) : knelpunten.van(t.id);
    knelpunten.vervang(t.id, kp);
    fasen.vervang(t.id, faseer(t.verwerking?.lengte ?? 0, t.invoer, wv, kp));
  }

  // ---------- Verwerken: bronnen ophalen, segmenteren, classificeren, knelpunten, faseren ----------
  app.post('/api/traces/:id/verwerk', async (req: Rq<{ vers?: boolean }>, rep) => {
    const o = open(req, rep, ['opsteller', 'beheerder'], ['concept']);
    if (!o) return;
    const { g, t } = o;
    if (t.lijn.length < 2) return rep.code(400).send({ fout: 'Voer eerst een tracé in.' });
    const sleutel = lijnSleutel(t);
    let data = req.body?.vers ? undefined : brondata.van(t.id, sleutel);
    // bewaarde brondata met uitval niet hergebruiken: opnieuw proberen
    if (!data || data.uitval.length) data = await haalBrondata(t.lijn.map(naarRD), osm);
    const tabel = zorgVoorBeslistabel();
    const r = verwerkTrace(t, data, tabel, { wegvakken: wegvakken.van(t.id), knelpunten: knelpunten.van(t.id) });
    transactie(() => {
      brondata.bewaar(t.id, sleutel, data);
      if (!tabel.vergrendeld) beslistabel.bewaar({ ...tabel, vergrendeld: true });
      wegvakken.vervang(t.id, r.wegvakken);
      knelpunten.vervang(t.id, r.knelpunten);
      fasen.vervang(t.id, r.fasen);
      t.verwerking = r.verwerking;
      t.beslistabelVersie = tabel.versie;
      traces.bewaar(t);
      log(t.id, g, 'verwerkt', 'tracéplan', null, { beslistabelVersie: tabel.versie, wegvakken: r.wegvakken.length, knelpunten: r.knelpunten.length, fasen: r.fasen.length, handmatig: r.wegvakken.filter(moetHandmatig).length, brondata: data.opgehaald, uitval: data.uitval.map((u) => `${u.bron} ${Math.round(u.van)}-${Math.round(u.tot)} m: ${u.tekst}`) });
    });
    return planVan(t.id);
  });

  app.post('/api/traces/:id/faseer', async (req: Rq, rep) => {
    const o = open(req, rep, ['opsteller', 'beheerder', 'reviewer'], ['concept', 'in review']);
    if (!o) return;
    fasen.vervang(o.t.id, faseer(o.t.verwerking?.lengte ?? 0, o.t.invoer, wegvakken.van(o.t.id), knelpunten.van(o.t.id)));
    return planVan(o.t.id);
  });

  // ---------- Beslistabel ----------
  app.get('/api/beslistabel', async (req, rep) => { if (eis(req, rep)) return beslistabel.versies(); });
  app.post<{ Body: { omschrijving: string; regels: Beslisregel[] } }>('/api/beslistabel', async (req, rep) => {
    const g = eis(req, rep, 'beheerder');
    if (!g) return;
    const fout = controleerRegels(req.body?.regels) ?? (String(req.body?.omschrijving ?? '').trim().length < 5 ? 'Beschrijf wat er in deze versie is gewijzigd.' : null);
    if (fout) return rep.code(400).send({ fout });
    const v: BeslistabelVersie = { versie: (beslistabel.laatste()?.versie ?? 0) + 1, aangemaakt: nu(), door: g.naam, omschrijving: req.body.omschrijving.trim(), vergrendeld: false, regels: req.body.regels };
    beslistabel.bewaar(v);
    return v;
  });

  // ---------- Status: concept -> in review -> vrijgegeven ----------
  app.post('/api/traces/:id/status', async (req: Rq<{ naar: TraceStatus; toelichting: string }>, rep) => {
    const g = eis(req, rep);
    if (!g) return;
    const t = traces.een(req.params.id);
    if (!t) return rep.code(404).send({ fout: 'Tracéplan niet gevonden.' });
    const naar = req.body?.naar, toelichting = String(req.body?.toelichting ?? '').trim();
    const heeft = (...r: string[]) => r.some((x) => g.rollen.includes(x as never));
    const weiger = (code: number, fout: string) => rep.code(code).send({ fout });
    const wv = wegvakken.van(t.id), kp = knelpunten.van(t.id), fs = fasen.van(t.id);
    if (t.status === 'concept' && naar === 'in review') {
      if (!heeft('opsteller', 'beheerder')) return weiger(403, 'Alleen de opsteller of een beheerder kan een plan ter review aanbieden.');
      if (!t.verwerking || !wv.length) return weiger(409, 'Verwerk het tracé eerst.');
    } else if (t.status === 'in review' && naar === 'vrijgegeven') {
      if (!heeft('reviewer')) return weiger(403, 'Alleen een reviewer kan een plan vrijgeven.');
      const open = [
        wv.filter(moetHandmatig).length && `${wv.filter(moetHandmatig).length} wegvak(ken) staan nog op "handmatig beoordelen"`,
        wv.filter((w) => !w.beoordeeld).length && `${wv.filter((w) => !w.beoordeeld).length} wegvak(ken) zijn nog niet beoordeeld`,
        kp.filter((k) => !k.beoordeeld).length && `${kp.filter((k) => !k.beoordeeld).length} knelpunt(en) zijn nog niet beoordeeld`,
        fs.some((f) => f.conflicten.some((c) => c.ernst === 'blokkerend')) && 'de fasering heeft een blokkerend conflict',
      ].filter(Boolean);
      if (open.length) return weiger(409, `Vrijgeven kan nog niet: ${open.join('; ')}.`);
    } else if ((t.status === 'in review' || t.status === 'vrijgegeven') && naar === 'concept') {
      if (!heeft('reviewer', 'beheerder', 'opsteller') || (t.status === 'vrijgegeven' && !heeft('reviewer', 'beheerder'))) return weiger(403, 'Geen rechten om het plan terug te zetten naar concept.');
      if (toelichting.length < 5) return weiger(400, 'Geef een toelichting bij het terugzetten naar concept.');
    } else return weiger(409, `Van "${t.status}" naar "${naar}" kan niet. De volgorde is concept, in review, vrijgegeven.`);
    transactie(() => {
      const oud = t.status;
      t.status = naar;
      if (naar === 'vrijgegeven') t.vrijgave = { ...wie(g), kenmerk: `VRIJ-${t.projectnummer}-${randomBytes(3).toString('hex').toUpperCase()}`, toelichting };
      else if (t.vrijgave) { log(t.id, g, 'vrijgave ingetrokken', 'tracéplan', t.vrijgave, null, toelichting); t.vrijgave = undefined; }
      if (naar === 'concept') {
        // terug naar concept: de beoordelingen vervallen, overrides en aanpassingen blijven staan
        wegvakken.vervang(t.id, wv.map((w) => ({ ...w, beoordeeld: undefined })));
        knelpunten.vervang(t.id, kp.map((k) => ({ ...k, beoordeeld: undefined })));
      }
      traces.bewaar(t);
      log(t.id, g, naar === 'vrijgegeven' ? 'vrijgegeven' : 'status gewijzigd', 'tracéplan', oud, naar === 'vrijgegeven' ? { status: naar, kenmerk: t.vrijgave!.kenmerk, beslistabelVersie: t.beslistabelVersie } : naar, toelichting);
    });
    return planVan(t.id);
  });

  /** Vrijgavekenmerk voor de export. Zonder vrijgave krijgt de export het watermerk CONCEPT. */
  app.get<{ Params: { id: string } }>('/api/traces/:id/vrijgave', async (req, rep) => {
    if (!eis(req, rep)) return;
    const t = traces.een(req.params.id);
    if (!t) return rep.code(404).send({ fout: 'Tracéplan niet gevonden.' });
    const vrij = t.status === 'vrijgegeven' && Boolean(t.vrijgave);
    return { vrijgegeven: vrij, kenmerk: vrij ? t.vrijgave!.kenmerk : null, watermerk: vrij ? null : 'CONCEPT', vrijgave: vrij ? t.vrijgave : null, beslistabelVersie: t.beslistabelVersie ?? null };
  });

  // ---------- Review per wegvak ----------
  app.post('/api/traces/:id/wegvakken/:oid/override', async (req: Rq<{ type: Maatregeltype | null; toelichting: string }>, rep) => {
    const o = open(req, rep, ['reviewer'], ['in review']);
    if (!o) return;
    const w = wegvakken.een(req.params.oid!);
    if (!w) return rep.code(404).send({ fout: 'Wegvak niet gevonden.' });
    const toelichting = String(req.body?.toelichting ?? '').trim();
    if (toelichting.length < 5) return rep.code(400).send({ fout: 'Een toelichting is verplicht bij het overschrijven van het maatregeltype.' });
    if (req.body.type !== null && !geldigType(req.body.type)) return rep.code(400).send({ fout: 'Kies een maatregel uit de catalogus voor auto, fiets en voetganger.' });
    transactie(() => {
      const oud = geldendType(w);
      w.override = req.body.type ? { type: req.body.type, toelichting, ...wie(o.g) } : undefined;
      w.beoordeeld = wie(o.g);
      wegvakken.bewaar(w);
      log(o.t.id, o.g, req.body.type ? 'maatregeltype overschreven' : 'override ingetrokken', `wegvak ${w.volgorde} (${Math.round(w.van)}-${Math.round(w.tot)} m)`, oud ? typeCode(oud) : 'handmatig beoordelen', req.body.type ? typeCode(req.body.type) : (w.classificatie.voorstel ? typeCode(w.classificatie.voorstel) : 'handmatig beoordelen'), toelichting);
      herleid(o.t);
    });
    return planVan(o.t.id);
  });
  app.post('/api/traces/:id/wegvakken/:oid/beoordeeld', async (req: Rq, rep) => {
    const o = open(req, rep, ['reviewer'], ['in review']);
    if (!o) return;
    const w = wegvakken.een(req.params.oid!);
    if (!w) return rep.code(404).send({ fout: 'Wegvak niet gevonden.' });
    if (moetHandmatig(w)) return rep.code(409).send({ fout: 'Dit wegvak staat op "handmatig beoordelen": kies eerst een maatregeltype met toelichting.' });
    w.beoordeeld = wie(o.g);
    wegvakken.bewaar(w);
    log(o.t.id, o.g, 'beoordeeld', `wegvak ${w.volgorde} (${Math.round(w.van)}-${Math.round(w.tot)} m)`, null, typeCode(geldendType(w)!));
    return planVan(o.t.id);
  });

  // ---------- Review per knelpunt ----------
  app.post('/api/traces/:id/knelpunten/:oid/aanpassing', async (req: Rq<{ symbolen: Symbool[]; maatregel: Maatregeltype | null; toelichting: string }>, rep) => {
    const o = open(req, rep, ['reviewer', 'opsteller', 'beheerder'], ['concept', 'in review']);
    if (!o) return;
    if (o.t.status === 'in review' && !o.g.rollen.includes('reviewer')) return rep.code(403).send({ fout: 'Tijdens de review past alleen de reviewer een knelpunt aan.' });
    const k = knelpunten.een(req.params.oid!);
    if (!k) return rep.code(404).send({ fout: 'Knelpunt niet gevonden.' });
    const toelichting = String(req.body?.toelichting ?? '').trim();
    if (toelichting.length < 5) return rep.code(400).send({ fout: 'Een toelichting is verplicht bij het aanpassen van een knelpunt.' });
    if (req.body.maatregel !== null && !geldigType(req.body.maatregel)) return rep.code(400).send({ fout: 'Kies een maatregel uit de catalogus voor auto, fiets en voetganger.' });
    if (!Array.isArray(req.body.symbolen) || req.body.symbolen.length > 500) return rep.code(400).send({ fout: 'Ongeldige symbolen.' });
    transactie(() => {
      const oud = { maatregel: k.maatregel ? typeCode(k.maatregel) : null, symbolen: k.symbolen.length };
      k.maatregel = req.body.maatregel;
      k.symbolen = req.body.symbolen;
      k.aangepast = { toelichting, ...wie(o.g) };
      if (o.t.status === 'in review') k.beoordeeld = wie(o.g);
      knelpunten.bewaar(k);
      log(o.t.id, o.g, 'knelpunt aangepast', `${k.naam} (${Math.round(k.station)} m)`, oud, { maatregel: k.maatregel ? typeCode(k.maatregel) : null, symbolen: k.symbolen.length }, toelichting);
      fasen.vervang(o.t.id, faseer(o.t.verwerking?.lengte ?? 0, o.t.invoer, wegvakken.van(o.t.id), knelpunten.van(o.t.id)));
    });
    return planVan(o.t.id);
  });
  app.post('/api/traces/:id/knelpunten/:oid/omleiding', async (req: Rq<{ advies: OmleidingAdvies | null; lijn: LngLat[] }>, rep) => {
    const o = open(req, rep, ['reviewer', 'opsteller', 'beheerder'], ['concept', 'in review']);
    if (!o) return;
    const k = knelpunten.een(req.params.oid!);
    if (!k) return rep.code(404).send({ fout: 'Knelpunt niet gevonden.' });
    if (!Array.isArray(req.body?.lijn)) return rep.code(400).send({ fout: 'Ongeldige omleidingsroute.' });
    transactie(() => {
      k.omleiding = req.body.advies ?? undefined;
      k.omleidingLijn = req.body.lijn.length >= 2 ? req.body.lijn : undefined;
      knelpunten.bewaar(k);
      log(o.t.id, o.g, k.omleidingLijn ? 'omleiding bepaald' : 'omleiding verwijderd', `${k.naam} (${Math.round(k.station)} m)`, null, k.omleiding ? { routes: k.omleiding.routes.map((r) => `${r.doelgroep}: ${Math.round(r.lengte)} m`), bron: k.omleiding.bron } : null);
      fasen.vervang(o.t.id, faseer(o.t.verwerking?.lengte ?? 0, o.t.invoer, wegvakken.van(o.t.id), knelpunten.van(o.t.id)));
    });
    return planVan(o.t.id);
  });
  app.post('/api/traces/:id/knelpunten/:oid/beoordeeld', async (req: Rq, rep) => {
    const o = open(req, rep, ['reviewer'], ['in review']);
    if (!o) return;
    const k = knelpunten.een(req.params.oid!);
    if (!k) return rep.code(404).send({ fout: 'Knelpunt niet gevonden.' });
    k.beoordeeld = wie(o.g);
    knelpunten.bewaar(k);
    log(o.t.id, o.g, 'beoordeeld', `${k.naam} (${Math.round(k.station)} m)`);
    return planVan(o.t.id);
  });

  // ---------- Reviewtijd ----------
  app.post('/api/traces/:id/reviewtijd', async (req: Rq<{ soort: 'wegvak' | 'knelpunt'; onderwerpId: string; seconden: number }>, rep) => {
    const o = open(req, rep, ['reviewer'], ['in review']);
    if (!o) return;
    const { soort, onderwerpId, seconden } = req.body ?? ({} as never);
    if (!['wegvak', 'knelpunt'].includes(soort) || typeof seconden !== 'number' || !(seconden > 0)) return rep.code(400).send({ fout: 'Ongeldige tijdmelding.' });
    const bestaat = soort === 'wegvak' ? wegvakken.een(onderwerpId) : knelpunten.een(onderwerpId);
    if (!bestaat) return rep.code(404).send({ fout: 'Onderwerp niet gevonden.' });
    // de webapp meldt per halve minuut; meer dan 2 minuten in één melding wordt afgekapt
    telReviewtijd(o.t.id, soort, onderwerpId, o.g.id, Math.min(120, seconden));
    return { ok: true };
  });

  // ---------- Prijsindicatie (alleen beheerder) ----------
  app.get('/api/prijsinstelling', async (req, rep) => { if (eis(req, rep, 'beheerder')) return instelling<Prijsinstelling>('prijs', PRIJS_STANDAARD); });
  app.put<{ Body: Prijsinstelling }>('/api/prijsinstelling', async (req, rep) => {
    if (!eis(req, rep, 'beheerder')) return;
    const p = { perKilometer: Number(req.body?.perKilometer), perKnelpunt: Number(req.body?.perKnelpunt) };
    if (!(p.perKilometer >= 0) || !(p.perKnelpunt >= 0)) return rep.code(400).send({ fout: 'Vul bedragen van 0 of hoger in.' });
    zetInstelling('prijs', p);
    return p;
  });
  app.get<{ Params: { id: string } }>('/api/traces/:id/prijs', async (req, rep) => {
    if (!eis(req, rep, 'beheerder')) return;
    const t = traces.een(req.params.id);
    if (!t) return rep.code(404).send({ fout: 'Tracéplan niet gevonden.' });
    const p = instelling<Prijsinstelling>('prijs', PRIJS_STANDAARD);
    const km = (t.verwerking?.lengte ?? 0) / 1000, wv = wegvakken.van(t.id), kp = knelpunten.van(t.id);
    const tijd = reviewtijdVan(t.id);
    const som = (s: string) => tijd.filter((x) => x.soort === s).reduce((a, x) => a + x.seconden, 0);
    const r2 = (x: number) => Math.round(x * 100) / 100;
    return {
      instelling: p, kilometers: r2(km), knelpunten: kp.length, bedragKm: r2(km * p.perKilometer), bedragKnelpunten: r2(kp.length * p.perKnelpunt), totaal: r2(km * p.perKilometer + kp.length * p.perKnelpunt),
      reviewSeconden: { wegvakken: Math.round(som('wegvak')), knelpunten: Math.round(som('knelpunt')), perWegvak: wv.length ? Math.round(som('wegvak') / wv.length) : 0, perKnelpunt: kp.length ? Math.round(som('knelpunt') / kp.length) : 0 },
      reviewtijd: tijd,
    };
  });
}
