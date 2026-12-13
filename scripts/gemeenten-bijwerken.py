#!/usr/bin/env python3
"""Werkt src/core/profiel/gemeentelijst.ts bij: alle gemeenten (PDOK Locatieserver) met per gemeente de
geldende regelingen over tijdelijke verkeersmaatregelen en kabels en leidingen (lokaleregelgeving.overheid.nl).

Gebruik: python3 scripts/gemeenten-bijwerken.py   (vanuit de projectmap; duurt ongeveer twee minuten)
"""
import datetime, json, re, subprocess, time, urllib.parse
import xml.etree.ElementTree as ET

VANDAAG = datetime.date.today().isoformat()
WOORDEN = 'verkeersmaatregelen kabels leidingen ondergrondse graafwerkzaamheden wegwerkzaamheden AVOI telecommunicatieverordening leidingenverordening opbrekingen'
NS = {'s': 'http://www.loc.gov/zing/srw/', 'dc': 'http://purl.org/dc/terms/', 'rg': 'http://standaarden.overheid.nl/cvdr/terms/'}


def haal(url):
    for _ in range(3):
        r = subprocess.run(['curl', '-s', '--max-time', '60', url], capture_output=True)
        if r.returncode == 0 and r.stdout: return r.stdout
        time.sleep(2)
    raise RuntimeError('geen antwoord van ' + url[:80])


def gemeenten():
    uit = []
    for start in range(0, 500, 100):
        q = urllib.parse.urlencode({'q': '*', 'fq': 'type:gemeente', 'rows': 100, 'start': start, 'sort': 'gemeentecode asc', 'fl': 'gemeentenaam,gemeentecode,provincienaam'})
        docs = json.loads(haal('https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?' + q))['response']['docs']
        uit += docs
        if len(docs) < 100: break
    return uit


def soort(titel):
    t = titel.lower()
    if re.search(r'container|afval|nadeelcompensatie|schaderegeling|leges|tarie|mandaat|aanwijzing|plaatsingsplan|ligplaats|ontheffing|degeneratie|verleg|riool|warmte|precario|schadevergoeding|vrijstelling|provincie|intrekk|in te trekken', t): return None
    if re.search(r'verkeersmaatregel|wegwerkzaamhed|opbreking', t): return 'tvm'
    kl = re.search(r'kabel|leiding|ondergrondse infra|avoi|telecom|graaf', t)
    if kl and re.search(r'handboek|uitvoeringsvoorschrift|nadere regel|beleidsregel|richtlijn|voorwaarden|leidraad|regeling', t): return 'handboek'
    if kl and re.search(r'verordening|avoi', t): return 'verordening'
    return None


def regelingen(naam):
    q = f'(creator="{naam}") and (title any "{WOORDEN}")'
    u = 'https://zoekservice.overheid.nl/sru/Search?' + urllib.parse.urlencode({'x-connection': 'cvdr', 'operation': 'searchRetrieve', 'version': '1.2', 'maximumRecords': '200', 'query': q})
    beste = {}
    for r in ET.fromstring(haal(u)).iterfind('.//s:record', NS):
        t = lambda p: (r.findtext('.//' + p, '', NS) or '').strip()
        basis, _, v = t('dc:identifier').partition('_')
        versie = int(v) if v.isdigit() else 0
        van, tot = t('rg:inwerkingtredingDatum'), t('rg:uitwerkingtredingDatum')
        if (van and van > VANDAAG) or (tot and tot <= VANDAAG): continue
        maker = r.find('.//dc:creator', NS)
        if maker is not None and 'Gemeente' not in (maker.get('scheme') or 'Gemeente'): continue
        titel = re.sub(r'\s+', ' ', t('dc:title'))
        s = soort(titel)
        if not s: continue
        if basis not in beste or beste[basis][0] < versie:
            beste[basis] = (versie, {'titel': titel, 'url': f'https://lokaleregelgeving.overheid.nl/{basis}/{versie}', 'datum': van or t('dc:modified'), 'soort': s})
    volgorde = {'tvm': 0, 'handboek': 1, 'verordening': 2}
    return sorted((d for _, d in beste.values()), key=lambda d: (volgorde[d['soort']], d['titel']))


lijst = []
for i, g in enumerate(gemeenten()):
    naam = g['gemeentenaam']
    docs = regelingen(naam)
    kaal = re.sub(r'\s*\(.*\)$', '', naam)
    if not docs and kaal != naam: docs = regelingen(kaal)
    lijst.append({'code': g['gemeentecode'], 'naam': naam, 'provincie': g['provincienaam'], 'documenten': docs})
    if i % 50 == 0: print(i, naam, len(docs), flush=True)
    time.sleep(0.1)

regels = [
    "import type { Bronverwijzing } from './types';",
    '',
    '/**',
    ' * Alle gemeenten van Nederland met de geldende regelingen over tijdelijke verkeersmaatregelen en kabels en leidingen.',
    ' * Gegenereerd met scripts/gemeenten-bijwerken.py uit PDOK Locatieserver en lokaleregelgeving.overheid.nl; niet met de hand aanpassen.',
    ' */',
    f"export const GEMEENTELIJST_STAND = '{VANDAAG}';",
    '',
    'export interface GemeenteBasis { code: string; naam: string; provincie: string; documenten: Bronverwijzing[] }',
    '',
    'export const GEMEENTEN: GemeenteBasis[] = [',
]
for g in lijst:
    regels.append('  ' + json.dumps(g, ensure_ascii=False) + ',')
regels += ['];', '', 'export const GEMEENTE_OP_CODE: Record<string, GemeenteBasis> = Object.fromEntries(GEMEENTEN.map((g) => [g.code, g]));', '']
open('src/core/profiel/gemeentelijst.ts', 'w').write('\n'.join(regels))
n = lambda s: sum(1 for g in lijst if any(d['soort'] == s for d in g['documenten']))
print(f"{len(lijst)} gemeenten; met regeling: {sum(1 for g in lijst if g['documenten'])}; tvm {n('tvm')}, handboek {n('handboek')}, verordening {n('verordening')}; documenten {sum(len(g['documenten']) for g in lijst)}")
