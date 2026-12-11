import { CATALOGUS, CROW96B_EDITIE, crowRegels, crowStatusTelling, SNELHEIDSPARAMETERS_NOTITIE, WISSELSTROOK } from '../../core';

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
        <li>Rekenwaarden staan in de CROW 96b-regelset hieronder. Een deel komt uit openbare gemeentelijke handboeken die naar 96b verwijzen (strengste waarde gekozen); de rest is plaatshouder. Niets is nog aan 96b zelf getoetst.</li>
        <li>Drempels voor wisselstroken: voorrangsregeling tot {WISSELSTROOK.voorrangMaxLengte} m, {WISSELSTROOK.voorrangMaxIntensiteit} mvt/u en {WISSELSTROOK.voorrangMaxSnelheid} km/u; verkeerslichten tot {WISSELSTROOK.verkeerslichtenMaxLengte} m en {WISSELSTROOK.verkeerslichtenMaxIntensiteit} mvt/u. Uit de CROW 96b-regelset, nog te toetsen.</li>
        <li>Intensiteiten zijn kentallen per wegcategorie zolang er geen telling is.</li>
        <li>Maximumsnelheid komt uit OpenStreetMap; de NDW Wegkenmerkendatabase is nog niet gekoppeld.</li>
        <li>Bebouwde kom en winkelgebied worden geschat uit het aantal adressen en winkels (BAG) en moeten worden bevestigd.</li>
        <li>Omleidingsroutes worden met de hand getekend; automatische routeberekening over NWB volgt.</li>
        <li>Indienen in Melvin gebeurt handmatig met de aanvraaggegevens en PDF; een directe koppeling vraagt afstemming met NDW.</li>
        <li>Automatisch uitlezen van lokale richtlijnen (CVDR, Gemeenteblad) met AI volgt; tot die tijd per gemeente handmatig vastleggen met bron en status.</li>
        <li>Rijkswegen (CROW 96a, RWS-richtlijn) worden niet ondersteund.</li>
        <li>CROW-tekeningen worden niet overgenomen; het 96b-maatregelnummer per maatregel staat in de regelset en wordt ingevuld na ontvangst van de publicatie.</li>
      </ul>
      <h2>Maatregelcatalogus</h2>
      <table className="lijst"><thead><tr><th>Code</th><th>Maatregel</th><th>Omschrijving</th></tr></thead>
        <tbody>{CATALOGUS.map((m) => <tr key={m.id}><td>{m.id}</td><td>{m.naam}</td><td>{m.beschrijving}</td></tr>)}</tbody></table>
      <h2>CROW 96b-regelset</h2>
      {(() => { const t = crowStatusTelling(); return <p>Bron: {CROW96B_EDITIE}. {t.geverifieerd} van {t.totaal} waarden geverifieerd aan 96b, {t.openbareBron} uit openbare gemeentelijke handboeken (te verifiëren aan 96b), {t.teVerifieren} plaatshouder, {t.aanname} aanname (niet in 96b).</p>; })()}
      <table className="lijst"><thead><tr><th>Regel</th><th>Waarde</th><th>Bron</th><th>Status</th><th>Toelichting</th></tr></thead>
        <tbody>{crowRegels().map((r) => <tr key={r.sleutel}><td>{r.sleutel}</td><td>{r.waarde === null ? '-' : String(r.waarde)}</td><td>{r.bron}</td><td>{r.status}</td><td>{r.notitie ?? ''}</td></tr>)}</tbody></table>
      <h2>Bronnen</h2>
      <p className="hint">Ondergronden en open data: PDOK (Kadaster, Rijkswaterstaat, Beeldmateriaal Nederland), CC BY 4.0. OpenStreetMap-bijdragers, ODbL. Schoolvakanties: rijksoverheid.nl.</p>
    </div>
  );
}
