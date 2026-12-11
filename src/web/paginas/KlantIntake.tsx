import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { lengteWGS, type Intake, type Klant, type LngLat } from '../../core';
import { api } from '../api';
import { Kaart, type KaartHandle, type TekenModus } from '../Kaart';
import { IntakeVelden } from '../tabs/IntakeVelden';
import { KlantFormulier, legeKlant } from './Klanten';
import { AdresZoeker, Melding } from '../ui';

/** Publieke intakepagina voor de klant (via een link met token). */
export function KlantIntake() {
  const { token } = useParams();
  const [data, setData] = useState<{ projectnaam: string; intake: Intake; werkvak: LngLat[] } | null>(null);
  const [klant, setKlant] = useState<Omit<Klant, 'id'>>(legeKlant());
  const [fout, setFout] = useState('');
  const [verzonden, setVerzonden] = useState(false);
  const [tekenen, setTekenen] = useState<TekenModus>(null);
  const kaart = useRef<KaartHandle>(null);
  useEffect(() => {
    api.intake(token!).then((d) => { setData(d); if (d.klant) setKlant(d.klant); }).catch((e) => setFout(e.message));
  }, [token]);
  if (fout) return <div className="pagina smal"><Melding soort="fout">{fout}</Melding></div>;
  if (!data) return <div className="pagina smal">Laden...</div>;
  if (verzonden) return <div className="pagina smal"><h1>Bedankt</h1><p>Uw gegevens zijn ontvangen. Wij nemen contact op als er vragen zijn.</p></div>;
  const ontbreekt = [!klant.bedrijf && 'bedrijfsnaam', !klant.calamiteitennummer && '24/7 calamiteitennummer', data.werkvak.length < 2 && 'werkvak op de kaart', !data.intake.startdatum && 'startdatum'].filter(Boolean);
  return (
    <div className="pagina smal">
      <h1>Intake verkeersplan</h1>
      <p>{data.projectnaam}. Vul de gegevens in en teken op de kaart waar het werk plaatsvindt. Alles over de omgeving (verkeer, OV, scholen, regels) zoeken wij zelf uit.</p>
      <h2>Uw gegevens</h2>
      <KlantFormulier klant={klant} onChange={setKlant} />
      <h2>Locatie van het werk</h2>
      <AdresZoeker onKies={(r) => { kaart.current?.kaart()?.jumpTo({ center: r.centroide, zoom: 19 }); setData({ ...data, intake: { ...data.intake, adres: data.intake.adres || r.weergavenaam } }); }} />
      <div className="rij"><button className="primair" onClick={() => setTekenen({ soort: 'lijn', doel: 'werkvak' })}>{data.werkvak.length ? 'Werkvak opnieuw tekenen' : 'Teken het werkvak'}</button>
        {data.werkvak.length >= 2 && <span className="hint">Getekend: {Math.round(lengteWGS(data.werkvak))} m</span>}</div>
      <p className="hint">Klik langs de plek van de sleuf of het werk; dubbelklik om af te ronden.</p>
      <Kaart ref={kaart} hoogte={420} start={data.werkvak.length ? { center: data.werkvak[0], zoom: 18 } : undefined}
        werkvakken={[{ id: 'w', naam: '1', lijn: data.werkvak, breedte: data.intake.werkvakBreedte, actief: true }]} tekenen={tekenen}
        onTekenKlaar={(_d, pts) => { setData({ ...data, werkvak: pts, intake: { ...data.intake, werkvakLengte: Math.round(lengteWGS(pts)) } }); setTekenen(null); }}
        onTekenAnnuleer={() => setTekenen(null)} />
      <IntakeVelden intake={data.intake} onChange={(intake) => setData({ ...data, intake })} klantVersie />
      {ontbreekt.length > 0 && <Melding soort="waarschuwing">Nog niet ingevuld: {ontbreekt.join(', ')}.</Melding>}
      <div className="rij"><button className="primair" onClick={async () => { try { await api.stuurIntake(token!, { intake: data.intake, werkvak: data.werkvak, klant }); setVerzonden(true); } catch (e) { setFout((e as Error).message); } }}>Versturen</button></div>
    </div>
  );
}
