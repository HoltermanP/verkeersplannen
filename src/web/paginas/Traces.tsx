import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { importeerTrace, standaardInvoer, type Klant } from '../../core';
import { api } from '../api';
import { Getal, Melding, Veld } from '../ui';
import { tapi, type TraceRegel } from '../trace/api';

const base64 = (f: File) => new Promise<string>((ok, fout) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1] ?? '');
  r.onerror = () => fout(new Error('Het bestand kan niet worden gelezen.'));
  r.readAsDataURL(f);
});

/** Upload van een PDF of tracébestand met projectinformatie: maakt het tracéplan en verwerkt het direct. */
function UitBestand() {
  const nav = useNavigate();
  const [bestand, setBestand] = useState<File | null>(null);
  const [klanten, setKlanten] = useState<Klant[]>([]);
  const [naam, setNaam] = useState('');
  const [klantId, setKlantId] = useState('');
  const [omschrijving, setOmschrijving] = useState('');
  const [startdatum, setStartdatum] = useState('');
  const [sleuf, setSleuf] = useState(0);
  const [zijde, setZijde] = useState<'links' | 'rechts'>('rechts');
  const [methode, setMethode] = useState<'open' | 'boring'>('open');
  const [wegas, setWegas] = useState(4.5);
  const [bezig, setBezig] = useState('');
  const [fout, setFout] = useState('');
  useEffect(() => { api.klanten().then(setKlanten).catch(() => {}); }, []);
  const isPdf = !!bestand && /\.pdf$/i.test(bestand.name);

  async function maak() {
    if (!bestand) return;
    setFout('');
    try {
      // leeg gelaten velden: bij een PDF vult Claude ze aan uit het document, anders gelden de standaardwaarden
      const invoer = { zijde, standaardMethode: methode, ...(startdatum ? { startdatum } : {}), ...(sleuf > 0 ? { sleufBreedte: sleuf } : {}) };
      const gegevens = { bestandsnaam: bestand.name, naam: naam.trim() || undefined, klantId: klantId || null, omschrijving: omschrijving.trim() || undefined, invoer };
      if (isPdf) {
        if (bestand.size > 14 * 1024 * 1024) throw new Error('De PDF is groter dan 14 MB; verklein hem of lever het tracé als DXF aan.');
        setBezig('Claude leest de PDF, daarna worden de bronnen opgehaald en het plan gemaakt. Dit duurt één tot enkele minuten...');
        const p = await tapi.uitBestand({ ...gegevens, pdf: await base64(bestand), afstandWegas: wegas });
        nav(`/trace/${p.trace.id}/offerte`);
      } else {
        const r = importeerTrace(await bestand.text(), bestand.name);
        setBezig('Bronnen ophalen en het plan maken. Dit duurt ongeveer een minuut per paar kilometer...');
        const p = await tapi.uitBestand({ ...gegevens, lijn: r.lijn, formaat: r.formaat, meldingen: r.meldingen });
        nav(`/trace/${p.trace.id}/offerte`);
      }
    } catch (e) { setFout((e as Error).message); }
    setBezig('');
  }

  return (
    <section className="kaartje">
      <h2>Nieuw tracéplan uit bestand</h2>
      <p className="hint">Upload een PDF met het tracé (kaart, foto of tekening) en projectinformatie, of een tracébestand (DXF, GeoJSON, KML). De app maakt direct het verkeersplan, de offerte en een kostenadvies voor de uitvoering. Een PDF wordt gelezen door Claude (Anthropic); het bestand gaat daarvoor naar de Claude API.</p>
      {fout && <Melding soort="fout">{fout}</Melding>}
      <div className="raster">
        <Veld label="Bestand" breed><input type="file" accept=".pdf,.dxf,.geojson,.json,.kml" onChange={(e) => setBestand(e.target.files?.[0] ?? null)} /></Veld>
        <Veld label="Naam" hint={isPdf ? 'Leeg = uit de PDF' : 'Leeg = bestandsnaam'}><input value={naam} onChange={(e) => setNaam(e.target.value)} /></Veld>
        <Veld label="Opdrachtgever"><select value={klantId} onChange={(e) => setKlantId(e.target.value)}><option value="">(nog niet gekozen)</option>{klanten.map((k) => <option key={k.id} value={k.id}>{k.bedrijf}</option>)}</select></Veld>
        <Veld label="Startdatum" hint={isPdf ? 'Leeg = uit de PDF, anders vandaag' : 'Leeg = vandaag'}><input type="date" value={startdatum} onChange={(e) => setStartdatum(e.target.value)} /></Veld>
        <Veld label="Sleufbreedte (m)" hint={`0 = ${isPdf ? 'uit de PDF, anders ' : ''}${standaardInvoer().sleufBreedte} m`}><Getal waarde={sleuf} onChange={setSleuf} /></Veld>
        <Veld label="Zijde van de weg" hint="Gezien in de richting van het tracé"><select value={zijde} onChange={(e) => setZijde(e.target.value as 'links' | 'rechts')}><option value="rechts">Rechts</option><option value="links">Links</option></select></Veld>
        <Veld label="Wegkruisingen standaard"><select value={methode} onChange={(e) => setMethode(e.target.value as 'open' | 'boring')}><option value="open">Open ontgraving</option><option value="boring">Boring</option></select></Veld>
        {isPdf && <Veld label="Afstand sleuf tot wegas (m)" hint="De lijn uit de PDF volgt de wegas en wordt zoveel opgeschoven"><Getal waarde={wegas} onChange={setWegas} stap={0.5} /></Veld>}
        <Veld label="Omschrijving van het werk" breed hint={isPdf ? 'Leeg = uit de PDF' : undefined}><textarea rows={2} value={omschrijving} onChange={(e) => setOmschrijving(e.target.value)} /></Veld>
      </div>
      {bezig && <Melding>{bezig}</Melding>}
      <button className="primair" onClick={maak} disabled={!bestand || !!bezig}>Maak verkeersplan, offerte en kostenadvies</button>
    </section>
  );
}

