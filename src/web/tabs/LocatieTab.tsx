import { useRef, useState } from 'react';
import { aanloopSleutel, lengteWGS, omleidingLijnen, werkPeriode, type Fase, type FaseOmgeving, type GemeenteRef, type LngLat, type Wegprofiel, type Werkpositie } from '../../core';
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
    // het project volgt de eerste fase met een werkvak; fasen langs een andere lijn krijgen zo nodig een eigen wegprofiel
    const basis = project.fasen.find((x) => x.werkvak.length >= 2) ?? project.fasen.find((x) => x.werkvak.length);
    if (!basis) return;
    setScannen(true);
    setVoortgang([]);
    const zijden = new Map<string, 'links' | 'rechts'>();
    const eigen = new Map<string, FaseOmgeving | null>();
    const gemeenten = new Map<string, GemeenteRef | null>();
    const o = await omgevingsscan(basis.werkvak, project.omgeving, (v) => setVoortgang((x) => [...x.filter((y) => y.stap !== v.stap), v]),
      project.fasen.map((x) => ({ id: x.id, naam: x.naam, werkvak: x.werkvak, eigen: x.eigen })), (id, z) => zijden.set(id, z), (id, e) => eigen.set(id, e), (id, g) => gemeenten.set(id, g));
    // 'midden' is een keuze van de tekenaar en blijft staan
    const gewijzigd = project.fasen.filter((x) => x.zijde !== 'midden' && zijden.has(x.id) && zijden.get(x.id) !== x.zijde);
    setZijdeMelding(gewijzigd.map((x) => `Fase ${x.naam}: zijde op ${zijden.get(x.id)} gezet, de rijbaan ligt volgens de BGT ${zijden.get(x.id) === 'rechts' ? 'links' : 'rechts'} van de getekende lijn. De afzetting staat nu aan de kant van de rijbaan.`));
    wijzig((p) => ({
      ...p, omgeving: o,
      fasen: p.fasen.map((x) => ({
        ...x,
        zijde: x.zijde !== 'midden' && zijden.has(x.id) ? zijden.get(x.id)! : x.zijde,
        eigen: x.id === basis.id ? undefined : eigen.has(x.id) ? eigen.get(x.id) ?? undefined : x.eigen,
        gemeente: gemeenten.has(x.id) ? gemeenten.get(x.id) ?? undefined : x.gemeente,
        gemetenVoor: x.id === basis.id || eigen.has(x.id) ? aanloopSleutel(x.werkvak) : x.gemetenVoor,
      })),
    }));
    setScannen(false);
  }

  const zetEigen = (v: Partial<FaseOmgeving>) => f?.eigen && zetFase({ eigen: { ...f.eigen, ...v } });
  const zetEigenProfiel = (k: keyof Wegprofiel, w: number) => f?.eigen && zetEigen({ profiel: { ...f.eigen.profiel, [k]: { waarde: w, bron: 'handmatig' } } });
  const sleutelFase = f && f.werkvak.length >= 2 ? aanloopSleutel(f.werkvak) : '';
  const scanVerouderd = !!sleutelFase && !!project.omgeving?.gescandVoor && project.omgeving.gescandVoor !== sleutelFase && f?.gemetenVoor !== sleutelFase;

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
              <Veld label="Einde fase" hint="Leeg = duur uit intake"><input type="date" value={f.tot ?? ''} onChange={(e) => zetFase({ tot: e.target.value || undefined })} /></Veld>
            </div>
          </div>
        )}
        {f?.gemeente && (
          <Melding soort="info">Fase {f.naam} ligt in de gemeente {f.gemeente.naam}, niet in {plan.omgeving.gemeente.waarde.naam || 'de gemeente van het project'}. Deze fase rekent met de regels van {f.gemeente.naam}. <button className="link" onClick={() => zetFase({ gemeente: undefined })}>Gemeente van het project gebruiken</button></Melding>
        )}
        {f?.eigen && (
          <div className="kaartje">
            <div className="rij tussen"><h3>Eigen wegprofiel fase {f.naam}</h3><button className="link" onClick={() => zetFase({ eigen: undefined })}>Projectprofiel gebruiken</button></div>
            <p className="hint">Deze fase ligt langs een andere weg dan de eerste fase. Ruimteberekening, maatregel, tekening en toelichting van deze fase rekenen met de waarden hieronder; de rest van de omgeving (gemeente, intensiteit, OV) komt van het project.</p>
            <div className="raster">
              <Veld label="Straat"><input value={f.eigen.straatnaam.waarde} onChange={(e) => zetEigen({ straatnaam: { waarde: e.target.value, bron: 'handmatig' } })} /></Veld>
              <Veld label="Maximumsnelheid (km/u)"><select value={f.eigen.maxSnelheid.waarde} onChange={(e) => zetEigen({ maxSnelheid: { waarde: Number(e.target.value), bron: 'handmatig' } })}>{[...new Set([15, 30, 50, 60, 70, 80, 100, f.eigen.maxSnelheid.waarde])].sort((a, b) => a - b).map((v) => <option key={v}>{v}</option>)}</select></Veld>
              <Veld label="Rijbaan (m)"><Getal waarde={f.eigen.profiel.rijbaanBreedte.waarde} onChange={(n) => zetEigenProfiel('rijbaanBreedte', n)} /></Veld>
              <Veld label="Trottoir (m)"><Getal waarde={f.eigen.profiel.trottoirBreedte.waarde} onChange={(n) => zetEigenProfiel('trottoirBreedte', n)} /></Veld>
              <Veld label="Fietsvoorziening"><select value={f.eigen.profiel.fietsvoorziening.waarde} onChange={(e) => zetEigen({ profiel: { ...f.eigen!.profiel, fietsvoorziening: { waarde: e.target.value as Wegprofiel['fietsvoorziening']['waarde'], bron: 'handmatig' } } })}><option>geen</option><option>fietsstrook</option><option>vrijliggend fietspad</option></select></Veld>
              <Veld label="Fietspad/-strook (m)"><Getal waarde={f.eigen.profiel.fietspadBreedte.waarde} onChange={(n) => zetEigenProfiel('fietspadBreedte', n)} /></Veld>
              <Veld label="Parkeerstrook (m)"><Getal waarde={f.eigen.profiel.parkeerstrookBreedte.waarde} onChange={(n) => zetEigenProfiel('parkeerstrookBreedte', n)} /></Veld>
              <Veld label="Berm (m)"><Getal waarde={f.eigen.profiel.bermBreedte.waarde} onChange={(n) => zetEigenProfiel('bermBreedte', n)} /></Veld>
            </div>
          </div>
        )}
        <div className="kaartje">
          <div className="rij tussen">
            <h3>Omgevingsscan</h3>
            <button className="primair" disabled={scannen || !alleWerkvakken.length} onClick={scan}>{scannen ? 'Bezig...' : project.omgeving?.gescandOp ? 'Opnieuw scannen' : 'Scan uitvoeren'}</button>
          </div>
          {!alleWerkvakken.length && <p className="hint">Teken eerst het werkvak.</p>}
          {project.omgeving?.gescandOp && <p className="hint">Laatst gescand: {new Date(project.omgeving.gescandOp).toLocaleString('nl-NL')}. Handmatig ingevulde waarden blijven bij opnieuw scannen staan. Het project volgt de eerste fase; een fase langs een andere weg krijgt een eigen wegprofiel.</p>}
          <ul className="voortgang">{voortgang.map((v) => <li key={v.stap} className={v.status}>{v.status === 'bezig' ? '...' : v.status === 'klaar' ? '✓' : '✗'} {v.stap}{v.detail ? `: ${v.detail}` : ''}</li>)}</ul>
          {scanVerouderd && (
            <Melding soort="waarschuwing">Het wegprofiel is gemeten langs een andere lijn dan het werkvak van deze fase (het werkvak is daarna gewijzigd of nieuw getekend). Scan opnieuw: de scan meet elke fase langs zijn eigen werkvak.</Melding>
          )}
          {zijdeMelding.map((w, i) => <Melding key={`z${i}`} soort="info">{w}</Melding>)}
          {plan.omgeving.waarschuwingen.map((w, i) => <Melding key={i} soort="waarschuwing">{w}</Melding>)}
        </div>
        {project.omgeving?.werkenNdwOp && (
          <div className="kaartje">
            <h3>Werk en evenementen van anderen</h3>
            <p className="hint">Uit de open planningsfeed van NDW (meldingen van wegbeheerders in Melvin), binnen 500 m, stand {new Date(project.omgeving.werkenNdwOp).toLocaleDateString('nl-NL')}. Valt de periode samen met het eigen werk, dan staat het bij de planningstoets. Staat het eigen werk er zelf tussen, dan is dat geen conflict.</p>
            {(project.omgeving.werkenNdw ?? []).length === 0 ? <p className="hint">Niets gemeld.</p> : (
              <table className="regels"><tbody>{(project.omgeving.werkenNdw ?? []).map((w) => (
                <tr key={w.id}><td style={{ whiteSpace: 'nowrap' }}>{w.viaOmleiding ? 'omleiding' : `${w.afstand} m`}</td><td>{w.omschrijving || (w.soort === 'evenement' ? 'Evenement' : 'Werk')}{w.afsluiting ? ' (afsluiting)' : ''}<div className="hint">{werkPeriode(w)} · {w.bron}</div></td></tr>
              ))}</tbody></table>
            )}
          </div>
        )}
        <div className="kaartje">
          <h3>Omgeving</h3>
          <p className="hint">Blauw = open data, oranje = geschat (bevestigen), groen = handmatig. Wijzig een waarde om hem vast te zetten.</p>
          <OmgevingFormulier omgeving={project.omgeving} onChange={(o) => wijzig((p) => ({ ...p, omgeving: o }))} />
        </div>
      </aside>
    </div>
  );
}
