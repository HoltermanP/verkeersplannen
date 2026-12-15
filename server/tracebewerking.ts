// Verwerking, beslistabel, handmatige aanpassingen en prijsindicatie voor tracéplannen. Elke wijziging komt in het logboek.
import { createHash, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { naarRD } from '../src/core/geo';
import { CATALOGUS } from '../src/core/maatregelen';
import { heeftEenrichtingRegel, metEenrichtingRegel, standaardBeslistabel, VELD_LABEL } from '../src/core/trace/beslistabel';
import { BRONDATA_VERSIE } from '../src/core/trace/brondata';
import type { GebiedProfiel, GemeenteProfiel } from '../src/core/profiel/types';
import type { ProfielBronnen } from '../src/core/profiel/resolve';
import { groepeer } from '../src/core/trace/classificatie';
import { faseer } from '../src/core/trace/fasering';
import { detecteerKnelpunten, kruisingenVan } from '../src/core/trace/knelpunten';
import { verwerkTrace } from '../src/core/trace/verwerk';
import {
  geldendType, moetHandmatig, typeCode, type Beslisregel, type BeslistabelVersie, type Gebruiker, type Maatregeltype, type Prijsinstelling, type Telling, type Trace, type TraceInvoer,
} from '../src/core/trace/types';
import { standaardInvoer } from '../src/core/trace/types';
import type { OmleidingAdvies, LngLat, Symbool } from '../src/core/types';
import { ik, NAAM_STANDAARD } from './ik';
import { haalBrondata } from './bronnen';
import { db, nu } from './db';
import { ndwIndex, werkenLangsTrace } from './ndw';
import { beslistabel, brondata, fasen, instelling, knelpunten, log, PRIJS_STANDAARD, traces, transactie, wegvakken, zetInstelling } from './tracedb';
import { controleerInvoer, controleerLijn, planVan } from './trace';
import { leesPdf, lijnUitPunten, PdfFout } from './pdftrace';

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
  if (l) {
    // Eenmalig: bestaande tabellen krijgen de regel voor eenrichtingswegen erbij, als nieuwe versie. Wie de regel daarna weghaalt, houdt dat zo.
    if (heeftEenrichtingRegel(l.regels) || instelling('beslistabel-eenrichting', { gedaan: false }).gedaan) return l;
    const nieuw: BeslistabelVersie = { versie: l.versie + 1, aangemaakt: nu(), door: 'systeem', omschrijving: 'Regel A1-eenrichting toegevoegd: op een weg met eenrichtingsverkeer volstaat een versmalling zodra één rijstrook open blijft', vergrendeld: false, regels: metEenrichtingRegel(l.regels) };
    beslistabel.bewaar(nieuw);
    zetInstelling('beslistabel-eenrichting', { gedaan: true });
    return nieuw;
  }
  zetInstelling('beslistabel-eenrichting', { gedaan: true });
  const v: BeslistabelVersie = { versie: 1, aangemaakt: nu(), door: 'systeem', omschrijving: 'Eerste vulling uit de bestaande beslisregels (maatregelen.ts) en de regelset (crow96b.ts)', vergrendeld: false, regels: standaardBeslistabel() };
  beslistabel.bewaar(v);
  return v;
}

/** Gemeente- en gebiedsprofielen uit de database, voor de regels van de wegbeheerder per wegvak. */
function profielBronnen(): ProfielBronnen {
  const gemeenten: Record<string, GemeenteProfiel> = {};
  for (const r of db.prepare('SELECT data FROM gemeente_profielen').all() as { data: string }[]) { const g = JSON.parse(r.data) as GemeenteProfiel; gemeenten[g.code] = g; }
  return { gemeenten, gebieden: (db.prepare('SELECT data FROM gebied_profielen').all() as { data: string }[]).map((r) => JSON.parse(r.data) as GebiedProfiel) };
}

