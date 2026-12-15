# Verkeersplannen

Werkinstrument voor het voorbereiden en engineeren van tijdelijke verkeersmaatregelen (CROW 96b) voor werk in en langs de weg, voor alle Nederlandse gemeenten. De ingenieur beslist; de app verzamelt de omgeving, rekent de ruimte door, stelt maatregelen voor, controleert op de regels en maakt het indienklare pakket.

## Starten

De app is een lokale app voor eigen gebruik: hij draait op deze computer en is alleen vanaf deze computer te gebruiken.

Dubbelklik in Finder op `Verkeersplannen.command`: de app wordt gebouwd, gestart en geopend op http://localhost:5183 (draait hij al, dan opent alleen de browser). Sluit het Terminal-venster om te stoppen. Of met de hand (Node.js 22.13 of nieuwer, vanwege de ingebouwde SQLite):

```bash
npm install
npm start          # bouwen en draaien op http://localhost:5173
npm run dev        # ontwikkelen: http://localhost:5173 (server op 5174)
npm run controle   # typecheck en tests
```

## Gegevens, back-up en prullenbak

- Alles staat in `data/verkeersplannen.db` (pad aan te passen met `VP_DATABASE`). De database staat niet in git.
- **Back-up**: bij het starten en daarna dagelijks maakt de server een kopie in `data/backups/`; de laatste 30 blijven staan. Die map staat op dezelfde schijf. Zet `VP_BACKUP_DIR` op een map in iCloud Drive of op een andere schijf om ook tegen schijfverlies beschermd te zijn. De laatste back-up staat onderaan het projectenoverzicht.
- **Back-up terugzetten**: onderaan het projectenoverzicht staan alle kopieën met een knop *Terugzetten*, en een knop om direct een extra kopie te maken. Terugzetten vervangt de hele database door die kopie. De stand van dat moment wordt eerst bewaard als `voor-herstel-...db` in dezelfde map (wordt niet automatisch opgeruimd), zodat het terugzetten zelf ook terug te draaien is.
- **Prullenbak**: een verwijderd project of een verwijderde klant gaat naar de prullenbak (onderaan Projecten en Klanten) en is daar terug te zetten. Een klant die nog aan een project hangt, kan niet weg.
- **Tussenversies**: per project één per kwartier, de laatste 200. Per tussenversie is te zien wat er sindsdien is gewijzigd.
- **Werk van anderen**: de planningsfeed van NDW (ca. 13 MB) wordt hooguit twee keer per dag opgehaald en als index bewaard in `data/cache/`.
- **CROW 96b**: wat je op de pagina *CROW 96b* invult, staat alleen in de database en niet in de code.
- **Twee tabbladen**: opslaan vanaf een verouderde stand wordt geweigerd met een melding, zodat het ene tabblad het andere niet overschrijft.

## Toegang

De server luistert alleen op deze computer. Verzoeken van buiten (ander IP-adres, via een tunnel of proxy, of onder een andere hostnaam dan localhost) worden geweigerd, op één uitzondering na: de intakelink voor de klant. Wil je een klant de intake laten invullen, maak deze computer dan bereikbaar via een tunnel naar poort 5173, of in het eigen netwerk met `HOST=0.0.0.0`. De klant ziet dan alleen het intakeformulier. Een intakelink is 30 dagen geldig en vervalt na het insturen; de inzending wordt gecontroleerd voordat hij in het project komt.

Er is geen login en geen vrijgavestap: wie de app op deze computer opent, kan alles.

## Werkstroom in de app

