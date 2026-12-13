import { useState } from 'react';
import { GEMEENTE_OP_CODE, GEMEENTEN, legeOmgeving, normaliseerProvincie, type Bronwaarde, type Omgeving, type Wegprofiel } from '../../core';
import { BronLabel, Getal } from '../ui';

type Sleutel = keyof Omgeving;

const GEMEENTEN_OP_NAAM = [...GEMEENTEN].sort((a, b) => a.naam.replace(/^'s-/, '').localeCompare(b.naam.replace(/^'s-/, ''), 'nl'));

export function OmgevingFormulier({ omgeving, onChange }: { omgeving: Omgeving | null; onChange: (o: Omgeving) => void }) {
  const o = omgeving ?? legeOmgeving();
  const h = <T,>(w: T): Bronwaarde<T> => ({ waarde: w, bron: 'handmatig' });
  const zet = (k: Sleutel, w: unknown) => onChange({ ...o, [k]: h(w) });
  const zetP = (k: keyof Wegprofiel, w: unknown) => onChange({ ...o, profiel: { ...o.profiel, [k]: h(w) } });
  const [evt, setEvt] = useState({ naam: '', van: '', tot: '' });
  const [werk, setWerk] = useState('');

  const rij = (label: string, b: Bronwaarde<unknown>, invoer: React.ReactNode) => (
    <tr><td>{label}</td><td>{invoer}</td><td><BronLabel b={b} /></td><td className="hint klein">{b.toelichting}</td></tr>
  );
  const jaNee = (k: Sleutel) => {
    const b = o[k] as Bronwaarde<boolean>;
    return <select value={b.waarde ? 'ja' : 'nee'} onChange={(e) => zet(k, e.target.value === 'ja')}><option value="ja">Ja</option><option value="nee">Nee</option></select>;
  };
  return (
    <div>
      <table className="omgeving">
        <tbody>
          {rij('Gemeente', o.gemeente, <select value={o.gemeente.waarde.code} onChange={(e) => { const g = GEMEENTE_OP_CODE[e.target.value]; onChange({ ...o, gemeente: h(g ? { code: g.code, naam: g.naam } : { code: '', naam: '' }), provincie: g ? h(normaliseerProvincie(g.provincie) ?? g.provincie) : o.provincie }); }}>
            <option value="">Kies een gemeente</option>
            {o.gemeente.waarde.code && !GEMEENTE_OP_CODE[o.gemeente.waarde.code] && <option value={o.gemeente.waarde.code}>{o.gemeente.waarde.naam || o.gemeente.waarde.code}</option>}
            {GEMEENTEN_OP_NAAM.map((g) => <option key={g.code} value={g.code}>{g.naam}</option>)}
          </select>)}
          {rij('Provincie', o.provincie, <input value={o.provincie.waarde} onChange={(e) => zet('provincie', e.target.value)} />)}
          {rij('Straat', o.straatnaam, <input value={o.straatnaam.waarde} onChange={(e) => zet('straatnaam', e.target.value)} />)}
          {rij('Woonplaats', o.woonplaats, <input value={o.woonplaats.waarde} onChange={(e) => zet('woonplaats', e.target.value)} />)}
          {rij('Wegbeheerder', o.wegbeheerder, <span className="rij">
            <select value={o.wegbeheerder.waarde.soort} onChange={(e) => zet('wegbeheerder', { ...o.wegbeheerder.waarde, soort: e.target.value })}>
              <option value="G">Gemeente</option><option value="P">Provincie</option><option value="R">Rijk</option><option value="W">Waterschap</option><option value="T">Overig</option><option value="onbekend">Onbekend</option>
            </select>
            <input value={o.wegbeheerder.waarde.naam} onChange={(e) => zet('wegbeheerder', { ...o.wegbeheerder.waarde, naam: e.target.value })} />
          </span>)}
          {rij('Binnen bebouwde kom', o.binnenBebouwdeKom, jaNee('binnenBebouwdeKom'))}
          {rij('Wegcategorie', o.wegcategorie, <select value={o.wegcategorie.waarde} onChange={(e) => zet('wegcategorie', e.target.value)}><option value="erftoegangsweg">Erftoegangsweg</option><option value="gebiedsontsluitingsweg">Gebiedsontsluitingsweg</option><option value="stroomweg">Stroomweg</option></select>)}
          {rij('Maximumsnelheid (km/u)', o.maxSnelheid, <select value={o.maxSnelheid.waarde} onChange={(e) => zet('maxSnelheid', Number(e.target.value))}>{[15, 30, 50, 60, 70, 80, 100].map((v) => <option key={v} value={v}>{v}</option>)}</select>)}
          {rij('Intensiteit (mvt/u, beide richtingen)', o.intensiteitMvtPerUur, <Getal waarde={o.intensiteitMvtPerUur.waarde} onChange={(n) => zet('intensiteitMvtPerUur', n)} stap={10} />)}
          {rij('Aandeel vrachtverkeer (0-1)', o.vrachtAandeel, <Getal waarde={o.vrachtAandeel.waarde} onChange={(n) => zet('vrachtAandeel', n)} stap={0.01} />)}
          {rij('Fietsintensiteit', o.fietsintensiteit, <select value={o.fietsintensiteit.waarde} onChange={(e) => zet('fietsintensiteit', e.target.value)}><option value="laag">Laag</option><option value="gemiddeld">Gemiddeld</option><option value="hoog">Hoog</option></select>)}
          <tr className="kop"><td colSpan={4}>Profiel (aan de werkzijde)</td></tr>
          {rij('Rijbaanbreedte (m)', o.profiel.rijbaanBreedte, <Getal waarde={o.profiel.rijbaanBreedte.waarde} onChange={(n) => zetP('rijbaanBreedte', n)} />)}
          {rij('Rijstroken', o.profiel.rijstroken, <Getal waarde={o.profiel.rijstroken.waarde} onChange={(n) => zetP('rijstroken', Math.round(n))} stap={1} />)}
          {rij('Trottoir (m)', o.profiel.trottoirBreedte, <Getal waarde={o.profiel.trottoirBreedte.waarde} onChange={(n) => zetP('trottoirBreedte', n)} />)}
          {rij('Fietsvoorziening', o.profiel.fietsvoorziening, <select value={o.profiel.fietsvoorziening.waarde} onChange={(e) => zetP('fietsvoorziening', e.target.value)}><option value="geen">Geen (fietsers op rijbaan)</option><option value="fietsstrook">Fietsstrook</option><option value="vrijliggend fietspad">Vrijliggend fietspad</option></select>)}
          {rij('Fietspad/-strook breedte (m)', o.profiel.fietspadBreedte, <Getal waarde={o.profiel.fietspadBreedte.waarde} onChange={(n) => zetP('fietspadBreedte', n)} />)}
          {rij('Parkeerstrook (m)', o.profiel.parkeerstrookBreedte, <Getal waarde={o.profiel.parkeerstrookBreedte.waarde} onChange={(n) => zetP('parkeerstrookBreedte', n)} />)}
          {rij('Berm (m)', o.profiel.bermBreedte, <Getal waarde={o.profiel.bermBreedte.waarde} onChange={(n) => zetP('bermBreedte', n)} />)}
          <tr className="kop"><td colSpan={4}>Functies</td></tr>
          {rij('Buslijn over deze weg', o.busroute, jaNee('busroute'))}
          {rij('Hoofdfietsroute / schoolroute', o.hoofdfietsroute, jaNee('hoofdfietsroute'))}
          {rij('Aanrijroute hulpdiensten', o.aanrijrouteHulpdiensten, jaNee('aanrijrouteHulpdiensten'))}
          {rij('Winkelgebied', o.winkelgebied, jaNee('winkelgebied'))}
        </tbody>
      </table>
      <PuntLijst titel="Bushaltes" lijst={o.bushaltes} onChange={(l) => onChange({ ...o, bushaltes: l })} />
      <PuntLijst titel="Scholen en kinderopvang" lijst={o.scholen} onChange={(l) => onChange({ ...o, scholen: l })} />
      <PuntLijst titel="Gevoelige objecten (zorg, hulpdiensten)" lijst={o.gevoeligeObjecten} onChange={(l) => onChange({ ...o, gevoeligeObjecten: l })} />
      <h4>Evenementen in de periode</h4>
      <p className="hint">Nog geen landelijke open bron; controleer de evenementenkalender van de gemeente en <a href="https://melvin.ndw.nu" target="_blank" rel="noreferrer">Melvin</a>.</p>
      <ul className="compact">{o.evenementen.map((e, i) => <li key={i}>{e.naam}: {e.van} t/m {e.tot} <button className="link" onClick={() => onChange({ ...o, evenementen: o.evenementen.filter((_, j) => j !== i) })}>verwijder</button></li>)}</ul>
      <div className="rij">
        <input placeholder="Naam" value={evt.naam} onChange={(e) => setEvt({ ...evt, naam: e.target.value })} />
        <input type="date" value={evt.van} onChange={(e) => setEvt({ ...evt, van: e.target.value })} />
        <input type="date" value={evt.tot} onChange={(e) => setEvt({ ...evt, tot: e.target.value })} />
        <button disabled={!evt.naam || !evt.van} onClick={() => { onChange({ ...o, evenementen: [...o.evenementen, { ...evt, tot: evt.tot || evt.van, bron: 'handmatig' }] }); setEvt({ naam: '', van: '', tot: '' }); }}>Toevoegen</button>
      </div>
      <h4>Andere werken in de buurt en op omleidingsroutes</h4>
      <p className="hint">Raadpleeg Melvin (account nodig) of de NDW open data over wegwerkzaamheden.</p>
      <ul className="compact">{o.andereWerken.map((w, i) => <li key={i}>{w} <button className="link" onClick={() => onChange({ ...o, andereWerken: o.andereWerken.filter((_, j) => j !== i) })}>verwijder</button></li>)}</ul>
      <div className="rij"><input placeholder="Omschrijving, periode" value={werk} onChange={(e) => setWerk(e.target.value)} /><button disabled={!werk} onClick={() => { onChange({ ...o, andereWerken: [...o.andereWerken, werk] }); setWerk(''); }}>Toevoegen</button></div>
    </div>
  );
}

function PuntLijst({ titel, lijst, onChange }: { titel: string; lijst: Omgeving['bushaltes']; onChange: (l: Omgeving['bushaltes']) => void }) {
  return (
    <>
      <h4>{titel} ({lijst.length})</h4>
      {lijst.length === 0 ? <p className="hint">Geen gevonden.</p> : (
        <ul className="compact">
          {lijst.map((p, i) => <li key={i}>{p.naam} <span className="hint">({p.soort}, {Math.round(p.afstand)} m, {p.bron})</span> <button className="link" onClick={() => onChange(lijst.filter((_, j) => j !== i))}>verwijder</button></li>)}
        </ul>
      )}
    </>
  );
}
