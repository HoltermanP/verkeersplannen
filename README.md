# Verkeersplannen

Werkinstrument voor het voorbereiden en engineeren van tijdelijke verkeersmaatregelen (CROW 96b) voor werk in en langs de weg, voor alle Nederlandse gemeenten. De ingenieur beslist; de app verzamelt de omgeving, rekent de ruimte door, stelt maatregelen voor, controleert op de regels en maakt het indienklare pakket.

## Starten

Vereist Node.js 22.13 of nieuwer (gebruikt de ingebouwde SQLite).

```bash
npm install
npm run dev        # ontwikkelen: http://localhost:5173 (server op 5174)
npm start          # bouwen en draaien als één server op http://localhost:5173
npm test           # unit-tests van de rekenkern
```

Gegevens staan in `data/verkeersplannen.db` (pad aan te passen met `VP_DATABASE`). Voor klantintake via een link moet de app bereikbaar zijn voor de klant (server of tunnel); zet dan `HOST=0.0.0.0`.

## Werkstroom in de app

1. **Intake** per type werk (sjablonen), zelf of door de klant via een link.
2. **Locatie en omgeving**: werkvak tekenen per fase, automatische scan via PDOK (Locatieserver, NWB, BGT, BAG) en OpenStreetMap (snelheid, OV, scholen, zorg, hulpdiensten). Elke waarde heeft een bron: open data, geschat of handmatig.
3. **Ruimte en maatregel**: dwarsprofiel uit de BGT, resterende breedte per strook, maatregelkeuze voor auto (A0-A6), fiets (F0-F4) en voetganger (V0-V3) met onderbouwing en alternatieven.
4. **Planning**: aanvraagtermijn, werkbare uren, spits, decemberstop, feestdagen, schoolvakanties per regio, evenementen, vorst, verkeersbesluit (> 4 maanden), voorstellen voor tijdvakken.
5. **Tekening en controle**: automatische plaatsing van borden (RVV-codes), bakens, hekken, verkeerslichten; slepen, toevoegen; de omleiding wordt automatisch bepaald en ingetekend (zie hieronder) en kan met de hand worden overschreven; live regelcontrole en materiaalstaat. Met de knop *3D-weergave* zie je de maatregel in de echte omgeving (zie hieronder).
6. **Output**: PDF-set (voorblad, bestaande situatie, A3-maatregeltekening per fase, omleidingstekening, toelichting, toets aan eisen, planning, stakeholders, materiaallijst, checklist, aanvraaggegevens), bewonersbrief als opgemaakte PDF met locatiekaart (werkvak, afsluiting, omleiding), DXF in RD, aanvraaggegevens als JSON. Versies en automatische tussenversies.

## 3D-weergave

De 3D-weergave (tab 5) bouwt de situatie op uit open data, op ware schaal in RD/NAP:

| Onderdeel | Bron |
| --- | --- |
| Gebouwen met dakvorm (LoD 2.2), bouwjaar | 3DBAG (api.3dbag.nl) |
| Maaiveld en boomhoogte | AHN DTM/DSM (PDOK WCS) |
| Verharding per materiaal, groen, water, trottoirbanden, bomen, lichtmasten, paaltjes, erfafscheidingen | BGT (PDOK OGC API) |
| Tuinen en erven | luchtfoto Beeldmateriaal Nederland (PDOK WMS) |
| Zon en schaduw | berekende zonnestand voor de startdatum van de fase en het gekozen tijdstip |

Werkvak, borden, bakens, hekken en overig materieel komen uit de tekening en staan op hun werkelijke plek en maat. Knoppen: overzicht, nadering 1 en 2 (ooghoogte bestuurder), zonnestand, luchtfoto als ondergrond, afbeelding opslaan (PNG, 2560 px breed).

Niet uit data, dus indicatief: ramen en deuren, gevel- en dakkleur (gekozen per bouwperiode), boomvorm, de sleuf met grondhoop in het werkvak. Wegmarkering, geparkeerde auto's en objecten op bruggen/viaducten ontbreken. De code staat in `src/web/drie`.

## Automatische omleiding

Kiest de app (of de ingenieur) een afsluiting, dan bepaalt de app de omleiding zelf en tekent hem in: A5 (één richting) of A6 (volledige afsluiting). De berekening start vanzelf op de tabbladen Maatregel, Tekening en Output en wordt herhaald als werkvak, maatregel of verkeersgegevens veranderen. Een handgetekende route blijft staan tot je zelf op *Automatisch bepalen* klikt.

Werkwijze ([src/core/omleiding.ts](src/core/omleiding.ts)):