1. **Intake** per type werk, zelf of door de klant via een link. Een nieuw project kan ook starten vanuit een eigen sjabloon; op de projectpagina maak je met *Kopie maken* een kopie van hetzelfde werk (met locatie en tekening), een nieuw project voor ander werk (intake en klant, zonder locatie) of een sjabloon.
2. **Locatie en omgeving**: werkvak tekenen per fase, automatische scan via PDOK (Locatieserver, NWB, BGT, BAG), de Wegkenmerkendatabase van Rijkswaterstaat/NDW (maximumsnelheid, bebouwde kom, wegcategorie; OpenStreetMap en de adressentelling uit de BAG zijn de terugval), OpenStreetMap (OV, scholen, zorg, hulpdiensten) en NDW (werk en evenementen van anderen binnen 500 m). Elke waarde heeft een bron: open data, geschat of handmatig. Het project volgt de eerste fase; een fase langs een andere weg krijgt bij de scan een eigen wegprofiel, straat en snelheid, en wordt daarmee doorgerekend.
3. **Ruimte en maatregel**: dwarsprofiel uit de BGT, resterende breedte per strook, maatregelkeuze voor auto (A0-A6), fiets (F0-F4) en voetganger (V0-V3) met onderbouwing en alternatieven.
4. **Planning**: aanvraagtermijn, werkbare uren, spits, decemberstop, feestdagen, schoolvakanties per regio, evenementen, werk van anderen in dezelfde periode, vorst, verkeersbesluit (> 4 maanden), voorstellen voor tijdvakken.
5. **Tekening en controle**: automatische plaatsing van borden (RVV-codes), bakens, hekken, verkeerslichten; slepen, toevoegen; de omleiding wordt automatisch bepaald en ingetekend (zie hieronder) en kan met de hand worden overschreven; live regelcontrole en materiaalstaat. De omleidingsroute wordt getoetst op openbaar vervoer, hulpdiensten en zorg aan de route en op werk van anderen in dezelfde periode. Met de knop *3D-weergave* zie je de maatregel in de echte omgeving (zie hieronder).
6. **Output en levering**: PDF-set (voorblad, bestaande situatie, A3-maatregeltekening per fase, omleidingstekening, toelichting, toets aan eisen, planning, stakeholders, materiaallijst, checklist, aanvraaggegevens, versies met wijzigingslijst), bewonersbrief als opgemaakte PDF met locatiekaart, DXF in RD, aanvraaggegevens als JSON, materiaalstaat met huurdagen en kosten als Excel. Het **leverpakket** bundelt dit in één zip voor de klant, met een conceptmail. De klant dient in principe zelf in; de app houdt bij wanneer is geleverd en toont de uiterste indiendatum (start min aanvraagtermijn). Indienen en besluit volgen is optioneel. Een nieuwe versie legt de stand vast; wat daarna wijzigt, komt in de wijzigingslijst.

Het projectenoverzicht filtert op tekst, status, klant en startperiode, sorteert per kolom en toont bovenaan welke plannen binnenkort geleverd moeten zijn.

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

Gelaagd: landelijke basis → provincie → gemeente → gebied. Elke regel heeft bron en status (geverifieerd, uitgelezen, afgeleid, verouderd na 2 jaar). Bij provinciale wegen gelden de provinciale regels.

- **Alle gemeenten**: `src/core/profiel/gemeentelijst.ts` bevat de 342 gemeenten met per gemeente de geldende regelingen over tijdelijke verkeersmaatregelen en kabels en leidingen (richtlijn, handboek of nadere regels, verordening) met link naar lokaleregelgeving.overheid.nl. Bijwerken: `python3 scripts/gemeenten-bijwerken.py`.
- **Eisen per gemeente**: de lijst bevat de regelingen, niet de eisen eruit. Die leg je vast in het scherm Gemeenteprofielen; tot dan rekent de gemeente met de landelijke basis. Westland 2.0 is meegeleverd (status uitgelezen).
- **Keuze van de gemeente**: de scan zoekt het werkvak van elke fase op in de gemeentegrenzen van het Kadaster (PDOK Bestuurlijke Gebieden). Het project krijgt de gemeente van de eerste fase; een fase in een andere gemeente rekent met het profiel van die gemeente, en de regelcontrole meldt dat het werk in meerdere gemeenten ligt. Een handmatig gekozen gemeente blijft staan.

## Opbouw

- `src/core` – rekenkern zonder UI (TypeScript, getest): profielen, kalender, dwarsprofiel, ruimte, maatregelen, plaatsing, planning, controle, documenten, DXF.
- `src/web` – React-webapp met MapLibre en PDOK-ondergronden, jsPDF voor de PDF.
- `server` – Fastify met SQLite: projecten, klanten, profielen, intakelinks, OpenStreetMap-proxy.

## Aannames en nog niet gebouwd

Zie ook het scherm *Over en aannames* in de app.

