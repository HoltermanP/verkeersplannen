import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Klant } from '../../core';
import { api } from '../api';
import { KlantFormulier, legeKlant } from '../paginas/Klanten';
import type { TabProps } from '../paginas/ProjectPagina';
import { Melding, Veld } from '../ui';
import { IntakeVelden } from './IntakeVelden';

export function IntakeTab({ project, wijzig, klant, klanten, herlaadKlanten }: TabProps) {
  const [nieuweKlant, setNieuweKlant] = useState<Omit<Klant, 'id'> | null>(null);
  const [links, setLinks] = useState<{ token: string; aangemaakt: string; ingevuld: string | null }[]>([]);
  useEffect(() => { api.intakeLinks(project.id).then(setLinks).catch(() => {}); }, [project.id]);
  const linkUrl = (t: string) => `${location.origin}/intake/${t}`;
  return (
    <div className="tab-inhoud twee-kolom">
      <section>
        <h2>Opdrachtgever</h2>
        <div className="rij">
          <select value={project.klantId ?? ''} onChange={(e) => wijzig((p) => ({ ...p, klantId: e.target.value || null }))}>
            <option value="">(geen klant)</option>
            {klanten.map((k) => <option key={k.id} value={k.id}>{k.bedrijf}</option>)}
          </select>
          <button onClick={() => setNieuweKlant(legeKlant())}>Nieuwe klant</button>
          <Link to="/klanten">Klanten beheren</Link>
        </div>
        {klant && <p className="hint">{klant.contactpersoon} · {klant.telefoon} · 24/7: {klant.calamiteitennummer || <b className="rood">ontbreekt</b>} · BRL 9101: {klant.brl9101 ? 'ja' : 'nee'}</p>}
        {nieuweKlant && (
          <div className="kaartje">
            <KlantFormulier klant={nieuweKlant} onChange={setNieuweKlant} />
            <div className="rij">
              <button className="primair" onClick={async () => { const k = await api.nieuweKlant(nieuweKlant); await herlaadKlanten(); wijzig((p) => ({ ...p, klantId: k.id })); setNieuweKlant(null); }}>Opslaan en koppelen</button>
              <button onClick={() => setNieuweKlant(null)}>Annuleren</button>
            </div>
          </div>
        )}
        <IntakeVelden intake={project.intake} onChange={(intake) => wijzig((p) => ({ ...p, intake, fasen: p.fasen.map((f, i) => (i === 0 && !f.werkvak.length ? { ...f, positie: intake.positie, zijde: intake.zijde, werkvakBreedte: intake.werkvakBreedte } : f)) }))} />
      </section>
      <aside>
        <div className="kaartje">
          <h3>Intake door de klant laten invullen</h3>
          <p className="hint">Maak een link waarmee de klant de vragenlijst invult en het werkvak op de kaart tekent. De antwoorden komen direct in dit project. Een link is 30 dagen geldig en vervalt na het insturen.</p>
          <button onClick={async () => { const r = await api.intakeLink(project.id); setLinks([{ token: r.token, aangemaakt: new Date().toISOString(), ingevuld: null }, ...links]); navigator.clipboard?.writeText(linkUrl(r.token)); }}>Maak intakelink (kopieert naar klembord)</button>
          {links.map((l) => (
            <div key={l.token} className="intake-link">
              <input readOnly value={linkUrl(l.token)} onFocus={(e) => e.target.select()} />
              <span className="hint">{l.ingevuld ? `ingevuld ${new Date(l.ingevuld).toLocaleString('nl-NL')}` : 'nog niet ingevuld'}</span>
            </div>
          ))}
          <Melding soort="waarschuwing">De klant kan de link alleen openen als deze computer voor hem bereikbaar is (via een tunnel, of in hetzelfde netwerk met HOST=0.0.0.0). Van buiten is alleen deze intake te openen; de rest van de app werkt alleen op deze computer.</Melding>
        </div>
        <div className="kaartje">
          <h3>Projectgegevens</h3>
          <Veld label="Projectnummer"><input value={project.projectnummer} onChange={(e) => wijzig((p) => ({ ...p, projectnummer: e.target.value }))} /></Veld>
          <Veld label="Opsteller"><input value={project.opsteller} onChange={(e) => { localStorage.setItem('opsteller', e.target.value); wijzig((p) => ({ ...p, opsteller: e.target.value })); }} /></Veld>
          <Veld label="Bestede uren"><input type="number" value={project.uren ?? 0} onChange={(e) => wijzig((p) => ({ ...p, uren: Number(e.target.value) }))} /></Veld>
        </div>
      </aside>
    </div>
  );
}
