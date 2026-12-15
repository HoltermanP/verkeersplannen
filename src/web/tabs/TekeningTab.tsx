import { lazy, Suspense, useRef, useState } from 'react';
import { autoOmleidingNodig, BORDEN, DOELGROEP_NAAM, afstandTekst, lengteWGS, maatvoering, vrijeRuimteStroken, OMLEIDING_KLEUR, omleidingLijnen, routeNummer, SYMBOOL_NAMEN, symboolOmschrijving, type Symbool, type SymboolType } from '../../core';
import { Kaart, type KaartHandle, type TekenModus } from '../Kaart';
import type { TabProps } from '../paginas/ProjectPagina';
import { symboolSvg } from '../symboolgrafiek';
import { Melding, nieuweId } from '../ui';
import { FaseKiezer } from './LocatieTab';

const PALET: { type: SymboolType; code?: string }[] = [
  ...Object.keys(BORDEN).map((code) => ({ type: 'bord' as const, code })),
  ...(['baken', 'afzethek', 'schrikhek', 'barrier', 'verkeerslicht', 'verkeersregelaar', 'pijlwagen', 'flitslicht', 'rijplaat', 'loopplank', 'keet', 'tekst'] as SymboolType[]).map((type) => ({ type })),
];

// three.js is groot en alleen nodig voor de 3D-weergave
const Situatie3D = lazy(() => import('../Situatie3D').then((m) => ({ default: m.Situatie3D })));

