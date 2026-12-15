// PDF en DXF van het tracéplan. Gebruikt de tekenhulpen van de bestaande PDF-generator (kaartopname, symbolen,
// legenda, tekenhoofd) en de bestaande DXF-schrijver; hier staat alleen de opbouw van het tracéplan.

import { jsPDF } from 'jspdf';
import {
  knelpuntBasis, knelpuntBreedte,  aanloopMeldingen, afstandTekst, DOELGROEP_NAAM, geldendType, lengteWGS, maatTekst, maatvoering, moetHandmatig, naarDXF, principetypes, tekenbasis, toetsTraceEisen, traceTekeningOpmerkingen, traceToelichting, typeCode, zonderOmleidingsroute,
  type Klant, type Knelpunt, type LngLat, type Maat, type Symbool, type Wegvak, werkvakBreedte } from '../../core';
import { A3, dwarsprofielBlok, kaartOpname, legenda, noordpijl, nederlandseMaten, nummerPaginas, opmerkingenBlok, RAND, ruimOp, schaalbalk, statusTekst as eisStatus, STIJL, tabel, tekenhoofd, maatOpmaakPdf, tekenMaatvoering, tekenSymbolen, TekstPagina, type Kop } from '../pdf';
import type { Plan } from './api';
import { faseKleur } from './FaseringTab';
import { codeVan, datumNL, HANDMATIG_KLEUR, kleurVan, KNELPUNT_KLEUR, KNELPUNT_NAAM, naamMaatregel, station, typeKleuren } from './gemeen';
import { maatregelVan, symbolenVan } from './KnelpuntenTab';

/** Wat nog opgelost moet worden. Zolang dit niet leeg is, staat CONCEPT op de export: de app gokt niet. */
export function openPunten(plan: Plan): string[] {
  const handmatig = plan.wegvakken.filter(moetHandmatig).length;
  return [
    handmatig ? `${handmatig} wegvak(ken) zonder maatregel` : '',
    plan.fasen.some((f) => f.conflicten.some((c) => c.ernst === 'blokkerend')) ? 'een blokkerend conflict in de fasering' : '',
    zonderOmleidingsroute(plan.knelpunten).length ? `${zonderOmleidingsroute(plan.knelpunten).length} omleidingsroute(s) nog niet bepaald` : '',
  ].filter(Boolean);
}
export interface TracePdfOpties {
  /** Alleen dit deelpakket (naam van de wegbeheerder); leeg = het hele tracé. */
  wegbeheerder?: string;
  /** Ook een detailtekening per inrit (anders staan inritten in een lijst). */
  metInritten?: boolean;
  /** Opdrachtgever/uitvoerder, voor tekenhoofd, voorblad en toelichting. */
  klant?: Klant | null;
  voortgang?: (tekst: string) => void;
}

const beheerderVan = (w: Wegvak) => w.kenmerken.wegbeheerder.waarde?.naam ?? 'onbekend';
export const wegbeheerdersVan = (plan: Plan) => [...new Set(plan.wegvakken.map(beheerderVan))];

/** Het deel van het plan dat bij een wegbeheerder hoort. */
export function deelpakket(plan: Plan, wegbeheerder?: string): Plan {
  if (!wegbeheerder) return plan;
  const wegvakken = plan.wegvakken.filter((w) => beheerderVan(w) === wegbeheerder);
  const ids = new Set(wegvakken.map((w) => w.id));
  const knelpunten = plan.knelpunten.filter((k) => (k.wegvakId ? ids.has(k.wegvakId) : k.wegbeheerder === wegbeheerder));
  const fasen = plan.fasen.filter((f) => f.wegvakken.some((id) => ids.has(id)));
  return { ...plan, wegvakken, knelpunten, fasen };
}

function watermerk(doc: jsPDF, tekst: string) {
  const d = doc as unknown as { GState: new (o: { opacity: number }) => unknown; setGState: (g: unknown) => void };
  for (let i = 1; i <= doc.getNumberOfPages(); i++) {
    doc.setPage(i);
    const { width, height } = doc.internal.pageSize;
    d.setGState(new d.GState({ opacity: 0.16 }));
    doc.setFont('helvetica', 'bold'); doc.setFontSize(width > 300 ? 150 : 100); doc.setTextColor(200, 0, 0);
    doc.text(tekst, width / 2, height / 2, { align: 'center', baseline: 'middle', angle: 30 });
    d.setGState(new d.GState({ opacity: 1 }));
    doc.setTextColor(0); doc.setFont('helvetica', 'normal');
  }
}

