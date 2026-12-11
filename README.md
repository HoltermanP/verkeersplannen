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
5. **Tekening en controle**: automatische plaatsing van borden (RVV-codes), bakens, hekken, verkeerslichten; slepen, toevoegen, omleiding tekenen; live regelcontrole en materiaalstaat.
6. **Output**: PDF-set (voorblad, bestaande situatie, A3-maatregeltekening per fase, omleidingstekening, toelichting, toets aan eisen, planning, stakeholders, materiaallijst, checklist, aanvraaggegevens), bewonersbrief, DXF in RD, aanvraaggegevens als JSON. Versies en automatische tussenversies.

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
- Intensiteiten zijn kentallen; snelheid uit OpenStreetMap (NDW Wegkenmerken nog niet gekoppeld).
- Omleidingen worden getekend, nog niet berekend. Melvin-indienen gaat handmatig.
- Automatisch uitlezen van lokale richtlijnen (CVDR/Gemeenteblad, AI) volgt in fase 2. Rijkswegen (96a) vallen buiten scope.
