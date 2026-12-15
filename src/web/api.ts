import { vulInstellingenAan, type AnderWerk, type CrowInvulling, type Factuur, type FactuurVoorstel, type GebiedProfiel, type GemeenteProfiel, type Instellingen, type Intake, type Klant, type LngLat, type Project, type Wegcategorie } from '../core';

/** Fout van de server, met de HTTP-status (409 = intussen elders gewijzigd of nog in gebruik). */
export class ApiFout extends Error {
  constructor(bericht: string, public status: number) { super(bericht); }
}

async function vraag<T>(pad: string, opties: RequestInit = {}): Promise<T> {
  // zonder inhoud geen Content-Type: de server weigert een leeg JSON-bericht
  const res = await fetch(pad, { ...opties, headers: { ...(opties.body ? { 'Content-Type': 'application/json' } : {}), ...(opties.headers ?? {}) } });
  if (!res.ok) {
    let fout = `${res.status} ${res.statusText}`;
    try { fout = (await res.json()).fout ?? fout; } catch { /* leeg */ }
    throw new ApiFout(fout, res.status);
  }
  return res.json();
}
const json = (b: unknown) => JSON.stringify(b);

export const api = {
  klanten: () => vraag<Klant[]>('/api/klanten'),
  nieuweKlant: (k: Partial<Klant>) => vraag<Klant>('/api/klanten', { method: 'POST', body: json(k) }),
  bewaarKlant: (k: Klant) => vraag<Klant>(`/api/klanten/${k.id}`, { method: 'PUT', body: json(k) }),
  verwijderKlant: (id: string) => vraag(`/api/klanten/${id}`, { method: 'DELETE' }),
  projecten: () => vraag<Project[]>('/api/projecten'),
  project: (id: string) => vraag<Project>(`/api/projecten/${id}`),
  nieuwProject: (p: Project) => vraag<Project>('/api/projecten', { method: 'POST', body: json(p) }),
  bewaarProject: (p: Project) => vraag<Project>(`/api/projecten/${p.id}`, { method: 'PUT', body: json(p) }),
  verwijderProject: (id: string) => vraag(`/api/projecten/${id}`, { method: 'DELETE' }),
  prullenbak: () => vraag<{ projecten: (Project & { verwijderd: string })[]; klanten: (Klant & { verwijderd: string })[] }>('/api/prullenbak'),
  herstel: (soort: 'projecten' | 'klanten', id: string) => vraag(`/api/prullenbak/${soort}/${id}/herstel`, { method: 'POST' }),
  gezondheid: () => vraag<{ ok: boolean; database: string; backupMap: string; laatsteBackup: { bestand: string; gemaakt: string } | null }>('/api/gezondheid'),
  backups: () => vraag<{ map: string; backups: { bestand: string; gemaakt: string; grootte: number; soort: 'back-up' | 'voor herstel' }[] }>('/api/backups'),
  maakBackup: () => vraag('/api/backups', { method: 'POST' }),
  zetBackupTerug: (bestand: string) => vraag<{ veiligheidskopie: string }>(`/api/backups/${encodeURIComponent(bestand)}/herstel`, { method: 'POST' }),
  versieStand: (id: string, nummer: number) => vraag<Project>(`/api/projecten/${id}/versies/${nummer}`),
  bewaarVersieStand: (id: string, nummer: number, p: Project) => vraag(`/api/projecten/${id}/versies/${nummer}`, { method: 'PUT', body: json(p) }),
  crow: () => vraag<CrowInvulling>('/api/crow'),
  bewaarCrow: (c: CrowInvulling) => vraag<CrowInvulling>('/api/crow', { method: 'PUT', body: json(c) }),
  intakeLink: (id: string) => vraag<{ token: string }>(`/api/projecten/${id}/intake-link`, { method: 'POST' }),
  intakeLinks: (id: string) => vraag<{ token: string; aangemaakt: string; ingevuld: string | null }[]>(`/api/projecten/${id}/intake-links`),
  historie: (id: string) => vraag<{ id: number; opgeslagen: string }[]>(`/api/projecten/${id}/historie`),
  historieVersie: (id: string, hid: number) => vraag<Project>(`/api/projecten/${id}/historie/${hid}`),
  intake: (token: string) => vraag<{ projectnaam: string; intake: Intake; werkvak: LngLat[]; klant: Klant | null }>(`/api/intake/${token}`),
  stuurIntake: (token: string, body: { intake: Intake; werkvak: LngLat[]; klant: Partial<Klant> }) => vraag(`/api/intake/${token}`, { method: 'PUT', body: json(body) }),
  profielen: () => vraag<{ gemeenten: Record<string, GemeenteProfiel>; gebieden: GebiedProfiel[] }>('/api/profielen'),
  bewaarGemeente: (g: GemeenteProfiel) => vraag<GemeenteProfiel>(`/api/profielen/gemeenten/${g.code}`, { method: 'PUT', body: json(g) }),
  bewaarGebied: (g: GebiedProfiel) => vraag<GebiedProfiel>(`/api/profielen/gebieden/${g.id}`, { method: 'PUT', body: json(g) }),
  verwijderGebied: (id: string) => vraag(`/api/profielen/gebieden/${id}`, { method: 'DELETE' }),
  instellingen: async () => vulInstellingenAan(await vraag<Partial<Instellingen>>('/api/instellingen')),
  bewaarInstellingen: (i: Instellingen) => vraag<Instellingen>('/api/instellingen', { method: 'PUT', body: json(i) }),
  facturen: (projectId?: string) => vraag<Factuur[]>('/api/facturen' + (projectId ? `?project=${encodeURIComponent(projectId)}` : '')),
  nieuweFactuur: (f: FactuurVoorstel) => vraag<Factuur>('/api/facturen', { method: 'POST', body: json(f) }),
  bewaarFactuur: (f: Factuur) => vraag<Factuur>(`/api/facturen/${f.id}`, { method: 'PUT', body: json(f) }),
  werken: (lijnen: LngLat[][], straal: number) => vraag<{ stand: string; werken: AnderWerk[] }>('/api/werken', { method: 'POST', body: json({ lijnen, straal }) }),
  wegkenmerken: (lijn: LngLat[]) => vraag<{ wegvak: { id: number; straat: string; eenrichting: boolean } | null; snelheid: number | null; binnenKom: boolean | null; wegcategorie: Wegcategorie | null; wegcategorieTekst: string; uitval: string[] }>('/api/wegkenmerken', { method: 'POST', body: json({ lijn }) }),
  osm: (query: string) => vraag<{ elements: OsmElement[]; osm3s?: { timestamp_osm_base?: string } }>('/api/osm', { method: 'POST', body: json({ query }) }),
};

export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
  nodes?: number[];
  geometry?: { lat: number; lon: number }[];
}