- Alle rekenwaarden uit CROW 96b (veiligheidsruimte, voorwaarschuwing, bakenafstanden, invoeglengtes, minimale breedtes, drempels voor wisselstroken en het 96b-maatregelnummer per maatregel) staan in één bestand: `src/core/crow96b.ts`. Elke waarde heeft een bron en een status. Zolang de status "nog te verifiëren" is, is de waarde een plaatshouder; de controle in de app meldt dat. Waar openbare gemeentelijke handboeken die naar 96b verwijzen een getal geven, is dat overgenomen met status "openbare bron" (strengste waarde bij verschillen, afwijking in de notitie). De CROW Kennisbank zelf is bewust niet gebruikt: CROW staat gebruik van de content voor AI-doeleinden niet toe. Na ontvangst van de publicatie per regel waarde, bron (paragraaf/tabel) en status invullen. Geeft 96b geen getal, dan status "aanname".
- CROW-inhoud valt onder de CROW-licentie: alleen in de privérepository.
- De pagina *CROW 96b* heeft twee tabbladen. **Figuren en eisen** toont per maatregel (A0-A6, F0-F4, V0-V3) een voorbeeldfiguur met maatvoering, de borden en de eisen met bron en status, bij 30, 50, 60 of 80 km/u; het figuurnummer uit 96b vul je daar zelf in. Het zijn eigen principefiguren, getekend met de plaatsingsregels van de app (`src/core/crowfiguur.ts`), geen figuren uit de publicatie. **Regelset toetsen** is het invulscherm per rekenwaarde.
- Toetsen aan de publicatie doe je op de pagina *CROW 96b*: per regel waarde en vindplaats invullen en afvinken. De invulling staat in de database, gaat over de waarden in de code heen en geldt direct voor alle berekeningen.
- Werk van anderen komt uit de open planningsfeed van NDW. Wat een wegbeheerder daar niet meldt, staat er niet in; een wekelijks terugkerend evenement staat er als één doorlopende periode in en geeft dan ook buiten de eigenlijke dagen een melding. Staat het eigen werk in de feed, dan meldt de app dat ook.
- De toets van de omleidingsroute telt buslijnen die de route alleen kruisen mee.
- Huurprijzen voor materiaal vul je zelf in op de pagina Tarieven; zonder prijs toont de materiaalstaat alleen aantallen en huurdagen.
- Regelset nagerekend op 12-12-2026: alle openbare bronnen opnieuw geopend en per getal met citaat en pagina gecontroleerd. Veiligheidsruimte volgt de bebouwde kom (zo staat het in de bron), intensiteiten voor wisselstroken zijn in pae/u (provincie Zuid-Holland). Voor voorwaarschuwing boven 60 km/u, invoeglengte, rijbaanbreedte bij tweerichtingsverkeer, breedte tijdelijk fietspad en fietsers mengen bestaat geen openbaar getal: plaatshouder tot de publicatie er is. Editie 2020 is nog de geldende; CROW werkt sinds mei 2025 aan een herziening.
- Indieningseisen aan het verkeersplan staan in `src/core/planeisen.ts`: 28 eisen aan tekening en aanvraag uit 17 openbare richtlijnen van gemeenten en provincies, getoetst aan 11 openbaar gepubliceerde voorbeeldplannen. De app toetst elke fase hieraan (tabblad Output en PDF). De maatregeltekening bevat daarom een tekenhoofd met fase, periode en akkoordvak voor de wegbeheerder, een dwarsprofiel met maten, maatlijnen in langsrichting met totaalmaat (`src/core/maatvoering.ts`, opmaak in `maatlayout.ts`; ook op de kaart in de app, uit te zetten met de knop *Maatvoering*), een legenda met aantallen, de straatnaam en een opmerkingenblok.
- Intensiteiten zijn kentallen. Snelheid en bebouwde kom komen uit de Wegkenmerkendatabase; is die niet bereikbaar of niet gevuld, dan uit OpenStreetMap en een adressentelling. Eenrichtingsverkeer wordt bij een los plan gemeld, maar de rijbaan wordt daar op twee richtingen getoetst.
- Omleidingen voor autoverkeer worden berekend over OpenStreetMap; intensiteiten op de omleidingsroute zijn kentallen per wegtype (geen tellingen), en afslagverboden, tijdelijke afsluitingen en andere werken zijn niet meegenomen. Fietsomleidingen teken je met de hand. Melvin-indienen gaat handmatig.
- Automatisch uitlezen van lokale richtlijnen (CVDR/Gemeenteblad, AI) volgt in fase 2. Rijkswegen (96a) vallen buiten scope.

