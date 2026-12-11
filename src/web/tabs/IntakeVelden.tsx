import { WERKTYPES, werktype, pasWerktypeToe, type Intake } from '../../core';
import { Getal, Veld } from '../ui';

const POSITIES = [['berm', 'Berm'], ['trottoir', 'Trottoir'], ['fietspad', 'Fietspad / fietsstrook'], ['parkeerstrook', 'Parkeerstrook'], ['rijbaan', 'Rijbaan'], ['kruispunt', 'Kruispunt']] as const;

export function IntakeVelden({ intake, onChange, klantVersie = false }: { intake: Intake; onChange: (i: Intake) => void; klantVersie?: boolean }) {
  const z = (v: Partial<Intake>) => onChange({ ...intake, ...v });
  const wt = werktype(intake.werktypeId);
  return (
    <>
      <h3>Werk</h3>
      <div className="raster">
        <Veld label="Type werk" hint="Kiezen vult de velden voor met gangbare waarden">
          <select value={intake.werktypeId} onChange={(e) => onChange(pasWerktypeToe(intake, e.target.value))}>
            {WERKTYPES.map((w) => <option key={w.id} value={w.id}>{w.naam}</option>)}
          </select>
        </Veld>
        <Veld label="Adres of straat"><input value={intake.adres} onChange={(e) => z({ adres: e.target.value })} /></Veld>
        <Veld label="Omschrijving" breed><textarea value={intake.omschrijving} onChange={(e) => z({ omschrijving: e.target.value })} /></Veld>
        <Veld label="Werkmethode" breed><textarea value={intake.werkmethode} onChange={(e) => z({ werkmethode: e.target.value })} /></Veld>
      </div>
      {wt.vragen.length > 0 && <div className="hint">Let bij dit type werk op: {wt.vragen.join(' ')}</div>}
      <h3>Ruimtebeslag</h3>
      <div className="raster">
        <Veld label="Positie van het werk">
          <select value={intake.positie} onChange={(e) => z({ positie: e.target.value as Intake['positie'] })}>
            {POSITIES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
        </Veld>
        <Veld label="Zijde van de weg" hint="Gezien in de richting waarin het werkvak wordt getekend">
          <select value={intake.zijde} onChange={(e) => z({ zijde: e.target.value as Intake['zijde'] })}>
            <option value="rechts">Rechts</option><option value="links">Links</option><option value="midden">Midden</option>
          </select>
        </Veld>
        <Veld label="Breedte werkvak (m)" hint="Inclusief opslag en materieel, exclusief veiligheidsruimte"><Getal waarde={intake.werkvakBreedte} onChange={(n) => z({ werkvakBreedte: n })} /></Veld>
        <Veld label="Lengte werkvak (m)"><Getal waarde={intake.werkvakLengte} onChange={(n) => z({ werkvakLengte: n })} stap={1} /></Veld>
        <Veld label="Meters per dag (bij voortschrijdend werk)"><Getal waarde={intake.metersPerDag ?? 0} onChange={(n) => z({ metersPerDag: n || undefined })} stap={1} /></Veld>
      </div>
      <h3>Planning</h3>
      <div className="raster">
        <Veld label="Gewenste startdatum"><input type="date" value={intake.startdatum} onChange={(e) => z({ startdatum: e.target.value })} /></Veld>
        <Veld label="Duur (werkdagen)"><Getal waarde={intake.duurWerkdagen} onChange={(n) => z({ duurWerkdagen: Math.max(1, Math.round(n)) })} stap={1} /></Veld>
        <Veld label="Werktijden">
          <select value={intake.werktijden} onChange={(e) => z({ werktijden: e.target.value as Intake['werktijden'] })}>
            <option value="dag">Overdag</option><option value="nacht">Nacht</option><option value="dag+nacht">Dag en nacht (maatregel blijft staan)</option><option value="weekend">Weekend</option>
          </select>
        </Veld>
      </div>
      <h3>Flexibiliteit</h3>
      <div className="vinkjes">
        {([
          ['nachtwerk', 'Nachtwerk is mogelijk'], ['weekendwerk', 'Weekendwerk is mogelijk'], ['inDelen', 'Werk kan in delen of fasen'],
          ['volledigeAfsluitingToegestaan', 'Volledige afsluiting van de weg is toegestaan'], ['opschuiven', 'Startdatum mag opschuiven'],
        ] as const).map(([k, t]) => (
          <label key={k}><input type="checkbox" checked={intake.flexibiliteit[k]} onChange={(e) => z({ flexibiliteit: { ...intake.flexibiliteit, [k]: e.target.checked } })} /> {t}</label>
        ))}
      </div>
      <h3>Bereikbaarheid</h3>
      <div className="raster">
        <Veld label="Aantal geblokkeerde in-/uitritten"><Getal waarde={intake.bereikbaarheid.geblokkeerdeInritten} onChange={(n) => z({ bereikbaarheid: { ...intake.bereikbaarheid, geblokkeerdeInritten: Math.round(n) } })} stap={1} /></Veld>
        <Veld label="Max. duur blokkade (uur)"><Getal waarde={intake.bereikbaarheid.maxDuurBlokkadeUren} onChange={(n) => z({ bereikbaarheid: { ...intake.bereikbaarheid, maxDuurBlokkadeUren: n } })} stap={1} /></Veld>
        <Veld label="Adressen van twee kanten bereikbaar">
          <select value={intake.bereikbaarheid.adresVanTweeKantenBereikbaar ? 'ja' : 'nee'} onChange={(e) => z({ bereikbaarheid: { ...intake.bereikbaarheid, adresVanTweeKantenBereikbaar: e.target.value === 'ja' } })}><option value="nee">Nee</option><option value="ja">Ja</option></select>
        </Veld>
      </div>
      <h3>Materieel en middelen</h3>
      <div className="raster">
        <Veld label="Materieel en transport" breed><textarea value={intake.materieel} onChange={(e) => z({ materieel: e.target.value })} /></Veld>
        <Veld label="Eigen afzetmateriaal" breed><textarea value={intake.eigenAfzetmateriaal} onChange={(e) => z({ eigenAfzetmateriaal: e.target.value })} placeholder="Bijv. 20 bakens, 10 afzethekken, J16-borden" /></Veld>
        <Veld label="Verkeersregelaars beschikbaar">
          <select value={intake.verkeersregelaars.beschikbaar ? 'ja' : 'nee'} onChange={(e) => z({ verkeersregelaars: { ...intake.verkeersregelaars, beschikbaar: e.target.value === 'ja' } })}><option value="nee">Nee</option><option value="ja">Ja</option></select>
        </Veld>
        <Veld label="Aantal verkeersregelaars"><Getal waarde={intake.verkeersregelaars.aantal} onChange={(n) => z({ verkeersregelaars: { ...intake.verkeersregelaars, aantal: Math.round(n) } })} stap={1} /></Veld>
      </div>
      <h3>Vergunningen en voorwaarden</h3>
      <div className="raster">
        <Veld label="KLIC-meldnummer"><input value={intake.klicMeldnummer} onChange={(e) => z({ klicMeldnummer: e.target.value })} /></Veld>
        <Veld label="Instemmingsbesluit (AVOI) nummer"><input value={intake.instemmingsbesluitNummer} onChange={(e) => z({ instemmingsbesluitNummer: e.target.value })} /></Veld>
        <Veld label="Voorwaarden opdrachtgever of netbeheerder" breed><textarea value={intake.opdrachtgeversvoorwaarden} onChange={(e) => z({ opdrachtgeversvoorwaarden: e.target.value })} /></Veld>
        <Veld label={klantVersie ? 'Opmerkingen, bijzonderheden ter plaatse' : 'Opmerkingen'} breed><textarea value={intake.opmerkingen} onChange={(e) => z({ opmerkingen: e.target.value })} /></Veld>
      </div>
    </>
  );
}
