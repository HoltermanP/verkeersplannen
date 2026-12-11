import { PROFIEL_LABELS, type Kandidaat } from '../../core';
import { toonWaarde } from '../pdf';
import type { TabProps } from '../paginas/ProjectPagina';
import { Melding, StatusLabel } from '../ui';
import { FaseKiezer } from './LocatieTab';

export function MaatregelTab({ project, wijzig, plan, fase, setFase }: TabProps) {
  const fu = plan.fasen[fase];
  if (!fu) return <div className="tab-inhoud"><Melding>Maak eerst een fase met een werkvak aan.</Melding></div>;
  const r = fu.ruimte;
  const kies = (mod: 'auto' | 'fiets' | 'voet', id: string | undefined) =>
    wijzig((p) => ({ ...p, fasen: p.fasen.map((f, i) => (i === fase ? { ...f, keuze: { ...f.keuze, [mod]: id }, symbolenVergrendeld: false, symbolen: f.symbolen.filter((s) => !s.automatisch) } : f)) }));
  const groep = (titel: string, mod: 'auto' | 'fiets' | 'voet', lijst: Kandidaat[]) => (
    <div className="kaartje">
      <div className="rij tussen"><h3>{titel}</h3>{project.fasen[fase].keuze[mod] && <button className="link" onClick={() => kies(mod, undefined)}>Terug naar advies</button>}</div>
      {lijst.map((k) => (
        <label key={k.maatregel.id} className={'kandidaat' + (k.haalbaar ? '' : ' onhaalbaar') + (fu.keuze[mod] === k.maatregel.id ? ' gekozen' : '')}>
          <input type="radio" name={mod} checked={fu.keuze[mod] === k.maatregel.id} onChange={() => kies(mod, k.maatregel.id)} />
          <div>
            <b>{k.maatregel.id} {k.maatregel.naam}</b> {k.aanbevolen && <span className="badge groen">advies</span>} {!k.haalbaar && <span className="badge grijs">niet haalbaar</span>}
            <div className="hint">{k.redenen.join(' ')}</div>
            {(k.voordelen.length > 0 || k.nadelen.length > 0) && <div className="hint">{k.voordelen.map((v) => '+ ' + v).join('  ')} {k.nadelen.map((v) => '− ' + v).join('  ')}</div>}
          </div>
        </label>
      ))}
    </div>
  );
  return (
    <div className="tab-inhoud">
      <FaseKiezer project={project} wijzig={wijzig} fase={fase} setFase={setFase} />
      <div className="twee-kolom">
        <section>
          <div className="kaartje">
            <h3>Ruimteberekening</h3>
            <div className="dwarsprofiel">
              {[['Berm', r.berm], ['Trottoir', r.voet], ['Fiets', r.fiets], ['Parkeren', r.parkeer], ['Rijbaan', r.rijbaan]].filter(([, s]) => (s as { origineel: number }).origineel > 0).map(([n, s]) => {
                const st = s as { origineel: number; inname: number; rest: number };
                return (
                  <div key={n as string} className="strook" style={{ flex: Math.max(st.origineel, 0.6) }}>
                    <div className="strook-naam">{n as string}</div>
                    <div className="strook-balk"><div className="inname" style={{ width: `${(st.inname / st.origineel) * 100}%` }} /></div>
                    <div className="hint">{st.origineel} m · inname {st.inname} · rest {st.rest}</div>
                  </div>
                );
              })}
            </div>
            <ul className="compact">{r.stappen.map((s, i) => <li key={i}>{s}</li>)}</ul>
            <p><b>Resterende rijbaan: {r.restRijbaan} m</b> · veiligheidsruimte {r.veiligheidsruimte} m · werkvak {Math.round(fu.werkvakLengte)} m lang</p>
          </div>
          {fu.pakket.aandachtspunten.map((a, i) => <Melding key={i} soort="waarschuwing">{a}</Melding>)}
          {groep('Autoverkeer', 'auto', fu.pakket.auto)}
          {groep('Fietsers', 'fiets', fu.pakket.fiets)}
          {groep('Voetgangers', 'voet', fu.pakket.voet)}
          {fu.pakket.extra.length > 0 && (
            <div className="kaartje"><h3>Aanvullende maatregelen</h3><ul className="compact">{fu.pakket.extra.map((e) => <li key={e.code}>{e.omschrijving}</li>)}</ul></div>
          )}
        </section>
        <aside>
          <div className="kaartje">
            <h3>Gebruikte regels voor deze locatie</h3>
            <p className="hint">Per regel de meest specifieke laag. Afgeleide en uitgelezen regels komen als aanname in de toelichting.</p>
            <table className="regels">
              <tbody>
                {Object.entries(plan.profiel).map(([k, v]) => (
                  <tr key={k}><td>{PROFIEL_LABELS[k as keyof typeof PROFIEL_LABELS]}</td><td>{toonWaarde(v.waarde)}</td><td className="hint klein">{v.laagNaam}</td><td><StatusLabel s={v.status} /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </aside>
      </div>
    </div>
  );
}
