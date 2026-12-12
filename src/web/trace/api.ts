import type {
  AuditRegel, BeslistabelVersie, Beslisregel, Gebruiker, Knelpunt, KruisingMethode, LngLat, Maatregeltype, OmleidingAdvies, Prijsinstelling, Rol, Symbool, Trace, TraceFase, TraceInvoer, Wegvak,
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

export interface TraceRegel { id: string; naam: string; projectnummer: string; status: Trace['status']; gewijzigd: string; opsteller: string; lengte: number; startdatum: string }
export interface Plan { trace: Trace; wegvakken: Wegvak[]; knelpunten: Knelpunt[]; fasen: TraceFase[] }
export interface GebruikerRij extends Gebruiker { actief: boolean }
export interface Prijsindicatie { instelling: Prijsinstelling; kilometers: number; knelpunten: number; bedragKm: number; bedragKnelpunten: number; totaal: number; reviewSeconden: { wegvakken: number; knelpunten: number; perWegvak: number; perKnelpunt: number } }

export const tapi = {
  ik: () => vraag<{ gebruiker: Gebruiker | null; eersteGebruik: boolean }>('/api/auth/ik'),
  eerste: (b: { email: string; naam: string; wachtwoord: string }) => vraag<{ gebruiker: Gebruiker }>('/api/auth/eerste', post(b)),
  login: (b: { email: string; wachtwoord: string }) => vraag<{ gebruiker: Gebruiker }>('/api/auth/login', post(b)),
  uit: () => vraag('/api/auth/uit', post()),
  gebruikers: () => vraag<GebruikerRij[]>('/api/gebruikers'),
  nieuweGebruiker: (b: { email: string; naam: string; wachtwoord: string; rollen: Rol[] }) => vraag<GebruikerRij>('/api/gebruikers', post(b)),
  bewaarGebruiker: (id: string, b: { naam: string; rollen: Rol[]; actief: boolean; wachtwoord?: string }) => vraag<GebruikerRij>(`/api/gebruikers/${id}`, put(b)),

  traces: () => vraag<TraceRegel[]>('/api/traces'),
  nieuw: (naam: string) => vraag<Trace>('/api/traces', post({ naam })),
  plan: (id: string) => vraag<Plan>(`/api/traces/${id}`),
  wijzig: (id: string, b: { naam?: string; lijn?: LngLat[]; bron?: Trace['bron']; invoer?: TraceInvoer; methodes?: Record<string, KruisingMethode> }) => vraag<Plan>(`/api/traces/${id}`, put(b)),
  archiveer: (id: string) => vraag(`/api/traces/${id}`, { method: 'DELETE' }),
  audit: (id: string) => vraag<AuditRegel[]>(`/api/traces/${id}/audit`),
  verwerk: (id: string, vers = false) => vraag<Plan>(`/api/traces/${id}/verwerk`, post({ vers })),
  faseer: (id: string) => vraag<Plan>(`/api/traces/${id}/faseer`, post()),

  status: (id: string, b: { naar: Trace['status']; toelichting: string }) => vraag<Plan>(`/api/traces/${id}/status`, post(b)),
  overschrijf: (id: string, wegvakId: string, b: { type: Maatregeltype | null; toelichting: string }) => vraag<Plan>(`/api/traces/${id}/wegvakken/${wegvakId}/override`, post(b)),
  beoordeelWegvak: (id: string, wegvakId: string) => vraag<Plan>(`/api/traces/${id}/wegvakken/${wegvakId}/beoordeeld`, post()),
  pasKnelpuntAan: (id: string, knelpuntId: string, b: { symbolen: Symbool[]; maatregel: Maatregeltype | null; toelichting: string }) => vraag<Plan>(`/api/traces/${id}/knelpunten/${knelpuntId}/aanpassing`, post(b)),
  zetOmleiding: (id: string, knelpuntId: string, b: { advies: OmleidingAdvies | null; lijn: LngLat[] }) => vraag<Plan>(`/api/traces/${id}/knelpunten/${knelpuntId}/omleiding`, post(b)),
  beoordeelKnelpunt: (id: string, knelpuntId: string) => vraag<Plan>(`/api/traces/${id}/knelpunten/${knelpuntId}/beoordeeld`, post()),
  reviewtijd: (id: string, b: { soort: 'wegvak' | 'knelpunt'; onderwerpId: string; seconden: number }) => vraag(`/api/traces/${id}/reviewtijd`, post(b)),
  vrijgave: (id: string) => vraag<{ vrijgegeven: boolean; kenmerk: string | null; watermerk: string | null; vrijgave: Trace['vrijgave'] | null; beslistabelVersie: number | null }>(`/api/traces/${id}/vrijgave`),
  prijs: (id: string) => vraag<Prijsindicatie>(`/api/traces/${id}/prijs`),
  prijsinstelling: () => vraag<Prijsinstelling>('/api/prijsinstelling'),
  bewaarPrijsinstelling: (p: Prijsinstelling) => vraag<Prijsinstelling>('/api/prijsinstelling', put(p)),

  beslistabel: () => vraag<BeslistabelVersie[]>('/api/beslistabel'),
  nieuweBeslistabel: (b: { omschrijving: string; regels: Beslisregel[] }) => vraag<BeslistabelVersie>('/api/beslistabel', post(b)),
};
