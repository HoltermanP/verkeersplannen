import { useEffect, useRef } from 'react';
import { aanloopSleutel, AANLOOP_LENGTE, bbox, geenAanloop, naarRD, Wegennet, type Aanloop, type LngLat, type Project, type XY } from '../core';
import { ogcItems, PDOK } from './pdok';

// Baansubsoorten in het NWB die geen rijbaan zijn (fietspad, voetpad, ruiterpad, veer, busbaan).
const GEEN_RIJBAAN = new Set(['FP', 'VP', 'RP', 'VD', 'VZ', 'BU', 'OVB', 'BUS', 'TRB_FP']);

/** Haal de rijbanen rond het werkvak uit het NWB (PDOK) en bepaal het wegverloop vóór en na het werkvak. */
export async function haalAanloop(werkvak: LngLat[]): Promise<Aanloop> {
  const f = await ogcItems<{ bst_code?: string }>(PDOK.nwb, 'wegvakken', bbox(werkvak, AANLOOP_LENGTE + 50));
  const wegen: XY[][] = [];
  for (const x of f) {
    if (GEEN_RIJBAAN.has(String(x.properties.bst_code ?? ''))) continue;
    const g = x.geometry;
    const lijnen = g.type === 'LineString' ? [g.coordinates as LngLat[]] : g.type === 'MultiLineString' ? (g.coordinates as LngLat[][]) : [];
    for (const l of lijnen) wegen.push(l.map((p) => naarRD([p[0], p[1]])));
  }
  return new Wegennet(wegen).aanloop(werkvak, 'NWB (PDOK)');
}

/**
 * Bepaalt bij elke fase het wegverloop rond het werkvak, en opnieuw als het werkvak verandert.
 * Lukt het ophalen niet, dan blijft de plaatsing rechtdoor tekenen zoals voorheen.
 */
export function useAutoAanloop(project: Project | null, wijzig: (f: (p: Project) => Project) => void) {
  const gedaan = useRef(new Set<string>());
  useEffect(() => {
    if (!project) return;
    for (const fase of project.fasen) {
      if (fase.werkvak.length < 2) continue;
      const sleutel = aanloopSleutel(fase.werkvak);
      if (fase.aanloop?.sleutel === sleutel || gedaan.current.has(sleutel)) continue;
      gedaan.current.add(sleutel);
      const werkvak = fase.werkvak;
      haalAanloop(werkvak)
        .catch(() => geenAanloop(werkvak, 'NWB (PDOK) niet bereikbaar'))
        .then((aanloop) => wijzig((p) => ({ ...p, fasen: p.fasen.map((x) => (x.id === fase.id && aanloopSleutel(x.werkvak) === sleutel ? { ...x, aanloop } : x)) })));
    }
  }, [project, wijzig]);
}
