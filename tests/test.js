/*
 * Tests für die MSD-Zeiterfassung (Playwright, nur erfundene Daten).
 * Aufruf:  node tests/test.js
 * Läuft in 390 × 844 (iPhone) und 1280 × 800 (Laptop).
 */
const { chromium } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const { starte } = require('./server.js');

/** Prüft, ob ein Hilfsprogramm (z. B. pdftotext) vorhanden ist. */
function hatProgramm(name) {
  try { execFileSync('which', [name], { stdio: 'ignore' }); return true; } catch (e) { return false; }
}
/** Text aus einer Word-Datei (word/document.xml) */
function wordText(datei) {
  const xml = execFileSync('unzip', ['-p', datei, 'word/document.xml']).toString('utf8');
  return xml.replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, '\t').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
}

const WURZEL = path.resolve(__dirname, '..');
const PORT = 8766;
const URL_APP = 'http://127.0.0.1:' + PORT + '/';
const SCHULE = 'GS Musterstadt';
const BILDER = process.env.TEST_BILDER || null; // Ordner für Bildschirmfotos (optional)

const GROESSEN = [
  { name: 'iPhone', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  { name: 'Laptop', viewport: { width: 1280, height: 800 } },
];

let browser;
const seitenFehler = [];
const ergebnisse = [];

async function neueSeite(groesse, zeit, opt) {
  opt = opt || {};
  const ctx = await browser.newContext({
    viewport: groesse.viewport, isMobile: !!groesse.isMobile, hasTouch: !!groesse.hasTouch,
    locale: 'de-DE', timezoneId: 'Europe/Berlin', acceptDownloads: true,
    serviceWorkers: opt.mitServiceWorker ? 'allow' : 'block',
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => seitenFehler.push(e.message));
  if (zeit) await page.clock.install({ time: new Date(zeit) });
  await page.goto(URL_APP);
  await page.waitForSelector('#erf-stoppuhr, #uhr-ende', { state: 'visible' });
  return { ctx, page };
}

async function zustand(page) {
  return page.evaluate(() => JSON.parse(JSON.stringify(window.MSDApp.zustand)));
}
async function aktiveEintraege(page) {
  const z = await zustand(page);
  return z.eintraege.filter((e) => !e.geloescht)
    .sort((a, b) => (a.datum + a.von).localeCompare(b.datum + b.von));
}
async function schuleAnlegen(page) {
  await page.goto(URL_APP + '#einstellungen');
  await page.fill('#sch-neu', SCHULE);
  await page.click('#sch-hinzu');
  await page.waitForSelector('#schulen-liste >> text=' + SCHULE);
}
async function einstellungen(page, werte) {
  await page.goto(URL_APP + '#einstellungen');
  if (werte.soll !== undefined) await page.fill('#es-soll', werte.soll);
  if (werte.uebertrag !== undefined) await page.fill('#es-ue', werte.uebertrag);
  if (werte.art) await page.selectOption('#es-ue-art', werte.art);
  if (werte.stichtag) await page.fill('#es-stichtag', werte.stichtag);
  if (werte.beginn) await page.fill('#es-beginn', werte.beginn);
  if (werte.ende) await page.fill('#es-ende', werte.ende);
  await page.click('#es-speichern');
  await page.waitForSelector('#toast >> text=Einstellungen gespeichert');
}
async function nachtragen(page, e) {
  await page.goto(URL_APP + '#nachtragen');
  await page.selectOption('#nt-schule', e.schule === undefined ? SCHULE : e.schule);
  await waehleTaet(page, '#nt-taet', e.taet);
  await page.fill('#nt-datum', e.datum);
  if (e.dauerH !== undefined) {
    await page.click('text=Dauer');
    await page.fill('#nt-h', e.dauerH);
    await page.fill('#nt-min', e.dauerMin || '');
  } else {
    await page.click('#nachtragen .umschalter >> text=von–bis');
    await page.fill('#nt-von', e.von);
    await page.fill('#nt-bis', e.bis);
    await page.fill('#nt-pause', e.pause || '');
  }
  if (e.notiz || e.ustd) {
    await page.evaluate(() => { document.querySelector('#nt-mehr').open = true; });
    if (e.ustd) await page.selectOption('#nt-ustd', String(e.ustd));
    if (e.notiz) await page.fill('#nt-notiz', e.notiz);
  }
  const vorher = await page.evaluate(() => window.MSDApp.zustand.eintraege.length);
  await page.click('#nt-speichern');
  await page.waitForFunction((n) => window.MSDApp.zustand.eintraege.length > n, vorher);
}
async function uhrStarten(page, taet) {
  await page.goto(URL_APP + '#stoppuhr');
  await page.selectOption('#uhr-schule', SCHULE);
  await waehleTaet(page, '#uhr-taet', taet);
  await page.click('#uhr-start');
  await page.waitForSelector('#uhr-ende', { state: 'visible' });
}
/** Kreuzt genau diese Tätigkeiten an (Name oder Liste von Namen). */
async function waehleTaet(page, box, namen) {
  namen = [].concat(namen);
  await page.waitForSelector(box + ' .chip');
  for (const cb of await page.$$(box + ' input[type="checkbox"]:checked')) await cb.uncheck();
  for (const n of namen) await page.check(box + ' input[value="' + n + '"]');
}
async function vorspulen(page, minuten) {
  await page.clock.fastForward(minuten * 60000);
}
/** Wartet, bis ein Element genau diesen Text zeigt (Anzeige wird nach dem Speichern erneuert). */
async function textIst(page, sel, wert) {
  try {
    await page.waitForFunction(([s, w]) => { const el = document.querySelector(s); return el && el.textContent === w; }, [sel, wert], { timeout: 5000 });
  } catch (e) {
    assert.strictEqual(await page.textContent(sel), wert, sel);
  }
}
async function dialogText(page) {
  await page.waitForSelector('#dialog[open]');
  return page.textContent('#dialog');
}

/* ======================= Testfälle ======================= */

const FAELLE = {
  async 'Nachtragen von–bis und Dauer, bearbeiten, löschen'(g) {
    const { ctx, page } = await neueSeite(g, '2026-03-02T15:00:00+01:00');
    await schuleAnlegen(page);
    await nachtragen(page, { taet: 'Beratung Lehrkraft', datum: '2026-03-02', von: '08:00', bis: '09:30', pause: '15', ustd: 1, notiz: 'A. B.' });
    await nachtragen(page, { taet: 'Bericht/Gutachten', datum: '2026-03-02', dauerH: '1', dauerMin: '30' });
    let liste = await aktiveEintraege(page);
    assert.strictEqual(liste.length, 2);
    const vb = liste.find((e) => e.von);
    assert.deepStrictEqual([vb.von, vb.bis, vb.pausenMinuten, vb.dauer, vb.ustd, vb.notiz, vb.quelle],
      ['08:00', '09:30', 15, 75, 1, 'A. B.', 'nachgetragen']);
    const da = liste.find((e) => !e.von);
    assert.deepStrictEqual([da.von, da.bis, da.dauer], ['', '', 90]);
    await textIst(page, '#heute-summe', '2,75 h');
    if (BILDER) await page.screenshot({ path: path.join(BILDER, 'erfassen-' + g.name + '.png'), fullPage: true });

    // bearbeiten
    await page.click('#heute-liste .eintrag:has-text("Beratung Lehrkraft")');
    await page.waitForSelector('#dialog[open]');
    assert.strictEqual(await page.inputValue('#be-von'), '08:00');
    await page.fill('#be-bis', '10:00');
    await page.click('#be-speichern');
    await page.waitForSelector('#dialog', { state: 'hidden' });
    liste = await aktiveEintraege(page);
    assert.strictEqual(liste.find((e) => e.id === vb.id).dauer, 105);
    await textIst(page, '#heute-summe', '3,25 h');

    // löschen (mit Rückfrage im selben Dialog)
    await page.click('#heute-liste .eintrag:has-text("Bericht/Gutachten")');
    await page.click('#be-loeschen');
    await textIst(page, '#be-loeschen', 'Wirklich löschen?');
    await page.click('#be-loeschen');
    await page.waitForSelector('#dialog', { state: 'hidden' });
    liste = await aktiveEintraege(page);
    assert.strictEqual(liste.length, 1);
    const alle = (await zustand(page)).eintraege;
    assert.strictEqual(alle.find((e) => e.id === da.id).geloescht, true, 'gelöscht wird nur markiert');
    await textIst(page, '#heute-summe', '1,75 h');

    // ungültig: bis vor von
    await waehleTaet(page, '#nt-taet', 'Telefonat');
    await page.click('#nachtragen .umschalter >> text=von–bis');
    await page.fill('#nt-von', '10:00');
    await page.fill('#nt-bis', '09:00');
    await page.click('#nt-speichern');
    assert.ok((await page.textContent('#nt-meldung')).includes('nach „von“'));
    await ctx.close();
  },

  async 'Mehrere Tätigkeiten, eigene Tätigkeit, letzten Eintrag kopieren'(g) {
    const { ctx, page } = await neueSeite(g, '2026-03-02T15:00:00+01:00');
    await schuleAnlegen(page);
    await page.goto(URL_APP + '#nachtragen');
    // eigene Tätigkeit anlegen: wird sofort angekreuzt und dauerhaft übernommen
    await page.click('#nt-taet .chip-neu');
    await page.fill('#nt-neu .neu-name', 'Netzwerktreffen');
    await page.click('#nt-neu .neu-ok');
    await page.waitForSelector('#nt-neu', { state: 'hidden' });
    assert.ok(await page.isChecked('#nt-taet input[value="Netzwerktreffen"]'));
    const z = await zustand(page);
    assert.ok(z.taetigkeiten.some((t) => t.name === 'Netzwerktreffen'), 'dauerhaft übernommen');
    assert.ok(await page.$('#uhr-taet input[value="Netzwerktreffen"]'), 'auch bei der Stoppuhr');
    // ohne Tätigkeit: Meldung
    await waehleTaet(page, '#nt-taet', []);
    await page.fill('#nt-von', '10:00');
    await page.fill('#nt-bis', '11:00');
    await page.click('#nt-speichern');
    assert.ok((await page.textContent('#nt-meldung')).includes('mindestens eine Tätigkeit'));
    // drei Tätigkeiten in einem Eintrag
    await nachtragen(page, { taet: ['Elterngespräch', 'Beratung Lehrkraft', 'Netzwerktreffen'], datum: '2026-03-02', von: '13:00', bis: '14:00', ustd: 6 });
    const [e] = await aktiveEintraege(page);
    // Reihenfolge wie in der Auswahl: nach Bereichen, darin alphabetisch
    assert.deepStrictEqual(e.taetigkeiten, ['Beratung Lehrkraft', 'Elterngespräch', 'Netzwerktreffen']);
    assert.ok((await page.textContent('#heute-liste')).includes('Beratung Lehrkraft, Elterngespräch, Netzwerktreffen (6. Std.)'));
    if (BILDER) await page.screenshot({ path: path.join(BILDER, 'mehrfach-' + g.name + '.png'), fullPage: true });
    // kopieren übernimmt alle Tätigkeiten
    await page.click('#nt-kopieren');
    assert.deepStrictEqual(await page.$$eval('#nt-taet input:checked', (l) => l.map((i) => i.value)),
      ['Beratung Lehrkraft', 'Elterngespräch', 'Netzwerktreffen']);
    assert.strictEqual(await page.inputValue('#nt-von'), '13:00');
    assert.strictEqual(await page.inputValue('#nt-schule'), SCHULE);
    // bearbeiten: eine Tätigkeit abwählen
    await page.click('#heute-liste .eintrag');
    await page.waitForSelector('#dialog[open]');
    await page.uncheck('#be-taet input[value="Netzwerktreffen"]');
    await page.click('#be-speichern');
    await page.waitForSelector('#dialog', { state: 'hidden' });
    await page.waitForFunction(() => window.MSDApp.zustand.eintraege[0].taetigkeiten.length === 2);
    // Stoppuhr mit zwei Tätigkeiten
    await uhrStarten(page, ['Hospitation', 'Diagnostik']);
    assert.strictEqual(await page.textContent('#uhr-anz-taet'), 'Diagnostik, Hospitation');
    await vorspulen(page, 20);
    await page.click('#uhr-ende');
    await page.click('#nn-ueberspringen');
    const uhrE = (await aktiveEintraege(page)).find((x) => x.quelle === 'stoppuhr');
    assert.deepStrictEqual(uhrE.taetigkeiten, ['Diagnostik', 'Hospitation']);
    await ctx.close();
  },

  async 'Ältere Einträge mit nur einer Tätigkeit werden übernommen'(g) {
    const { ctx, page } = await neueSeite(g, '2026-03-02T15:00:00+01:00');
    // Eintrag im alten Format (Version 1.0: nur Feld "taetigkeit") direkt in die Datenbank schreiben
    await page.evaluate(() => window.MSDSpeicher.schreiben([{ bereich: 'eintraege', daten: {
      id: 'alt-1', datum: '2026-03-02', von: '08:00', bis: '09:00', dauer: 60, pausenMinuten: 0, quelle: 'nachgetragen',
      schule: '', taetigkeit: 'Ablage', ustd: null, notiz: '', erstelltAm: '2026-03-02T07:00:00.000Z',
      geaendertAm: '2026-03-02T07:00:00.000Z', geloescht: false } }]));
    await page.reload();
    await page.waitForSelector('#heute-liste .eintrag');
    assert.ok((await page.textContent('#heute-liste')).includes('Ablage'));
    await page.click('#heute-liste .eintrag');
    await page.waitForSelector('#dialog[open]');
    assert.ok(await page.isChecked('#be-taet input[value="Ablage"]'));
    await ctx.close();
  },

  async 'Umbenennung „EF (Einzelförderung)“ → „Einzelförderung“ bei bestehenden Daten'(g) {
    const { ctx, page } = await neueSeite(g, '2026-03-02T15:00:00+01:00');
    // Stand von Version 1.2: alter Name in Liste, Einträgen, Stoppuhr
    await page.evaluate(() => {
      const ts = '2026-03-01T07:00:00.000Z';
      return window.MSDSpeicher.schreiben([
        { bereich: 'taetigkeiten', daten: { id: 'std-01', name: 'EF (Einzelförderung)', reihenfolge: 0, ausgeblendet: false, geaendertAm: '' } },
        { bereich: 'eintraege', daten: { id: 'alt-ef', datum: '2026-03-02', von: '08:00', bis: '09:00', dauer: 60, pausenMinuten: 0,
          quelle: 'nachgetragen', schule: '', taetigkeiten: ['EF (Einzelförderung)', 'Diagnostik'], taetigkeit: 'EF (Einzelförderung), Diagnostik',
          ustd: 1, notiz: '', erstelltAm: ts, geaendertAm: ts, geloescht: false } },
        { bereich: 'eintraege', daten: { id: 'alt-v1', datum: '2026-03-02', von: '09:00', bis: '10:00', dauer: 60, pausenMinuten: 0,
          quelle: 'nachgetragen', schule: '', taetigkeit: 'EF (Einzelförderung)', ustd: null, notiz: '', erstelltAm: ts, geaendertAm: ts, geloescht: false } },
        { bereich: 'werte', schluessel: 'stoppuhr', daten: { schule: '', taetigkeiten: ['EF (Einzelförderung)'], taetigkeit: 'EF (Einzelförderung)',
          start: Date.now() - 600000, pausen: [], bestaetigtAm: 0 } },
      ]);
    });
    await page.reload();
    await page.waitForSelector('#uhr-ende', { state: 'visible' });
    assert.strictEqual(await page.textContent('#uhr-anz-taet'), 'Einzelförderung');
    const z = await zustand(page);
    assert.strictEqual(z.taetigkeiten.find((t) => t.id === 'std-01').name, 'Einzelförderung');
    assert.deepStrictEqual(z.eintraege.find((e) => e.id === 'alt-ef').taetigkeiten, ['Einzelförderung', 'Diagnostik']);
    assert.strictEqual(z.eintraege.find((e) => e.id === 'alt-ef').geaendertAm, '2026-03-01T07:00:00.000Z', 'Änderungsdatum bleibt');
    assert.strictEqual(z.eintraege.find((e) => e.id === 'alt-v1').taetigkeit, 'Einzelförderung');
    assert.ok(!(await page.textContent('body')).includes('EF (Einzelförderung)'), 'alter Name nirgends sichtbar');
    // dauerhaft gespeichert: nach erneutem Laden immer noch umbenannt
    await page.reload();
    await page.waitForSelector('#uhr-ende', { state: 'visible' });
    const gespeichert = await page.evaluate(() => window.MSDSpeicher.alle('eintraege'));
    assert.ok(gespeichert.every((e) => !JSON.stringify(e).includes('EF (')), 'in der Datenbank umbenannt');
    // ältere Übertragungsdatei mit altem Namen einlesen
    const datei = path.join(os.tmpdir(), 'msd-alt-ef-' + g.name + '.json');
    fs.writeFileSync(datei, JSON.stringify({ format: 'msd-zeit-uebertragung', formatVersion: 1, eintraege: [
      { id: 'import-ef', datum: '2026-03-02', von: '10:00', bis: '11:00', dauer: 60, pausenMinuten: 0, quelle: 'nachgetragen', schule: '',
        taetigkeit: 'EF (Einzelförderung)', ustd: null, notiz: '', erstelltAm: '2026-03-02T09:00:00.000Z', geaendertAm: '2026-03-02T09:00:00.000Z', geloescht: false }],
      ausnahmen: [], taetigkeiten: [{ id: 'std-01', name: 'EF (Einzelförderung)', reihenfolge: 0, ausgeblendet: false, geaendertAm: '' }] }));
    await page.goto(URL_APP + '#einstellungen');
    await page.setInputFiles('#si-datei', datei);
    await dialogText(page);
    await page.click('#ein-ok');
    await page.waitForSelector('#toast >> text=Übernommen');
    const z2 = await zustand(page);
    assert.strictEqual(z2.eintraege.find((e) => e.id === 'import-ef').taetigkeit, 'Einzelförderung');
    assert.strictEqual(z2.taetigkeiten.filter((t) => /Einzelförderung/.test(t.name) && !t.ausgeblendet).length, 1, 'nicht doppelt');
    await ctx.close();
  },

  async 'Erfassen: Auswahl Stoppuhr/Nachtragen, Zurück, leerer Tag in der Woche'(g) {
    const { ctx, page } = await neueSeite(g, '2026-03-04T15:00:00+01:00');
    await schuleAnlegen(page);
    await page.goto(URL_APP + '#erfassen');
    await page.waitForSelector('#erf-stoppuhr', { state: 'visible' });
    assert.ok(await page.isVisible('#erf-nachtragen'));
    assert.ok(!(await page.isVisible('#uhr')) && !(await page.isVisible('#nach')), 'erst nach Auswahl');
    assert.ok(await page.isVisible('#heute-liste'));
    await page.click('#erf-nachtragen');
    await page.waitForSelector('#nt-datum', { state: 'visible' });
    assert.ok(!(await page.isVisible('#erf-auswahl')));
    await page.click('#nach-zurueck');
    await page.waitForSelector('#erf-auswahl', { state: 'visible' });
    await page.click('#erf-stoppuhr');
    await page.waitForSelector('#uhr-start', { state: 'visible' });
    await page.goBack();
    await page.waitForSelector('#erf-auswahl', { state: 'visible' });
    // Woche: leerer Tag öffnet Nachtragen mit diesem Datum, „Zurück“ führt in die Woche
    await page.goto(URL_APP + '#woche');
    await page.click('[data-tag="2026-03-03"] .tag-leer-knopf');
    await page.waitForSelector('#nt-datum', { state: 'visible' });
    assert.strictEqual(await page.inputValue('#nt-datum'), '2026-03-03');
    assert.ok((await page.textContent('#nach-zurueck')).includes('Woche'));
    await waehleTaet(page, '#nt-taet', 'Diagnostik');
    await page.fill('#nt-von', '08:00');
    await page.fill('#nt-bis', '09:00');
    await page.click('#nt-speichern');
    await page.waitForFunction(() => window.MSDApp.zustand.eintraege.length === 1);
    assert.strictEqual((await aktiveEintraege(page))[0].datum, '2026-03-03');
    await page.click('#nach-zurueck');
    await page.waitForSelector('[data-tag="2026-03-03"] .eintrag');
    // Tag mit Einträgen: kleiner Knopf „+ Nachtragen an diesem Tag“
    await page.click('[data-tag="2026-03-03"] .tag-mehr');
    await page.waitForSelector('#nt-datum', { state: 'visible' });
    assert.strictEqual(await page.inputValue('#nt-datum'), '2026-03-03');
    // laufende Stoppuhr: „Erfassen“ öffnet gleich die Stoppuhr
    await uhrStarten(page, 'Hospitation');
    await page.goto(URL_APP + '#woche');
    assert.strictEqual(await page.getAttribute('.tabs a[data-tab="erfassen"]', 'href'), '#stoppuhr');
    await page.click('.tabs a[data-tab="erfassen"]');
    await page.waitForSelector('#uhr-ende', { state: 'visible' });
    await page.goto('about:blank');
    await page.goto(URL_APP);
    await page.waitForSelector('#uhr-ende', { state: 'visible' });
    assert.ok(page.url().endsWith('#stoppuhr'), page.url());
    await page.click('#uhr-zurueck');
    await page.waitForSelector('#erf-auswahl', { state: 'visible' });
    assert.ok((await page.textContent('#erf-uhr-info')).includes('läuft'));
    if (BILDER) await page.screenshot({ path: path.join(BILDER, 'erfassen-' + g.name + '.png'), fullPage: true });
    await ctx.close();
  },

  async 'Tätigkeiten nach Bereichen, ohne Verrutschen; Schule im Dialog; Nachfragen beim Löschen'(g) {
    const { ctx, page } = await neueSeite(g, '2026-03-02T15:00:00+01:00');
    await schuleAnlegen(page);
    await page.goto(URL_APP + '#nachtragen');
    await page.waitForSelector('#nt-taet .chip');
    assert.deepStrictEqual(await page.$$eval('#nt-taet .chip-titel', (l) => l.map((x) => x.textContent)),
      ['Mit Schüler:in', 'Gespräche und Beratung', 'Vorbereitung und Material', 'Organisation']);
    assert.deepStrictEqual(await page.$$eval('#nt-taet .chip-gruppe:nth-of-type(1) input', (l) => l.map((x) => x.value)),
      ['Diagnostik', 'Einzelförderung', 'Hospitation']);
    // Antippen verschiebt nichts
    // Lage relativ zur Liste (Scrollen beim Antippen zählt nicht)
    const lage = () => page.$$eval('#nt-taet .chip', (l) => {
      const o = document.querySelector('#nt-taet').getBoundingClientRect();
      return l.map((c) => { const r = c.getBoundingClientRect(); return [r.x - o.x, r.y - o.y, r.width, r.height].map(Math.round).join(','); });
    });
    const vorher = await lage();
    await page.check('#nt-taet input[value="Einzelförderung"]');
    await page.check('#nt-taet input[value="Telefonat"]');
    assert.deepStrictEqual(await lage(), vorher);
    if (BILDER) await page.screenshot({ path: path.join(BILDER, 'taetigkeiten-' + g.name + '.png'), fullPage: true });
    // Bearbeiten: kein Feld ist beim Öffnen markiert, Schule lässt sich direkt wählen
    await nachtragen(page, { taet: 'Diagnostik', schule: '', datum: '2026-03-02', von: '08:00', bis: '09:00' });
    await page.click('#heute-liste .eintrag');
    await page.waitForSelector('#dialog[open]');
    assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'dialog-titel');
    await page.selectOption('#be-schule', SCHULE);
    await page.click('#be-speichern');
    await page.waitForSelector('#dialog', { state: 'hidden' });
    await page.waitForFunction((s) => window.MSDApp.zustand.eintraege[0].schule === s, SCHULE);
    // Eintrag löschen: Nachfrage mit Erklärung
    await page.click('#heute-liste .eintrag');
    await page.waitForSelector('#dialog[open]');
    await page.click('#be-loeschen');
    assert.ok((await page.textContent('#be-meldung')).includes('wirklich gelöscht'));
    assert.strictEqual((await aktiveEintraege(page)).length, 1, 'noch nicht gelöscht');
    await page.click('#dialog >> text=Abbrechen');
    // Einstellungen: Bereich ändern, Liste nach Bereichen
    await page.goto(URL_APP + '#einstellungen');
    assert.ok(!(await page.$('#taet-liste [data-ta="hoch"]')), 'keine Pfeile mehr');
    await page.click('[data-taet="std-13"] [data-ta="aendern"]'); // Fahrt
    await page.waitForSelector('#dialog[open]');
    await page.selectOption('#td-bereich', 'sonstiges');
    await page.click('#td-ok');
    await page.waitForSelector('#dialog', { state: 'hidden' });
    await page.waitForSelector('#taet-liste .zwischentitel >> text=Sonstiges');
    await page.fill('#ta-neu', 'Netzwerktreffen');
    await page.selectOption('#ta-bereich', 'gespraeche');
    await page.click('#ta-hinzu');
    await page.waitForSelector('#toast >> text=Tätigkeit hinzugefügt');
    await page.goto(URL_APP + '#nachtragen');
    assert.deepStrictEqual(await page.$$eval('#nt-taet .chip-gruppe:last-of-type input', (l) => l.map((x) => x.value)), ['Fahrt']);
    assert.ok((await page.$$eval('#nt-taet .chip-gruppe:nth-of-type(2) input', (l) => l.map((x) => x.value))).includes('Netzwerktreffen'));
    // Schule entfernen: erst nach Nachfrage
    await page.goto(URL_APP + '#einstellungen');
    await page.click('[data-sch-entfernen="0"]');
    await page.waitForSelector('#dialog[open]');
    await page.click('#sch-entfernen-abbrechen');
    await page.waitForSelector('#dialog', { state: 'hidden' });
    assert.ok((await page.textContent('#schulen-liste')).includes(SCHULE), 'bleibt nach Abbrechen');
    await page.click('[data-sch-entfernen="0"]');
    await page.click('#sch-entfernen-ok');
    await page.waitForSelector('#toast >> text=Schule entfernt');
    assert.ok(!(await page.textContent('#schulen-liste')).includes(SCHULE));
    await ctx.close();
  },

  async 'Vorlagen: anlegen, übernehmen, Vorschlag am Wochentag, ausgefallen, löschen'(g) {
    const { ctx, page } = await neueSeite(g, '2026-03-02T15:00:00+01:00'); // Montag
    await schuleAnlegen(page);
    await page.click('#vl-neu');
    await page.waitForSelector('#dialog[open]');
    await page.fill('#vd-name', 'MSD-Team');
    await page.selectOption('#vd-schule', SCHULE);
    await page.check('#vd-taet input[value="Teamsitzung/Konferenz"]');
    await page.fill('#vd-von', '14:00');
    await page.fill('#vd-bis', '15:30');
    await page.selectOption('#vd-tag', '0');
    await page.click('#vd-ok');
    await page.waitForSelector('#toast >> text=Vorlage „MSD-Team“ gespeichert');
    assert.ok((await page.textContent('#vorlagen-liste')).includes('jeden Montag · 14.00–15.30'));
    // Vorschlag unter „Heute“, mit einem Tipp übernehmen
    await page.goto(URL_APP + '#erfassen');
    await page.waitForSelector('#heute-vorschlaege .vorschlag >> text=MSD-Team');
    if (BILDER) await page.screenshot({ path: path.join(BILDER, 'vorschlag-' + g.name + '.png'), fullPage: true });
    await page.click('#heute-vorschlaege [data-vs-ok]');
    await page.waitForFunction(() => window.MSDApp.zustand.eintraege.length === 1);
    const [e] = await aktiveEintraege(page);
    assert.strictEqual(e.von, '14:00');
    assert.strictEqual(e.dauer, 90);
    assert.strictEqual(e.schule, SCHULE);
    assert.deepStrictEqual(e.taetigkeiten, ['Teamsitzung/Konferenz']);
    await page.waitForSelector('#heute-vorschlaege', { state: 'hidden' });
    // Vorschlag erscheint auch in der Woche nicht mehr; an anderen Tagen nicht
    await page.goto(URL_APP + '#woche');
    assert.strictEqual(await page.$$eval('#woche-tage .vorschlag', (l) => l.length), 0);
    // Eintrag löschen → Vorschlag wieder da → „Ausgefallen“ blendet ihn dauerhaft aus
    await page.click('[data-tag="2026-03-02"] .eintrag');
    await page.click('#be-loeschen');
    await page.click('#be-loeschen');
    await page.waitForSelector('[data-tag="2026-03-02"] .vorschlag');
    await page.click('[data-tag="2026-03-02"] [data-vs-weg]');
    await page.waitForSelector('#toast >> text=Vorschlag ausgeblendet');
    await page.reload();
    await page.waitForSelector('#woche-titel:has-text("KW")');
    assert.strictEqual(await page.$$eval('#woche-tage .vorschlag', (l) => l.length), 0);
    // Vorlage beim Nachtragen und bei der Stoppuhr
    await page.goto(URL_APP + '#nachtragen');
    await page.click('#nt-vorlagen [data-vorlage]');
    assert.strictEqual(await page.inputValue('#nt-von'), '14:00');
    assert.strictEqual(await page.inputValue('#nt-bis'), '15:30');
    assert.strictEqual(await page.inputValue('#nt-schule'), SCHULE);
    assert.ok(await page.isChecked('#nt-taet input[value="Teamsitzung/Konferenz"]'));
    await page.fill('#nt-datum', '2026-02-23');
    await page.click('#nt-speichern');
    await page.waitForFunction(() => window.MSDApp.zustand.eintraege.filter((x) => !x.geloescht).length === 1);
    await page.goto(URL_APP + '#stoppuhr');
    await page.click('#uhr-vorlagen [data-vorlage]');
    assert.ok(await page.isChecked('#uhr-taet input[value="Teamsitzung/Konferenz"]'));
    assert.strictEqual(await page.inputValue('#uhr-schule'), SCHULE);
    // „Als Vorlage speichern“ beim Bearbeiten
    await page.goto(URL_APP + '#woche');
    await nachtragen(page, { taet: ['Einzelförderung', 'Hospitation'], datum: '2026-03-02', von: '08:00', bis: '09:30' });
    await page.click('#heute-liste .eintrag');
    await page.waitForSelector('#dialog[open]');
    await page.click('#be-vorlage');
    await page.waitForSelector('#dialog[open] #vd-name');
    assert.strictEqual(await page.inputValue('#vd-name'), 'Einzelförderung, Hospitation');
    assert.strictEqual(await page.inputValue('#vd-von'), '08:00');
    assert.strictEqual(await page.inputValue('#vd-tag'), '0');
    await page.fill('#vd-name', 'Förderung Klasse 3');
    await page.click('#vd-ok');
    await page.waitForSelector('#toast >> text=Förderung Klasse 3');
    const z = await zustand(page);
    assert.strictEqual(z.einst.vorlagen.length, 2);
    // Vorlage löschen nur nach Nachfrage; Übertragungsdatei enthält die Vorlagen
    await page.goto(URL_APP + '#einstellungen');
    const daten = await page.evaluate(() => window.MSDApp.uebertragungsDaten());
    assert.strictEqual(daten.einstellungen.vorlagen.length, 2);
    await page.click('#vorlagen-liste [data-vl="loeschen"]');
    await page.waitForSelector('#dialog[open]');
    await page.click('#vl-loeschen-ok');
    await page.waitForSelector('#toast >> text=Vorlage gelöscht');
    assert.strictEqual((await zustand(page)).einst.vorlagen.length, 1);
    await ctx.close();
  },

  async 'Stoppuhr: Start → Ende, Pause wird abgezogen'(g) {
    const { ctx, page } = await neueSeite(g, '2026-03-03T08:00:00+01:00');
    await schuleAnlegen(page);
    await uhrStarten(page, 'Einzelförderung');
    await vorspulen(page, 30);
    await page.click('#uhr-pause');
    await page.waitForSelector('#uhr-pause:has-text("Weiter")');
    await vorspulen(page, 15);
    const inPause = await page.textContent('#uhr-anz-zeit');
    assert.ok(inPause.startsWith('00:30:0'), 'in der Pause steht die Uhr: ' + inPause);
    await page.click('#uhr-pause');
    await vorspulen(page, 15);
    await page.waitForFunction(() => document.querySelector('#uhr-anz-zeit').textContent.startsWith('00:45:0'));
    if (BILDER) await page.screenshot({ path: path.join(BILDER, 'stoppuhr-' + g.name + '.png') });
    await page.click('#uhr-ende');
    const text = await dialogText(page);
    assert.ok(text.includes('0,75 h'), text);
    await page.selectOption('#nn-ustd', '2');
    await page.fill('#nn-notiz', 'A. B.');
    await page.click('#nn-speichern');
    await page.waitForSelector('#dialog', { state: 'hidden' });
    const [e] = await aktiveEintraege(page);
    assert.deepStrictEqual([e.datum, e.von, e.bis, e.pausenMinuten, e.dauer, e.quelle, e.ustd, e.notiz],
      ['2026-03-03', '08:00', '09:00', 15, 45, 'stoppuhr', 2, 'A. B.']);
    assert.strictEqual((await zustand(page)).uhr, null);
    await ctx.close();
  },

  async 'Stoppuhr: Wechseln ergibt zwei lückenlose Einträge'(g) {
    const { ctx, page } = await neueSeite(g, '2026-03-03T10:00:00+01:00');
    await schuleAnlegen(page);
    await uhrStarten(page, 'Einzelförderung');
    await vorspulen(page, 60);
    await page.click('#uhr-wechseln');
    await page.waitForSelector('#dialog[open]');
    await waehleTaet(page, '#ws-taet', 'Diagnostik');
    await page.click('#ws-ok');
    await page.waitForSelector('#dialog', { state: 'hidden' });
    await textIst(page, '#uhr-anz-taet', 'Diagnostik');
    await vorspulen(page, 30);
    await page.click('#uhr-ende');
    await page.click('#nn-ueberspringen');
    const liste = await aktiveEintraege(page);
    assert.strictEqual(liste.length, 2);
    assert.deepStrictEqual(liste.map((e) => [e.taetigkeit, e.von, e.bis, e.dauer]), [
      ['Einzelförderung', '10:00', '11:00', 60],
      ['Diagnostik', '11:00', '11:30', 30],
    ]);
    // In der Woche als ein Block
    await page.goto(URL_APP + '#woche');
    assert.ok((await page.textContent('[data-tag="2026-03-03"] .bloecke')).includes('10.00–11.30 Uhr'));
    await ctx.close();
  },

  async 'Stoppuhr: Neu laden während sie läuft'(g) {
    const { ctx, page } = await neueSeite(g, '2026-03-04T09:00:00+01:00');
    await schuleAnlegen(page);
    await uhrStarten(page, 'Hospitation');
    await vorspulen(page, 125);
    await page.reload();
    await page.waitForSelector('#uhr-ende', { state: 'visible' });
    const zeit = await page.textContent('#uhr-anz-zeit');
    assert.ok(zeit.startsWith('02:05:'), 'Zeit nach Neuladen: ' + zeit);
    await textIst(page, '#uhr-anz-taet', 'Hospitation');
    assert.ok((await page.textContent('#uhr-anz-info')).includes('seit 09.00 Uhr'));
    await vorspulen(page, 5);
    await page.waitForFunction(() => document.querySelector('#uhr-anz-zeit').textContent.startsWith('02:10:'));
    await ctx.close();
  },

  async 'Stoppuhr: Nachfrage nach 8 Stunden und über Mitternacht'(g) {
    const { ctx, page } = await neueSeite(g, '2026-03-05T07:30:00+01:00');
    await schuleAnlegen(page);
    await uhrStarten(page, 'Ablage');
    await vorspulen(page, 7 * 60);
    await page.reload();
    await page.waitForSelector('#uhr-ende', { state: 'visible' });
    await page.waitForTimeout(200);
    assert.strictEqual(await page.$('#dialog[open]'), null, 'nach 7 Stunden noch keine Nachfrage');
    await vorspulen(page, 90); // 8,5 Stunden
    await page.reload();
    assert.ok((await dialogText(page)).includes('Läuft das noch?'));
    await page.click('#nf-weiter');
    await page.waitForSelector('#dialog', { state: 'hidden' });
    await page.reload();
    await page.waitForSelector('#uhr-ende', { state: 'visible' });
    await page.waitForTimeout(200);
    assert.strictEqual(await page.$('#dialog[open]'), null, 'nach „Ja, weiter“ keine erneute Nachfrage');
    // über Mitternacht (16:00 → 00:30 am nächsten Tag)
    await vorspulen(page, 8 * 60 + 30);
    await page.reload();
    assert.ok((await dialogText(page)).includes('Läuft das noch?'));
    await page.click('#nf-ende');
    await page.waitForSelector('#ez-zeit');
    assert.strictEqual(await page.inputValue('#ez-datum'), '2026-03-05');
    await page.fill('#ez-zeit', '15:45');
    await page.click('#ez-ok');
    await page.waitForSelector('#nn-ueberspringen');
    await page.click('#nn-ueberspringen');
    const [e] = await aktiveEintraege(page);
    assert.deepStrictEqual([e.datum, e.von, e.bis, e.dauer], ['2026-03-05', '07:30', '15:45', 495]);
    assert.strictEqual((await zustand(page)).uhr, null);
    await ctx.close();
  },

  async 'Summen: Tag, Woche, Saldo mit Übertrag, Ferienwoche, Übersicht, Übertragung'(g) {
    const { ctx, page } = await neueSeite(g, '2026-03-06T12:00:00+01:00');
    await schuleAnlegen(page);
    await einstellungen(page, { soll: '40', uebertrag: '2,5', art: 'plus', stichtag: '2026-03-02', beginn: '2025-08-01', ende: '2026-07-31' });
    await nachtragen(page, { taet: 'Einzelförderung', datum: '2026-03-02', von: '08:00', bis: '12:15', ustd: 1 });
    await nachtragen(page, { taet: 'Telefonat', datum: '2026-03-02', von: '12:15', bis: '13:00' });
    await nachtragen(page, { taet: 'Bericht/Gutachten', datum: '2026-03-02', dauerH: '1,5' });
    await nachtragen(page, { taet: 'Fahrt', datum: '2026-02-27', von: '08:00', bis: '09:00' }); // vor dem Stichtag
    await nachtragen(page, { taet: 'Diagnostik', datum: '2026-03-06', von: '08:00', bis: '10:00', schule: '' });
    await textIst(page, '#heute-summe', '2,00 h');

    await page.goto(URL_APP + '#woche');
    await textIst(page, '#woche-titel', 'KW 10 vom 02.03. bis 08.03.2026');
    const mo = await page.textContent('[data-tag="2026-03-02"]');
    assert.ok(mo.includes('08.00–13.00 Uhr'), mo);
    assert.ok(mo.includes('+ 1,50 h'), mo);
    assert.ok(mo.includes('(1. Std.)'), mo);
    await textIst(page, '[data-tag="2026-03-02"] .tag-summe', '6,50 h');
    await textIst(page, '#w-ist', '8,50 h');
    await textIst(page, '#w-soll', '40,00 h');
    await textIst(page, '#w-diff', '−31,50 h');
    await textIst(page, '#w-saldo', '−29,00 h'); // 2,5 + 8,5 − 40
    if (BILDER) await page.screenshot({ path: path.join(BILDER, 'woche-' + g.name + '.png'), fullPage: true });

    // Ferienwoche (KW 11) mit Soll 0
    await page.click('#woche-vor');
    await textIst(page, '#woche-titel', 'KW 11 vom 09.03. bis 15.03.2026');
    await page.click('#soll-aendern');
    await page.check('input[name="sa-art"][value="null"]');
    await page.selectOption('#sa-grund', 'Ferien');
    await page.click('#sa-ok');
    await page.waitForSelector('#dialog', { state: 'hidden' });
    await textIst(page, '#w-soll', '0,00 h');
    await textIst(page, '#w-diff', '0,00 h');
    await textIst(page, '#w-saldo', '−29,00 h');
    assert.ok((await page.textContent('#woche-summen')).includes('Soll (Ferien)'));
    // eigener Wert in KW 12
    await page.click('#woche-vor');
    await page.click('#soll-aendern');
    await page.check('input[name="sa-art"][value="eigen"]');
    await page.fill('#sa-wert', '20');
    await page.selectOption('#sa-grund', 'krank');
    await page.click('#sa-ok');
    await page.waitForSelector('#dialog', { state: 'hidden' });
    await textIst(page, '#w-soll', '20,00 h');
    await textIst(page, '#w-saldo', '−49,00 h');
    // zurück auf Standard
    await page.click('#soll-aendern');
    await page.check('input[name="sa-art"][value="standard"]');
    await page.click('#sa-ok');
    await page.waitForSelector('#dialog', { state: 'hidden' });
    await textIst(page, '#w-soll', '40,00 h');

    // Übersicht: Saldo bis Ende der aktuellen Woche
    await page.goto(URL_APP + '#uebersicht');
    await textIst(page, '#ueb-saldo', '−29,00');
    const tab = await page.textContent('#ueb-tab');
    assert.ok(tab.includes('KW 10') && tab.includes('KW 31') && !tab.includes('März'), tab);
    const kw10 = await page.textContent('#ueb-tab tr[data-kw="2026-10"]');
    assert.ok(kw10.includes('8,50') && kw10.includes('40,00') && kw10.includes('−31,50') && kw10.includes('−29,00'), kw10);
    await page.selectOption('#ueb-schule', SCHULE);
    const tabSchule = await page.textContent('#ueb-tab');
    assert.ok(tabSchule.includes('Summe') && tabSchule.includes('7,50'), tabSchule); // 4,25+0,75+1,5+1 (ohne Diagnostik)
    if (BILDER) await page.screenshot({ path: path.join(BILDER, 'uebersicht-' + g.name + '.png'), fullPage: true });

    // Übertragungsdatei erstellen (eine laufende Stoppuhr wird nicht übertragen)
    await uhrStarten(page, 'Telefonat');
    await page.goto(URL_APP + '#einstellungen');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#si-export')]);
    assert.strictEqual(download.suggestedFilename(), 'msd-zeit-2026-03-06.json');
    const datei = path.join(os.tmpdir(), 'msd-zeit-test-' + g.name + '.json');
    await download.saveAs(datei);
    const inhalt = JSON.parse(fs.readFileSync(datei, 'utf8'));
    assert.strictEqual(inhalt.format, 'msd-zeit-uebertragung');
    assert.ok(!('stoppuhr' in inhalt) && !JSON.stringify(inhalt).includes('"pausen"'), 'keine Stoppuhr in der Datei');
    assert.strictEqual(inhalt.eintraege.length, 5);
    await page.waitForFunction((sel) => document.querySelector(sel).textContent !== 'noch nie', '#si-letzte');
    if (BILDER) await page.screenshot({ path: path.join(BILDER, 'einstellungen-' + g.name + '.png'), fullPage: true });

    // In eine leere App einlesen
    const leer = await neueSeite(g, '2026-03-06T13:00:00+01:00');
    const p2 = leer.page;
    await p2.goto(URL_APP + '#einstellungen');
    await p2.setInputFiles('#si-datei', datei);
    const t1 = await dialogText(p2);
    assert.ok(t1.includes('5 neue Einträge – übernehmen?'), t1);
    assert.ok(t1.includes('1 Wochen-Ausnahme') && t1.includes('Einstellungen'), t1);
    await p2.click('#ein-ok');
    await p2.waitForSelector('#toast >> text=Übernommen');
    assert.strictEqual((await aktiveEintraege(p2)).length, 5);
    assert.strictEqual((await zustand(p2)).uhr, null);
    await p2.goto(URL_APP + '#woche');
    await p2.click('#woche-heute');
    await textIst(p2, '#w-saldo', '−29,00 h');
    // ein zweites Mal einlesen: nichts doppelt
    await p2.goto(URL_APP + '#einstellungen');
    await p2.setInputFiles('#si-datei', datei);
    assert.ok((await dialogText(p2)).includes('nichts Neues'));
    await p2.click('#ein-ok');
    assert.strictEqual((await zustand(p2)).eintraege.length, 5);
    const z2 = await zustand(p2);
    assert.strictEqual(z2.taetigkeiten.length, 14, 'Tätigkeiten nicht doppelt');
    await p2.waitForFunction((sel) => document.querySelector(sel).textContent !== 'noch nie', '#si-uebertragung');

    // Änderung + Löschung auf Gerät 2, zurück zu Gerät 1: neuere Version gewinnt, Gelöschtes bleibt gelöscht
    await p2.goto(URL_APP + '#woche');
    await p2.click('#woche-heute');
    await p2.click('.eintrag:has-text("Telefonat")');
    await p2.fill('#be-bis', '13:30');
    await p2.click('#be-speichern');
    await p2.waitForSelector('#dialog', { state: 'hidden' });
    await p2.click('.eintrag:has-text("Bericht/Gutachten")');
    await p2.click('#be-loeschen');
    await p2.click('#be-loeschen');
    await p2.waitForSelector('#dialog', { state: 'hidden' });
    await p2.goto(URL_APP + '#einstellungen');
    const [dl2] = await Promise.all([p2.waitForEvent('download'), p2.click('#si-export')]);
    const datei2 = datei.replace('.json', '-2.json');
    await dl2.saveAs(datei2);
    await page.goto(URL_APP + '#einstellungen');
    await page.setInputFiles('#si-datei', datei2);
    const t3 = await dialogText(page);
    assert.ok(t3.includes('1 geänderter, 1 gelöschter Eintrag – übernehmen?'), t3);
    await page.click('#ein-ok');
    await page.waitForSelector('#toast >> text=Übernommen');
    const l1 = await aktiveEintraege(page);
    assert.strictEqual(l1.length, 4);
    assert.strictEqual(l1.find((e) => e.taetigkeit === 'Telefonat').bis, '13:30');
    assert.ok((await zustand(page)).uhr, 'laufende Stoppuhr bleibt beim Einlesen erhalten');
    // die alte Datei erneut einlesen: Gelöschtes bleibt gelöscht
    await page.setInputFiles('#si-datei', datei);
    assert.ok((await dialogText(page)).includes('nichts Neues'));
    await page.click('#ein-ok');
    assert.strictEqual((await aktiveEintraege(page)).length, 4);
    await leer.ctx.close();
    await ctx.close();
  },

  async 'Bericht exportieren: Excel, Word, PDF über drei Wochen mit Ferienwoche'(g) {
    const { ctx, page } = await neueSeite(g, '2026-03-20T08:00:00+01:00');
    await schuleAnlegen(page);
    await page.fill('#sch-neu', 'MS Beispielhausen');
    await page.click('#sch-hinzu');
    await page.waitForSelector('#schulen-liste >> text=MS Beispielhausen');
    await page.fill('#es-name', 'Erika Mustermann');
    await page.fill('#es-amt', 'Sonderschullehrerin');
    await page.fill('#es-ur', '24');
    await einstellungen(page, { soll: '40', uebertrag: '2,5', art: 'plus', stichtag: '2026-03-02', beginn: '2025-08-01', ende: '2026-07-31' });
    // KW 10: nachgetragen (von–bis und reine Dauer), zwei Schulen
    await nachtragen(page, { taet: 'Einzelförderung', datum: '2026-03-02', von: '08:00', bis: '12:15', ustd: 1, notiz: 'A. B.' });
    await nachtragen(page, { taet: 'Telefonat', datum: '2026-03-02', von: '12:15', bis: '13:00' });
    await nachtragen(page, { taet: 'Bericht/Gutachten', datum: '2026-03-02', dauerH: '1', dauerMin: '30' });
    await nachtragen(page, { taet: ['Diagnostik', 'Hospitation'], datum: '2026-03-03', von: '09:00', bis: '11:00', schule: 'MS Beispielhausen' });
    // KW 11: Ferien (Soll 0)
    await page.goto(URL_APP + '#woche');
    await page.click('#woche-zurueck');
    await textIst(page, '#woche-titel', 'KW 11 vom 09.03. bis 15.03.2026');
    await page.click('#soll-aendern');
    await page.check('input[name="sa-art"][value="null"]');
    await page.selectOption('#sa-grund', 'Ferien');
    await page.click('#sa-ok');
    await textIst(page, '#w-soll', '0,00 h');
    // KW 12: reine Dauer am Montag, Stoppuhr am Freitag mit Wechsel
    await nachtragen(page, { taet: 'Dienstliche E-Mails', datum: '2026-03-16', dauerH: '2' });
    await uhrStarten(page, 'Einzelförderung');
    await vorspulen(page, 60);
    await page.click('#uhr-wechseln');
    await waehleTaet(page, '#ws-taet', 'Beratung Lehrkraft');
    await page.click('#ws-ok');
    await page.waitForSelector('#dialog', { state: 'hidden' });
    await vorspulen(page, 60);
    await page.click('#uhr-ende');
    await page.click('#nn-ueberspringen');
    // Stoppuhr läuft noch einmal: Hinweis im Bericht
    await uhrStarten(page, 'Ablage');

    await page.goto(URL_APP + '#bericht');
    await page.waitForSelector('#ber-uhr');
    assert.ok((await page.textContent('#ber-uhr')).includes('noch nicht im Bericht'));
    assert.ok((await page.textContent('#ber-uebertragung')).includes('noch nie'));
    await page.check('input[name="ber-art"][value="frei"]');
    await page.fill('#ber-von', '2026-03-02');
    await page.fill('#ber-bis', '2026-03-20');
    await page.dispatchEvent('#ber-bis', 'change');
    await page.waitForFunction(() => document.querySelector('#ber-vorschau').textContent.includes('7 Einträge in 3 Kalenderwochen'));
    if (BILDER) await page.screenshot({ path: path.join(BILDER, 'bericht-' + g.name + '.png'), fullPage: true });

    const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'msd-bericht-'));
    const erstelle = async (format) => {
      await page.check('input[name="ber-format"][value="' + format + '"]');
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#ber-erstellen')]);
      const ziel = path.join(ordner, dl.suggestedFilename());
      await dl.saveAs(ziel);
      return { name: dl.suggestedFilename(), datei: ziel };
    };

    // ---------- Excel ----------
    const x = await erstelle('excel');
    assert.strictEqual(x.name, 'MSD-Taetigkeitsnachweis_2026-03-02_bis_2026-03-20_alle-Schulen.xlsx');
    const XLSX = require(path.join(WURZEL, 'lib/xlsx.mini.min.js'));
    const wb = XLSX.read(fs.readFileSync(x.datei), { type: 'buffer', cellNF: true });
    assert.deepStrictEqual(wb.SheetNames, ['Einträge', 'Wochen', 'Kopf']);
    const ein = XLSX.utils.sheet_to_json(wb.Sheets['Einträge'], { header: 1 });
    assert.deepStrictEqual(ein[0], ['Datum', 'KW', 'Wochentag', 'von', 'bis', 'Stunden', 'Pause (min)', 'Schule', 'Tätigkeit', 'Std.', 'Notiz']);
    assert.strictEqual(ein.length, 8, '7 Einträge + Kopfzeile');
    const ef = ein.find((r) => r[8] === 'Einzelförderung' && r[3] === '08.00');
    assert.strictEqual(typeof ef[0], 'number', 'Datum als echte Zahl');
    assert.strictEqual(wb.Sheets['Einträge'].A2.z, 'dd.mm.yyyy');
    assert.strictEqual(ef[5], 4.25, 'Stunden als echte Zahl');
    assert.deepStrictEqual([ef[1], ef[2], ef[4], ef[7], ef[9], ef[10]], [10, 'Montag', '12.15', SCHULE, 1, 'A. B.']);
    assert.ok(ein.some((r) => r[8] === 'Diagnostik; Hospitation' && r[7] === 'MS Beispielhausen'));
    const dauerZeile = ein.find((r) => r[8] === 'Bericht/Gutachten');
    assert.strictEqual(dauerZeile[3], undefined, 'reine Dauer: kein von');
    assert.strictEqual(dauerZeile[5], 1.5);
    const wo = XLSX.utils.sheet_to_json(wb.Sheets['Wochen'], { header: 1 });
    assert.deepStrictEqual(wo[0].slice(4), ['Ist (h)', 'Soll (h)', 'Differenz (h)', 'Saldo gesamt (h)', 'Grund für geändertes Soll']);
    assert.deepStrictEqual(wo.slice(1, 4).map((r) => [r[1], r[4], r[5], r[6], r[7], r[8]]), [
      [10, 8.5, 40, -31.5, -29, undefined],
      [11, 0, 0, 0, -29, 'Ferien'],
      [12, 4, 40, -36, -65, undefined],
    ]);
    assert.strictEqual(wb.Sheets['Wochen'].E5.f, 'SUM(E2:E4)', 'Summe als Formel');
    assert.strictEqual(wo[4][4], 12.5);
    assert.strictEqual(wo[4][7], -65);
    const kopf = XLSX.utils.sheet_to_json(wb.Sheets['Kopf'], { header: 1 });
    assert.strictEqual(kopf[0][0], 'MSD-Einsatz im Schuljahr 2025/26 (Schulen: GS Musterstadt, MS Beispielhausen)');
    assert.strictEqual(kopf[1][0], 'Erika Mustermann, Sonderschullehrerin');
    assert.strictEqual(kopf[2][0], '(24 UR-Stunden = 40 Zeitstunden pro Woche)');

    // ---------- Word ----------
    const w = await erstelle('word');
    assert.strictEqual(w.name, 'MSD-Taetigkeitsnachweis_2026-03-02_bis_2026-03-20_alle-Schulen.docx');
    const wt = wordText(w.datei);
    for (const erwartet of [
      'MSD-Einsatz im Schuljahr 2025/26', 'Erika Mustermann, Sonderschullehrerin', '(24 UR-Stunden = 40 Zeitstunden pro Woche)',
      'Zeitraum: 02.03.2026 bis 20.03.2026', 'KW 10 vom 02.03. bis 06.03.2026', 'Stunden: 6,50 h', '08.00–13.00 Uhr', '+ 1,50 h',
      'Einzelförderung (1. Std.) · GS Musterstadt – A. B.', 'Hospitation · MS Beispielhausen',
      'Wochenarbeitszeit in Zeitstunden: 8,50 h (−31,50 h diese Woche; Saldo gesamt −29,00 h)',
      'KW 11 vom 09.03. bis 13.03.2026', 'Sollzeit in dieser Woche 0,00 h: Ferien',
      'KW 12 vom 16.03. bis 20.03.2026', '08.00–10.00 Uhr', '+ 2,00 h', 'Summe des Zeitraums', '12,50 h', '80,00 h', '−67,50 h', '−65,00 h']) {
      assert.ok(wt.includes(erwartet), 'Word enthält nicht: ' + erwartet);
    }
    assert.ok(!wt.includes('Ablage'), 'laufende Stoppuhr ist nicht im Bericht');
    const sect = execFileSync('unzip', ['-p', w.datei, 'word/document.xml']).toString();
    assert.ok(sect.includes('w:w="11906"') && sect.includes('w:h="16838"'), 'A4 hochkant');

    // ---------- PDF ----------
    const pd = await erstelle('pdf');
    assert.strictEqual(pd.name, 'MSD-Taetigkeitsnachweis_2026-03-02_bis_2026-03-20_alle-Schulen.pdf');
    assert.strictEqual(fs.readFileSync(pd.datei).slice(0, 5).toString(), '%PDF-');
    if (hatProgramm('pdftotext')) {
      const pt = execFileSync('pdftotext', ['-layout', pd.datei, '-']).toString('utf8');
      for (const erwartet of ['MSD-Einsatz im Schuljahr 2025/26', 'Erika Mustermann, Sonderschullehrerin', 'KW 10 vom 02.03. bis 06.03.2026',
        'Stunden: 6,50 h', '08.00–13.00 Uhr', '+ 1,50 h', 'Wochenarbeitszeit in Zeitstunden: 8,50 h (-31,50 h diese Woche; Saldo gesamt -29,00 h)',
        'Ferien', 'Diagnostik', 'Summe des Zeitraums', '-65,00 h', 'Seite 1 von']) {
        assert.ok(pt.includes(erwartet), 'PDF enthält nicht: ' + erwartet + '\n' + pt.slice(0, 600));
      }
      assert.ok(!pt.includes('Ablage'));
    }
    if (BILDER && hatProgramm('pdftoppm')) {
      execFileSync('pdftoppm', ['-png', '-r', '80', pd.datei, path.join(BILDER, 'bericht-pdf-' + g.name)]);
      fs.copyFileSync(w.datei, path.join(BILDER, 'bericht-' + g.name + '.docx'));
      fs.copyFileSync(x.datei, path.join(BILDER, 'bericht-' + g.name + '.xlsx'));
    }

    // ---------- Monat und eine Schule: Dateiname und Kopf ----------
    await page.check('input[name="ber-art"][value="monat"]');
    await page.selectOption('#ber-monat', '2026-03');
    await page.selectOption('#ber-schule', SCHULE);
    const m = await erstelle('word');
    assert.strictEqual(m.name, 'MSD-Taetigkeitsnachweis_2026-03_GS-Musterstadt.docx');
    const mt = wordText(m.datei);
    assert.ok(mt.includes('MSD-Einsatz an der GS Musterstadt im Schuljahr 2025/26'), mt.slice(0, 300));
    assert.ok(mt.includes('Monat: März 2026'));
    assert.ok(!mt.includes('Hospitation'), 'andere Schule nicht im Bericht');
    assert.ok(mt.includes('Wochenarbeitszeit in Zeitstunden an dieser Schule: 6,50 h (alle Schulen: 8,50 h;'), 'Wochenzeile mit Schule');
    // Woche
    await page.check('input[name="ber-art"][value="woche"]');
    await page.selectOption('#ber-woche', '2026-12');
    await page.selectOption('#ber-schule', '__alle__');
    const kw = await erstelle('excel');
    assert.strictEqual(kw.name, 'MSD-Taetigkeitsnachweis_2026-KW12_alle-Schulen.xlsx');
    // Schuljahr
    await page.check('input[name="ber-art"][value="schuljahr"]');
    const sj = await erstelle('pdf');
    assert.strictEqual(sj.name, 'MSD-Taetigkeitsnachweis_Schuljahr-2025-26_alle-Schulen.pdf');
    await ctx.close();
  },

  async 'Bericht offline erstellen'(g) {
    const { ctx, page } = await neueSeite(g, null, { mitServiceWorker: true });
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await nachtragen(page, { taet: 'Fahrt', datum: new Date().toISOString().slice(0, 10), dauerH: '1', schule: '' });
    await ctx.setOffline(true);
    await page.reload();
    await page.goto(URL_APP + '#bericht');
    for (const format of ['excel', 'word', 'pdf']) {
      await page.check('input[name="ber-format"][value="' + format + '"]');
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('#ber-erstellen')]);
      const ziel = path.join(os.tmpdir(), 'offline-' + dl.suggestedFilename());
      await dl.saveAs(ziel);
      assert.ok(fs.statSync(ziel).size > 1000, format + ' offline erstellt');
    }
    await ctx.close();
  },

  async 'Offline-Betrieb nach dem ersten Laden'(g) {
    const { ctx, page } = await neueSeite(g, null, { mitServiceWorker: true });
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForSelector('#erf-stoppuhr', { state: 'visible' });
    assert.ok(await page.isVisible('#hinweis-neu'), 'Hinweis auf die Kurzanleitung bei leerer App');
    await page.goto(URL_APP + '#woche');
    await page.waitForSelector('#woche-titel:has-text("KW")');
    // Offline etwas erfassen
    await page.goto(URL_APP + '#stoppuhr');
    await waehleTaet(page, '#uhr-taet', 'Fahrt');
    await page.click('#uhr-start');
    await page.waitForSelector('#uhr-ende', { state: 'visible' });
    const manifest = await page.evaluate(async () => (await fetch('manifest.webmanifest')).json());
    assert.strictEqual(manifest.short_name, 'MSD-Zeit');
    const icon = await page.evaluate(async () => (await fetch('icons/icon-512.png')).status);
    assert.strictEqual(icon, 200);
    // Kurzanleitung: Hinweis bei leerer App, Link in den Einstellungen, offline erreichbar
    await page.goto(URL_APP + '#einstellungen');
    await page.click('#link-anleitung');
    await page.waitForSelector('h1:has-text("Kurzanleitung MSD-Zeiterfassung")');
    assert.ok((await page.textContent('#datenschutz')).includes('nur auf deinem Gerät'));
    await page.click('text=‹ Zur App');
    await page.waitForSelector('#uhr-ende', { state: 'visible' });
    await ctx.close();
  },
};