export function registreerBewerking(app: FastifyInstance) {
  zorgVoorBeslistabel();
  const osm = async (query: string) => {
    const res = await app.inject({ method: 'POST', url: '/api/osm', payload: { query } });
    const j = res.json() as { elements?: never[]; fout?: string };
    if (res.statusCode !== 200 || !Array.isArray(j.elements)) throw new Error(j.fout ?? `HTTP ${res.statusCode}`);
    return j.elements;
  };
  type Rq<B = unknown> = FastifyRequest<{ Params: { id: string; oid?: string }; Body: B }>;
  /** Haal het tracé op; stuurt 404 en geeft null als het niet bestaat. */
  function open(req: Rq, rep: FastifyReply): { g: Gebruiker; t: Trace } | null {
    const t = traces.een(req.params.id);
    if (!t) { rep.code(404).send({ fout: 'Tracéplan niet gevonden.' }); return null; }
    return { g: ik(), t };
  }
  /** Knelpunten en fasering opnieuw afleiden uit de bewaarde brondata (na een override of andere methode). */
  function herleid(t: Trace) {
    const d = brondata.van(t.id, lijnSleutel(t));
    const wv = groepeer(wegvakken.van(t.id));
    wegvakken.vervang(t.id, wv);
    const kp = d ? detecteerKnelpunten(t.lijn.map(naarRD), t.invoer, t.methodes, d, wv, knelpunten.van(t.id), undefined, ((t.beslistabelVersie ? beslistabel.versie(t.beslistabelVersie) : undefined) ?? beslistabel.laatste())?.regels ?? []) : knelpunten.van(t.id);
    knelpunten.vervang(t.id, kp);
    fasen.vervang(t.id, faseer(t.verwerking?.lengte ?? 0, t.invoer, wv, kp, t.verwerking?.anderWerk));
  }

  // ---------- Verwerken: bronnen ophalen, segmenteren, classificeren, knelpunten, faseren ----------
  async function verwerk(t: Trace, g: Gebruiker, vers = false, uitvalLaten = false) {
    const sleutel = lijnSleutel(t);
    let data = vers ? undefined : brondata.van(t.id, sleutel);
    // bewaarde brondata met uitval of van een oudere opbouw niet hergebruiken: opnieuw ophalen
    if (!data || (data.versie ?? 1) < BRONDATA_VERSIE || (data.uitval.length && !uitvalLaten)) data = await haalBrondata(t.lijn.map(naarRD), osm);
    const tabel = zorgVoorBeslistabel();
    let ander: Parameters<typeof verwerkTrace>[6];
    try { const idx = await ndwIndex(); ander = { werken: werkenLangsTrace(idx.situaties, t.lijn, 100, t.invoer.startdatum), stand: idx.stand || idx.opgehaald }; } catch (e) { ander = { fout: (e as Error).message }; }
    const r = verwerkTrace(t, data, tabel, { wegvakken: wegvakken.van(t.id), knelpunten: knelpunten.van(t.id) }, undefined, profielBronnen(), ander);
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
    return r;
  }
  app.post('/api/traces/:id/verwerk', async (req: Rq<{ vers?: boolean }>, rep) => {
    const o = open(req, rep);
    if (!o) return;
    if (o.t.lijn.length < 2) return rep.code(400).send({ fout: 'Voer eerst een tracé in.' });
    await verwerk(o.t, o.g, req.body?.vers);
    return planVan(o.t.id);
  });

  // ---------- In één keer: bestand (PDF of tracébestand) met projectinformatie -> verwerkt tracéplan ----------
  interface UitBestand { bestandsnaam: string; pdf?: string; lijn?: LngLat[]; formaat?: string; meldingen?: string[]; naam?: string; klantId?: string | null; omschrijving?: string; invoer?: Partial<TraceInvoer>; afstandWegas?: number }
  app.post<{ Body: UitBestand }>('/api/traces/uit-bestand', async (req, rep) => {
    const g = ik();
    const b = req.body ?? ({} as UitBestand);
    const bestand = String(b.bestandsnaam ?? '').slice(0, 200) || 'bestand';
    const invoer: TraceInvoer = { ...standaardInvoer(), ...b.invoer };
    let lijn = b.lijn, formaat = b.formaat ?? 'dxf', meldingen = b.meldingen ?? [], naam = String(b.naam ?? '').trim(), omschrijving = String(b.omschrijving ?? '').trim();
    let boringen: string[] = [];
    try {
      if (b.pdf) {
        const gelezen = await leesPdf(b.pdf);
        const p = gelezen.project;
        naam ||= p.naam;
        omschrijving ||= [p.omschrijving, p.opdrachtgever && `Opdrachtgever volgens de PDF: ${p.opdrachtgever}${p.projectnummer ? ` (projectnummer ${p.projectnummer})` : ''}.`].filter(Boolean).join(' ');
        // wat in het formulier is ingevuld gaat voor; de PDF vult aan
        if (b.invoer?.startdatum === undefined && p.startdatum && /^\d{4}-\d{2}-\d{2}$/.test(p.startdatum)) invoer.startdatum = p.startdatum;
        if (b.invoer?.sleufBreedte === undefined && p.sleufbreedte && p.sleufbreedte > 0 && p.sleufbreedte <= 5) invoer.sleufBreedte = p.sleufbreedte;
        const afstand = b.afstandWegas ?? (p.ligging === 'rijbaan' ? 1.5 : 4.5);
        const r = await lijnUitPunten(gelezen.trace, invoer.zijde, Math.max(0, Math.min(30, afstand)));
        lijn = r.lijn; formaat = 'pdf'; meldingen = r.meldingen; boringen = gelezen.trace.boringen;
        if (p.ligging !== 'onbekend') meldingen.push(`Ligging van de sleuf volgens de PDF: ${p.ligging}.`);
      }
    } catch (e) {
      if (e instanceof PdfFout) return rep.code(422).send({ fout: e.message });
      throw e;
    }
    const fout = controleerLijn(lijn) ?? controleerInvoer(invoer);
    if (fout) return rep.code(400).send({ fout });
    const t: Trace = {
      id: randomUUID(), naam: naam || bestand.replace(/\.[a-z0-9]+$/i, ''), projectnummer: `TP${new Date().getFullYear()}-${String(traces.alle().length + 1).padStart(3, '0')}`, klantId: b.klantId ?? null,
      omschrijving: omschrijving.slice(0, 2000) || undefined, aangemaakt: nu(), gewijzigd: nu(), opsteller: { id: g.id, naam: g.naam }, lijn: lijn!, bron: { bestand, formaat, meldingen }, invoer, methodes: {},
    };
    traces.bewaar(t);
    log(t.id, g, 'aangemaakt', 'tracéplan', null, { naam: t.naam, bestand, formaat });
    const r = await verwerk(t, g);
    // kruisingen die volgens de PDF geboord worden
    if (boringen.length) {
      const zelfde = (x: string, y: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '') === y.toLowerCase().replace(/[^a-z0-9]/g, '');
      for (const k of kruisingenVan(r.knelpunten)) if (boringen.some((s) => k.naam.split(' / ').some((n) => zelfde(n, s)))) t.methodes[k.sleutel] = 'boring';
      if (Object.keys(t.methodes).length) { traces.bewaar(t); log(t.id, g, 'gewijzigd', 'methode per wegkruising', {}, t.methodes, 'Boringen volgens de PDF'); herleid(t); }
    }
    return planVan(t.id);
  });

  app.post('/api/traces/:id/faseer', async (req: Rq, rep) => {
    const o = open(req, rep);
    if (!o) return;
    fasen.vervang(o.t.id, faseer(o.t.verwerking?.lengte ?? 0, o.t.invoer, wegvakken.van(o.t.id), knelpunten.van(o.t.id), o.t.verwerking?.anderWerk));
    return planVan(o.t.id);
  });

  // ---------- Beslistabel ----------
  app.get('/api/beslistabel', async () => beslistabel.versies());
  app.post<{ Body: { omschrijving: string; regels: Beslisregel[] } }>('/api/beslistabel', async (req, rep) => {
    const g = ik();
    const fout = controleerRegels(req.body?.regels) ?? (String(req.body?.omschrijving ?? '').trim().length < 5 ? 'Beschrijf wat er in deze versie is gewijzigd.' : null);
    if (fout) return rep.code(400).send({ fout });
    const v: BeslistabelVersie = { versie: (beslistabel.laatste()?.versie ?? 0) + 1, aangemaakt: nu(), door: g.naam, omschrijving: req.body.omschrijving.trim(), vergrendeld: false, regels: req.body.regels };
    beslistabel.bewaar(v);
    return v;
  });

  // ---------- Handmatige keuzes per wegvak ----------
  app.post('/api/traces/:id/wegvakken/:oid/override', async (req: Rq<{ type: Maatregeltype | null; toelichting: string }>, rep) => {
    const o = open(req, rep);
    if (!o) return;
    const w = wegvakken.een(req.params.oid!);
    if (!w) return rep.code(404).send({ fout: 'Wegvak niet gevonden.' });
    const toelichting = String(req.body?.toelichting ?? '').trim();
    if (toelichting.length < 5) return rep.code(400).send({ fout: 'Een toelichting is verplicht bij het overschrijven van het maatregeltype.' });
    if (req.body.type !== null && !geldigType(req.body.type)) return rep.code(400).send({ fout: 'Kies een maatregel uit de catalogus voor auto, fiets en voetganger.' });
    transactie(() => {
      const oud = geldendType(w);
      w.override = req.body.type ? { type: req.body.type, toelichting, ...wie(o.g) } : undefined;
      wegvakken.bewaar(w);
      log(o.t.id, o.g, req.body.type ? 'maatregeltype overschreven' : 'override ingetrokken', `wegvak ${w.volgorde} (${Math.round(w.van)}-${Math.round(w.tot)} m)`, oud ? typeCode(oud) : 'handmatig beoordelen', req.body.type ? typeCode(req.body.type) : (w.classificatie.voorstel ? typeCode(w.classificatie.voorstel) : 'handmatig beoordelen'), toelichting);
      herleid(o.t);
    });
    return planVan(o.t.id);
  });
  // Telling per wegvak: vervangt het kental voor intensiteit en vrachtaandeel; daarna wordt opnieuw geclassificeerd.
  app.post('/api/traces/:id/wegvakken/:oid/telling', async (req: Rq<{ intensiteit: number | null; vrachtAandeel?: number | null; bron?: string; heleStraat?: boolean }>, rep) => {
    const o = open(req, rep);
    if (!o) return;
    const w = wegvakken.een(req.params.oid!);
    if (!w) return rep.code(404).send({ fout: 'Wegvak niet gevonden.' });
    const b = req.body ?? ({} as { intensiteit: number | null });
    let telling: Telling | undefined;
    if (b.intensiteit !== null) {
      const i = Number(b.intensiteit), v = b.vrachtAandeel === null || b.vrachtAandeel === undefined ? null : Number(b.vrachtAandeel), bron = String(b.bron ?? '').trim();
      if (!(i >= 1 && i <= 20000)) return rep.code(400).send({ fout: 'Vul de intensiteit in het maatgevende uur in (1 tot 20.000 mvt/u, beide richtingen samen).' });
      if (v !== null && !(v >= 0 && v <= 1)) return rep.code(400).send({ fout: 'Het aandeel vrachtverkeer ligt tussen 0 en 100%.' });
      if (bron.length < 3) return rep.code(400).send({ fout: 'Vermeld de herkomst van de telling (bijvoorbeeld telling gemeente met datum, of verkeersmodel).' });
      telling = { intensiteit: Math.round(i), vrachtAandeel: v, bron: bron.slice(0, 300), ...wie(o.g) };
    }
    const straat = w.kenmerken.straat.waarde;
    const doel = b.heleStraat && straat ? wegvakken.van(o.t.id).filter((x) => x.kenmerken.straat.waarde === straat) : [w];
    transactie(() => {
      for (const x of doel) { x.telling = telling; wegvakken.bewaar(x); }
      const oud = w.telling ? { intensiteit: w.telling.intensiteit, vrachtAandeel: w.telling.vrachtAandeel, bron: w.telling.bron } : 'kental van de app';
      log(o.t.id, o.g, telling ? 'telling ingevoerd' : 'telling verwijderd', doel.length > 1 ? `${doel.length} wegvakken ${straat}` : `wegvak ${w.volgorde} (${Math.round(w.van)}-${Math.round(w.tot)} m)`, oud, telling ? { intensiteit: telling.intensiteit, vrachtAandeel: telling.vrachtAandeel, bron: telling.bron } : 'kental van de app');
    });
    await verwerk(o.t, o.g, false, true);
    return planVan(o.t.id);
  });
  // ---------- Aanpassingen per knelpunt ----------
  app.post('/api/traces/:id/knelpunten/:oid/aanpassing', async (req: Rq<{ symbolen: Symbool[]; maatregel: Maatregeltype | null; toelichting: string }>, rep) => {
    const o = open(req, rep);
    if (!o) return;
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
      knelpunten.bewaar(k);
      log(o.t.id, o.g, 'knelpunt aangepast', `${k.naam} (${Math.round(k.station)} m)`, oud, { maatregel: k.maatregel ? typeCode(k.maatregel) : null, symbolen: k.symbolen.length }, toelichting);
      fasen.vervang(o.t.id, faseer(o.t.verwerking?.lengte ?? 0, o.t.invoer, wegvakken.van(o.t.id), knelpunten.van(o.t.id), o.t.verwerking?.anderWerk));
    });
    return planVan(o.t.id);
  });
  app.post('/api/traces/:id/knelpunten/:oid/omleiding', async (req: Rq<{ advies: OmleidingAdvies | null; lijn: LngLat[] }>, rep) => {
    const o = open(req, rep);
    if (!o) return;
    const k = knelpunten.een(req.params.oid!);
    if (!k) return rep.code(404).send({ fout: 'Knelpunt niet gevonden.' });
    if (!Array.isArray(req.body?.lijn)) return rep.code(400).send({ fout: 'Ongeldige omleidingsroute.' });
    transactie(() => {
      k.omleiding = req.body.advies ?? undefined;
      k.omleidingLijn = req.body.lijn.length >= 2 ? req.body.lijn : undefined;
      knelpunten.bewaar(k);
      log(o.t.id, o.g, k.omleidingLijn ? 'omleiding bepaald' : 'omleiding verwijderd', `${k.naam} (${Math.round(k.station)} m)`, null, k.omleiding ? { routes: k.omleiding.routes.map((r) => `${r.doelgroep}: ${Math.round(r.lengte)} m`), bron: k.omleiding.bron } : null);
      fasen.vervang(o.t.id, faseer(o.t.verwerking?.lengte ?? 0, o.t.invoer, wegvakken.van(o.t.id), knelpunten.van(o.t.id), o.t.verwerking?.anderWerk));
    });
    return planVan(o.t.id);
  });
  // ---------- Naam en prijsindicatie ----------
  app.get('/api/naam', async () => instelling('gebruiker', NAAM_STANDAARD));
  app.put<{ Body: { naam: string } }>('/api/naam', async (req, rep) => {
    const naam = String(req.body?.naam ?? '').trim();
    if (!naam) return rep.code(400).send({ fout: 'Vul een naam in.' });
    zetInstelling('gebruiker', { naam });
    return { naam };
  });
  app.get('/api/prijsinstelling', async () => instelling<Prijsinstelling>('prijs', PRIJS_STANDAARD));
  app.put<{ Body: Prijsinstelling }>('/api/prijsinstelling', async (req, rep) => {
    const p = { perKilometer: Number(req.body?.perKilometer), perKnelpunt: Number(req.body?.perKnelpunt) };
    if (!(p.perKilometer >= 0) || !(p.perKnelpunt >= 0)) return rep.code(400).send({ fout: 'Vul bedragen van 0 of hoger in.' });
    zetInstelling('prijs', p);
    return p;
  });
  app.get<{ Params: { id: string } }>('/api/traces/:id/prijs', async (req, rep) => {
    const t = traces.een(req.params.id);
    if (!t) return rep.code(404).send({ fout: 'Tracéplan niet gevonden.' });
    const p = instelling<Prijsinstelling>('prijs', PRIJS_STANDAARD);
    const km = (t.verwerking?.lengte ?? 0) / 1000, kp = knelpunten.van(t.id);
    const r2 = (x: number) => Math.round(x * 100) / 100;
    return { instelling: p, kilometers: r2(km), knelpunten: kp.length, bedragKm: r2(km * p.perKilometer), bedragKnelpunten: r2(kp.length * p.perKnelpunt), totaal: r2(km * p.perKilometer + kp.length * p.perKnelpunt) };
  });
}
