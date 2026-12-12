import { useEffect, useMemo, useRef, useState } from 'react';
import { Lijn, naarRD, type Fase, type Symbool } from '../core';
import { laadSituatie, type Extent, type XY } from './drie/data';
import { Scene3D } from './drie/scene';

interface Props {
  fase: Fase;
  symbolen: Symbool[];
  /** Datum voor de zonnestand (ISO), standaard vandaag. */
  datum?: string;
  projectnaam?: string;
  hoogte?: number | string;
}

const MARGE = 70, MAX = 640, DEEL = 400;

/** Aantal delen waarin een lang werkvak wordt getoond (de omgeving wordt per deel geladen). */
function aantalDelen(werkvak: XY[]): number {
  return werkvak.length >= 2 ? Math.max(1, Math.ceil(new Lijn(werkvak).lengte / DEEL - 0.3)) : 1;
}

function bepaalExtent(werkvak: XY[], symbolen: XY[], deel: number, delen: number): Extent {
  let vak = werkvak, mx = werkvak[0][0], my = werkvak[0][1];
  if (werkvak.length >= 2) {
    const lijn = new Lijn(werkvak), stap = lijn.lengte / delen, s0 = deel * stap, s1 = s0 + stap;
    vak = [];
    for (let s = s0; s < s1; s += 10) vak.push(lijn.punt(s) as XY);
    vak.push(lijn.punt(s1) as XY);
    [mx, my] = lijn.punt((s0 + s1) / 2);
  }
  const pts = [...vak, ...symbolen.filter((p) => Math.hypot(p[0] - mx, p[1] - my) < MAX / 2)];
  let minx = Math.min(...pts.map((p) => p[0])) - MARGE, maxx = Math.max(...pts.map((p) => p[0])) + MARGE;
  let miny = Math.min(...pts.map((p) => p[1])) - MARGE, maxy = Math.max(...pts.map((p) => p[1])) + MARGE;
  if (maxx - minx > MAX) { minx = mx - MAX / 2; maxx = mx + MAX / 2; }
  if (maxy - miny > MAX) { miny = my - MAX / 2; maxy = my + MAX / 2; }
  // op 10 m afronden: kleine wijzigingen in de tekening laden de omgeving niet opnieuw
  const af = (v: number, omhoog: boolean) => (omhoog ? Math.ceil(v / 10) : Math.floor(v / 10)) * 10;
  return { minx: af(minx, false), miny: af(miny, false), maxx: af(maxx, true), maxy: af(maxy, true) };
}

