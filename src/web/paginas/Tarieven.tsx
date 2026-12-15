import { useEffect, useState } from 'react';
import { euro, ontbrekendeBedrijfsgegevens, VASTE_PRIJSGROEPEN, SYMBOOL_PRIJSGROEPEN, UITVOERING_PRIJSGROEPEN, RICHT_UURTARIEF, STANDAARD_INSTELLINGEN, type Bedrijfsgegevens, type Instellingen, type Tarief, type Toeslagen } from '../../core';
import { api } from '../api';
import { Getal, Melding, Veld } from '../ui';

const BEDRIJFSVELDEN: [keyof Bedrijfsgegevens, string, string?][] = [
  ['naam', 'Bedrijfsnaam'], ['adres', 'Adres'], ['postcodePlaats', 'Postcode en plaats'], ['kvk', 'KvK-nummer'], ['btwNummer', 'Btw-nummer'],
  ['iban', 'IBAN'], ['tenaamstelling', 'Ten name van', 'Leeg = bedrijfsnaam'], ['email', 'E-mail'], ['telefoon', 'Telefoon'],
];

export function Tarieven() {
  const [inst, setInst] = useState<Instellingen | null>(null);
  const [status, setStatus] = useState<'' | 'gewijzigd' | 'opgeslagen'>('');
  const [fout, setFout] = useState('');
  useEffect(() => { api.instellingen().then(setInst).catch((e) => setFout(e.message)); }, []);
  if (fout && !inst) return <div className="pagina"><Melding soort="fout">{fout}</Melding></div>;
  if (!inst) return <div className="pagina">Laden...</div>;

  const zet = (v: Partial<Instellingen>) => { setInst({ ...inst, ...v }); setStatus('gewijzigd'); };
  const zetTarief = (k: Tarief['klasse'], v: Partial<Tarief>) => zet({ tarieven: inst.tarieven.map((t) => (t.klasse === k ? { ...t, ...v } : t)) });
  const zetToeslag = (v: Partial<Toeslagen>) => zet({ toeslagen: { ...inst.toeslagen, ...v } });
  const bewaar = async () => { try { await api.bewaarInstellingen(inst); setStatus('opgeslagen'); setFout(''); } catch (e) { setFout(`Opslaan mislukt: ${(e as Error).message}`); } };
  const mist = ontbrekendeBedrijfsgegevens(inst.bedrijf);
  const std = (k: Tarief['klasse']) => STANDAARD_INSTELLINGEN.tarieven.find((t) => t.klasse === k)!;
  const t = inst.toeslagen;

  return (
    <div className="pagina">
      <div className="rij tussen">
        <h1>Tarieven</h1>
        <div className="rij">
          {status === 'opgeslagen' && <span className="hint">Opgeslagen</span>}
          <button onClick={() => { if (confirm('Alle tarieven en toeslagen terugzetten naar het voorstel? De bedrijfsgegevens blijven staan.')) zet({ tarieven: STANDAARD_INSTELLINGEN.tarieven, toeslagen: STANDAARD_INSTELLINGEN.toeslagen }); }}>Voorstel terugzetten</button>
          <button className="primair" disabled={status !== 'gewijzigd'} onClick={bewaar}>Opslaan</button>
        </div>
      </div>
      {fout && <Melding soort="fout">{fout}</Melding>}
      <p className="hint">Vaste prijs per verkeersplan, exclusief btw. De app leidt de klasse af uit de gekozen maatregelen en de omgeving; de zwaarste fase bepaalt het tarief. Wijzigingen gelden voor nieuwe facturen en voor concepten die je bijwerkt; verzonden facturen veranderen niet.</p>

      <section className="kaartje">
        <h2>Tarief per soort situatie</h2>
        <table className="lijst">
          <thead><tr><th>Klasse</th><th>Naam</th><th>Soort situatie</th><th>Bedrag excl. btw</th><th>Onderbouwing voorstel</th></tr></thead>
          <tbody>
            {inst.tarieven.map((x) => (
              <tr key={x.klasse}>
                <td><b>{x.klasse}</b></td>
                <td><input value={x.naam} onChange={(e) => zetTarief(x.klasse, { naam: e.target.value })} style={{ width: 110 }} /></td>
                <td><textarea value={x.situatie} onChange={(e) => zetTarief(x.klasse, { situatie: e.target.value })} /></td>
                <td style={{ whiteSpace: 'nowrap' }}>€ <Getal waarde={x.bedrag} stap={5} onChange={(n) => zetTarief(x.klasse, { bedrag: n })} /></td>
                <td className="hint">{String(std(x.klasse).richturen).replace('.', ',')} uur à {euro(RICHT_UURTARIEF)} = {euro(std(x.klasse).richturen * RICHT_UURTARIEF)}, voorstel {euro(std(x.klasse).bedrag)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hint">Een verzwarende omstandigheid tilt een fase één klasse op: weg van provincie, Rijk of waterschap, werk in de rijbaan van een gebiedsontsluitingsweg, afsluiting op een busroute of aanrijroute van hulpdiensten, of een aparte vrachtomleiding. Per project kun je de klasse op de tab Output overschrijven.</p>
      </section>

      <section className="kaartje">
        <h2>Toeslagen</h2>
        <div className="raster">
          <Veld label="Extra fase (%)" hint="Elke fase na de eerste, als percentage van het tarief van de klasse van die fase"><Getal waarde={t.extraFasePercentage} stap={5} onChange={(n) => zetToeslag({ extraFasePercentage: n })} /></Veld>
          <Veld label="Bewonersbrief (€)" hint="Per brief; aantal kies je per project"><Getal waarde={t.bewonersbrief} stap={5} onChange={(n) => zetToeslag({ bewonersbrief: n })} /></Veld>
          <Veld label="Extra revisie (€)" hint="Per nieuwe versie boven het inbegrepen aantal"><Getal waarde={t.extraRevisie} stap={5} onChange={(n) => zetToeslag({ extraRevisie: n })} /></Veld>
          <Veld label="Revisies inbegrepen"><Getal waarde={t.revisiesInbegrepen} stap={1} onChange={(n) => zetToeslag({ revisiesInbegrepen: Math.round(n) })} /></Veld>
          <Veld label="Spoedtoeslag (%)" hint="Over het plantarief, als de start binnen de aanvraagtermijn ligt"><Getal waarde={t.spoedPercentage} stap={5} onChange={(n) => zetToeslag({ spoedPercentage: n })} /></Veld>
          <Veld label="Btw (%)"><Getal waarde={inst.btwPercentage} stap={1} onChange={(n) => zet({ btwPercentage: n })} /></Veld>
          <Veld label="Betaaltermijn (dagen)"><Getal waarde={inst.betaaltermijnDagen} stap={1} onChange={(n) => zet({ betaaltermijnDagen: Math.round(n) })} /></Veld>
        </div>
      </section>

      <section className="kaartje">
        <h2>Huurprijzen materiaal</h2>
        <p className="hint">Prijs per stuk per dag, exclusief btw (verkeersregelaars: per dienst). Voor de materiaalstaat met kosten op het tabblad Output; leeg of 0 = nog geen prijs (het kostenadvies bij een tracéplan rekent dan met een richtprijs van de app). Plaatsen en verplaatsen: per keer of per werkdag. Neem de prijzen over uit de prijslijst van je verkeersdienst.</p>
        <div className="raster">
          {[...new Set([...SYMBOOL_PRIJSGROEPEN, ...VASTE_PRIJSGROEPEN, ...UITVOERING_PRIJSGROEPEN, ...Object.keys(inst.materiaalprijzen)])].map((g) => (
            <Veld key={g} label={g}><Getal waarde={inst.materiaalprijzen[g] ?? 0} stap={0.05} onChange={(n) => zet({ materiaalprijzen: { ...inst.materiaalprijzen, [g]: n } })} /></Veld>
          ))}
        </div>
      </section>

      <section className="kaartje">
        <h2>Eigen gegevens op de factuur</h2>
        {mist.length > 0 && <Melding soort="waarschuwing">Nodig voor een geldige factuur en nog leeg: {mist.join(', ')}.</Melding>}
        <div className="raster">
          {BEDRIJFSVELDEN.map(([k, label, hint]) => (
            <Veld key={k} label={label} hint={hint}><input value={inst.bedrijf[k]} onChange={(e) => zet({ bedrijf: { ...inst.bedrijf, [k]: e.target.value } })} /></Veld>
          ))}
        </div>
      </section>
    </div>
  );
}
