// De hele verwerking van een tracé in één zuivere functie: segmenteren, classificeren, groeperen,
// knelpunten detecteren en faseren. De server levert de brondata en de beslistabel aan.

import { naarRD } from '../geo';
import { BRON_NAAM, type Brondata, type Bronsleutel } from './brondata';
import { maakWegvakken } from './classificatie';
import { faseer } from './fasering';
import { detecteerKnelpunten } from './knelpunten';
import { segmenteer } from './segmentatie';
import { moetHandmatig, werkvakBreedte, type BeslistabelVersie, type Bronmelding, type Knelpunt, type Trace, type TraceFase, type Verwerking, type Wegvak } from './types';

/** Wat er niet gecontroleerd is als een bron uitvalt. */
const GEVOLG: Record<Bronsleutel, string> = {
  nwb: 'Wegbeheerder en wegtype ontbreken daar, en kruisingen en rotondes zijn op dat deel niet gedetecteerd.',
  bgt: 'Rijbaanbreedte en afstand tot de rijbaan ontbreken daar, en inritten zijn op dat deel niet gedetecteerd.',
  snelheid: 'De maximumsnelheid ontbreekt daar.',
  kom: 'De ligging binnen of buiten de bebouwde kom ontbreekt daar.',
  wegcategorie: 'Het wegtype is daar afgeleid uit het NWB in plaats van gelezen uit de Wegkenmerkendatabase.',
  osm: 'Bushaltes, scholen, zorginstellingen en buslijnen zijn niet gecontroleerd.',
};

export interface Verwerkt { wegvakken: Wegvak[]; knelpunten: Knelpunt[]; fasen: TraceFase[]; verwerking: Verwerking }

export function verwerkTrace(trace: Trace, data: Brondata, tabel: BeslistabelVersie, vorige: { wegvakken: Wegvak[]; knelpunten: Knelpunt[] } = { wegvakken: [], knelpunten: [] }, nieuweId?: () => string): Verwerkt {
  const rd = trace.lijn.map(naarRD);
  const seg = segmenteer(rd, werkvakBreedte(trace.invoer), trace.invoer.zijde, data);
  const wegvakken = maakWegvakken(seg.wegvakken, trace.invoer, tabel.regels, vorige.wegvakken, nieuweId);
  const knelpunten = detecteerKnelpunten(rd, trace.invoer, trace.methodes, data, wegvakken, vorige.knelpunten, nieuweId, tabel.regels);
  const fasen = faseer(seg.lengte, trace.invoer, wegvakken, knelpunten);
  const m = (x: number) => Math.round(x);
  const meldingen: Bronmelding[] = data.uitval.map((u) => ({
    bron: BRON_NAAM[u.bron], ernst: u.bron === 'wegcategorie' ? 'waarschuwing' as const : 'fout' as const,
    tekst: `${BRON_NAAM[u.bron]} was niet bereikbaar voor ${m(u.van)}-${m(u.tot)} m (${u.tekst}). ${GEVOLG[u.bron]} De betrokken wegvakken staan op "handmatig beoordelen". Verwerk het tracé later opnieuw.`,
  }));
  const handmatig = wegvakken.filter(moetHandmatig).length;
  if (handmatig) meldingen.push({ bron: 'Classificatie', ernst: 'info', tekst: `${handmatig} van de ${wegvakken.length} wegvakken staan op "handmatig beoordelen".` });
  const plaatshouders = wegvakken.filter((w) => w.classificatie.plaatshouders.length).length;
  if (plaatshouders) meldingen.push({ bron: 'Beslistabel', ernst: 'info', tekst: `${plaatshouders} wegvakken leunen op een drempelwaarde met status "nog te verifiëren" (plaatshouder in de regelset).` });
  return { wegvakken, knelpunten, fasen, verwerking: { op: data.opgehaald, lengte: seg.lengte, meldingen } };
}