## Tracéplannen

Verkeersplan voor graafwerk over meerdere kilometers langs de weg (kabels en leidingen). Te vinden onder **Tracéplannen** in de kopbalk; losse verkeersplannen werken zoals voorheen.

In één keer: onder **Nieuw tracéplan uit bestand** upload je een PDF met het tracé (kaart, foto of tekening) en projectinformatie, of een tracébestand (DXF, GeoJSON, KML) met aanvullende gegevens. De app maakt het tracéplan, verwerkt het direct en opent tabblad **Offerte en kosten** met de offerte voor het plan (PDF) en een kostenadvies voor de uitvoering van de verkeersmaatregelen (PDF).

- Een PDF wordt gelezen door Claude (`claude-opus-5-5`, `server/pdftrace.ts`); het bestand gaat daarvoor naar de Claude API. Aanmelden: `ant auth login`, of `ANTHROPIC_API_KEY` in de omgeving waarin de app start. Claude geeft de projectgegevens en het tracé als punten (adres of kruising); de server zoekt die op bij PDOK, legt er een route langs de wegas uit het NWB tussen en schuift die naar de opgegeven zijde. Dat is een benadering: controleer de lijn op tabblad 1 en verwerk opnieuw na een correctie. Straten die volgens de PDF geboord worden krijgen de methode boring.
- Het kostenadvies (`src/core/trace/kosten.ts`) rekent per weekfase de huur van het voortschrijdende werkvak en van knelpunten met een eigen afzetting (kruising, kuip, afsluiting), het dagelijks verplaatsen, het plaatsen en verwijderen en verkeersregelaars. Prijzen komen van de pagina Tarieven; waar die leeg zijn rekent de app met een richtprijs (aanname, gemarkeerd). Het graafwerk zelf zit er niet in.
- De offerte gebruikt de prijs per kilometer en per knelpunt uit "Naam en prijzen" en de bedrijfsgegevens en btw van de pagina Tarieven.

Werkwijze in de app:

1. **Tracé en gegevens**: upload de hartlijn van de sleuf (GeoJSON, KML of ASCII-DXF, RD New of WGS84) of teken hem op de kaart. Vul sleufbreedte, zijde, dagproductie, startdatum en maximale werkvaklengte in. Kies hier ook de opdrachtgever (uit Klanten) en omschrijf het werk: beide komen in tekenhoofd en toelichting.
2. **Wegvakken**: "Tracé verwerken" haalt NWB (met rijrichting) en BGT (PDOK; wegdelen, parkeervakken, spoor, water, bruggen en tunnels), de Wegkenmerkendatabase (Rijkswaterstaat/NDW: maximumsnelheden, komgrenzen, wegcategorie, rijstroken, fiets- en suggestiestroken), OpenStreetMap (haltes, buslijnen, scholen, zorg, brandweer- en ambulanceposten) en de planningsfeed van NDW (werk en evenementen van anderen binnen 100 m) op, deelt het tracé op in wegvakken waar de wegkenmerken wijzigen en geeft elk wegvak een maatregeltype uit de beslistabel. Past er geen regel of ontbreekt een brongegeven, dan staat het wegvak op "handmatig beoordelen". De app gokt niet. Per wegvak kun je een telling invoeren (mvt/u in het maatgevende uur, aandeel vracht, herkomst); die vervangt het kental en blijft staan bij opnieuw verwerken. Een eenrichtingsweg wordt op één rijstrook getoetst (regel A1-eenrichting), een parkeerstrook aan de werkzijde telt mee als ruimte voor een tijdelijk fiets- of voetpad en geeft een parkeerverbod, en een fietsstrook op de rijbaan telt als fietsvoorziening. Hanteert de wegbeheerder volgens het gemeenteprofiel een andere drempel dan de beslistabel en valt de toets daardoor anders uit, dan staat het wegvak op handmatig beoordelen.
3. **Knelpunten**: kruispunten, rotondes, wegkruisingen (open ontgraving of boring, per kruising te kiezen), pers- en ontvangstkuipen (met eigen maten opnieuw gemeten, rondom afgezet met hekken en met de maatregel die bij de breedte van de kuip hoort), inritten, bushaltes, scholen, zorginstellingen en wegvakken waar de weg dicht moet. Elk knelpunt heeft een detailtekening met dezelfde symbolen en plaatsing als de losse verkeersplannen.
4. **Fasering**: per week op basis van dagproductie en startdatum, met conflicten (bijvoorbeeld twee gelijktijdige afsluitingen waarvan de ene op de omleidingsroute van de andere ligt).
5. **Uitvoer**: PDF en DXF voor het hele tracé en per wegbeheerder. De principe- en detailtekeningen hebben maatlijnen (afstanden langs de weg) en een dwarsprofiel met maten. Zolang er wegvakken zonder maatregel of blokkerende conflicten zijn, staat op elk blad het watermerk CONCEPT. De PDF bevat een toelichting voor de wegbeheerder (werk, maatregelen, contact en 24/7-nummer, afstemming, uitvoering en toezicht) en de toets aan de indieningseisen; die toets staat ook op het tabblad. Een omleiding die nog niet is bepaald houdt de status op CONCEPT.
6. **Logboek**: per wegvak kun je het maatregeltype overschrijven en per knelpunt de tekening aanpassen (toelichting verplicht). De server legt vast wat wanneer is gewijzigd en met welke versie van de beslistabel; hier staat ook de prijsindicatie.

