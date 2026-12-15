import type {
  AuditRegel, BeslistabelVersie, Beslisregel, Knelpunt, KruisingMethode, LngLat, Maatregeltype, OmleidingAdvies, Prijsinstelling, Symbool, Trace, TraceFase, TraceInvoer, Wegvak,
} from '../../core';

export class ApiFout extends Error {
  constructor(public status: number, tekst: string) { super(tekst); }
}

async function vraag<T>(pad: string, opties: RequestInit = {}): Promise<T> {
  const res = await fetch(pad, { ...opties, headers: opties.body ? { 'Content-Type': 'application/json' } : {} });
  if (!res.ok) {
    let fout = `${res.status} ${res.statusText}`;
    try { fout = (await res.json()).fout ?? fout; } catch { /* geen JSON */ }
    throw new ApiFout(res.status, fout);
  }
  return res.json();
}
const post = (b?: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(b ?? {}) });
const put = (b: unknown): RequestInit => ({ method: 'PUT', body: JSON.stringify(b) });

export interface TraceRegel { id: string; naam: string; projectnummer: string; gewijzigd: string; opsteller: string; lengte: number; startdatum: string }
export interface Plan { trace: Trace; wegvakken: Wegvak[]; knelpunten: Knelpunt[]; fasen: TraceFase[] }
export interface Prijsindicatie { instelling: Prijsinstelling; kilometers: number; knelpunten: number; bedragKm: number; bedragKnelpunten: number; totaal: number }

export const tapi = {
  naam: () => vraag<{ naam: string }>('/api/naam'),
  bewaarNaam: (naam: string) => vraag<{ naam: string }>('/api/naam', put({ naam })),

  traces: () => vraag<TraceRegel[]>('/api/traces'),
  nieuw: (naam: string) => vraag<Trace>('/api/traces', post({ naam })),
  uitBestand: (b: { bestandsnaam: string; pdf?: string; lijn?: LngLat[]; formaat?: string; meldingen?: string[]; naam?: string; klantId?: string | null; omschrijving?: string; invoer?: Partial<TraceInvoer>; afstandWegas?: number }) => vraag<Plan>('/api/traces/uit-bestand', post(b)),
  plan: (id: string) => vraag<Plan>(`/api/traces/${id}`),
  wijzig: (id: string, b: { naam?: string; klantId?: string | null; omschrijving?: string; lijn?: LngLat[]; bron?: Trace['bron']; invoer?: TraceInvoer; methodes?: Record<string, KruisingMethode> }) => vraag<Plan>(`/api/traces/${id}`, put(b)),
  archiveer: (id: string) => vraag(`/api/traces/${id}`, { method: 'DELETE' }),
  audit: (id: string) => vraag<AuditRegel[]>(`/api/traces/${id}/audit`),
  verwerk: (id: string, vers = false) => vraag<Plan>(`/api/traces/${id}/verwerk`, post({ vers })),
  faseer: (id: string) => vraag<Plan>(`/api/traces/${id}/faseer`, post()),

  overschrijf: (id: string, wegvakId: string, b: { type: Maatregeltype | null; toelichting: string }) => vraag<Plan>(`/api/traces/${id}/wegvakken/${wegvakId}/override`, post(b)),
  /** Telling voor een wegvak (of de hele straat); intensiteit null = terug naar het kental van de app. */
  telling: (id: string, wegvakId: string, b: { intensiteit: number | null; vrachtAandeel?: number | null; bron?: string; heleStraat?: boolean }) => vraag<Plan>(`/api/traces/${id}/wegvakken/${wegvakId}/telling`, post(b)),
  pasKnelpuntAan: (id: string, knelpuntId: string, b: { symbolen: Symbool[]; maatregel: Maatregeltype | null; toelichting: string }) => vraag<Plan>(`/api/traces/${id}/knelpunten/${knelpuntId}/aanpassing`, post(b)),
  zetOmleiding: (id: string, knelpuntId: string, b: { advies: OmleidingAdvies | null; lijn: LngLat[] }) => vraag<Plan>(`/api/traces/${id}/knelpunten/${knelpuntId}/omleiding`, post(b)),
  prijs: (id: string) => vraag<Prijsindicatie>(`/api/traces/${id}/prijs`),
  prijsinstelling: () => vraag<Prijsinstelling>('/api/prijsinstelling'),
  bewaarPrijsinstelling: (p: Prijsinstelling) => vraag<Prijsinstelling>('/api/prijsinstelling', put(p)),

  beslistabel: () => vraag<BeslistabelVersie[]>('/api/beslistabel'),
  nieuweBeslistabel: (b: { omschrijving: string; regels: Beslisregel[] }) => vraag<BeslistabelVersie>('/api/beslistabel', post(b)),
};