function versionPruefen() {
  const sw = fs.readFileSync(path.join(WURZEL, 'sw.js'), 'utf8').match(/VERSION = '([^']+)'/)[1];
  const app = fs.readFileSync(path.join(WURZEL, 'js/app.js'), 'utf8').match(/APP_VERSION = '([^']+)'/)[1];
  assert.strictEqual(sw, app, 'VERSION in sw.js und APP_VERSION in app.js müssen gleich sein');
  const liste = fs.readFileSync(path.join(WURZEL, 'sw.js'), 'utf8').match(/DATEIEN = \[([\s\S]*?)\]/)[1]
    .match(/'([^']+)'/g).map((s) => s.slice(1, -1)).filter((d) => d !== './');
  for (const d of liste) assert.ok(fs.existsSync(path.join(WURZEL, d)), 'fehlt: ' + d);
}

(async () => {
  const server = await starte(WURZEL, PORT);
  browser = await chromium.launch();
  try {
    versionPruefen();
    ergebnisse.push(['ok', 'Versionen und Dateiliste des Service Workers']);
  } catch (e) {
    ergebnisse.push(['FEHLER', 'Versionen und Dateiliste: ' + e.message]);
  }
  const nur = process.argv[2];
  for (const g of GROESSEN) {
    for (const [name, fall] of Object.entries(FAELLE)) {
      if (nur && !name.includes(nur)) continue;
      try {
        seitenFehler.length = 0;
        await fall(g);
        assert.deepStrictEqual(seitenFehler, [], 'Fehler auf der Seite');
        ergebnisse.push(['ok', g.name + ': ' + name]);
      } catch (e) {
        ergebnisse.push(['FEHLER', g.name + ': ' + name + '\n    ' + (e.stack || e.message).split('\n').slice(0, 9).join('\n    ')]);
      }
    }
  }
  await browser.close();
  server.close();
  for (const [s, t] of ergebnisse) console.log((s === 'ok' ? '✔ ' : '✘ ') + t);
  const fehler = ergebnisse.filter((r) => r[0] !== 'ok').length;
  console.log('\n' + (ergebnisse.length - fehler) + ' bestanden, ' + fehler + ' fehlgeschlagen');
  process.exit(fehler ? 1 : 0);
})();