export function Situatie3D({ fase, symbolen, datum, projectnaam, hoogte }: Props) {
  const houder = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene3D | null>(null);
  const [status, setStatus] = useState('');
  const [fout, setFout] = useState('');
  const [meldingen, setMeldingen] = useState<string[]>([]);
  const [geladen, setGeladen] = useState(false);
  const [uur, setUur] = useState(13);
  const [ondergrond, setOndergrond] = useState<'bgt' | 'luchtfoto'>('bgt');
  const [donker, setDonker] = useState(false);
  const dag = datum && /^\d{4}-\d{2}-\d{2}$/.test(datum) ? datum : new Date().toISOString().slice(0, 10);

  const werkvak = useMemo(() => fase.werkvak.map(naarRD) as XY[], [fase.werkvak]);
  const delen = useMemo(() => aantalDelen(werkvak), [werkvak]);
  const [deelKeuze, setDeel] = useState(0);
  const deel = Math.min(deelKeuze, delen - 1);
  const extent = useMemo(() => (werkvak.length ? bepaalExtent(werkvak, symbolen.map((s) => naarRD(s.positie) as XY), deel, delen) : null), [werkvak, symbolen, deel, delen]);
  const extentSleutel = extent ? `${extent.minx},${extent.miny},${extent.maxx},${extent.maxy}` : '';

  useEffect(() => {
    try {
      scene.current = new Scene3D(houder.current!);
    } catch (e) {
      setFout(`3D-weergave kan niet starten (WebGL): ${(e as Error).message}`);
    }
    return () => { scene.current?.dispose(); scene.current = null; };
  }, []);

  useEffect(() => {
    if (!extent || !scene.current) return;
    let actief = true;
    setGeladen(false); setFout('');
    laadSituatie(extent, (t) => actief && setStatus(t))
      .then((sit) => {
        if (!actief || !scene.current) return;
        setStatus('Scène opbouwen...');
        // even wachten zodat de melding zichtbaar wordt voordat het zware werk begint
        setTimeout(() => {
          if (!actief || !scene.current) return;
          scene.current.zetSituatie(sit);
          setMeldingen(sit.meldingen);
          setGeladen(true);
          setStatus('');
        }, 30);
      })
      .catch((e) => actief && setFout(`Omgevingsdata laden mislukt: ${(e as Error).message}`));
    return () => { actief = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extentSleutel]);

  useEffect(() => {
    if (!geladen || !scene.current) return;
    scene.current.zetPlan({ werkvak, breedte: fase.werkvakBreedte, zijde: fase.zijde, symbolen });
  }, [geladen, werkvak, fase.werkvakBreedte, fase.zijde, symbolen]);

  useEffect(() => {
    if (geladen) scene.current?.overzicht();
  }, [geladen]);

  useEffect(() => {
    if (!geladen || !scene.current) return;
    const u = Math.floor(uur), m = Math.round((uur - u) * 60);
    const { hoogte: zonhoogte } = scene.current.zetTijd(new Date(`${dag}T${String(u).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`));
    setDonker(zonhoogte < 0.02);
  }, [geladen, uur, dag]);

  useEffect(() => { scene.current?.zetOndergrond(ondergrond); }, [ondergrond, geladen]);

  const download = () => {
    if (!scene.current) return;
    const a = document.createElement('a');
    a.href = scene.current.afbeelding();
    a.download = `${(projectnaam || 'verkeersplan').replace(/[^\w-]+/g, '_')}_3D_fase-${fase.naam.replace(/[^\w-]+/g, '_')}.png`;
    a.click();
  };

  const tijd = `${String(Math.floor(uur)).padStart(2, '0')}:${uur % 1 ? '30' : '00'}`;
  return (
    <div className="kaart-wrap drie" style={{ height: hoogte ?? 520 }}>
      <div ref={houder} className="kaart" />
      {!werkvak.length && <div className="drie-status">Teken eerst het werkvak (tab 2).</div>}
      {(status || fout) && <div className={'drie-status' + (fout ? ' fout' : '')}>{fout || status}</div>}
      {geladen && (
        <>
          <div className="kaart-ondergrond">
            <button className={ondergrond === 'bgt' ? 'actief' : ''} onClick={() => setOndergrond('bgt')} title="Verharding en groen volgens de BGT">Materialen (BGT)</button>
            <button className={ondergrond === 'luchtfoto' ? 'actief' : ''} onClick={() => setOndergrond('luchtfoto')}>Luchtfoto</button>
          </div>
          <div className="drie-balk">
            {delen > 1 && (
              <span className="drie-deel" title="Een lang werkvak wordt in delen getoond; de omgeving wordt per deel geladen">
                <button disabled={deel === 0} onClick={() => setDeel(deel - 1)}>‹</button>
                Deel {deel + 1}/{delen}
                <button disabled={deel === delen - 1} onClick={() => setDeel(deel + 1)}>›</button>
              </span>
            )}
            <button onClick={() => scene.current?.overzicht()}>Overzicht</button>
            <button onClick={() => scene.current?.nadering(0)} title="Ooghoogte bestuurder, vanaf het begin van de werkvaklijn">Nadering 1</button>
            <button onClick={() => scene.current?.nadering(1)} title="Ooghoogte bestuurder, vanaf het eind van de werkvaklijn">Nadering 2</button>
            <label title={`Zonnestand op ${dag}`}>Zon {tijd}
              <input type="range" min={5} max={22} step={0.5} value={uur} onChange={(e) => setUur(Number(e.target.value))} />
            </label>
            {donker && <span className="hint">zon onder</span>}
            <button className="primair" onClick={download}>Afbeelding opslaan</button>
          </div>
          <div className="drie-bron">
            Gebouwen: 3DBAG · maaiveld en boomhoogte: AHN · verharding, groen, bomen, lichtmasten: BGT · luchtfoto: Beeldmateriaal NL · zonnestand {dag}. Ramen en deuren zijn indicatief.
            {meldingen.length > 0 && <b> Let op: {meldingen.join('; ')}.</b>}
          </div>
        </>
      )}
    </div>
  );
}
