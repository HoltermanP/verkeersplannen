import { useEffect, useMemo, useState } from 'react';
import { NavLink, useParams } from 'react-router-dom';
import { CROW96B_EDITIE, crowStandaard, pasCrowToe, type CrowInvulling, type CrowRegel } from '../../core';
import { api } from '../api';
import { Melding } from '../ui';
import { CrowFiguren } from './CrowFiguren';

const LABELS: Record<string, string> = {
  veiligheidsruimteZijdelings: 'veiligheidsruimte zijdelings (m)', voorwaarschuwingAfstand: 'afstand voorwaarschuwing (m)', bakenAfstandLangs: 'bakenafstand langs werkvak (m)',
  bakenAfstandInvoeging: 'bakenafstand in invoeging (m)', taperLengte: 'lengte invoeging (m)', bufferVoor: 'buffer vóór de werkruimte (m)', bufferNa: 'buffer na de werkruimte (m)',
};
const leesbaar = (sleutel: string) => sleutel.replace(/: (\w+)$/, (_, k: string) => `: ${LABELS[k] ?? k.replace(/([A-Z])/g, ' $1').toLowerCase()}`);

/** CROW 96b: voorbeeldfiguren met eisen per maatregel, en het invulscherm van de regelset. */
export function Crow() {
  const { '*': tab = '' } = useParams();
  const regelset = tab === 'regelset';
  return (
    <div className="pagina">
      <h1>CROW 96b</h1>
      <nav className="tabs">
        <NavLink to="/crow" end className={regelset ? '' : 'actief'}>Figuren en eisen</NavLink>
        <NavLink to="/crow/regelset" className={regelset ? 'actief' : ''}>Regelset toetsen</NavLink>
      </nav>
      {regelset ? <Regelset /> : <CrowFiguren />}
    </div>
  );
}

/** Invulscherm voor de CROW 96b-regelset: waarde, vindplaats en afvinken per regel, met de publicatie ernaast. */
function Regelset() {
  const standaard = useMemo(() => crowStandaard(), []);
  const [inv, setInv] = useState<CrowInvulling | null>(null);
  const [status, setStatus] = useState<'' | 'gewijzigd' | 'opgeslagen'>('');
  const [fout, setFout] = useState('');
  const [alleenOpen, setAlleenOpen] = useState(false);
  useEffect(() => { api.crow().then(setInv).catch((e) => setFout(e.message)); }, []);
  if (fout && !inv) return <Melding soort="fout">{fout}</Melding>;
  if (!inv) return <div>Laden...</div>;

  const huidig = (r: CrowRegel) => inv[r.sleutel] ?? { waarde: r.waarde, bron: r.bron, status: r.status, notitie: r.notitie };
  const zet = (r: CrowRegel, v: Partial<CrowInvulling[string]>) => { setInv({ ...inv, [r.sleutel]: { ...huidig(r), ...v } }); setStatus('gewijzigd'); };
  const terug = (r: CrowRegel) => { const n = { ...inv }; delete n[r.sleutel]; setInv(n); setStatus('gewijzigd'); };
  const bewaar = async () => {
    try { await api.bewaarCrow(inv); pasCrowToe(inv); setStatus('opgeslagen'); setFout(''); } catch (e) { setFout(`Opslaan mislukt: ${(e as Error).message}`); }
  };
  const getoetst = standaard.filter((r) => huidig(r).status === 'geverifieerd').length;
  const zichtbaar = standaard.filter((r) => !alleenOpen || huidig(r).status !== 'geverifieerd');

  return (
    <div>
      <div className="rij tussen">
        <h2 style={{ margin: 0 }}>Regelset toetsen</h2>
        <div className="rij">
          {status === 'opgeslagen' && <span className="hint">Opgeslagen; nieuwe berekeningen gebruiken deze waarden</span>}
          <button className="primair" disabled={status !== 'gewijzigd'} onClick={bewaar}>Opslaan</button>
        </div>
      </div>
      {fout && <Melding soort="fout">{fout}</Melding>}
      <p>Leg de publicatie ernaast ({CROW96B_EDITIE}), vul per regel de waarde en de vindplaats in en vink af. <b>{getoetst} van {standaard.length}</b> regels zijn getoetst aan de publicatie.</p>
      <p className="hint">Wat je hier invult staat alleen in de database op deze computer, niet in de code of in git: zo blijft de inhoud van de publicatie binnen de CROW-licentie. Een afgevinkte regel telt in de toelichting en de regelcontrole als geverifieerd. Bestaande plannen rekenen bij het openen met de nieuwe waarden; controleer plannen die al zijn geleverd.</p>
      <label><input type="checkbox" checked={alleenOpen} onChange={(e) => setAlleenOpen(e.target.checked)} /> Alleen nog te toetsen regels</label>
      <table className="lijst crow">
        <thead><tr><th>Regel</th><th>Waarde</th><th>In de app</th><th>Vindplaats in 96b</th><th>Getoetst</th><th>Toelichting bij de waarde in de app</th></tr></thead>
        <tbody>
          {zichtbaar.map((r) => {
            const h = huidig(r);
            const getal = typeof r.waarde === 'number';
            const ok = h.status === 'geverifieerd';
            return (
              <tr key={r.sleutel} className={ok ? 'getoetst' : ''}>
                <td>{leesbaar(r.sleutel)}</td>
                <td>
                  {getal
                    ? <input className="kort" inputMode="decimal" defaultValue={String(h.waarde).replace('.', ',')} key={r.sleutel + (inv[r.sleutel] ? 'e' : 's')} onChange={(e) => { const n = Number(e.target.value.replace(',', '.')); if (e.target.value.trim() && isFinite(n) && n >= 0) zet(r, { waarde: n }); }} />
                    : <input className="kort" value={(h.waarde as string | null) ?? ''} placeholder="nummer" onChange={(e) => zet(r, { waarde: e.target.value.trim() || null })} />}
                </td>
                <td className="hint">{r.waarde === null ? '-' : String(r.waarde).replace('.', ',')} <span className="klein">({r.status})</span>{inv[r.sleutel] && <> <button className="link" onClick={() => terug(r)}>terug</button></>}</td>
                <td><input value={ok || inv[r.sleutel] ? h.bron : ''} placeholder="bijv. §4.3, tabel 4.2" onChange={(e) => zet(r, { bron: e.target.value })} /></td>
                <td><input type="checkbox" checked={ok} title="Waarde is gelijk aan de publicatie" onChange={(e) => zet(r, { status: e.target.checked ? 'geverifieerd' : r.status === 'geverifieerd' ? 'nog te verifiëren' : r.status, bron: e.target.checked && h.bron === r.bron ? '' : h.bron })} /></td>
                <td className="hint klein">{r.bron}{r.notitie ? `. ${r.notitie}` : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
