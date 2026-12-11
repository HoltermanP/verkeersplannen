import { feestdagen, schoolRegio, schoolvakanties, SCHOOLVAKANTIES_BRON } from '../../core';
import type { TabProps } from '../paginas/ProjectPagina';
import { Melding } from '../ui';
import { FaseKiezer } from './LocatieTab';

export function PlanningTab({ project, wijzig, plan, fase, setFase }: TabProps) {
  const fu = plan.fasen[fase];
  if (!fu) return <div className="tab-inhoud"><Melding>Maak eerst een fase aan.</Melding></div>;
  const pl = fu.planning;
  const regio = schoolRegio(plan.omgeving.provincie.waarde, plan.omgeving.gemeente.waarde.naam);
  const jaar = Number(pl.start.slice(0, 4));
  const zetStart = (d: string) => wijzig((p) => (fase === 0 ? { ...p, intake: { ...p.intake, startdatum: d }, fasen: p.fasen.map((f, i) => (i === 0 ? { ...f, van: undefined } : f)) } : { ...p, fasen: p.fasen.map((f, i) => (i === fase ? { ...f, van: d } : f)) }));
  return (
    <div className="tab-inhoud">
      <FaseKiezer project={project} wijzig={wijzig} fase={fase} setFase={setFase} />
      <div className="twee-kolom">
        <section>
          <div className="kaartje">
            <h3>Planningstoets fase {fu.fase.naam}</h3>
            <div className="raster">
              <div><div className="hint">Gewenste periode</div><b>{pl.start} t/m {pl.eind}</b> ({pl.kalenderdagen} kalenderdagen)</div>
              <div><div className="hint">Aanvraagtermijn</div><b>{pl.aanvraagtermijnDagen} dagen</b></div>
              <div><div className="hint">Vroegst mogelijke start</div><b>{pl.vroegsteStart}</b></div>
            </div>
            <div className="rij"><label>Startdatum <input type="date" value={fu.fase.van ?? project.intake.startdatum} onChange={(e) => zetStart(e.target.value)} /></label></div>
            <p className="hint">{pl.werkbareUren}</p>
            {pl.conflicten.length === 0 && <Melding soort="ok">Geen conflicten gevonden in deze periode.</Melding>}
            {pl.conflicten.map((c, i) => <Melding key={i} soort={c.ernst === 'blokkerend' ? 'fout' : c.ernst === 'waarschuwing' ? 'waarschuwing' : 'info'}>{c.omschrijving}</Melding>)}
          </div>
          <div className="kaartje">
            <h3>Voorgestelde tijdvakken</h3>
            {pl.voorstellen.length === 0 ? <p className="hint">Geen geschikt tijdvak gevonden in het komende jaar.</p> : (
              <table className="lijst"><thead><tr><th>Start</th><th>Eind</th><th>Opmerkingen</th><th /></tr></thead>
                <tbody>{pl.voorstellen.map((v) => <tr key={v.start}><td>{v.start}</td><td>{v.eind}</td><td>{v.toelichting.join(' ') || 'Geen conflicten'}</td><td><button onClick={() => zetStart(v.start)}>Gebruik</button></td></tr>)}</tbody>
              </table>
            )}
          </div>
        </section>
        <aside>
          <div className="kaartje">
            <h3>Kalender</h3>
            <p className="hint">Schoolvakanties regio {regio.regio}{regio.zeker ? '' : ' (indeling onzeker, controleer)'}; bron <a href={SCHOOLVAKANTIES_BRON} target="_blank" rel="noreferrer">rijksoverheid.nl</a>.</p>
            <ul className="compact">{schoolvakanties(regio.regio).filter((v) => v.tot >= pl.vandaag).map((v) => <li key={v.naam}>{v.naam}: {v.van} t/m {v.tot}</li>)}</ul>
            <h4>Feestdagen {jaar}</h4>
            <ul className="compact">{feestdagen(jaar).map((f) => <li key={f.naam}>{f.naam}: {f.datum}</li>)}</ul>
            {plan.profiel.evenementen.waarde.length > 0 && (<><h4>Evenementen uit gemeenteprofiel</h4><ul className="compact">{plan.profiel.evenementen.waarde.map((e) => <li key={e.naam}>{e.naam}: {e.van} t/m {e.tot}{e.terugkerend ? ' (jaarlijks)' : ''}</li>)}</ul></>)}
          </div>
        </aside>
      </div>
    </div>
  );
}