function Lijst() {
  const nav = useNavigate();
  const [lijst, setLijst] = useState<TraceRegel[] | null>(null);
  const [naam, setNaam] = useState('');
  const [fout, setFout] = useState('');
  useEffect(() => { tapi.traces().then(setLijst).catch((e) => setFout(e.message)); }, []);
  const maak = async () => {
    try { const t = await tapi.nieuw(naam); nav(`/trace/${t.id}`); } catch (e) { setFout((e as Error).message); }
  };
  return (
    <div className="pagina">
      <h1>Tracéplannen</h1>
      <p className="hint">Verkeersplan voor graafwerk over meerdere kilometers langs de weg (kabels en leidingen).</p>
      {fout && <Melding soort="fout">{fout}</Melding>}
      <UitBestand />
      <section className="kaartje">
          <h2>Leeg tracéplan</h2>
          <div className="rij">
            <Veld label="Naam"><input value={naam} onChange={(e) => setNaam(e.target.value)} placeholder="Bijv. MS-kabel Heerenveen - Joure" /></Veld>
            <button className="primair" onClick={maak} disabled={!naam.trim()}>Aanmaken</button>
          </div>
        </section>
      <div className="rij tussen">
        <h2>Overzicht</h2>
        <span><Link to="/beheer/beslistabel">Beslistabel</Link> · <Link to="/beheer/instellingen">Naam en prijzen</Link></span>
      </div>
      {lijst === null ? <p>Laden...</p> : lijst.length === 0 ? <p className="hint">Nog geen tracéplannen.</p> : (
        <table className="lijst">
          <thead><tr><th>Nr.</th><th>Tracé</th><th>Lengte</th><th>Start</th><th>Opsteller</th><th>Gewijzigd</th></tr></thead>
          <tbody>
            {lijst.map((t) => (
              <tr key={t.id}>
                <td>{t.projectnummer}</td>
                <td><Link to={`/trace/${t.id}`}>{t.naam}</Link></td>
                <td>{t.lengte ? `${(t.lengte / 1000).toLocaleString('nl-NL', { maximumFractionDigits: 2 })} km` : '-'}</td>
                <td>{t.startdatum}</td>
                <td>{t.opsteller}</td>
                <td>{new Date(t.gewijzigd).toLocaleString('nl-NL')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function Traces() {
  return <Lijst />;
}
