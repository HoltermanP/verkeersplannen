import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { LngLatBounds, Map as MLMap, Marker, NavigationControl, ScaleControl, type GeoJSONSource, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Lijn, maakMaatOpmaak, maatTekst, naarWGS, OMLEIDING_KLEUR, type LngLat, type Maat, type P2, type PuntObject, type Symbool, type SymboolType, type VrijeRuimteStrook } from '../core';
import { ONDERGRONDEN, type Ondergrond } from './pdok';
import { dwarsmaatSvg, maatSvg } from './maatsvg';
import { symboolSvg } from './symboolgrafiek';

export interface WerkvakLaag { id: string; naam: string; lijn: LngLat[]; breedte: number; actief: boolean }
export type TekenModus = null | { soort: 'lijn' | 'polygoon'; doel: string; start?: LngLat[] };

export interface KaartProps {
  werkvakken?: WerkvakLaag[];
  omleidingen?: LngLat[][];
  /** Aparte omleiding voor vrachtverkeer, gestreept over de gewone route getekend. */
  omleidingenVracht?: LngLat[][];
  symbolen?: Symbool[];
  /** Maatketting over de tekening; kant 1 = rechts van de tekenrichting. */
  maten?: Maat[];
  maatKant?: 1 | -1;
  /** Vrije ruimte tussen werkruimte en langsafzetting: strook met dwarsmaat. */
  vrijeRuimte?: VrijeRuimteStrook[];
  geselecteerd?: string | null;
  punten?: PuntObject[];
  gebieden?: { id: string; naam: string; polygoon: LngLat[] }[];
  tekenen?: TekenModus;
  plaatsen?: { type: SymboolType; code?: string } | null;
  symbolenBewerkbaar?: boolean;
  hoogte?: number | string;
  start?: { center: LngLat; zoom: number };
  onTekenKlaar?: (doel: string, punten: LngLat[]) => void;
  onTekenAnnuleer?: () => void;
  onPlaats?: (p: LngLat) => void;
  onVerplaats?: (id: string, p: LngLat) => void;
  onSelecteer?: (id: string | null) => void;
  onKlik?: (p: LngLat) => void;
  /** Vrije gekleurde lijnen (tracéplan: wegvakken per maatregeltype of fase). */
  lijnen?: { id: string; lijn: LngLat[]; kleur: string; breedte?: number; gekozen?: boolean }[];
  /** Vrije gekleurde punten (tracéplan: knelpunten). */
  markeringen?: { id: string; positie: LngLat; kleur: string; gekozen?: boolean }[];
  onLijnKlik?: (id: string) => void;
  onMarkeringKlik?: (id: string) => void;
}

export interface KaartHandle {
  kaart: () => MLMap | null;
  zoomNaar: (pts: LngLat[], marge?: number) => void;
  zetOndergrond: (o: Ondergrond) => void;
}

const NL: { center: LngLat; zoom: number } = { center: [5.3, 52.15], zoom: 7 };

function stijl(o: Ondergrond): StyleSpecification {
  const b = ONDERGRONDEN[o];
  return {
    version: 8,
    sources: { ondergrond: { type: 'raster', tiles: [b.url], tileSize: 256, maxzoom: b.max, attribution: b.attributie } },
    layers: [{ id: 'ondergrond', type: 'raster', source: 'ondergrond' }],
  };
}

const leeg = { type: 'FeatureCollection' as const, features: [] as GeoJSON.Feature[] };

function werkvakPolygoon(lijn: LngLat[], breedte: number): LngLat[] | null {
  if (lijn.length < 2) return null;
  const l = Lijn.vanWGS(lijn);
  const links: LngLat[] = [], rechts: LngLat[] = [];
  const stations = [...l.cum];
  for (const s of stations) {
    links.push(naarWGS(l.offset(s, breedte / 2)));
    rechts.push(naarWGS(l.offset(s, -breedte / 2)));
  }
  return [...links, ...rechts.reverse(), links[0]];
}

