// De hele verwerking van een tracé in één zuivere functie: segmenteren, classificeren, groeperen,
// knelpunten detecteren en faseren. De server levert de brondata en de beslistabel aan.

import { naarRD } from '../geo';
import { AANVULLENDE_BRON, BRON_NAAM, type Brondata, type Bronsleutel } from './brondata';
import type { ProfielBronnen } from '../profiel/resolve';
import { maakWegvakken } from './classificatie';
import { faseer } from './fasering';
import { detecteerKnelpunten, stationTekst, vlakkenLangsTrace } from './knelpunten';
import { segmenteer } from './segmentatie';
import { moetHandmatig, werkvakBreedte, type BeslistabelVersie, type Bronmelding, type Knelpunt, type Trace, type TraceFase, type Verwerking, type Wegvak, type WerkLangsTrace } from './types';

/** Wat er niet gecontroleerd is als een bron uitvalt. */
const GEVOLG: Record<Bronsleutel, string> = {
  nwb: 'Wegbeheerder en wegtype ontbreken daar, en kruisingen en rotondes zijn op dat deel niet gedetecteerd.',
  bgt: 'Rijbaanbreedte en afstand tot de rijbaan ontbreken daar, en inritten zijn op dat deel niet gedetecteerd.',
  snelheid: 'De maximumsnelheid ontbreekt daar.',
  kom: 'De ligging binnen of buiten de bebouwde kom ontbreekt daar.',
  wegcategorie: 'Het wegtype is daar afgeleid uit het NWB in plaats van gelezen uit de Wegkenmerkendatabase.',
  osm: 'Bushaltes, scholen, zorginstellingen, hulpdienstposten en buslijnen zijn niet gecontroleerd.',
  rijstroken: 'Het aantal rijstroken is daar niet gecontroleerd.',
  fietsstrook: 'Of er een fiets- of suggestiestrook op de rijbaan ligt, is daar onbekend.',
  obstakels: 'Kruisingen met spoor, water, bruggen en tunnels zijn op dat deel niet gedetecteerd.',
};

export interface Verwerkt { wegvakken: Wegvak[]; knelpunten: Knelpunt[]; fasen: TraceFase[]; verwerking: Verwerking }

export function verwerkTrace(trace: Trace, data: Brondata, tabel: BeslistabelVersie, vorige: { wegvakken: Wegvak[]; knelpunten: Knelpunt[] } = { wegvakken: [], knelpunten: [] }, nieuweId?: () => string, profielen: ProfielBronnen = {},
  /** Werk van anderen uit de NDW-feed; fout = feed niet bereikbaar; weggelaten = niet geraadpleegd. */
  ander?: { werken: WerkLangsTrace[]; stand: string } | { fout: string }): Verwerkt {
  const rd = trace.lijn.map(naarRD);
  const seg = segmenteer(rd, werkvakBreedte(trace.invoer), trace.invoer.zijde, data);
  const wegvakken = maakWegvakken(seg.wegvakken, trace.invoer, tabel.regels, vorige.wegvakken, nieuweId, profielen);
  const knelpunten = detecteerKnelpunten(rd, trace.invoer, trace.methodes, data, wegvakken, vorige.knelpunten, nieuweId, tabel.regels);
  const anderWerk = ander && 'werken' in ander ? ander.werken : undefined;
  const fasen = faseer(seg.lengte, trace.invoer, wegvakken, knelpunten, anderWerk);
  const m = (x: number) => Math.round(x);
  const meldingen: Bronmelding[] = data.uitval.map((u) => ({
    bron: BRON_NAAM[u.bron], ernst: AANVULLENDE_BRON.includes(u.bron) ? 'waarschuwing' as const : 'fout' as const,
    tekst: `${BRON_NAAM[u.bron]} was niet bereikbaar voor ${m(u.van)}-${m(u.tot)} m (${u.tekst}). ${GEVOLG[u.bron]}${AANVULLENDE_BRON.includes(u.bron) ? '' : ' De betrokken wegvakken staan op "handmatig beoordelen".'} Verwerk het tracé later opnieuw.`,
  }));
  const handmatig = wegvakken.filter(moetHandmatig).length;
  if (handmatig) meldingen.push({ bron: 'Classificatie', ernst: 'info', tekst: `${handmatig} van de ${wegvakken.length} wegvakken staan op "handmatig beoordelen".` });
  const plaatshouders = wegvakken.filter((w) => w.classificatie.plaatshouders.length).length;
  if (plaatshouders) meldingen.push({ bron: 'Beslistabel', ernst: 'info', tekst: `${plaatshouders} wegvakken leunen op een drempelwaarde met status "nog te verifiëren" (plaatshouder in de regelset).` });
  if (ander && 'fout' in ander) meldingen.push({ bron: 'NDW', ernst: 'waarschuwing', tekst: `De planningsfeed van NDW was niet bereikbaar (${ander.fout}): werk en evenementen van anderen langs het tracé zijn niet gecontroleerd.` });
  if (anderWerk) {
    const geraakt = new Set(fasen.flatMap((f) => f.conflicten.filter((c) => /^(Evenement|Werk van een andere partij)/.test(c.tekst)).map((c) => c.tekst)));
    meldingen.push({ bron: 'NDW', ernst: geraakt.size ? 'waarschuwing' : 'info', tekst: anderWerk.length
      ? `${anderWerk.length} werk(en) of evenement(en) van anderen binnen 100 m van het tracé vanaf de startdatum; ${geraakt.size} daarvan vallen samen met het werk op die plek (zie de fasering).`
      : 'Geen werk of evenementen van anderen binnen 100 m van het tracé in de planningsfeed van NDW.' });
  }
  for (const w of vlakkenLangsTrace(rd, data).water.filter((x) => x.langs)) {
    meldingen.push({ bron: 'Water (BGT)', ernst: 'waarschuwing', tekst: `Van station ${stationTekst(w.van)} tot ${stationTekst(w.tot)} (${m(w.tot - w.van)} m) ligt de lijn van het tracé in of op de rand van een watergang die met het tracé meeloopt (ter plaatse ca. ${m(w.dwars)} m breed). Dat is geen waterkruising: controleer de ligging van de lijn (berm naast de sloot) of werk de ligging uit met de waterbeheerder.` });
  }
  if ((data.versie ?? 1) < 2) meldingen.push({ bron: 'Brondata', ernst: 'waarschuwing', tekst: 'De bewaarde brondata is van vóór de uitbreiding met rijrichting, rijstroken, fietsstroken, spoor, water en kunstwerken. Kies "Bronnen verversen".' });
  return { wegvakken, knelpunten, fasen, verwerking: { op: data.opgehaald, lengte: seg.lengte, meldingen, ...(ander && 'werken' in ander ? { anderWerk: ander.werken, anderWerkStand: ander.stand } : {}) } };
}
