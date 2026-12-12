import { useCallback, useEffect, useRef, useState } from 'react';
import {
  autoOmleidingNodig, bepaalOmleiding, leesOverpass, middenpunt, omleidingQuery, omleidingSleutel, ZOEKGEBIEDEN,
  type Fase, type OmleidingAdvies, type Omgeving, type PlanUitwerking, type Project,
} from '../core';
import { api } from './api';

/** Haal het wegennet op en bepaal de omleiding; het zoekgebied groeit tot er een route (en zo nodig een vrachtroute) is. */
export async function berekenOmleiding(fase: Fase, keuzeAuto: string, omgeving: Omgeving, sleutel: string, voortgang: (t: string) => void): Promise<OmleidingAdvies> {
  let beste: OmleidingAdvies | null = null;
  let fout = '';
  for (const gebied of ZOEKGEBIEDEN) {
    voortgang(`Wegennet ophalen (OpenStreetMap, tot ${gebied.hoofd / 1000} km)...`);
    const data = await api.osm(omleidingQuery(middenpunt(fase.werkvak), gebied));
    voortgang('Route berekenen...');
    const { wegen, punten } = leesOverpass(data.elements);
    const uit = bepaalOmleiding({
      wegen, punten,
      werkvak: fase.werkvak, werkvakBreedte: fase.werkvakBreedte, positie: fase.positie, zijde: fase.zijde,
      maatregel: keuzeAuto, richting: fase.omleidingRichting,
      intensiteit: omgeving.intensiteitMvtPerUur.waarde, vrachtAandeel: omgeving.vrachtAandeel.waarde,
      rijbaanBreedte: omgeving.profiel.rijbaanBreedte.waarde,
      sleutel, kaartStand: data.osm3s?.timestamp_osm_base,
    });
    if (uit.advies && !uit.uitbreiden) return uit.advies;
    beste ??= uit.advies;
    fout = uit.fout ?? fout;
    if (!uit.uitbreiden) break;
  }
  if (beste) return beste;
  throw new Error(fout || 'Geen omleidingsroute gevonden.');
}

export interface OmleidingStatus { bezig?: string; fout?: string }
export interface OmleidingBesturing { status: Record<string, OmleidingStatus>; herbereken: (faseId: string) => void }

/**
 * Bepaalt de omleiding vanzelf zodra een fase een afsluiting krijgt, en opnieuw als werkvak, maatregel of
 * verkeersgegevens veranderen. Een handgetekende route blijft staan tot de ingenieur zelf om herberekening vraagt.
 */
export function useAutoOmleiding(project: Project | null, plan: PlanUitwerking | null, wijzig: (f: (p: Project) => Project) => void, actief: boolean): OmleidingBesturing {
  const [status, setStatus] = useState<Record<string, OmleidingStatus>>({});
  const geprobeerd = useRef(new Map<string, string>());
  const bezig = useRef(new Set<string>());
  const stand = useRef({ project, plan });
  stand.current = { project, plan };

  const start = useCallback(async (faseId: string) => {
    const { project: p, plan: pl } = stand.current;
    const i = p?.fasen.findIndex((f) => f.id === faseId) ?? -1;
    const fase = p?.fasen[i], fu = pl?.fasen[i];
    if (!fase || !fu || !pl || bezig.current.has(faseId)) return;
    const sleutel = omleidingSleutel(fase, fu.keuze.auto, pl.omgeving.intensiteitMvtPerUur.waarde, pl.omgeving.vrachtAandeel.waarde);
    bezig.current.add(faseId);
    geprobeerd.current.set(faseId, sleutel);
    const zet = (s: OmleidingStatus) => setStatus((oud) => ({ ...oud, [faseId]: s }));
    try {
      const advies = await berekenOmleiding(fase, fu.keuze.auto, pl.omgeving, sleutel, (t) => zet({ bezig: t }));
      const werkvak = JSON.stringify(fase.werkvak);
      // is het werkvak intussen gewijzigd, dan volgt vanzelf een nieuwe berekening
      wijzig((x) => ({ ...x, fasen: x.fasen.map((f) => (f.id === faseId && JSON.stringify(f.werkvak) === werkvak ? { ...f, omleiding: advies.routes[0].lijn, omleidingAdvies: advies } : f)) }));
      zet({});
    } catch (e) {
      zet({ fout: (e as Error).message });
    } finally {
      bezig.current.delete(faseId);
    }
  }, [wijzig]);

  useEffect(() => {
    if (!project || !plan || !actief) return;
    const t = window.setTimeout(() => {
      project.fasen.forEach((fase, i) => {
        const fu = plan.fasen[i];
        if (!fu) return;
        if (!autoOmleidingNodig(fu.keuze.auto) || fase.werkvak.length < 2) {
          // maatregel vraagt geen omleiding meer: de berekende route vervalt (een handgetekende blijft staan)
          if (fase.omleidingAdvies) wijzig((x) => ({ ...x, fasen: x.fasen.map((f) => (f.id === fase.id ? { ...f, omleiding: [], omleidingAdvies: undefined } : f)) }));
          return;
        }
        if (fase.omleiding.length >= 2 && !fase.omleidingAdvies) return;
        const sleutel = omleidingSleutel(fase, fu.keuze.auto, plan.omgeving.intensiteitMvtPerUur.waarde, plan.omgeving.vrachtAandeel.waarde);
        if (fase.omleidingAdvies?.sleutel === sleutel || geprobeerd.current.get(fase.id) === sleutel) return;
        void start(fase.id);
      });
    }, 1200);
    return () => clearTimeout(t);
  }, [project, plan, actief, wijzig, start]);

  return { status, herbereken: (faseId) => void start(faseId) };
}