export const Kaart = forwardRef<KaartHandle, KaartProps>(function Kaart(props, ref) {
  const div = useRef<HTMLDivElement>(null);
  const kaart = useRef<MLMap | null>(null);
  const [geladen, setGeladen] = useState(false);
  const [ondergrond, setOndergrond] = useState<Ondergrond>('brt');
  const [tekenPunten, setTekenPunten] = useState<LngLat[]>([]);
  const [toonMaten, setToonMaten] = useState(true);
  const maatLaag = useRef<SVGSVGElement>(null);
  const markers = useRef(new Map<string, { m: Marker; sleutel: string }>());
  const propsRef = useRef(props);
  propsRef.current = props;
  const tekenRef = useRef(tekenPunten);
  tekenRef.current = tekenPunten;

  useImperativeHandle(ref, () => ({
    kaart: () => kaart.current,
    zoomNaar: (pts, marge = 60) => {
      if (!kaart.current || !pts.length) return;
      const b = new LngLatBounds(pts[0], pts[0]);
      pts.forEach((p) => b.extend(p));
      kaart.current.fitBounds(b, { padding: marge, maxZoom: 19, duration: 0 });
    },
    zetOndergrond: (o) => setOndergrond(o),
  }));

  // Kaart aanmaken
  useEffect(() => {
    const st = propsRef.current.start ?? NL;
    const m = new MLMap({
      container: div.current!,
      style: stijl('brt'),
      center: st.center,
      zoom: st.zoom,
      maxZoom: 21,
      canvasContextAttributes: { preserveDrawingBuffer: true },
      attributionControl: { compact: true },
    });
    m.addControl(new NavigationControl({ showCompass: true }), 'top-right');
    m.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left');
    m.on('load', () => {
      const lagen = () => {
        for (const id of ['werkvak-vlak', 'werkvak-lijn', 'vrije-ruimte', 'omleiding', 'omleiding-vracht', 'tekenen', 'tekenen-punten', 'poi', 'gebieden', 'vrije-lijnen', 'vrije-punten']) {
          if (!m.getSource(id)) m.addSource(id, { type: 'geojson', data: leeg });
        }
        const add = (l: Parameters<MLMap['addLayer']>[0]) => { if (!m.getLayer(l.id)) m.addLayer(l); };
        add({ id: 'gebieden-vlak', type: 'fill', source: 'gebieden', paint: { 'fill-color': '#7b2cbf', 'fill-opacity': 0.12 } });
        add({ id: 'gebieden-rand', type: 'line', source: 'gebieden', paint: { 'line-color': '#7b2cbf', 'line-width': 2, 'line-dasharray': [2, 1] } });
        add({ id: 'werkvak-vlak', type: 'fill', source: 'werkvak-vlak', paint: { 'fill-color': ['case', ['get', 'actief'], '#e01b24', '#f5a3a3'], 'fill-opacity': 0.45 } });
        add({ id: 'werkvak-lijn', type: 'line', source: 'werkvak-lijn', paint: { 'line-color': ['case', ['get', 'actief'], '#a51d2d', '#c87070'], 'line-width': 2, 'line-dasharray': [3, 2] } });
        add({ id: 'vrije-ruimte-vlak', type: 'fill', source: 'vrije-ruimte', paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.9 } });
        add({ id: 'vrije-ruimte-rand', type: 'line', source: 'vrije-ruimte', paint: { 'line-color': '#0b2e59', 'line-width': 1.2, 'line-dasharray': [2, 2] } });
        add({ id: 'omleiding', type: 'line', source: 'omleiding', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': OMLEIDING_KLEUR.alle, 'line-width': 6, 'line-opacity': 0.85 } });
        add({ id: 'omleiding-vracht', type: 'line', source: 'omleiding-vracht', layout: { 'line-join': 'round' }, paint: { 'line-color': OMLEIDING_KLEUR.vracht, 'line-width': 3, 'line-dasharray': [2.5, 1.5] } });
        add({ id: 'poi', type: 'circle', source: 'poi', paint: { 'circle-radius': 6, 'circle-color': ['match', ['get', 'soort'], 'bushalte', '#1a5fb4', 'school', '#26a269', 'kinderopvang/onderwijs', '#26a269', 'onderwijs (BAG)', '#26a269', '#c01c28'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
        add({ id: 'vrije-lijnen-rand', type: 'line', source: 'vrije-lijnen', filter: ['get', 'gekozen'], layout: { 'line-cap': 'round' }, paint: { 'line-color': '#111', 'line-width': ['+', ['get', 'breedte'], 5] } });
        add({ id: 'vrije-lijnen', type: 'line', source: 'vrije-lijnen', layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': ['get', 'kleur'], 'line-width': ['get', 'breedte'] } });
        add({ id: 'vrije-punten', type: 'circle', source: 'vrije-punten', paint: { 'circle-radius': ['case', ['get', 'gekozen'], 10, 7], 'circle-color': ['get', 'kleur'], 'circle-stroke-color': ['case', ['get', 'gekozen'], '#111', '#fff'], 'circle-stroke-width': 2 } });
        add({ id: 'tekenen', type: 'line', source: 'tekenen', paint: { 'line-color': '#0b57d0', 'line-width': 3 } });
        add({ id: 'tekenen-punten', type: 'circle', source: 'tekenen-punten', paint: { 'circle-radius': 5, 'circle-color': '#0b57d0', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
      };
      lagen();
      m.on('styledata', () => { if (m.isStyleLoaded()) lagen(); });
      setGeladen(true);
    });
    m.on('click', (e) => {
      const p = propsRef.current;
      const pt: LngLat = [e.lngLat.lng, e.lngLat.lat];
      if (p.tekenen) { setTekenPunten((x) => [...x, pt]); return; }
      if (p.plaatsen && p.onPlaats) { p.onPlaats(pt); return; }
      if (p.onMarkeringKlik || p.onLijnKlik) {
        const r = 6;
        const vak: [[number, number], [number, number]] = [[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]];
        const punt = p.onMarkeringKlik && m.getLayer('vrije-punten') ? m.queryRenderedFeatures(vak, { layers: ['vrije-punten'] })[0] : undefined;
        if (punt) { p.onMarkeringKlik!(String(punt.properties.id)); return; }
        const lijn = p.onLijnKlik && m.getLayer('vrije-lijnen') ? m.queryRenderedFeatures(vak, { layers: ['vrije-lijnen'] })[0] : undefined;
        if (lijn) { p.onLijnKlik!(String(lijn.properties.id)); return; }
      }
      p.onSelecteer?.(null);
      p.onKlik?.(pt);
    });
    m.on('dblclick', (e) => {
      const p = propsRef.current;
      if (!p.tekenen) return;
      e.preventDefault();
      const pts = tekenRef.current;
      if (pts.length >= (p.tekenen.soort === 'polygoon' ? 3 : 2)) p.onTekenKlaar?.(p.tekenen.doel, pts);
      setTekenPunten([]);
    });
    kaart.current = m;
    return () => { m.remove(); kaart.current = null; };
  }, []);

  // Ondergrond wisselen
  useEffect(() => {
    const m = kaart.current;
    if (!m || !geladen) return;
    const b = ONDERGRONDEN[ondergrond];
    const src = m.getSource('ondergrond');
    if (src) {
      m.removeLayer('ondergrond');
      m.removeSource('ondergrond');
    }
    m.addSource('ondergrond', { type: 'raster', tiles: [b.url], tileSize: 256, maxzoom: b.max, attribution: b.attributie });
    const eerste = m.getStyle().layers?.find((l) => l.id !== 'ondergrond')?.id;
    m.addLayer({ id: 'ondergrond', type: 'raster', source: 'ondergrond' }, eerste);
  }, [ondergrond, geladen]);

  // Tekenmodus
  useEffect(() => {
    const m = kaart.current;
    if (!m) return;
    if (props.tekenen) {
      m.doubleClickZoom.disable();
      setTekenPunten(props.tekenen.start ?? []);
      m.getCanvas().style.cursor = 'crosshair';
    } else {
      m.doubleClickZoom.enable();
      setTekenPunten([]);
      m.getCanvas().style.cursor = props.plaatsen ? 'copy' : '';
    }
  }, [props.tekenen, props.plaatsen]);

  useEffect(() => {
    const toets = (e: KeyboardEvent) => {
      if (!propsRef.current.tekenen) return;
      if (e.key === 'Escape') { setTekenPunten([]); propsRef.current.onTekenAnnuleer?.(); }
      if (e.key === 'Backspace' && (e.target as HTMLElement)?.tagName !== 'INPUT') setTekenPunten((x) => x.slice(0, -1));
      if (e.key === 'Enter') klaar();
    };
    window.addEventListener('keydown', toets);
    return () => window.removeEventListener('keydown', toets);
  });

  function klaar() {
    const p = propsRef.current;
    if (!p.tekenen) return;
    if (tekenPunten.length >= (p.tekenen.soort === 'polygoon' ? 3 : 2)) p.onTekenKlaar?.(p.tekenen.doel, tekenPunten);
    setTekenPunten([]);
  }

  // Bronnen bijwerken
  useEffect(() => {
    const m = kaart.current;
    if (!m || !geladen) return;
    const zet = (id: string, fs: GeoJSON.Feature[]) => (m.getSource(id) as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: fs });
    const wv = props.werkvakken ?? [];
    zet('werkvak-vlak', wv.flatMap((w) => {
      const poly = werkvakPolygoon(w.lijn, w.breedte);
      return poly ? [{ type: 'Feature', properties: { actief: w.actief, naam: w.naam }, geometry: { type: 'Polygon', coordinates: [poly] } } as GeoJSON.Feature] : [];
    }));
    zet('werkvak-lijn', wv.filter((w) => w.lijn.length >= 2).map((w) => ({ type: 'Feature', properties: { actief: w.actief }, geometry: { type: 'LineString', coordinates: w.lijn } })));
    zet('vrije-ruimte', (props.vrijeRuimte ?? []).map((v) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [v.vlak] } })));
    zet('omleiding', (props.omleidingen ?? []).filter((l) => l.length >= 2).map((l) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } })));
    zet('omleiding-vracht', (props.omleidingenVracht ?? []).filter((l) => l.length >= 2).map((l) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } })));
    zet('poi', (props.punten ?? []).filter((p) => p.positie).map((p) => ({ type: 'Feature', properties: { naam: p.naam, soort: p.soort }, geometry: { type: 'Point', coordinates: p.positie! } })));
    zet('gebieden', (props.gebieden ?? []).filter((g) => g.polygoon.length >= 3).map((g) => ({ type: 'Feature', properties: { naam: g.naam }, geometry: { type: 'Polygon', coordinates: [[...g.polygoon, g.polygoon[0]]] } })));
    zet('vrije-lijnen', (props.lijnen ?? []).filter((l) => l.lijn.length >= 2).map((l) => ({ type: 'Feature', properties: { id: l.id, kleur: l.kleur, breedte: l.breedte ?? 5, gekozen: Boolean(l.gekozen) }, geometry: { type: 'LineString', coordinates: l.lijn } })));
    zet('vrije-punten', (props.markeringen ?? []).map((p) => ({ type: 'Feature', properties: { id: p.id, kleur: p.kleur, gekozen: Boolean(p.gekozen) }, geometry: { type: 'Point', coordinates: p.positie } })));
    const tp = tekenPunten;
    const ring = props.tekenen?.soort === 'polygoon' && tp.length >= 3 ? [...tp, tp[0]] : tp;
    zet('tekenen', ring.length >= 2 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring } }] : []);
    zet('tekenen-punten', tp.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } })));
  }, [geladen, props.werkvakken, props.vrijeRuimte, props.omleidingen, props.omleidingenVracht, props.punten, props.gebieden, props.lijnen, props.markeringen, tekenPunten, props.tekenen]);

  // Maatketting: opnieuw opmaken bij elke kaartbeweging, want de opmaak is in schermpixels
  useEffect(() => {
    const m = kaart.current, svg = maatLaag.current;
    if (!m || !geladen || !svg) return;
    const teken = () => {
      // ver uitgezoomd is de ketting niet leesbaar: dan niet tonen
      const px = (p: LngLat): P2 => { const q = m.project(p); return [q.x, q.y]; };
      // dwarsmaat van de vrije ruimte: te smal voor een maatlijn met pijlen, dus een label met aanhaallijn
      const dwars = !toonMaten || m.getZoom() < 17.5 ? '' : (props.vrijeRuimte ?? []).map((v) => dwarsmaatSvg(px(v.maat[0]), px(v.maat[1]), `vrije ruimte ${maatTekst(v.meter)}`)).join('');
      if (!toonMaten || !props.maten?.length || m.getZoom() < 16.5) { svg.innerHTML = dwars; return; }
      const meet = document.createElement('canvas').getContext('2d')!;
      meet.font = `700 11px ${getComputedStyle(svg).fontFamily}`;
      svg.innerHTML = maatSvg(maakMaatOpmaak(props.maten.map((x) => ({ ...x, lijn: x.lijn.map(px) })), {
        u: 3.6, kant: props.maatKant ?? 1, tekstBreedte: (t) => meet.measureText(t).width,
        mijd: (props.symbolen ?? []).filter((s) => s.type !== 'tekst').map((s) => px(s.positie)),
      })) + dwars;
    };
    teken();
    m.on('move', teken);
    m.on('resize', teken);
    return () => { m.off('move', teken); m.off('resize', teken); };
  }, [geladen, toonMaten, props.maten, props.maatKant, props.symbolen, props.vrijeRuimte]);

  // Symbolen als markers
  useEffect(() => {
    const m = kaart.current;
    if (!m || !geladen) return;
    const huidig = markers.current;
    const nieuw = new Set<string>();
    for (const s of props.symbolen ?? []) {
      nieuw.add(s.id);
      const sleutel = `${s.type}|${s.code}|${s.label}|${s.tekst}|${s.nummer}|${s.pijl}|${props.geselecteerd === s.id}|${props.symbolenBewerkbaar}`;
      const bestaand = huidig.get(s.id);
      if (bestaand && bestaand.sleutel === sleutel) {
        bestaand.m.setLngLat(s.positie);
        continue;
      }
      bestaand?.m.remove();
      const el = document.createElement('div');
      el.className = 'symbool' + (props.geselecteerd === s.id ? ' geselecteerd' : '');
      el.innerHTML = symboolSvg(s.type, s.code, s.label, 28, s);
      el.title = s.label ?? s.type;
      el.addEventListener('click', (ev) => { ev.stopPropagation(); propsRef.current.onSelecteer?.(s.id); });
      const mk = new Marker({ element: el, draggable: Boolean(props.symbolenBewerkbaar) }).setLngLat(s.positie).addTo(m);
      mk.on('dragend', () => {
        const ll = mk.getLngLat();
        propsRef.current.onVerplaats?.(s.id, [ll.lng, ll.lat]);
      });
      huidig.set(s.id, { m: mk, sleutel });
    }
    for (const [id, v] of huidig) if (!nieuw.has(id)) { v.m.remove(); huidig.delete(id); }
  }, [geladen, props.symbolen, props.geselecteerd, props.symbolenBewerkbaar]);

  return (
    <div className="kaart-wrap" style={{ height: props.hoogte ?? 520 }}>
      <div ref={div} className="kaart" />
      <svg ref={maatLaag} className="kaart-maten" aria-label="Maatvoering" />
      <div className="kaart-ondergrond">
        {(Object.keys(ONDERGRONDEN) as Ondergrond[]).map((o) => (
          <button key={o} className={o === ondergrond ? 'actief' : ''} onClick={() => setOndergrond(o)}>{ONDERGRONDEN[o].naam}</button>
        ))}
        {props.maten && <button className={toonMaten ? 'actief' : ''} style={{ marginLeft: 8 }} aria-pressed={toonMaten} onClick={() => setToonMaten((x) => !x)}>Maatvoering</button>}
      </div>
      {props.tekenen && (
        <div className="kaart-teken">
          <span>{props.tekenen.soort === 'polygoon' ? 'Klik de hoekpunten van het gebied.' : 'Klik punten langs de lijn.'} Dubbelklik of Enter om af te ronden. {tekenPunten.length} punt(en).</span>
          <button onClick={() => setTekenPunten((x) => x.slice(0, -1))} disabled={!tekenPunten.length}>Ongedaan</button>
          <button className="primair" onClick={klaar}>Klaar</button>
          <button onClick={() => { setTekenPunten([]); props.onTekenAnnuleer?.(); }}>Annuleer</button>
        </div>
      )}
      {props.plaatsen && !props.tekenen && <div className="kaart-teken"><span>Klik op de kaart om het symbool te plaatsen.</span></div>}
    </div>
  );
});
