import { useEffect, useRef } from 'react';
import { beoordeelRoute, routeLijnen, routeSleutel, routeToetsQuery, type AnderWerk, type Fase, type PlanUitwerking, type Project, type RouteElement, type RouteToets } from '../core';
import { api } from './api';

/** Haal op wat er aan de route ligt en beoordeel het. Een bron die niet antwoordt, komt als 'niet getoetst' in de uitkomst. */
export async function toetsRoute(fase: Fase, start: string, eind: string): Promise<RouteToets> {
  const lijnen = routeLijnen(fase);
  const [osm, ndw] = await Promise.allSettled([
    api.osm(routeToetsQuery(lijnen, !fase.omleidingAdvies)),
    api.werken(lijnen, 30),
  ]);
  return beoordeelRoute({
    fase, start, eind,
    elementen: osm.status === 'fulfilled' ? (osm.value.elements as RouteElement[]) : null,
    werken: ndw.status === 'fulfilled' ? (ndw.value.werken as AnderWerk[]) : null,
  });
}

/** Toetst de omleidingsroute van elke fase zodra die er is, en opnieuw als route of periode verandert. */
export function useRouteToets(project: Project | null, plan: PlanUitwerking | null, wijzig: (f: (p: Project) => Project) => void, actief: boolean) {
  const geprobeerd = useRef(new Map<string, string>());
  useEffect(() => {
    if (!project || !plan || !actief) return;
    const t = window.setTimeout(() => {
      project.fasen.forEach((fase, i) => {
        const fu = plan.fasen[i];
        if (!fu) return;
        if (!routeLijnen(fase).length) {
          if (fase.routeToets) wijzig((x) => ({ ...x, fasen: x.fasen.map((f) => (f.id === fase.id ? { ...f, routeToets: undefined } : f)) }));
          return;
        }
        const sleutel = routeSleutel(fase, fu.planning.start, fu.planning.eind);
        if (fase.routeToets?.sleutel === sleutel || geprobeerd.current.get(fase.id) === sleutel) return;
        geprobeerd.current.set(fase.id, sleutel);
        toetsRoute(fase, fu.planning.start, fu.planning.eind)
          .then((uit) => wijzig((x) => ({ ...x, fasen: x.fasen.map((f) => (f.id === fase.id && routeLijnen(f).length ? { ...f, routeToets: uit } : f)) })))
          .catch(() => { /* volgende wijziging probeert het opnieuw */ });
      });
    }, 2500);
    return () => clearTimeout(t);
  }, [project, plan, actief, wijzig]);
}
