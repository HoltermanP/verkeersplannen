import { CATALOGUS, CROW96B_EDITIE, CROW96B_EDITIE_STATUS, PLANEISEN, PLANEISEN_BRONNEN, crowRegels, crowStatusTelling, SNELHEIDSPARAMETERS_NOTITIE, WISSELSTROOK } from '../../core';

export function Over() {
  return (
    <div className="pagina">
      <h1>Over deze app en aannames</h1>
      <p>De app ondersteunt de ingenieur bij het voorbereiden van tijdelijke verkeersmaatregelen voor werk in en langs de weg (CROW 96b, gemeentelijke en provinciale wegen). De ingenieur beslist; de verantwoordelijkheid voor het plan en de toetsing door de wegbeheerder blijven bestaan.</p>
      <h2>Werkstroom</h2>
      <ol>
        <li>Intake: zelf invullen of de klant via een link laten invullen.</li>
        <li>Locatie en omgeving: werkvak tekenen, automatische scan (PDOK Locatieserver, NWB, BGT, BAG, Wegkenmerkendatabase, OpenStreetMap, NDW).</li>
        <li>Ruimte en maatregel: resterende breedte per doorsnede en maatregelkeuze voor auto, fiets en voetganger.</li>
        <li>Planning: aanvraagtermijn, werkbare uren, decemberstop, feestdagen, schoolvakanties, evenementen.</li>
        <li>Tekening en controle: automatische plaatsing van borden en afzetting, slepen en aanvullen, live regelcontrole.</li>
        <li>Output: PDF-tekeningenset met toelichting, bewonersbrief, DXF, aanvraaggegevens.</li>
        <li>Factuur: bij het downloaden van het verkeersplan maakt de app een conceptfactuur tegen het vaste tarief van de complexiteitsklasse (pagina Tarieven). Het nummer is doorlopend per jaar; na verzending ligt de factuur vast.</li>
      </ol>
      <h2>Wat nog aanname of stub is</h2>
      <ul>
        <li>{SNELHEIDSPARAMETERS_NOTITIE}</li>
        <li>Rekenwaarden staan in de CROW 96b-regelset hieronder. Een deel komt uit openbare gemeentelijke handboeken die naar 96b verwijzen (strengste waarde gekozen); de rest is plaatshouder. Niets is nog aan 96b zelf getoetst. Alle openbare bronnen zijn op 12-12-2026 opnieuw geopend en per getal nagerekend.</li>
        <li>Drempels voor wisselstroken: voorrangsregeling tot {WISSELSTROOK.voorrangMaxLengte} m, {WISSELSTROOK.voorrangMaxIntensiteit} pae/u en {WISSELSTROOK.voorrangMaxSnelheid} km/u; verkeerslichten tot {WISSELSTROOK.verkeerslichtenMaxLengte} m en {WISSELSTROOK.verkeerslichtenMaxIntensiteitTot30m} pae/u (tot 30 m) of {WISSELSTROOK.verkeerslichtenMaxIntensiteitTot80m} pae/u (tot 80 m). Intensiteiten in pae/u, beide richtingen samen; vracht telt dubbel. Uit openbare bronnen, nog te toetsen aan 96b.</li>
        <li>Intensiteiten zijn kentallen per wegcategorie zolang er geen telling is. Bij een tracéplan voer je de telling per wegvak in.</li>
        <li>Maximumsnelheid, bebouwde kom en wegcategorie komen uit de Wegkenmerkendatabase (Rijkswaterstaat/NDW). Is die niet bereikbaar of niet gevuld, dan komt de snelheid uit OpenStreetMap en de kom uit een adressentelling (BAG).</li>
        <li>Rijstroken en fiets- en suggestiestroken in de Wegkenmerkendatabase zijn niet overal gevuld: geen strook in de bron is geen bewijs dat er geen ligt.</li>
        <li>Bebouwde kom en winkelgebied worden geschat uit het aantal adressen en winkels (BAG) en moeten worden bevestigd.</li>
        <li>Omleidingsroutes voor autoverkeer bepaalt de app zelf over het wegennet van OpenStreetMap, met een aparte route voor vrachtverkeer waar dat nodig is. De intensiteiten op de omleidingsroute zijn kentallen per wegtype, geen tellingen; afslagverboden en andere werken op de route zijn niet meegenomen. Een fietsomleiding teken je met de hand.</li>
        <li>Indienen in Melvin gebeurt handmatig met de aanvraaggegevens en PDF; een directe koppeling vraagt afstemming met NDW.</li>
        <li>Automatisch uitlezen van lokale richtlijnen (CVDR, Gemeenteblad) met AI volgt; tot die tijd per gemeente handmatig vastleggen met bron en status.</li>
        <li>Rijkswegen (CROW 96a, RWS-richtlijn) worden niet ondersteund.</li>
        <li>CROW-tekeningen worden niet overgenomen; het 96b-maatregelnummer per maatregel staat in de regelset en wordt ingevuld na ontvangst van de publicatie.</li>
      </ul>
      <h2>Maatregelcatalogus</h2>
      <table className="lijst"><thead><tr><th>Code</th><th>Maatregel</th><th>Omschrijving</th></tr></thead>
        <tbody>{CATALOGUS.map((m) => <tr key={m.id}><td>{m.id}</td><td>{m.naam}</td><td>{m.beschrijving}</td></tr>)}</tbody></table>
      <h2>CROW 96b-regelset</h2>
      <p>Waarden toetsen aan de publicatie en zelf invullen kan op de pagina <a href="/crow/regelset">CROW 96b</a>; de tabel hieronder toont de waarden waarmee de app nu rekent.</p>
      {(() => { const t = crowStatusTelling(); return <p>Bron: {CROW96B_EDITIE}. {t.geverifieerd} van {t.totaal} waarden geverifieerd aan 96b, {t.openbareBron} uit openbare gemeentelijke handboeken (te verifiëren aan 96b), {t.teVerifieren} plaatshouder, {t.aanname} aanname (niet in 96b).</p>; })()}
      <table className="lijst"><thead><tr><th>Regel</th><th>Waarde</th><th>Bron</th><th>Status</th><th>Toelichting</th></tr></thead>
        <tbody>{crowRegels().map((r) => <tr key={r.sleutel}><td>{r.sleutel}</td><td>{r.waarde === null ? '-' : String(r.waarde)}</td><td>{r.bron}</td><td>{r.status}</td><td>{r.notitie ?? ''}</td></tr>)}</tbody></table>
      <p className="hint">{CROW96B_EDITIE_STATUS}</p>
      <h2>Indieningseisen aan het verkeersplan</h2>
      <p>Wat wegbeheerders in hun openbare richtlijnen eisen van tekening en aanvraag, getoetst aan elf openbaar gepubliceerde voorbeeldplannen. De app toetst elk plan hieraan op het tabblad Output en in de PDF. Eisen met "lokaal" verschillen sterk per wegbeheerder.</p>
      <table className="lijst"><thead><tr><th>Onderdeel</th><th>Eis (strengste formulering)</th><th>Bronnen</th><th>Lokaal</th></tr></thead>
        <tbody>{PLANEISEN.map((x) => <tr key={x.id}><td>{x.onderdeel === 'tekening' ? 'Tekening' : 'Aanvraag'}: {x.titel}</td><td>{x.eis}</td><td>{x.bronnen.length}: {x.bronnen.join(', ')}</td><td>{x.lokaal ? 'ja' : ''}</td></tr>)}</tbody></table>
      <ul className="compact">{Object.entries(PLANEISEN_BRONNEN).map(([k, b]) => <li key={k}><b>{k}</b> <a href={b.url} target="_blank" rel="noreferrer">{b.titel}</a></li>)}</ul>
      <h2>Bronnen</h2>
      <p className="hint">Ondergronden en open data: PDOK (Kadaster, Rijkswaterstaat, Beeldmateriaal Nederland), CC BY 4.0. OpenStreetMap-bijdragers, ODbL. Schoolvakanties: rijksoverheid.nl.</p>
    </div>
  );
}