function basisVan(k: Knelpunt, m: ReturnType<typeof maatregelVan>, plan: Plan) {
  return knelpuntBasis(k, plan.wegvakken.find((x) => x.id === k.wegvakId), plan.trace.invoer, m);
}

/** Breedtematen ter plaatse van een knelpunt: werkvak en wat er van de rijbaan overblijft. */
function breedtes(k: Knelpunt, m: ReturnType<typeof maatregelVan>, plan: Plan): string[] {
  const basis = basisVan(k, m, plan);
  const sleuf = `Werkvak: ${maatTekst(lengteWGS(k.werkvak))} lang, ${maatTekst(knelpuntBreedte(k, plan.trace.invoer))} breed${k.kuip ? ' (kuip, rondom afgezet met hekken)' : ''}`;
  return basis ? [sleuf, `Veiligheidsruimte: ${basis.ruimte.veiligheidsruimte} m`, `Rest rijbaan: ${basis.ruimte.restRijbaan} m (was ${basis.ruimte.rijbaan.origineel} m)`] : [sleuf];
}

export async function maakTraceplanPdf(plan0: Plan, opties: TracePdfOpties = {}): Promise<Blob> {
  const plan = deelpakket(plan0, opties.wegbeheerder);
  const { trace, wegvakken, knelpunten, fasen } = plan;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
  nederlandseMaten(doc);
  const klant = opties.klant ?? null;
  const meld = opties.voortgang ?? (() => {});
  const datum = new Date().toLocaleDateString('nl-NL');
  const kleuren = typeKleuren(plan0.wegvakken);
  const open = openPunten(plan0);
  const statusTekst = open.length ? 'Status: CONCEPT, nog open punten' : 'Status: ter beoordeling door de wegbeheerder';
  const lengte = wegvakken.reduce((s, w) => s + w.tot - w.van, 0);
  const gemeenten = [...new Set(wegvakken.map((w) => w.kenmerken.gemeente.waarde).filter(Boolean))].join(', ');
  const beheerders = wegbeheerdersVan(plan);
  let nr = 1;
  const kop = (titel: string, extra: Partial<Kop> = {}): Kop => ({
    project: { naam: trace.naam, projectnummer: trace.projectnummer, opsteller: trace.opsteller.naam }, klant, titel, nummer: `${trace.projectnummer}-T${String(nr++).padStart(2, '0')}`,
    datum, versie: trace.beslistabelVersie ?? 1, locatie: gemeenten, wegbeheerder: opties.wegbeheerder ?? beheerders.join(', '), status: statusTekst, ...extra,
  });
  const schaalTekst = (mmPerMeter: number) => `ca. 1:${Math.round(1000 / mmPerMeter / 10) * 10} / A3`;
  const volKader = { x: RAND, y: RAND, w: A3.w - 2 * RAND - 96, h: A3.h - 2 * RAND - 46 };
  const lx = A3.w - RAND - 92;
  const lijnPts = wegvakken.flatMap((w) => w.lijn);
  const zichtbareKnelpunten = knelpunten.filter((k) => k.soort !== 'inrit');
  /** Periode waarin de fasen vallen die deze wegvakken raken. */
  const periodeVan = (ws: Wegvak[]): string | undefined => {
    const ids = new Set(ws.map((w) => w.id));
    const fs = plan0.fasen.filter((f) => f.wegvakken.some((id) => ids.has(id)));
    return fs.length ? `${datumNL(fs[0].van)} t/m ${datumNL(fs[fs.length - 1].tot)}` : undefined;
  };

  async function kaartPagina(pts: LngLat[], ondergrond: 'brt' | 'bgt', lagen: Parameters<typeof kaartOpname>[2], extra: Parameters<typeof kaartOpname>[4], symbolen: Symbool[] = [], maten?: { lijnen: Maat[]; kant: 1 | -1 }) {
    const kader = volKader;
    const op = await kaartOpname(pts, ondergrond, lagen, { w: Math.round(kader.w * 5), h: Math.round(kader.h * 5) }, extra);
    if (op.beeld) doc.addImage(op.beeld, 'JPEG', kader.x, kader.y, kader.w, kader.h);
    const opmaak = maten ? maatOpmaakPdf(doc, maten.lijnen, symbolen, op, kader, maten.kant) : null;
    if (symbolen.length) await tekenSymbolen(doc, symbolen, op, kader, { gereserveerd: opmaak?.vrij });
    if (opmaak) tekenMaatvoering(doc, opmaak);
    doc.setDrawColor(0); doc.setLineWidth(0.4); doc.rect(kader.x, kader.y, kader.w, kader.h);
    const mmPerMeter = kader.w / (op.px.w * op.mpp);
    noordpijl(doc, kader.x + kader.w - 12, kader.y + 16);
    schaalbalk(doc, kader.x + 6, kader.y + kader.h - 8, mmPerMeter);
    return { op, kader, mmPerMeter };
  }
  const kolom = (titel: string, regels: string[], y = RAND + 4) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text(doc.splitTextToSize(titel, 92), lx, y); doc.setFont('helvetica', 'normal'); y += 5 * (doc.splitTextToSize(titel, 92) as string[]).length;
    doc.setFontSize(7.5);
    for (const t of regels) { const s = doc.splitTextToSize(t, 92) as string[]; doc.text(s, lx, y); y += s.length * 3.1 + 0.6; }
    return y + 3;
  };
  const vlek = (kleur: string, tekst: string, y: number, rond = false) => {
    doc.setFillColor(kleur);
    if (rond) doc.circle(lx + 2, y - 1, 1.5, 'F'); else doc.rect(lx, y - 2.2, 6, 2.4, 'F');
    doc.setFontSize(7.5); doc.text(doc.splitTextToSize(tekst, 82)[0], lx + 8, y);
    return y + 4.2;
  };

  try {
    // ---------- Voorblad ----------
    doc.setFont('helvetica', 'bold'); doc.setFontSize(26);
    doc.text(opties.wegbeheerder ? `Tracéplan, deelpakket ${opties.wegbeheerder}` : 'Tracéplan', RAND + 10, 40);
    doc.setFontSize(16); doc.setFont('helvetica', 'normal');
    doc.text(trace.naam, RAND + 10, 52);
    doc.setFontSize(11);
    [
      `Projectnummer: ${trace.projectnummer}`,
      `Tracé: ${afstandTekst(lengte)}${opties.wegbeheerder ? ` van ${afstandTekst(plan0.trace.verwerking?.lengte ?? lengteWGS(trace.lijn))}` : ''}, sleuf ${trace.invoer.sleufBreedte} m breed (werkvak ${werkvakBreedte(trace.invoer)} m), in ${gemeenten || '-'}`,
      `Wegbeheerder(s): ${beheerders.join(', ')}`,
      `Uitvoering: start ${datumNL(trace.invoer.startdatum)}, ${trace.invoer.dagproductie} m per werkdag, werkvak maximaal ${trace.invoer.maxWerkvakLengte} m${fasen.length ? `, gereed ${datumNL(fasen[fasen.length - 1].tot)}` : ''}`,
      `Opdrachtgever / uitvoerder: ${klant ? [klant.bedrijf, klant.contactpersoon, klant.telefoon, klant.email].filter(Boolean).join(', ') : '[ontbreekt]'}`,
      `Calamiteiten (24/7): ${klant?.calamiteitennummer || '[ontbreekt]'}`,
      `Opsteller: ${trace.opsteller.naam}`,
      open.length ? `Status: CONCEPT. Nog open: ${open.join(' en ')}.` : 'Status: ter beoordeling door de wegbeheerder.',
      `Beslistabel versie ${trace.beslistabelVersie ?? '-'}. Datum afdruk: ${datum}`,
    ].forEach((r, i) => doc.text(r, RAND + 10, 68 + i * 7));
    const perBeheerder = beheerders.map((b) => {
      const d = deelpakket(plan, b);
      return [b, afstandTekst(d.wegvakken.reduce((s, w) => s + w.tot - w.van, 0)), d.wegvakken.length, [...new Set(d.wegvakken.map(codeVan))].join(', '), d.knelpunten.filter((k) => k.soort !== 'inrit').length, d.knelpunten.filter((k) => k.soort === 'inrit').length];
    });
    const eindY = tabel(doc, 139, ['Wegbeheerder', 'Lengte', 'Wegvakken', 'Maatregeltypes', 'Knelpunten', 'Inritten'], perBeheerder, { x: RAND + 10, breedte: 380, fontSize: 9 });
    doc.setFontSize(9); doc.setTextColor(90);
    doc.text(doc.splitTextToSize('Inhoud: overzichtskaart met maatregeltypes en knelpunten, overzichtskaart met fasering, principetekening per maatregeltype met voortschrijdend werkvak, detailtekening per knelpunt (met omleiding waar nodig), toelichting, toets aan de indieningseisen, faseringstabel en verantwoording per wegvak. Brongegevens: NWB en BGT (PDOK), maximumsnelheden en Wegkenmerkendatabase (Rijkswaterstaat), OpenStreetMap. De maatregeltypes volgen uit de beslistabel van de app; de wegbeheerder beoordeelt het plan.', 380), RAND + 10, eindY + 10);
    doc.setTextColor(0);

    // ---------- Overzichtskaart: types en knelpunten ----------
    if (lijnPts.length >= 2) {
      meld('Overzichtskaart...');
      doc.addPage('a3', 'landscape');
      const { mmPerMeter } = await kaartPagina(lijnPts, 'brt', { werkvakken: [], omleidingen: [] }, {
        padding: 60, lijnen: wegvakken.map((w) => ({ lijn: w.lijn, kleur: kleurVan(w, kleuren), breedte: 7 })),
        punten: zichtbareKnelpunten.map((k) => ({ positie: k.positie, kleur: KNELPUNT_KLEUR[k.soort] })),
      });
      let y = kolom('Maatregeltypes (auto/fiets/voet)', []);
      const perType = new Map<string, number>();
      for (const w of wegvakken) perType.set(codeVan(w), (perType.get(codeVan(w)) ?? 0) + w.tot - w.van);
      for (const [code, m] of perType) y = vlek(code === 'handmatig' ? HANDMATIG_KLEUR : kleuren.get(code) ?? '#666', `${code === 'handmatig' ? 'Handmatig beoordelen' : code}: ${afstandTekst(m)}`, y);
      y = kolom('Knelpunten', [], y + 4);
      const perSoort = new Map<string, number>();
      for (const k of knelpunten) perSoort.set(k.soort, (perSoort.get(k.soort) ?? 0) + 1);
      for (const [s, n] of perSoort) if (s !== 'inrit') y = vlek(KNELPUNT_KLEUR[s as Knelpunt['soort']], `${KNELPUNT_NAAM[s as Knelpunt['soort']]}: ${n}`, y, true);
      if (perSoort.get('inrit')) { doc.setFontSize(7.5); doc.text(`Inritten: ${perSoort.get('inrit')} (zie lijst; niet op de kaart)`, lx, y); y += 4; }
      opmerkingenBlok(doc, [
        'De kleur van het tracé geeft het maatregeltype per wegvak. De code staat voor de maatregel voor auto, fiets en voetganger; zie de principetekeningen.',
        'Elk knelpunt heeft een eigen detailtekening. Stations zijn gemeten langs het tracé vanaf het beginpunt.',
      ], RAND, A3.h - RAND - 42, A3.w - 2 * RAND - 198, A3.h - RAND);
      tekenhoofd(doc, kop('Overzichtskaart maatregeltypes', { schaal: schaalTekst(mmPerMeter) }));

      // ---------- Overzichtskaart: fasering ----------
      if (fasen.length) {
        doc.addPage('a3', 'landscape');
        const faseVan = (s: number) => plan0.fasen.find((f) => s >= f.stationVan && s < f.stationTot) ?? plan0.fasen[plan0.fasen.length - 1];
        const r = await kaartPagina(lijnPts, 'brt', { werkvakken: [], omleidingen: [] }, { padding: 60, lijnen: wegvakken.map((w) => ({ lijn: w.lijn, kleur: faseKleur(faseVan((w.van + w.tot) / 2).nummer), breedte: 7 })) });
        let fy = kolom('Fasering per week', []);
        for (const f of fasen) fy = vlek(faseKleur(f.nummer), `Fase ${f.nummer}, week ${f.week.slice(6)}: ${station(f.stationVan)} - ${station(f.stationTot)}`, fy);
        tekenhoofd(doc, kop('Overzichtskaart fasering', { schaal: schaalTekst(r.mmPerMeter), periode: `${datumNL(fasen[0].van)} t/m ${datumNL(fasen[fasen.length - 1].tot)}` }));
      }
    }

    // ---------- Principetekening per maatregeltype ----------
    const types = principetypes(wegvakken, trace.invoer, trace.lijn);
    for (const [i, p] of types.entries()) {
      meld(`Principetekening ${i + 1} van ${types.length} (${p.sleutel})...`);
      const basis = tekenbasis(p.wegvak, trace.invoer, p.werkvak, p.type, p.sleutel, p.aanloop);
      if (!basis) continue;
      doc.addPage('a3', 'landscape');
      const sym = basis.symbolen.filter((s) => !['WIU-OML', 'WIU-AFGESLOTEN'].includes(s.code ?? ''));
      const { mmPerMeter } = await kaartPagina([...p.werkvak, ...sym.map((s) => s.positie)], 'bgt', { werkvakken: [{ lijn: p.werkvak, breedte: werkvakBreedte(trace.invoer) }], omleidingen: [] }, {}, basis.symbolen,
        { lijnen: maatvoering(p.werkvak, basis.symbolen, p.aanloop), kant: trace.invoer.zijde === 'links' ? -1 : 1 });
      const r = basis.ruimte;
      const y = kolom(`Principe ${p.sleutel}`, [
        `Auto: ${p.type.auto} ${naamMaatregel(p.type.auto)}`,
        `Fiets: ${p.type.fiets} ${naamMaatregel(p.type.fiets)}`,
        `Voet: ${p.type.voet} ${naamMaatregel(p.type.voet)}`,
        `Geldt voor ${afstandTekst(p.lengte)} in ${p.wegvakken.length} wegvak(ken): nr. ${p.wegvakken.map((w) => w.volgorde).join(', ')}`,
        `Getekend op het maatgevende wegvak ${p.wegvak.volgorde} (${p.wegvak.kenmerken.straat.waarde ?? '-'}, station ${station(p.wegvak.van)} - ${station(p.wegvak.tot)})`,
        `Werkvak: ${Math.round(lengteWGS(p.werkvak))} x ${werkvakBreedte(trace.invoer)} m (${basis.fase.positie}), veiligheidsruimte ${r.veiligheidsruimte} m`,
        `Rest rijbaan: ${r.restRijbaan} m (was ${r.rijbaan.origineel} m)`,
        'Ondergrond: BGT (PDOK)',
      ]);
      const profielY = volKader.y + volKader.h - 32;
      await legenda(doc, basis.symbolen, lx, y, 92, profielY - 4);
      dwarsprofielBlok(doc, basis, lx, profielY, 90);
      opmerkingenBlok(doc, [
        `Voortschrijdend werkvak: het werkvak is maximaal ${trace.invoer.maxWerkvakLengte} m lang en schuift per werkdag ${trace.invoer.dagproductie} m op in de richting van het tracé. De afzetting en de bebording schuiven mee; de onderlinge afstanden op deze tekening blijven gelijk.`,
        ...traceTekeningOpmerkingen(p.type.auto),
        'Dit is een principetekening: de plaatsing geldt voor alle wegvakken met dit maatregeltype en deze snelheid. Bij kruisingen, rotondes, bushaltes en andere knelpunten geldt de detailtekening.',
        ...p.wegvakken.filter((w) => w.override).map((w) => `Wegvak ${w.volgorde}: type met de hand gekozen door ${w.override!.naam}. ${w.override!.toelichting}`),
        ...(p.wegvakken.some((w) => w.classificatie.plaatshouders.length) ? ['Het maatregeltype leunt voor een deel op regels in de beslistabel die nog niet zijn geverifieerd; zie de verantwoording.'] : []),
      ], RAND, A3.h - RAND - 42, A3.w - 2 * RAND - 198, A3.h - RAND);
      tekenhoofd(doc, kop(`Principetekening ${p.sleutel}`, { schaal: schaalTekst(mmPerMeter), fase: 'voortschrijdend', periode: periodeVan(p.wegvakken), wegbeheerder: [...new Set(p.wegvakken.map(beheerderVan))].join(', ') }));
    }

    // ---------- Detailtekening per knelpunt ----------
    const teTekenen = knelpunten.filter((k) => opties.metInritten || k.soort !== 'inrit');
    for (const [i, k] of teTekenen.entries()) {
      meld(`Detailtekening ${i + 1} van ${teTekenen.length} (${k.naam})...`);
      doc.addPage('a3', 'landscape');
      const sym = symbolenVan(k, plan0);
      const m = maatregelVan(k, plan0);
      const dichtbij = sym.filter((s) => !['WIU-OML', 'WIU-AFGESLOTEN'].includes(s.code ?? ''));
      const { mmPerMeter } = await kaartPagina([...k.werkvak, k.positie, ...dichtbij.map((s) => s.positie)], 'bgt', { werkvakken: [{ lijn: k.werkvak, breedte: knelpuntBreedte(k, trace.invoer) }], omleidingen: [] }, { maxZoom: 19.5, lijnen: [{ lijn: trace.lijn, kleur: '#c01c28', breedte: 2 }], punten: [{ positie: k.positie, kleur: KNELPUNT_KLEUR[k.soort] }] }, sym,
        { lijnen: maatvoering(k.werkvak, sym, k.aanloop), kant: trace.invoer.zijde === 'links' ? -1 : 1 });
      const fase = plan0.fasen.find((f) => f.knelpunten.includes(k.id));
      const y = kolom(k.naam, [
        `${KNELPUNT_NAAM[k.soort]}, station ${station(k.station)} (werkvak ${station(k.van)} - ${station(k.tot)})`,
        ...(k.methode ? [`Methode: ${k.methode === 'open' ? 'open ontgraving' : 'boring'}`] : []),
        ...(m ? [`Auto: ${m.auto} ${naamMaatregel(m.auto)}`, `Fiets: ${m.fiets} ${naamMaatregel(m.fiets)}`, `Voet: ${m.voet} ${naamMaatregel(m.voet)}`] : ['Maatregel: nog handmatig te beoordelen']),
        ...(fase ? [`Uitvoering: fase ${fase.nummer}, week ${fase.week.slice(6)} (${datumNL(fase.van)} t/m ${datumNL(fase.tot)})`] : []),
        ...breedtes(k, m, plan0),
        `Bron: ${k.bron}`,
      ]);
      const basis = basisVan(k, m, plan0);
      const profielY = volKader.y + volKader.h - 32;
      await legenda(doc, sym, lx, y, 92, basis ? profielY - 4 : volKader.y + volKader.h - 4);
      if (basis) dwarsprofielBlok(doc, basis, lx, profielY, 90);
      opmerkingenBlok(doc, [
        k.toelichting,
        ...(k.aangepast ? [`Tekening aangepast door ${k.aangepast.naam} op ${datumNL(k.aangepast.op)}: ${k.aangepast.toelichting}`] : [k.kuip ? 'Plaatsing automatisch bepaald met de maten van de kuip en het dwarsprofiel ter plaatse.' : 'Plaatsing automatisch bepaald op basis van het maatregeltype van het wegvak.']),
        ...(k.aangepast ? [] : aanloopMeldingen(k.werkvak, k.aanloop)),
        ...(k.omleidingLijn ? ['Omleiding: zie de volgende tekening.'] : []),
        ...traceTekeningOpmerkingen(m?.auto),
      ], RAND, A3.h - RAND - 42, A3.w - 2 * RAND - 198, A3.h - RAND);
      tekenhoofd(doc, kop(`Detail ${k.naam}`, { schaal: schaalTekst(mmPerMeter), fase: fase ? String(fase.nummer) : undefined, periode: fase ? `${datumNL(fase.van)} t/m ${datumNL(fase.tot)}` : undefined, wegbeheerder: k.wegbeheerder }));

      if (k.omleidingLijn && k.omleidingLijn.length >= 2) {
        doc.addPage('a3', 'landscape');
        const routes = k.omleiding?.routes.filter((r) => r.lijn.length >= 2) ?? [];
        const alle = routes.length ? routes.filter((r) => r.doelgroep !== 'vracht').map((r) => r.lijn) : [k.omleidingLijn];
        const vracht = routes.filter((r) => r.doelgroep === 'vracht').map((r) => r.lijn);
        const r2 = await kaartPagina([...alle.flat(), ...vracht.flat(), ...k.werkvak], 'brt', { werkvakken: [{ lijn: k.werkvak, breedte: 6 }], omleidingen: alle, omleidingenVracht: vracht }, {}, sym.filter((s) => ['WIU-OML', 'WIU-OML-F', 'WIU-AFGESLOTEN', 'C1', 'C2'].includes(s.code ?? '')));
        kolom(`Omleiding ${k.naam}`, routes.length ? routes.flatMap((r) => [`${DOELGROEP_NAAM[r.doelgroep]}, ${r.richtingTekst}: ${afstandTekst(r.lengte)}${r.omrijden > 0 ? ` (${afstandTekst(r.omrijden)} om)` : ''}`, `Via ${r.stappen.map((x) => x.straat).join(', ')}`, ...r.aandacht]) : ['Omleidingsroute met de hand vastgelegd.']);
        opmerkingenBlok(doc, [...(k.omleiding?.waarschuwingen ?? []), ...(k.omleiding?.uitgangspunten ?? []), ...(k.omleiding ? [`Bron: ${k.omleiding.bron}`] : [])], RAND, A3.h - RAND - 42, A3.w - 2 * RAND - 198, A3.h - RAND);
        tekenhoofd(doc, kop(`Omleiding ${k.naam}`, { schaal: schaalTekst(r2.mmPerMeter), wegbeheerder: k.wegbeheerder }));
      }
    }

    // ---------- Faseringstabel en verantwoording ----------
    meld('Tabellen...');
    const voet = `${trace.naam} | ${trace.projectnummer} | ${open.length ? 'CONCEPT | ' : ''}beslistabel v${trace.beslistabelVersie ?? '-'} | ${datum}`;
    const tl = new TekstPagina(doc, 'Toelichting', voet);
    for (const s of traceToelichting(plan, klant)) tl.sectie(s);
    tl.kopje('Indieningseisen van wegbeheerders');
    tl.alinea('Getoetst aan de eisen uit openbare richtlijnen van gemeenten en provincies. Handmatig = door de opsteller na te gaan. De eisen van de eigen wegbeheerder gaan voor.', 8.5, undefined, undefined, STIJL.zacht);
    tl.tabel(['Onderdeel', 'Eis', 'Status', 'Toelichting'], toetsTraceEisen(plan, klant).map((x) => [x.eis.onderdeel === 'tekening' ? 'Tekening' : 'Aanvraag', x.eis.titel, eisStatus(x.status), x.toelichting]), { statusKolom: 2, breedtes: [20, 44, 22] });

    const t = new TekstPagina(doc, 'Faseringstabel', voet);
    t.alinea(`Start ${datumNL(trace.invoer.startdatum)}, dagproductie ${trace.invoer.dagproductie} m, werkvak maximaal ${trace.invoer.maxWerkvakLengte} m. Per wegkruising in open ontgraving ${trace.invoer.dagenPerKruising} werkdag(en) extra, per boring ${trace.invoer.dagenPerBoring}.`);
    t.tabel(['Fase', 'Week', 'Periode', 'Station', 'Werkdagen', 'Maatregeltypes', 'Wegbeheerder', 'Knelpunten'], fasen.map((f) => [
      f.nummer, f.week, `${datumNL(f.van)} t/m ${datumNL(f.tot)}`, `${station(f.stationVan)} - ${station(f.stationTot)}`, f.werkdagen, f.types.join(', '), f.wegbeheerders.join(', '),
      knelpunten.filter((k) => f.knelpunten.includes(k.id) && k.soort !== 'inrit').map((k) => k.naam).join('; ') || '-',
    ]));
    const conflicten = fasen.flatMap((f) => f.conflicten.map((c) => [f.nummer, c.ernst, c.tekst]));
    if (conflicten.length) { t.kopje('Conflicten en aandachtspunten'); t.tabel(['Fase', 'Ernst', 'Omschrijving'], conflicten); }

    const w2 = new TekstPagina(doc, 'Verantwoording per wegvak', voet);
    w2.alinea(`De maatregeltypes volgen uit beslistabel versie ${trace.beslistabelVersie ?? '-'}. Een wegvak waarvoor geen regel past of waarvan een brongegeven ontbreekt, krijgt met de hand een maatregel; de toelichting staat erbij.`);
    w2.tabel(['Nr', 'Station', 'Straat', 'Wegbeheerder', 'km/u', 'Kom', 'Type', 'Herkomst'], wegvakken.map((w) => [
      w.volgorde, `${station(w.van)} - ${station(w.tot)}`, w.kenmerken.straat.waarde ?? '-', beheerderVan(w), w.kenmerken.maxSnelheid.waarde ?? '?', w.kenmerken.binnenKom.waarde === null ? '?' : w.kenmerken.binnenKom.waarde ? 'binnen' : 'buiten',
      moetHandmatig(w) ? 'HANDMATIG' : typeCode(geldendType(w)!),
      (w.override ? `Met de hand door ${w.override.naam}: ${w.override.toelichting}` : moetHandmatig(w) ? w.classificatie.handmatig.join(' ') : `Beslistabel (${w.classificatie.regels.join(', ')})${w.classificatie.plaatshouders.length ? ', deels nog te verifiëren regels' : ''}`) + (w.classificatie.opmerkingen ?? []).filter((o) => /parkeerverbod|suggestiestrook/i.test(o)).map((o) => ` ${o}`).join(''),
    ]));
    const inritten = knelpunten.filter((k) => k.soort === 'inrit');
    if (inritten.length && !opties.metInritten) {
      w2.kopje(`Inritten langs het tracé (${inritten.length})`);
      w2.alinea('Inritten blijven bereikbaar met rijplaten of worden in overleg met de gebruiker kort gestremd. Ze hebben geen eigen detailtekening.');
      w2.tabel(['Station', 'Inrit', 'Wegbeheerder', 'Toelichting'], inritten.map((k) => [station(k.station), k.naam, k.wegbeheerder, k.toelichting]));
    }
    // de melding over handmatige wegvakken is een momentopname van het verwerken; de tabel hierboven geeft de actuele stand
    const meldingen = trace.verwerking?.meldingen.filter((m) => m.bron !== 'Classificatie') ?? [];
    if (meldingen.length) {
      w2.kopje('Meldingen bij de brongegevens');
      for (const m of meldingen) w2.alinea(`${m.bron}: ${m.tekst}`, 8.5);
    }
    if (open.length) watermerk(doc, 'CONCEPT');
    nummerPaginas(doc);
    return doc.output('blob');
  } finally {
    ruimOp();
  }
}

/** DXF in RD-coördinaten via de bestaande DXF-schrijver: de wegvakken als werkvak, de knelpunten met hun symbolen en omleiding. */
export function maakTraceplanDxf(plan0: Plan, wegbeheerder?: string): string {
  const plan = deelpakket(plan0, wegbeheerder);
  const b = werkvakBreedte(plan.trace.invoer);
  const merk = openPunten(plan0).length ? ' [CONCEPT]' : '';
  return naarDXF([
    ...plan.wegvakken.map((w) => ({ fase: { werkvak: w.lijn, naam: `wegvak ${w.volgorde} ${codeVan(w)}${merk}`, werkvakBreedte: b, omleiding: [] }, symbolen: [] })),
    ...plan.knelpunten.filter((k) => k.soort !== 'inrit' || k.symbolen.length).map((k) => ({
      fase: { werkvak: k.werkvak, naam: `${k.naam}${merk}`, werkvakBreedte: knelpuntBreedte(k, plan.trace.invoer), omleiding: k.omleidingLijn ?? [], omleidingAdvies: k.omleiding },
      symbolen: symbolenVan(k, plan0),
    })),
  ]);
}
