import { useEffect, useMemo, useState } from 'react';
import { CROW96B, CROW96B_EDITIE, FIGUUR_SNELHEDEN, pasCrowToe, voorbeeldfiguren, type CrowInvulling, type CrowStatus, type Voorbeeldfiguur } from '../../core';
import { api } from '../api';
import { figuurSvg } from '../crowfiguursvg';
import { symboolSvg } from '../symboolgrafiek';
import { Melding } from '../ui';
import { naamMaatregel } from '../trace/gemeen';

const STATUS_KLEUR: Record<CrowStatus, string> = { geverifieerd: 'groen', 'openbare bron': 'blauw', 'nog te verifiëren': 'oranje', aanname: 'grijs' };
const MODALITEIT = [['alle', 'Alle'], ['auto', 'Autoverkeer'], ['fiets', 'Fietsers'], ['voet', 'Voetgangers']] as const;

function Figuur({ v, nummer, zetNummer }: { v: Voorbeeldfiguur; nummer: string; zetNummer: (n: string) => void }) {
  const svg = useMemo(() => figuurSvg(v), [v]);
  const m = v.maatregel;
  const ander = (['auto', 'fiets', 'voet'] as const).filter((k) => k !== m.modaliteit).map((k) => `${v.keuze[k]} ${naamMaatregel(v.keuze[k]).toLowerCase()}`);
  const heeftNummer = m.id in CROW96B.maatregelnummers;
  return (
    <section className="kaartje crow-figuur" id={m.id}>
      <div className="rij tussen">
        <h2 style={{ margin: 0 }}><span className="badge blauw" style={{ fontSize: 14 }}>{m.id}</span> {m.naam}</h2>
        {heeftNummer && (
          <label className="rij hint" style={{ gap: 6 }}>Figuurnummer in 96b
            <input className="kort" style={{ width: 90 }} defaultValue={nummer} placeholder="invullen" onBlur={(e) => { if (e.target.value.trim() !== nummer) zetNummer(e.target.value.trim()); }} />
          </label>
        )}
      </div>
      <p>{m.beschrijving}</p>
      <p className="hint">Voorbeeld: {v.situatie} Getekend bij {v.snelheid} km/u, werkvak 40 m, samen met {ander.join(' en ')}.</p>
      <div className="crow-tekening" dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="crow-onder">
        <div>
          <h3>Eisen bij deze maatregel</h3>
          {v.eisen.length ? (
            <table className="lijst">
              <thead><tr><th>Eis</th><th>Waarde</th><th>Status</th><th>Bron</th></tr></thead>
              <tbody>{v.eisen.map((e) => (
                <tr key={e.eis}><td>{e.eis}</td><td style={{ whiteSpace: 'nowrap' }}><b>{e.waarde}</b></td><td><span className={`badge ${STATUS_KLEUR[e.status]}`}>{e.status}</span></td><td className="hint klein" title={e.notitie}>{e.bron}</td></tr>
              ))}</tbody>
            </table>
          ) : <p className="hint">Geen rekenwaarden: deze maatregel vraagt geen eigen afzetting.</p>}
        </div>
        <div>
          <h3>Borden in de figuur</h3>
          {v.borden.length ? (
            <ul className="crow-borden">{v.borden.map((b) => (
              <li key={b.code}><span dangerouslySetInnerHTML={{ __html: symboolSvg('bord', b.code, undefined, 24) }} /><span>{b.aantal} x {b.naam}{/^[A-Z]\d/.test(b.code) ? ` (RVV ${b.code})` : ''}</span></li>
            ))}</ul>
          ) : <p className="hint">Geen borden; alleen afzetting van het werkvak.</p>}
          <p className="hint klein">Rest rijbaan in het voorbeeld: {String(v.uitwerking.ruimte.restRijbaan).replace('.', ',')} m van {String(v.uitwerking.ruimte.rijbaan.origineel).replace('.', ',')} m.</p>
        </div>
      </div>
    </section>
  );
}

/** Per maatregel een voorbeeldfiguur met de eisen die de app erbij hanteert. */
export function CrowFiguren() {
  const [snelheid, setSnelheid] = useState(50);
  const [soort, setSoort] = useState<(typeof MODALITEIT)[number][0]>('alle');
  const [inv, setInv] = useState<CrowInvulling | null>(null);
  const [fout, setFout] = useState('');
  useEffect(() => { api.crow().then(setInv).catch((e) => setFout(e.message)); }, []);
  const figuren = useMemo(() => voorbeeldfiguren(snelheid), [snelheid, inv]);
  const zichtbaar = figuren.filter((v) => soort === 'alle' || v.maatregel.modaliteit === soort);

  async function zetNummer(id: string, nummer: string) {
    const sleutel = `maatregelnummer ${id}`;
    const nieuw: CrowInvulling = { ...(inv ?? {}) };
    if (nummer) nieuw[sleutel] = { waarde: nummer, bron: CROW96B_EDITIE, status: 'geverifieerd' };
    else delete nieuw[sleutel];
    try { await api.bewaarCrow(nieuw); pasCrowToe(nieuw); setInv(nieuw); setFout(''); } catch (e) { setFout(`Opslaan mislukt: ${(e as Error).message}`); }
  }

  return (
    <>
      {fout && <Melding soort="fout">{fout}</Melding>}
      <Melding soort="info">
        Dit zijn eigen principefiguren van de app, getekend met dezelfde plaatsingsregels als een verkeersplan. Het zijn geen figuren uit {CROW96B_EDITIE}: die publicatie valt onder de licentie van CROW en staat niet in de app.
        Leg de publicatie ernaast, vul per maatregel het figuurnummer in en toets de waarden op het tabblad Regelset. Niet op schaal: de dwarsrichting is vergroot.
      </Melding>
      <div className="rij" style={{ gap: 16, margin: '10px 0' }}>
        <label className="rij" style={{ gap: 6 }}>Snelheid
          <select value={snelheid} onChange={(e) => setSnelheid(Number(e.target.value))}>{FIGUUR_SNELHEDEN.map((s) => <option key={s} value={s}>{s} km/u</option>)}</select>
        </label>
        <span className="rij" style={{ gap: 4 }}>{MODALITEIT.map(([k, t]) => <button key={k} className={soort === k ? 'primair' : ''} onClick={() => setSoort(k)}>{t}</button>)}</span>
        <span className="hint">{zichtbaar.map((v) => <a key={v.maatregel.id} href={`#${v.maatregel.id}`} style={{ marginRight: 8 }}>{v.maatregel.id}</a>)}</span>
      </div>
      {zichtbaar.map((v) => (
        <Figuur key={`${v.maatregel.id}-${snelheid}`} v={v} nummer={(CROW96B.maatregelnummers[v.maatregel.id]?.waarde as string | null) ?? ''} zetNummer={(n) => zetNummer(v.maatregel.id, n)} />
      ))}
    </>
  );
}
