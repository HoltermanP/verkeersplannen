import { CATALOGUS, SNELHEIDSPARAMETERS_NOTITIE, snelheidsParameters, WISSELSTROOK } from '../../core';

export function Over() {
  return (
    <div className="pagina">
      <h1>Over deze app en aannames</h1>
      <p>De app ondersteunt de ingenieur bij het voorbereiden van tijdelijke verkeersmaatregelen voor werk in en langs de weg (CROW 96b, gemeentelijke en provinciale wegen). De ingenieur beslist; de verantwoordelijkheid voor het plan en de toetsing door de wegbeheerder blijven bestaan.</p>
      <h2>Werkstroom</h2>
      <ol>
        <li>Intake: zelf invullen of de klant via een link laten invullen.</li>
        <li>Locatie en omgeving: werkvak tekenen, automatische scan (PDOK Locatieserver, NWB, BGT, BAG, OpenStreetMap).</li>
        <li>Ruimte en maatregel: resterende breedte per doorsnede en maatregelkeuze voor auto, fiets en voetganger.</li>
        <li>Planning: aanvraagtermijn, werkbare uren, decemberstop, feestdagen, schoolvakanties, evenementen.</li>
        <li>Tekening en controle: automatische plaatsing van borden en afzetting, slepen en aanvullen, live regelcontrole.</li>
        <li>Output: PDF-tekeningenset met toelichting, bewonersbrief, DXF, aanvraaggegevens.</li>
      </ol>
      <h2>Wat nog aanname of stub is</h2>
      <ul>
        <li>{SNELHEIDSPARAMETERS_NOTITIE}</li>
        <li>Minimale breedtes voor tweerichtingsverkeer, één rijstrook en fietsers zijn veilige standaardwaarden van de app, geen CROW-getallen.</li>
        <li>Drempels voor wisselstroken: voorrangsregeling tot {WISSELSTROOK.voorrangMaxLengte} m, {WISSELSTROOK.voorrangMaxIntensiteit} mvt/u en {WISSELSTROOK.voorrangMaxSnelheid} km/u; verkeerslichten tot {WISSELSTROOK.verkeerslichtenMaxLengte} m en {WISSELSTROOK.verkeerslichtenMaxIntensiteit} mvt/u. Aannames, te controleren aan CROW 96b.</li>
        <li>Intensiteiten zijn kentallen per wegcategorie zolang er geen telling is.</li>
        <li>Maximumsnelheid komt uit OpenStreetMap; de NDW Wegkenmerkendatabase is nog niet gekoppeld.</li>
        <li>Bebouwde kom en winkelgebied worden geschat uit het aantal adressen en winkels (BAG) en moeten worden bevestigd.</li>
        <li>Omleidingsroutes worden met de hand getekend; automatische routeberekening over NWB volgt.</li>
        <li>Indienen in Melvin gebeurt handmatig met de aanvraaggegevens en PDF; een directe koppeling vraagt afstemming met NDW.</li>
        <li>Automatisch uitlezen van lokale richtlijnen (CVDR, Gemeenteblad) met AI volgt; tot die tijd per gemeente handmatig vastleggen met bron en status.</li>
        <li>Rijkswegen (CROW 96a, RWS-richtlijn) worden niet ondersteund.</li>
        <li>CROW-inhoud en -tekeningen worden niet overgenomen; per maatregel vult de ingenieur het CROW 96b-nummer in.</li>
      </ul>
      <h2>Maatregelcatalogus</h2>
      <table className="lijst"><thead><tr><th>Code</th><th>Maatregel</th><th>Omschrijving</th></tr></thead>
        <tbody>{CATALOGUS.map((m) => <tr key={m.id}><td>{m.id}</td><td>{m.naam}</td><td>{m.beschrijving}</td></tr>)}</tbody></table>
      <h2>Snelheidsparameters (aanname)</h2>
      <table className="lijst"><thead><tr><th>Snelheid</th><th>Veiligheidsruimte</th><th>Voorwaarschuwing</th><th>Bakenafstand langs</th><th>Taper</th></tr></thead>
        <tbody>{[30, 50, 60, 80, 100].map((v) => { const p = snelheidsParameters(v); return <tr key={v}><td>{v} km/u</td><td>{p.veiligheidsruimteZijdelings} m</td><td>{p.voorwaarschuwingAfstand} m</td><td>{p.bakenAfstandLangs} m</td><td>{p.taperLengte} m</td></tr>; })}</tbody></table>
      <h2>Bronnen</h2>
      <p className="hint">Ondergronden en open data: PDOK (Kadaster, Rijkswaterstaat, Beeldmateriaal Nederland), CC BY 4.0. OpenStreetMap-bijdragers, ODbL. Schoolvakanties: rijksoverheid.nl.</p>
    </div>
  );
}
