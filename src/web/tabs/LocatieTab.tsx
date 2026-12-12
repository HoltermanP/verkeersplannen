import { useRef, useState } from 'react';
import { aanloopSleutel, lengteWGS, omleidingLijnen, type Fase, type LngLat, type Werkpositie } from '../../core';
import { Kaart, type KaartHandle, type TekenModus } from '../Kaart';
import { nieuweFase } from '../paginas/Projecten';
import type { TabProps } from '../paginas/ProjectPagina';
import { omgevingsscan, type ScanVoortgang } from '../scan';
import { AdresZoeker, Getal, Melding, Veld } from '../ui';
import { OmgevingFormulier } from './OmgevingFormulier';

export function FaseKiezer({ project, wijzig, fase, setFase }: Pick<TabProps, 'project' | 'wijzig' | 'fase' | 'setFase'>) {
  return (
    <div className="fasen">
      {project.fasen.map((f, i) => (
        <button key={f.id} className={i === fase ? 'actief' : ''} onClick={() => setFase(i)}>Fase {f.naam}{f.werkvak.length < 2 ? ' (geen werkvak)' : ''}</button>
      ))}
      <button title="Fase toevoegen" onClick={() => { wijzig((p) => ({ ...p, fasen: [...p.fasen, { ...nieuweFase(String(p.fasen.length + 1), p), werkvak: [] }] })); setFase(project.fasen.length); }}>+ fase</button>
    </div>
  );
}