1. Het wegennet rond het werkvak komt uit OpenStreetMap (via de Overpass-proxy van de server). Het zoekgebied groeit van 4 naar 10 en 25 km als er geen route is.
2. De wegvakken onder het werkvak gaan dicht. Vanaf beide einden loopt de app de weg af tot het eerste kruispunt met een weg van voldoende orde; daartussen wordt de route gezocht.
3. De route met de laagste weerstand wint: lengte maal een factor per wegtype. Hoofdwegen wegen lichter, woonstraten en woonerven zwaarder. Kan een wegtype het omgeleide verkeer (intensiteit uit de omgevingsscan) naar verwachting niet aan, dan loopt de factor op. Weinig verkeer mag dus kort door de wijk; veel verkeer gaat over hoofdwegen.
4. Niet berijdbaar: verboden voor motorvoertuigen, alleen bestemmingsverkeer, tegen de rijrichting in, paaltjes en hekken. Langs een school telt zwaarder.
5. Vrachtverkeer: dezelfde zoektocht, met gewicht onder 50 t, hoogte onder 4,0 m, breedte onder 2,6 m, lengte onder 18,75 m en vrachtverboden als harde blokkade. Vracht krijgt een eigen route als de gewone route voor vracht verboden is, of als die meer dan 200 m door woonstraten, 30 km/u-gebied of langs een school loopt en er een route is die dat minstens halveert.

De kentallen per wegtype (eigen verkeer en aanvaardbare belasting) staan in `WEGKLASSEN` en zijn aannames van de app. De uitkomst is een voorstel: de wegbeheerder toetst aan eigen telcijfers en aan andere werken op de route.

## Gemeenteprofielen

Gelaagd: landelijke basis → provincie → gemeente → gebied. Elke regel heeft bron en status (geverifieerd, uitgelezen, afgeleid, verouderd na 2 jaar). Elke gemeente werkt direct via de landelijke basis; afwijkingen leg je vast in het scherm Gemeenteprofielen. Westland 2.0 is meegeleverd (status uitgelezen). Bij provinciale wegen gelden de provinciale regels.

## Opbouw

- `src/core` – rekenkern zonder UI (TypeScript, getest): profielen, kalender, dwarsprofiel, ruimte, maatregelen, plaatsing, planning, controle, documenten, DXF.
- `src/web` – React-webapp met MapLibre en PDOK-ondergronden, jsPDF voor de PDF.
- `server` – Fastify met SQLite: projecten, klanten, profielen, intakelinks, OpenStreetMap-proxy.

## Aannames en nog niet gebouwd

Zie ook het scherm *Over en aannames* in de app.

- Alle rekenwaarden uit CROW 96b (veiligheidsruimte, voorwaarschuwing, bakenafstanden, invoeglengtes, minimale breedtes, drempels voor wisselstroken en het 96b-maatregelnummer per maatregel) staan in één bestand: `src/core/crow96b.ts`. Elke waarde heeft een bron en een status. Zolang de status "nog te verifiëren" is, is de waarde een plaatshouder; de controle in de app meldt dat. Waar openbare gemeentelijke handboeken die naar 96b verwijzen een getal geven, is dat overgenomen met status "openbare bron" (strengste waarde bij verschillen, afwijking in de notitie). De CROW Kennisbank zelf is bewust niet gebruikt: CROW staat gebruik van de content voor AI-doeleinden niet toe. Na ontvangst van de publicatie per regel waarde, bron (paragraaf/tabel) en status invullen. Geeft 96b geen getal, dan status "aanname".
- CROW-inhoud valt onder de CROW-licentie: alleen in de privérepository.
- Regelset nagerekend op 12-12-2026: alle openbare bronnen opnieuw geopend en per getal met citaat en pagina gecontroleerd. Veiligheidsruimte volgt de bebouwde kom (zo staat het in de bron), intensiteiten voor wisselstroken zijn in pae/u (provincie Zuid-Holland). Voor voorwaarschuwing boven 60 km/u, invoeglengte, rijbaanbreedte bij tweerichtingsverkeer, breedte tijdelijk fietspad en fietsers mengen bestaat geen openbaar getal: plaatshouder tot de publicatie er is. Editie 2020 is nog de geldende; CROW werkt sinds mei 2025 aan een herziening.
- Indieningseisen aan het verkeersplan staan in `src/core/planeisen.ts`: 28 eisen aan tekening en aanvraag uit 17 openbare richtlijnen van gemeenten en provincies, getoetst aan 11 openbaar gepubliceerde voorbeeldplannen. De app toetst elke fase hieraan (tabblad Output en PDF). De maatregeltekening bevat daarom een tekenhoofd met fase, periode en akkoordvak voor de wegbeheerder, een dwarsprofiel met maten, maatvoering in langsrichting, een legenda met aantallen, de straatnaam en een opmerkingenblok.
- Intensiteiten zijn kentallen; snelheid uit OpenStreetMap (NDW Wegkenmerken nog niet gekoppeld).
- Omleidingen voor autoverkeer worden berekend over OpenStreetMap; intensiteiten op de omleidingsroute zijn kentallen per wegtype (geen tellingen), en afslagverboden, tijdelijke afsluitingen en andere werken zijn niet meegenomen. Fietsomleidingen teken je met de hand. Melvin-indienen gaat handmatig.
- Automatisch uitlezen van lokale richtlijnen (CVDR/Gemeenteblad, AI) volgt in fase 2. Rijkswegen (96a) vallen buiten scope.
