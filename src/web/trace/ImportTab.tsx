import { useEffect, useRef, useState } from 'react';
import { importeerTrace, kuipMaten, lengteWGS, WERKRUIMTE_STANDAARD, werkvakBreedte, type Klant, type LngLat, type TraceInvoer } from '../../core';
import { api } from '../api';
import { Kaart, type KaartHandle, type TekenModus } from '../Kaart';
import { AdresZoeker, Getal, Melding, Veld } from '../ui';
import type { TraceTabProps } from '../paginas/TracePagina';

export function ImportTab({ plan, wijzig }: TraceTabProps) {
  const { trace } = plan;
  const kaart = useRef<KaartHandle>(null);
  const [tekenen, setTekenen] = useState<TekenModus>(null);
  const [fout, setFout] = useState('');
  const [invoer, setInvoer] = useState<TraceInvoer>(trace.invoer);
  const timer = useRef(0);
  const [klanten, setKlanten] = useState<Klant[]>([]);
  const [omschrijving, setOmschrijving] = useState(trace.omschrijving ?? '');
  const timerTekst = useRef(0);
  useEffect(() => { api.klanten().then(setKlanten).catch(() => {}); }, []);
  const zetOmschrijving = (v: string) => {
    setOmschrijving(v);
    clearTimeout(timerTekst.current);
    timerTekst.current = window.setTimeout(() => wijzig({ omschrijving: v }).catch((e) => setFout(e.message)), 700);
  };
  useEffect(() => { if (trace.lijn.length >= 2) setTimeout(() => kaart.current?.zoomNaar(trace.lijn), 400); }, [trace.id, trace.lijn]);

  const zet = (v: Partial<TraceInvoer>) => {
    const n = { ...invoer, ...v };
    setInvoer(n);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => wijzig({ invoer: n }).catch((e) => setFout(e.message)), 600);
  };

  async function zetLijn(lijn: LngLat[], bron?: { bestand: string; formaat: string; meldingen: string[] }) {
    if (plan.wegvakken.length && !confirm('Het tracé vervangen? De wegvakken, knelpunten en fasering worden opnieuw bepaald.')) return;
    setFout('');
    try { await wijzig({ lijn, bron }); } catch (e) { setFout((e as Error).message); }
  }

  async function upload(f: File | undefined) {
    if (!f) return;
    setFout('');
    try {
      const r = importeerTrace(await f.text(), f.name);
      await zetLijn(r.lijn, { bestand: f.name, formaat: r.formaat, meldingen: r.meldingen });
    } catch (e) { setFout((e as Error).message); }
  }

  const lengte = trace.lijn.length >= 2 ? lengteWGS(trace.lijn) : 0;
  return (
    <div className="tab-inhoud twee-kolom kaart-links">
      <section>
        <div className="rij"><AdresZoeker onKies={(r) => kaart.current?.kaart()?.jumpTo({ center: r.centroide, zoom: 16 })} /></div>
        <Kaart
          ref={kaart}
          hoogte="calc(100vh - 260px)"
          start={trace.lijn.length ? { center: trace.lijn[0], zoom: 15 } : undefined}
          lijnen={trace.lijn.length >= 2 ? [{ id: 'trace', lijn: trace.lijn, kleur: '#c01c28', breedte: 4 }] : []}
          tekenen={tekenen}
          onTekenKlaar={(_d, pts) => { setTekenen(null); zetLijn(pts); }}
          onTekenAnnuleer={() => setTekenen(null)}
        />
      </section>
      <aside>
        {fout && <Melding soort="fout">{fout}</Melding>}
        <div className="kaartje">
          <h3>Tracé</h3>
          {lengte > 0
            ? <p><b>{(lengte / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 2 })} km</b>, {trace.lijn.length} punten{trace.bron ? `, uit ${trace.bron.bestand} (${trace.bron.formaat.toUpperCase()})` : ', getekend op de kaart'}.</p>
            : <p className="hint">Nog geen tracé. Upload een bestand of teken de hartlijn van de sleuf op de kaart.</p>}
          {trace.bron?.meldingen.map((m, i) => <Melding key={i} soort="info">{m}</Melding>)}
          <div className="rij">
              <label className="knop primair" style={{ cursor: 'pointer' }}>
                Bestand uploaden
                <input type="file" accept=".geojson,.json,.kml,.dxf" style={{ display: 'none' }} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
              <button onClick={() => setTekenen({ soort: 'lijn', doel: 'trace' })}>{lengte ? 'Opnieuw tekenen' : 'Tekenen op de kaart'}</button>
            </div>
          <p className="hint">GeoJSON, KML of DXF (ASCII), in RD New of WGS84. De lijn is de hartlijn van de sleuf, in de richting waarin het werk voortschrijdt.</p>
        </div>
        <div className="kaartje">
          <h3>Opdrachtgever en werk</h3>
          <Veld label="Opdrachtgever / uitvoerder" hint="Komt in het tekenhoofd en in de toelichting, met contactpersoon en 24/7-nummer. Beheer de gegevens onder Klanten.">
            <select value={trace.klantId ?? ''} onChange={(e) => wijzig({ klantId: e.target.value || null }).catch((x) => setFout(x.message))}>
              <option value="">Kies een klant...</option>
              {klanten.map((k) => <option key={k.id} value={k.id}>{k.bedrijf}</option>)}
            </select>
          </Veld>
          <Veld label="Omschrijving van het werk" hint="Wat wordt er aangelegd en waarom; komt in de toelichting voor de wegbeheerder.">
            <textarea rows={3} value={omschrijving} placeholder="Bijv. aanleg van een 20 kV-kabelverbinding tussen station A en B, in open ontgraving in de berm en het trottoir." onChange={(e) => zetOmschrijving(e.target.value)} />
          </Veld>
        </div>
        <fieldset className="kaartje" style={{ border: 'none' }}>
          <h3>Projectgegevens</h3>
          <div className="raster">
            <Veld label="Sleufbreedte (m)"><Getal waarde={invoer.sleufBreedte} onChange={(n) => zet({ sleufBreedte: n })} min={0.1} /></Veld>
            <Veld label="Werkruimte naast de sleuf (m)" hint={`Grond, loopruimte en materieel; werkvak ${String(werkvakBreedte(invoer)).replace('.', ',')} m breed`}><Getal waarde={invoer.werkruimte ?? WERKRUIMTE_STANDAARD} onChange={(n) => zet({ werkruimte: n })} stap={0.1} min={0} /></Veld>
            <Veld label="Zijde van de weg" hint="Gezien in de richting van het tracé">
              <select value={invoer.zijde} onChange={(e) => zet({ zijde: e.target.value as 'links' | 'rechts' })}><option value="rechts">Rechts</option><option value="links">Links</option></select>
            </Veld>
            <Veld label="Dagproductie (m/dag)"><Getal waarde={invoer.dagproductie} onChange={(n) => zet({ dagproductie: n })} stap={10} min={1} /></Veld>
            <Veld label="Max. werkvaklengte (m)"><Getal waarde={invoer.maxWerkvakLengte} onChange={(n) => zet({ maxWerkvakLengte: n })} stap={10} min={1} /></Veld>
            <Veld label="Startdatum"><input type="date" value={invoer.startdatum} onChange={(e) => zet({ startdatum: e.target.value })} /></Veld>
            <Veld label="Wegkruisingen standaard">
              <select value={invoer.standaardMethode} onChange={(e) => zet({ standaardMethode: e.target.value as 'open' | 'boring' })}><option value="open">Open ontgraving</option><option value="boring">Boring</option></select>
            </Veld>
            <Veld label="School/zorg binnen (m)"><Getal waarde={invoer.afstandSchoolZorg} onChange={(n) => zet({ afstandSchoolZorg: n })} stap={10} /></Veld>
            <Veld label="Bushalte binnen (m)"><Getal waarde={invoer.afstandBushalte} onChange={(n) => zet({ afstandBushalte: n })} stap={10} /></Veld>
            <Veld label="Dagen per open kruising"><Getal waarde={invoer.dagenPerKruising} onChange={(n) => zet({ dagenPerKruising: n })} stap={1} /></Veld>
            <Veld label="Dagen per boring"><Getal waarde={invoer.dagenPerBoring} onChange={(n) => zet({ dagenPerBoring: n })} stap={1} /></Veld>
            <Veld label="Perskuip lengte (m)" hint="Inclusief werkruimte"><Getal waarde={kuipMaten(invoer).perskuipLengte} onChange={(n) => zet({ perskuipLengte: n })} stap={0.5} min={1} /></Veld>
            <Veld label="Ontvangstkuip lengte (m)"><Getal waarde={kuipMaten(invoer).ontvangstkuipLengte} onChange={(n) => zet({ ontvangstkuipLengte: n })} stap={0.5} min={1} /></Veld>
            <Veld label="Kuipbreedte (m)"><Getal waarde={kuipMaten(invoer).kuipBreedte} onChange={(n) => zet({ kuipBreedte: n })} stap={0.5} min={0.5} /></Veld>
          </div>
          <label className="vinkjes"><input type="checkbox" checked={invoer.afsluitingToegestaan} onChange={(e) => zet({ afsluitingToegestaan: e.target.checked })} /> Volledige afsluiting van een weg is toegestaan als niets anders past</label>
          <p className="hint">De methode per wegkruising (open ontgraving of boring) kies je op het tabblad Knelpunten, nadat het tracé is verwerkt.</p>
        </fieldset>
      </aside>
    </div>
  );
}
