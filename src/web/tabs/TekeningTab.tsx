import { useRef, useState } from 'react';
import { BORDEN, lengteWGS, SYMBOOL_NAMEN, symboolOmschrijving, type Symbool, type SymboolType } from '../../core';
import { Kaart, type KaartHandle, type TekenModus } from '../Kaart';
import type { TabProps } from '../paginas/ProjectPagina';
import { symboolSvg } from '../symboolgrafiek';
import { Melding, nieuweId } from '../ui';
import { FaseKiezer } from './LocatieTab';

const PALET: { type: SymboolType; code?: string }[] = [
  ...Object.keys(BORDEN).map((code) => ({ type: 'bord' as const, code })),
  ...(['baken', 'afzethek', 'schrikhek', 'barrier', 'verkeerslicht', 'verkeersregelaar', 'pijlwagen', 'flitslicht', 'rijplaat', 'loopplank', 'keet', 'tekst'] as SymboolType[]).map((type) => ({ type })),
];

export function TekeningTab({ project, wijzig, plan, fase, setFase }: TabProps) {
  const kaart = useRef<KaartHandle>(null);
  const [plaatsen, setPlaatsen] = useState<{ type: SymboolType; code?: string } | null>(null);
  const [geselecteerd, setGeselecteerd] = useState<string | null>(null);
  const [tekenen, setTekenen] = useState<TekenModus>(null);
  const fu = plan.fasen[fase];
  if (!fu) return <div className="tab-inhoud"><Melding>Maak eerst een fase aan.</Melding></div>;
  const f = project.fasen[fase];

  /** Pas de symbolen aan; automatische plaatsing wordt dan vastgezet zodat handwerk niet verloren gaat. */
  const wijzigSymbolen = (fn: (s: Symbool[]) => Symbool[]) =>
    wijzig((p) => ({ ...p, fasen: p.fasen.map((x, i) => (i === fase ? { ...x, symbolen: fn(fu.symbolen), symbolenVergrendeld: true } : x)) }));
  const sel = fu.symbolen.find((s) => s.id === geselecteerd);
  const controles = fu.controles;
  const start = f.werkvak.length ? { center: f.werkvak[0], zoom: 19 } : undefined;

  return (
    <div className="tab-inhoud">
      <FaseKiezer project={project} wijzig={wijzig} fase={fase} setFase={setFase} />
      <div className="tekening">
        <div className="palet">
          <h4>Symbolen</h4>
          <div className="palet-raster">
            {PALET.map((p) => (
              <button key={p.type + (p.code ?? '')} title={symboolOmschrijving(p.type, p.code)} className={plaatsen?.type === p.type && plaatsen.code === p.code ? 'actief' : ''}
                onClick={() => setPlaatsen(plaatsen?.type === p.type && plaatsen.code === p.code ? null : p)}>
                <span dangerouslySetInnerHTML={{ __html: symboolSvg(p.type, p.code, undefined, 22) }} />
                <small>{p.code ?? SYMBOOL_NAMEN[p.type].split(' ')[0]}</small>
              </button>
            ))}
          </div>
          <h4>Omleiding</h4>
          <button onClick={() => setTekenen({ soort: 'lijn', doel: 'omleiding' })}>{f.omleiding.length ? 'Opnieuw tekenen' : 'Omleiding tekenen'}</button>
          {f.omleiding.length > 0 && <><span className="hint"> {Math.round(lengteWGS(f.omleiding))} m </span><button className="link" onClick={() => wijzig((p) => ({ ...p, fasen: p.fasen.map((x, i) => (i === fase ? { ...x, omleiding: [] } : x)) }))}>verwijder</button></>}
          <p className="hint">Automatische routeberekening volgt in fase 2; teken de route nu langs de wegen.</p>
          <h4>Plaatsing</h4>
          <p className="hint">{f.symbolenVergrendeld ? 'Handmatig bewerkt: symbolen worden niet meer automatisch bijgewerkt.' : 'Automatisch: symbolen volgen de maatregel en het werkvak.'}</p>
          {f.symbolenVergrendeld && <button onClick={() => { if (confirm('Alle automatisch geplaatste symbolen opnieuw plaatsen? Handmatig toegevoegde symbolen blijven.')) wijzig((p) => ({ ...p, fasen: p.fasen.map((x, i) => (i === fase ? { ...x, symbolenVergrendeld: false, symbolen: x.symbolen.filter((s) => !s.automatisch) } : x)) })); }}>Opnieuw automatisch plaatsen</button>}
          <button onClick={() => kaart.current?.zoomNaar([...f.werkvak, ...fu.symbolen.map((s) => s.positie)])}>Zoom naar tekening</button>
        </div>
        <div className="tekening-kaart">
          <Kaart
            ref={kaart}
            hoogte="calc(100vh - 230px)"
            start={start}
            werkvakken={[{ id: f.id, naam: f.naam, lijn: f.werkvak, breedte: f.werkvakBreedte, actief: true }]}
            omleidingen={[f.omleiding]}
            symbolen={fu.symbolen}
            symbolenBewerkbaar
            geselecteerd={geselecteerd}
            plaatsen={plaatsen}
            tekenen={tekenen}
            onTekenKlaar={(_d, pts) => { wijzig((p) => ({ ...p, fasen: p.fasen.map((x, i) => (i === fase ? { ...x, omleiding: pts } : x)) })); setTekenen(null); }}
            onTekenAnnuleer={() => setTekenen(null)}
            onPlaats={(pos) => {
              if (!plaatsen) return;
              const label = plaatsen.type === 'tekst' ? prompt('Tekst') ?? 'tekst' : plaatsen.code === 'A1' ? 'Bord RVV A1: 30 km/u' : undefined;
              const nieuw: Symbool = { id: nieuweId(), type: plaatsen.type, code: plaatsen.code, positie: pos, automatisch: false, label: label ?? symboolOmschrijving(plaatsen.type, plaatsen.code) };
              wijzig((p) => ({ ...p, fasen: p.fasen.map((x, i) => (i === fase ? { ...x, symbolen: [...(x.symbolenVergrendeld ? fu.symbolen : x.symbolen), nieuw] } : x)) }));
              setGeselecteerd(nieuw.id);
            }}
            onVerplaats={(id, pos) => wijzigSymbolen((s) => s.map((x) => (x.id === id ? { ...x, positie: pos } : x)))}
            onSelecteer={setGeselecteerd}
          />
        </div>
        <div className="controlepaneel">
          {sel && (
            <div className="kaartje">
              <h4>Geselecteerd</h4>
              <p>{sel.label ?? symboolOmschrijving(sel.type, sel.code)}</p>
              {sel.type === 'bord' && sel.code === 'A1' && (
                <select value={sel.label?.match(/(\d+)/)?.[1] ?? '30'} onChange={(e) => wijzigSymbolen((s) => s.map((x) => (x.id === sel.id ? { ...x, label: `Bord RVV A1: ${e.target.value} km/u` } : x)))}>
                  {[30, 50, 60, 70].map((v) => <option key={v} value={v}>{v} km/u</option>)}
                </select>
              )}
              <div className="rij">
                <button className="gevaar" onClick={() => { wijzigSymbolen((s) => s.filter((x) => x.id !== sel.id)); setGeselecteerd(null); }}>Verwijderen</button>
              </div>
            </div>
          )}
          <h4>Regelcontrole</h4>
          {controles.filter((c) => c.status !== 'info').map((c) => (
            <div key={c.id} className={'controle ' + c.status}><b>{c.titel}</b><div>{c.toelichting}</div>{c.regel && <div className="hint klein">{c.regel}</div>}</div>
          ))}
          <details><summary>Informatie ({controles.filter((c) => c.status === 'info').length})</summary>
            {controles.filter((c) => c.status === 'info').map((c) => <div key={c.id} className="controle info"><b>{c.titel}</b><div>{c.toelichting}</div></div>)}
          </details>
          <h4>Materiaalstaat</h4>
          <table className="regels"><tbody>{fu.materiaal.map((m, i) => <tr key={i}><td>{m.aantal} {m.eenheid}</td><td>{m.omschrijving}</td></tr>)}</tbody></table>
        </div>
      </div>
    </div>
  );
}
