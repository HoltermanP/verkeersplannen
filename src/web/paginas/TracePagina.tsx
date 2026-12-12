import { useCallback, useEffect, useState } from 'react';
import { NavLink, useParams } from 'react-router-dom';
import { Melding } from '../ui';
import { tapi, type Plan } from '../trace/api';
import { GebruikerBalk, MetLogin, useSessie } from '../trace/Sessie';
import { ImportTab } from '../trace/ImportTab';
import { WegvakkenTab } from '../trace/WegvakkenTab';
import { KnelpuntenTab } from '../trace/KnelpuntenTab';
import { FaseringTab } from '../trace/FaseringTab';
import { UitvoerTab } from '../trace/UitvoerTab';
import { ReviewTab } from '../trace/ReviewTab';
import { STATUS_KLEUR } from './Traces';
import '../trace/trace.css';

export interface TraceTabProps {
  plan: Plan;
  /** Vervang het plan door het antwoord van de server. */
  zetPlan: (p: Plan) => void;
  /** Wijzig tracé of projectgegevens (alleen in concept). */
  wijzig: (b: Parameters<typeof tapi.wijzig>[1]) => Promise<void>;
  /** Tracé en projectgegevens mogen worden gewijzigd (status concept en rol opsteller of beheerder). */
  bewerkbaar: boolean;
}

const TABS = [
  ['import', '1. Tracé en gegevens'],
  ['wegvakken', '2. Wegvakken'],
  ['knelpunten', '3. Knelpunten'],
  ['fasering', '4. Fasering'],
  ['uitvoer', '5. Uitvoer'],
  ['review', '6. Review'],
] as const;

function Pagina() {
  const { id, '*': tab = 'import' } = useParams();
  const sessie = useSessie();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [fout, setFout] = useState('');
  useEffect(() => { tapi.plan(id!).then(setPlan).catch((e) => setFout(e.message)); }, [id]);
  const wijzig = useCallback(async (b: Parameters<typeof tapi.wijzig>[1]) => { setPlan(await tapi.wijzig(id!, b)); }, [id]);

  if (fout) return <div className="pagina"><Melding soort="fout">{fout}</Melding></div>;
  if (!plan) return <div className="pagina">Laden...</div>;
  const { trace } = plan;
  const props: TraceTabProps = { plan, zetPlan: setPlan, wijzig, bewerkbaar: trace.status === 'concept' && sessie.heeft('opsteller', 'beheerder') };
  const actief = TABS.some(([k]) => k === tab) ? tab : 'import';
  return (
    <div className="pagina breed">
      <div className="rij tussen project-kop">
        <div>
          <h1 style={{ margin: 0 }}>{trace.naam}</h1>
          <div className="hint">{trace.projectnummer} · opsteller {trace.opsteller.naam} · <span className={'badge ' + STATUS_KLEUR[trace.status]}>{trace.status}</span>{trace.beslistabelVersie ? ` · beslistabel versie ${trace.beslistabelVersie}` : ''}</div>
        </div>
        <GebruikerBalk />
      </div>
      <nav className="tabs">
        {TABS.map(([k, t]) => <NavLink key={k} to={`/trace/${trace.id}/${k}`} className={actief === k ? 'actief' : ''}>{t}</NavLink>)}
      </nav>
      {trace.status !== 'vrijgegeven' && actief !== 'import' && <div className="concept-balk" style={{ marginBottom: 8 }}>CONCEPT: dit plan is nog niet vrijgegeven.</div>}
      {actief === 'import' && <ImportTab {...props} />}
      {actief === 'wegvakken' && <WegvakkenTab {...props} />}
      {actief === 'knelpunten' && <KnelpuntenTab {...props} />}
      {actief === 'fasering' && <FaseringTab {...props} />}
      {actief === 'uitvoer' && <UitvoerTab {...props} />}
      {actief === 'review' && <ReviewTab {...props} />}
    </div>
  );
}

export function TracePagina() {
  return <MetLogin><Pagina /></MetLogin>;
}
