import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { VELD_LABEL, type BeslistabelVersie, type Beslisregel, type Prijsinstelling } from '../../core';
import { Getal, Melding, Veld } from '../ui';
import { tapi } from '../trace/api';
import { naamMaatregel, tijdNL } from '../trace/gemeen';
import '../trace/trace.css';

function Kop({ titel }: { titel: string }) {
  return <div className="rij tussen project-kop"><div><h1 style={{ margin: 0 }}>{titel}</h1><div className="hint"><Link to="/traces">← Tracéplannen</Link></div></div></div>;
}

function Beslistabel() {
  const [versies, setVersies] = useState<BeslistabelVersie[]>([]);
  const [gekozen, setGekozen] = useState(0);
  const [regels, setRegels] = useState<Beslisregel[] | null>(null); // bewerking voor een nieuwe versie
  const [omschrijving, setOmschrijving] = useState('');
  const [fout, setFout] = useState('');
  const laad = () => tapi.beslistabel().then((v) => { setVersies(v); setGekozen(Math.max(...v.map((x) => x.versie))); }).catch((e) => setFout(e.message));
  useEffect(() => { laad(); }, []);
  const v = versies.find((x) => x.versie === gekozen);
  if (!v) return <div className="pagina breed"><Kop titel="Beslistabel" />{fout && <Melding soort="fout">{fout}</Melding>}</div>;
  const toon = regels ?? v.regels;
  const zet = (id: string, f: (r: Beslisregel) => Beslisregel) => setRegels((rs) => rs!.map((r) => (r.id === id ? f(r) : r)));
  async function bewaar() {
    setFout('');
    try { await tapi.nieuweBeslistabel({ omschrijving, regels: regels! }); setRegels(null); setOmschrijving(''); await laad(); } catch (e) { setFout((e as Error).message); }
  }
  return (
    <div className="pagina breed">
      <Kop titel="Beslistabel maatregeltypes" />
      {fout && <Melding soort="fout">{fout}</Melding>}
      <div className="kaartje">
        <div className="rij">
          <Veld label="Versie"><select value={gekozen} disabled={!!regels} onChange={(e) => setGekozen(Number(e.target.value))}>{versies.map((x) => <option key={x.versie} value={x.versie}>v{x.versie}: {x.omschrijving}{x.vergrendeld ? ' (in gebruik)' : ''}</option>)}</select></Veld>
          <span className="hint">Aangemaakt op {tijdNL(v.aangemaakt)} door {v.door}. {v.vergrendeld ? 'Met deze versie is een plan gemaakt; hij wordt niet meer gewijzigd.' : 'Nog niet gebruikt.'}</span>
        </div>
        <p className="hint">Per modaliteit worden de regels van boven naar beneden doorlopen; de eerste regel waarvan alle voorwaarden kloppen bepaalt de maatregel. Past er geen regel, of ontbreekt een gegeven dat een regel nodig heeft, dan gaat het wegvak naar "handmatig beoordelen". Nieuwe plannen gebruiken de hoogste versie.</p>
        {!regels && <button onClick={() => setRegels(structuredClone(v.regels))}>Nieuwe versie maken op basis van v{v.versie}</button>}
        {regels && (
          <div className="rij">
            <input style={{ flex: 1 }} placeholder="Omschrijving van de wijziging (verplicht)" value={omschrijving} onChange={(e) => setOmschrijving(e.target.value)} />
            <button className="primair" disabled={omschrijving.trim().length < 5} onClick={bewaar}>Opslaan als v{Math.max(...versies.map((x) => x.versie)) + 1}</button>
            <button onClick={() => setRegels(null)}>Annuleren</button>
          </div>
        )}
      </div>
      {(['auto', 'fiets', 'voet'] as const).map((m) => (
        <div className="kaartje" key={m}>
          <h3>{m === 'auto' ? 'Autoverkeer' : m === 'fiets' ? 'Fietsers' : 'Voetgangers'}</h3>
          <table className="lijst-tabel">
            <thead><tr><th>#</th><th>Regel</th><th>Als</th><th>Dan</th><th>Bron</th><th>Status</th>{regels && <th />}</tr></thead>
            <tbody>
              {toon.filter((r) => r.modaliteit === m).sort((a, b) => a.volgorde - b.volgorde).map((r) => (
                <tr key={r.id}>
                  <td>{regels ? <input type="number" style={{ width: 52 }} value={r.volgorde} onChange={(e) => zet(r.id, (x) => ({ ...x, volgorde: Number(e.target.value) }))} /> : r.volgorde}</td>
                  <td>{r.id}</td>
                  <td>
                    {r.voorwaarden.length === 0 && <i>altijd</i>}
                    {r.voorwaarden.map((vw, i) => (
                      <div key={i}>{VELD_LABEL[vw.veld]} {vw.op}{' '}
                        {regels && typeof vw.waarde === 'number'
                          ? <input type="number" step="0.05" style={{ width: 70 }} value={vw.waarde} onChange={(e) => zet(r.id, (x) => ({ ...x, voorwaarden: x.voorwaarden.map((y, j) => (j === i ? { ...y, waarde: Number(e.target.value) } : y)) }))} />
                          : <b>{typeof vw.waarde === 'boolean' ? (vw.waarde ? 'ja' : 'nee') : String(vw.waarde)}</b>}
                      </div>
                    ))}
                  </td>
                  <td><b>{r.maatregel}</b> {naamMaatregel(r.maatregel)}<div className="hint">{r.toelichting}</div></td>
                  <td className="hint">{r.bron}</td>
                  <td><span className={'badge ' + (r.status === 'geverifieerd' ? 'groen' : 'oranje')}>{r.status}</span></td>
                  {regels && <td><button className="link" title="Regel uit de nieuwe versie halen" onClick={() => { if (confirm(`Regel ${r.id} uit de nieuwe versie halen?`)) setRegels(regels.filter((x) => x.id !== r.id)); }}>weghalen</button></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

function Instellingen() {
  const [naam, setNaam] = useState('');
  const [prijs, setPrijs] = useState<Prijsinstelling | null>(null);
  const [fout, setFout] = useState('');
  const [melding, setMelding] = useState('');
  useEffect(() => {
    tapi.naam().then((n) => setNaam(n.naam)).catch((e) => setFout(e.message));
    tapi.prijsinstelling().then(setPrijs).catch((e) => setFout(e.message));
  }, []);
  const doe = async (f: () => Promise<unknown>, ok: string) => { setFout(''); setMelding(''); try { await f(); setMelding(ok); } catch (e) { setFout((e as Error).message); } };
  return (
    <div className="pagina breed">
      <Kop titel="Naam en prijzen" />
      {fout && <Melding soort="fout">{fout}</Melding>}
      {melding && <Melding soort="ok">{melding}</Melding>}
      <div className="kaartje">
        <h3>Jouw naam</h3>
        <Veld label="Naam" hint="Komt in het logboek en als opsteller op het tracéplan"><input value={naam} onChange={(e) => setNaam(e.target.value)} /></Veld>
        <button disabled={!naam.trim()} onClick={() => doe(() => tapi.bewaarNaam(naam), 'Naam opgeslagen.')}>Opslaan</button>
      </div>
      {prijs && (
        <div className="kaartje">
          <h3>Prijsindicatie tracéplan</h3>
          <div className="raster">
            <Veld label="Bedrag per kilometer tracé (EUR)"><Getal waarde={prijs.perKilometer} stap={25} onChange={(n) => setPrijs({ ...prijs, perKilometer: n })} /></Veld>
            <Veld label="Bedrag per knelpunt (EUR)"><Getal waarde={prijs.perKnelpunt} stap={5} onChange={(n) => setPrijs({ ...prijs, perKnelpunt: n })} /></Veld>
          </div>
          <button onClick={() => doe(() => tapi.bewaarPrijsinstelling(prijs), 'Prijsinstelling opgeslagen.')}>Opslaan</button>
          <p className="hint">Alle knelpunten tellen mee, ook inritten. De indicatie staat per tracé op het tabblad Logboek.</p>
        </div>
      )}
    </div>
  );
}

export const BeslistabelPagina = () => <Beslistabel />;
export const InstellingenPagina = () => <Instellingen />;