export function TekeningTab({ project, wijzig, plan, fase, setFase, omleiding }: TabProps) {
  const kaart = useRef<KaartHandle>(null);
  const [plaatsen, setPlaatsen] = useState<{ type: SymboolType; code?: string } | null>(null);
  const [geselecteerd, setGeselecteerd] = useState<string | null>(null);
  const [tekenen, setTekenen] = useState<TekenModus>(null);
  const [weergave, setWeergave] = useState<'2d' | '3d'>('2d');
  const fu = plan.fasen[fase];
  if (!fu) return <div className="tab-inhoud"><Melding>Maak eerst een fase aan.</Melding></div>;
  const f = project.fasen[fase];

  /** Pas de symbolen aan; automatische plaatsing wordt dan vastgezet zodat handwerk niet verloren gaat. */
  const wijzigSymbolen = (fn: (s: Symbool[]) => Symbool[]) =>
    wijzig((p) => ({ ...p, fasen: p.fasen.map((x, i) => (i === fase ? { ...x, symbolen: fn(fu.symbolen), symbolenVergrendeld: true } : x)) }));
  const sel = fu.symbolen.find((s) => s.id === geselecteerd);
  const controles = fu.controles;
  const start = f.werkvak.length ? { center: f.werkvak[0], zoom: 19 } : undefined;
  const zetFase = (v: Partial<typeof f>) => wijzig((p) => ({ ...p, fasen: p.fasen.map((x, i) => (i === fase ? { ...x, ...v } : x)) }));
  const advies = f.omleidingAdvies;
  const lijnen = omleidingLijnen(f);
  const omlNodig = autoOmleidingNodig(fu.keuze.auto);
  const omlStatus = omleiding.status[f.id] ?? {};
  const handgetekend = f.omleiding.length >= 2 && !advies;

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
          {omlStatus.bezig && <p className="hint">{omlStatus.bezig}</p>}
          {omlStatus.fout && <p className="hint fout">{omlStatus.fout}</p>}
          {!omlStatus.bezig && advies && <p className="hint">Automatisch bepaald: {advies.routes.length} route{advies.routes.length > 1 ? 's' : ''}{advies.vrachtApart ? ', vracht apart' : ''}. Zie rechts.</p>}
          {!omlStatus.bezig && handgetekend && <p className="hint">Met de hand getekend, {afstandTekst(lengteWGS(f.omleiding))}.</p>}
          {!omlStatus.bezig && !omlNodig && !f.omleiding.length && <p className="hint">De maatregel voor autoverkeer vraagt geen omleiding.</p>}
          {omlNodig && <button disabled={!!omlStatus.bezig} onClick={() => omleiding.herbereken(f.id)}>{advies ? 'Opnieuw berekenen' : 'Automatisch bepalen'}</button>}
          {omlNodig && advies && fu.keuze.auto === 'A5' && <button disabled={!!omlStatus.bezig} onClick={() => zetFase({ omleidingRichting: advies.routes[0]?.richting === 'terug' ? 'heen' : 'terug' })}>Andere richting omleiden</button>}
          <button onClick={() => setTekenen({ soort: 'lijn', doel: 'omleiding' })}>{handgetekend ? 'Opnieuw tekenen' : 'Zelf tekenen'}</button>
          {handgetekend && <button className="link" onClick={() => zetFase({ omleiding: [] })}>{omlNodig ? 'verwijder (terug naar automatisch)' : 'verwijder'}</button>}
          {f.omleiding.length >= 2 && <button onClick={() => kaart.current?.zoomNaar([...lijnen.alle.flat(), ...lijnen.vracht.flat(), ...f.werkvak])}>Zoom naar omleiding</button>}
          {f.omleiding.length >= 2 && (
            <label className="hint">Routenummer op de borden
              <input value={f.omleidingNummer ?? ''} placeholder={routeNummer(f)} maxLength={3} style={{ width: 48, marginLeft: 6 }} onChange={(e) => zetFase({ omleidingNummer: e.target.value })} />
            </label>
          )}
          <h4>Plaatsing</h4>
          <p className="hint">{f.symbolenVergrendeld ? 'Handmatig bewerkt: symbolen worden niet meer automatisch bijgewerkt.' : 'Automatisch: symbolen volgen de maatregel en het werkvak.'}</p>
          {f.symbolenVergrendeld && <button onClick={() => { if (confirm('Alle automatisch geplaatste symbolen opnieuw plaatsen? Handmatig toegevoegde symbolen blijven.')) wijzig((p) => ({ ...p, fasen: p.fasen.map((x, i) => (i === fase ? { ...x, symbolenVergrendeld: false, symbolen: x.symbolen.filter((s) => !s.automatisch) } : x)) })); }}>Opnieuw automatisch plaatsen</button>}
          <button onClick={() => kaart.current?.zoomNaar([...f.werkvak, ...fu.symbolen.map((s) => s.positie)])}>Zoom naar tekening</button>
        </div>
        <div className="tekening-kaart">
          <div className="weergave-keuze">
            <button className={weergave === '2d' ? 'actief' : ''} onClick={() => setWeergave('2d')}>Tekening (2D)</button>
            <button className={weergave === '3d' ? 'actief' : ''} onClick={() => { setWeergave('3d'); setPlaatsen(null); setTekenen(null); }}>3D-weergave</button>
          </div>
          {weergave === '3d' ? (
            <Suspense fallback={<p className="hint">3D-weergave laden...</p>}><Situatie3D fase={f} symbolen={fu.symbolen} datum={f.van || project.intake.startdatum} projectnaam={project.naam} hoogte="calc(100vh - 262px)" /></Suspense>
          ) : (
          <Kaart
            ref={kaart}
            hoogte="calc(100vh - 262px)"
            start={start}
            werkvakken={[{ id: f.id, naam: f.naam, lijn: f.werkvak, breedte: f.werkvakBreedte, actief: true }]}
            omleidingen={lijnen.alle}
            omleidingenVracht={lijnen.vracht}
            symbolen={fu.symbolen}
            maten={maatvoering(f.werkvak, fu.symbolen, f.aanloop)}
            vrijeRuimte={vrijeRuimteStroken(f, fu.ruimte.werkInRijbaan, fu.keuze.auto)}
            maatKant={f.zijde === 'links' ? -1 : 1}
            symbolenBewerkbaar
            geselecteerd={geselecteerd}
            plaatsen={plaatsen}
            tekenen={tekenen}
            onTekenKlaar={(_d, pts) => { zetFase({ omleiding: pts, omleidingAdvies: undefined }); setTekenen(null); }}
            onTekenAnnuleer={() => setTekenen(null)}
            onPlaats={(pos) => {
              if (!plaatsen) return;
              const label = plaatsen.type === 'tekst' ? prompt('Tekst bij de aanhaallijn, bijvoorbeeld: invalidenplek vrijhouden') ?? 'tekst' : plaatsen.code === 'A1' ? 'Bord RVV A1: 30 km/u' : undefined;
              const straat = (plan.fasen[fase]?.omgeving ?? plan.omgeving).straatnaam.waarde || 'Weg';
              const inhoud: Partial<Symbool> = plaatsen.code === 'WIU-ROUTE' ? { nummer: routeNummer(f), pijl: 'rechtdoor' }
                : plaatsen.code === 'WIU-TEKST' ? { nummer: routeNummer(f), tekst: `${straat}\ndicht\nvolg` }
                  : plaatsen.code === 'WIU-EINDE' ? { nummer: routeNummer(f) } : {};
              const nieuw: Symbool = { id: nieuweId(), type: plaatsen.type, code: plaatsen.code, positie: pos, automatisch: false, label: label ?? symboolOmschrijving(plaatsen.type, plaatsen.code), ...inhoud };
              wijzig((p) => ({ ...p, fasen: p.fasen.map((x, i) => (i === fase ? { ...x, symbolen: [...(x.symbolenVergrendeld ? fu.symbolen : x.symbolen), nieuw] } : x)) }));
              setGeselecteerd(nieuw.id);
            }}
            onVerplaats={(id, pos) => wijzigSymbolen((s) => s.map((x) => (x.id === id ? { ...x, positie: pos } : x)))}
            onSelecteer={setGeselecteerd}
          />
          )}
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
              {sel.type === 'tekst' && (
                <label className="hint">Tekst<input value={sel.label ?? ''} onChange={(e) => wijzigSymbolen((s) => s.map((x) => (x.id === sel.id ? { ...x, label: e.target.value } : x)))} /></label>
              )}
              {sel.type === 'bord' && sel.code !== 'WIU-ROUTE' && sel.code !== 'A1' && (
                <label className="hint">{BORDEN[sel.code ?? '']?.vorm === 'rechthoek-geel' ? 'Tekst op het bord' : 'Onderbord (afstand, periode, uitzondering)'}
                  <textarea rows={3} value={sel.tekst ?? ''} onChange={(e) => wijzigSymbolen((s) => s.map((x) => (x.id === sel.id ? { ...x, tekst: e.target.value || undefined } : x)))} />
                </label>
              )}
              {sel.type === 'bord' && ['WIU-ROUTE', 'WIU-TEKST', 'WIU-EINDE'].includes(sel.code ?? '') && (
                <div className="rij">
                  <label className="hint">Routenr.<input value={sel.nummer ?? ''} maxLength={3} style={{ width: 48 }} onChange={(e) => wijzigSymbolen((s) => s.map((x) => (x.id === sel.id ? { ...x, nummer: e.target.value || undefined } : x)))} /></label>
                  {sel.code === 'WIU-ROUTE' && (
                    <select value={sel.pijl ?? 'rechtdoor'} onChange={(e) => wijzigSymbolen((s) => s.map((x) => (x.id === sel.id ? { ...x, pijl: e.target.value as Symbool['pijl'] } : x)))}>
                      <option value="rechtdoor">rechtdoor</option><option value="links">linksaf</option><option value="rechts">rechtsaf</option>
                    </select>
                  )}
                </div>
              )}
              <div className="rij">
                <button className="gevaar" onClick={() => { wijzigSymbolen((s) => s.filter((x) => x.id !== sel.id)); setGeselecteerd(null); }}>Verwijderen</button>
              </div>
            </div>
          )}
          {advies && (
            <div className="kaartje omleiding-advies">
              <h4>Omleiding</h4>
              {advies.routes.map((r, i) => (
                <div key={i} className="route">
                  <span className={'route-kleur' + (r.doelgroep === 'vracht' ? ' vracht' : '')} style={{ borderColor: OMLEIDING_KLEUR[r.doelgroep === 'vracht' ? 'vracht' : 'alle'] }} />
                  <div>
                    <b>{DOELGROEP_NAAM[r.doelgroep]}</b>, {r.richtingTekst}: {afstandTekst(r.lengte)}{r.omrijden > 0 && <> ({afstandTekst(r.omrijden)} om)</>}
                    <div className="hint">Via {r.stappen.map((x) => x.straat).join(', ')}. {r.beslispunten} beslispunten.</div>
                    {r.aandacht.map((a, j) => <div key={j} className="controle waarschuwing">{a}</div>)}
                  </div>
                </div>
              ))}
              <p>{advies.vrachtReden}</p>
              {advies.waarschuwingen.map((w, i) => <div key={i} className="controle waarschuwing">{w}</div>)}
              <details><summary>Uitgangspunten</summary>
                {advies.uitgangspunten.map((u, i) => <p key={i} className="hint">{u}</p>)}
                <p className="hint klein">Bron: {advies.bron}. Berekend op {new Date(advies.berekendOp).toLocaleDateString('nl-NL')}.</p>
              </details>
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