export function LocatieTab({ project, wijzig, plan, fase, setFase }: TabProps) {
  const kaart = useRef<KaartHandle>(null);
  const [tekenen, setTekenen] = useState<TekenModus>(null);
  const [voortgang, setVoortgang] = useState<ScanVoortgang[]>([]);
  const [scannen, setScannen] = useState(false);
  const [zijdeMelding, setZijdeMelding] = useState<string[]>([]);
  const f = project.fasen[fase];
  const zetFase = (v: Partial<Fase>) => wijzig((p) => ({ ...p, fasen: p.fasen.map((x, i) => (i === fase ? { ...x, ...v } : x)) }));
  const alleWerkvakken = project.fasen.flatMap((x) => x.werkvak);
  const start = alleWerkvakken.length ? { center: alleWerkvakken[0], zoom: 18 } : undefined;

  async function scan() {
    const lijn = f?.werkvak.length ? f.werkvak : alleWerkvakken;
    if (!lijn.length) return;
    setScannen(true);
    setVoortgang([]);
    const zijden = new Map<string, 'links' | 'rechts'>();
    const o = await omgevingsscan(lijn, project.omgeving, (v) => setVoortgang((x) => [...x.filter((y) => y.stap !== v.stap), v]),
      (f?.werkvak.length ? [f] : project.fasen).map((x) => ({ id: x.id, werkvak: x.werkvak })), (id, z) => zijden.set(id, z));
    // 'midden' is een keuze van de tekenaar en blijft staan
    const gewijzigd = project.fasen.filter((x) => x.zijde !== 'midden' && zijden.has(x.id) && zijden.get(x.id) !== x.zijde);
    setZijdeMelding(gewijzigd.map((x) => `Fase ${x.naam}: zijde op ${zijden.get(x.id)} gezet, de rijbaan ligt volgens de BGT ${zijden.get(x.id) === 'rechts' ? 'links' : 'rechts'} van de getekende lijn. De afzetting staat nu aan de kant van de rijbaan.`));
    wijzig((p) => ({ ...p, omgeving: o, fasen: p.fasen.map((x) => (x.zijde !== 'midden' && zijden.has(x.id) ? { ...x, zijde: zijden.get(x.id)! } : x)) }));
    setScannen(false);
  }

  return (
    <div className="tab-inhoud twee-kolom kaart-links">
      <section>
        <div className="rij">
          <AdresZoeker onKies={(r) => { kaart.current?.kaart()?.jumpTo({ center: r.centroide, zoom: r.type === 'adres' ? 19 : 17 }); if (!project.intake.adres) wijzig((p) => ({ ...p, intake: { ...p.intake, adres: r.weergavenaam } })); }} />
        </div>
        <FaseKiezer project={project} wijzig={wijzig} fase={fase} setFase={setFase} />
        <Kaart
          ref={kaart}
          hoogte="calc(100vh - 300px)"
          start={start}
          werkvakken={project.fasen.map((x, i) => ({ id: x.id, naam: x.naam, lijn: x.werkvak, breedte: x.werkvakBreedte, actief: i === fase }))}
          omleidingen={project.fasen.flatMap((x) => omleidingLijnen(x).alle)}
          omleidingenVracht={project.fasen.flatMap((x) => omleidingLijnen(x).vracht)}
          punten={[...(project.omgeving?.bushaltes ?? []), ...(project.omgeving?.scholen ?? []), ...(project.omgeving?.gevoeligeObjecten ?? [])]}
          tekenen={tekenen}
          onTekenKlaar={(_d, pts: LngLat[]) => { zetFase({ werkvak: pts }); setTekenen(null); }}
          onTekenAnnuleer={() => setTekenen(null)}
        />
      </section>
      <aside>
        {f && (
          <div className="kaartje">
            <h3>Fase {f.naam}</h3>
            <div className="rij">
              <button className="primair" onClick={() => setTekenen({ soort: 'lijn', doel: 'werkvak' })}>{f.werkvak.length ? 'Werkvak opnieuw tekenen' : 'Werkvak tekenen'}</button>
              {project.fasen.length > 1 && <button className="gevaar" onClick={() => { wijzig((p) => ({ ...p, fasen: p.fasen.filter((_, i) => i !== fase) })); setFase(0); }}>Fase verwijderen</button>}
            </div>
            <p className="hint">Teken de hartlijn van het werkvak. Zijde geldt in de tekenrichting: rechts = de rijbaan ligt links van de lijn. De omgevingsscan zet de zijde zelf aan de hand van de BGT. Lengte: {Math.round(lengteWGS(f.werkvak))} m.</p>
            <div className="raster">
              <Veld label="Naam fase"><input value={f.naam} onChange={(e) => zetFase({ naam: e.target.value })} /></Veld>
              <Veld label="Positie"><select value={f.positie} onChange={(e) => zetFase({ positie: e.target.value as Werkpositie })}>{['berm', 'trottoir', 'fietspad', 'parkeerstrook', 'rijbaan', 'kruispunt'].map((x) => <option key={x}>{x}</option>)}</select></Veld>
              <Veld label="Zijde"><select value={f.zijde} onChange={(e) => zetFase({ zijde: e.target.value as Fase['zijde'] })}><option value="rechts">Rechts</option><option value="links">Links</option><option value="midden">Midden</option></select></Veld>
              <Veld label="Breedte werkvak (m)"><Getal waarde={f.werkvakBreedte} onChange={(n) => zetFase({ werkvakBreedte: n })} /></Veld>
              <Veld label="Start fase" hint="Leeg = startdatum intake"><input type="date" value={f.van ?? ''} onChange={(e) => zetFase({ van: e.target.value || undefined })} /></Veld>
            </div>
          </div>
        )}
        <div className="kaartje">
          <div className="rij tussen">
            <h3>Omgevingsscan</h3>
            <button className="primair" disabled={scannen || !alleWerkvakken.length} onClick={scan}>{scannen ? 'Bezig...' : project.omgeving?.gescandOp ? 'Opnieuw scannen' : 'Scan uitvoeren'}</button>
          </div>
          {!alleWerkvakken.length && <p className="hint">Teken eerst het werkvak.</p>}
          {project.omgeving?.gescandOp && <p className="hint">Laatst gescand: {new Date(project.omgeving.gescandOp).toLocaleString('nl-NL')}. Handmatig ingevulde waarden blijven bij opnieuw scannen staan.</p>}
          <ul className="voortgang">{voortgang.map((v) => <li key={v.stap} className={v.status}>{v.status === 'bezig' ? '...' : v.status === 'klaar' ? '✓' : '✗'} {v.stap}{v.detail ? `: ${v.detail}` : ''}</li>)}</ul>
          {f && f.werkvak.length >= 2 && project.omgeving?.gescandVoor && project.omgeving.gescandVoor !== aanloopSleutel(f.werkvak) && (
            <Melding soort="waarschuwing">Het wegprofiel en de zijde zijn gemeten langs een andere lijn dan het werkvak van deze fase (het werkvak is daarna gewijzigd, of de scan is voor een andere fase gedaan). Scan opnieuw; ligt deze fase in een andere straat dan de andere fasen, maak er dan een eigen project van.</Melding>
          )}
          {zijdeMelding.map((w, i) => <Melding key={`z${i}`} soort="info">{w}</Melding>)}
          {plan.omgeving.waarschuwingen.map((w, i) => <Melding key={i} soort="waarschuwing">{w}</Melding>)}
        </div>
        <div className="kaartje">
          <h3>Omgeving</h3>
          <p className="hint">Blauw = open data, oranje = geschat (bevestigen), groen = handmatig. Wijzig een waarde om hem vast te zetten.</p>
          <OmgevingFormulier omgeving={project.omgeving} onChange={(o) => wijzig((p) => ({ ...p, omgeving: o }))} />
        </div>
      </aside>
    </div>
  );
}