Onder Tracéplannen, "Naam en prijzen", stel je je naam in (komt in het logboek en als opsteller op het plan) en de bedragen voor de prijsindicatie (per kilometer en per knelpunt). De beslistabel staat in de database met een versienummer; je maakt een nieuwe versie onder "Beslistabel". Een versie waarmee een plan is gemaakt wordt niet meer gewijzigd.

Borden en afzetting vóór en na een werkvak volgen het wegverloop uit het NWB (`src/core/aanloop.ts`), bij losse verkeersplannen en bij tracéplannen. Eindigt de weg binnen de nadering op een kruising zonder doorgaande richting of loopt hij dood, dan stopt de afzetting daar en komen de borden bij de kruising te staan met de aantekening dat ze per tak geplaatst moeten worden. De app verdeelt ze niet zelf over de takken. Is het NWB niet bereikbaar, dan tekent de plaatsing in het verlengde van het werkvak, zoals voorheen. Controle op een echte plek: `npx tsx scripts/toon-aanloop.ts "216265,501370" 157`. Eindigt de weg binnen de voorwaarschuwingsafstand op een kruising, dan staan de borden die niet meer passen op elke toeleidende weg, op de resterende afstand en rechts van het verkeer dat naar het werk rijdt; wegen met eenrichtingsverkeer van de kruising af krijgen niets. Zijwegen tussen de voorwaarschuwing en het werkvak krijgen een eigen J16 met de afstand tot het werk. Bestaande losse plannen halen het wegverloop bij openen opnieuw op; een tracé moet je daarvoor opnieuw verwerken.

Bekende beperkingen:

- De beslistabel bevat alleen de regels die al in de app zaten (landelijke basis). Afwijkende eisen van een gemeente zijn niet verwerkt; regels met status "nog te verifiëren" zijn zichtbaar gemarkeerd.
- De intensiteit is een kental per wegtype tot je per wegvak een telling invoert. Fiets- en suggestiestroken komen uit de Wegkenmerkendatabase; die laag en de laag met rijstroken zijn niet overal gevuld, en de breedte van een fietsstrook staat er niet in. Watergangen smaller dan 5 m en droge greppels zijn geen knelpunt. Werk van anderen is een momentopname van het verwerken. Bewaarde brondata van vóór deze lagen wordt bij verwerken vanzelf opnieuw opgehaald.
- De plaats van pers- en ontvangstkuip is een aanname (3 m voor en na de kruisende weg). Een weg op een viaduct of in een tunnel wordt als wegkruising gemeld; beoordeel dat zelf.
- De app dient niets in bij wegbeheerders en maakt geen BLVC-plan.

Instellingen (omgevingsvariabelen): `VP_WEB_PORT` (poort van de webapp bij ontwikkelen), `VP_BRON_NWB`, `VP_BRON_BGT` en `VP_BRON_RWS` (adres van de bronnen, bijvoorbeeld om uitval na te bootsen). De tests gebruiken vaste testgeometrie en een opgenomen kopie van de brongegevens (`tests/fixtures`), geen live bronnen.
