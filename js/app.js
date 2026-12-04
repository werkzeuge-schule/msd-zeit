/*
 * MSD-Zeiterfassung – Bedienung
 * Alle Daten bleiben im Gerät (IndexedDB). Kein Server, keine Fremddienste.
 */
(function () {
  'use strict';

  const R = window.MSDRechnen;
  const S = window.MSDSpeicher;

  /** Muss zur Konstante VERSION in sw.js passen. */
  const APP_VERSION = '1.4.1';
  const DATEI_FORMAT = 'msd-zeit-uebertragung';

  const STANDARD_TAETIGKEITEN = [
    'Einzelförderung', 'Elterngespräch', 'Beratung Lehrkraft', 'Anleitung Schulbegleitung',
    'Diagnostik', 'Hospitation', 'Gespräch Schulleitung', 'Telefonat', 'Dienstliche E-Mails',
    'Bericht/Gutachten', 'Teamsitzung/Konferenz', 'Vor- und Nachbereitung', 'Fahrt', 'Ablage',
  ];
  /** Bereiche, nach denen die Tätigkeiten in der Auswahl geordnet sind (in dieser Reihenfolge). */
  const BEREICHE = [
    ['schueler', 'Mit Schüler:in'],
    ['gespraeche', 'Gespräche und Beratung'],
    ['vorbereitung', 'Vorbereitung und Material'],
    ['organisation', 'Organisation'],
    ['sonstiges', 'Sonstiges'],
  ];
  /** Bereich für Tätigkeiten, denen noch kein Bereich zugeordnet ist (nach Name). */
  const BEREICH_VON_NAME = {
    'Einzelförderung': 'schueler', 'Hospitation': 'schueler', 'Diagnostik': 'schueler',
    'Elterngespräch': 'gespraeche', 'Beratung Lehrkraft': 'gespraeche', 'Anleitung Schulbegleitung': 'gespraeche',
    'Gespräch Schulleitung': 'gespraeche', 'Telefonat': 'gespraeche', 'Teamsitzung/Konferenz': 'gespraeche',
    'Bericht/Gutachten': 'vorbereitung', 'Vor- und Nachbereitung': 'vorbereitung', 'Unterrichtsmaterial': 'vorbereitung',
    'Förderplanung': 'vorbereitung',
    'Dienstliche E-Mails': 'organisation', 'Fahrt': 'organisation', 'Ablage': 'organisation',
    'Organisation': 'organisation', 'Recherche': 'organisation',
  };
  /**
   * Umbenannte Standard-Tätigkeiten (alt → neu). Wird bei jedem Laden angewendet,
   * auch auf bestehende Einträge und eingelesene ältere Übertragungsdateien.
   * Das Änderungsdatum bleibt gleich, weil sich inhaltlich nichts ändert.
   */
  const UMBENENNUNGEN = { 'EF (Einzelförderung)': 'Einzelförderung' };
  const GRUENDE = ['Ferien', 'krank', 'Feiertag', 'Fortbildung', 'Sonstiges'];
  const NEU = '__neu__';
  const ERINNERUNG_TAGE = 14;

  const zustand = {
    eintraege: [], ausnahmen: [], taetigkeiten: [], einst: null, uhr: null, geraet: {},
    woche: null, ansicht: 'erfassen', uebSchule: null, bericht: null, dauerhaft: false, bereit: false,
  };

  /* ================= Hilfen ================= */

  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const jetzt = () => Date.now();
  const heute = () => R.datumAus(new Date());
  const zeitstempel = () => new Date().toISOString();
  const jetztZeit = () => R.datumZeit(jetzt()).zeit;

  function tagText(iso, mitJahr) {
    return R.WOCHENTAGE[R.wochentag(iso)] + ', ' + (mitJahr ? R.fmtDatum(iso) : R.fmtDatumKurz(iso));
  }
  function zeitpunktText(ms) {
    const d = new Date(ms);
    return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ', ' +
      R.fmtUhr(R.datumZeit(ms).zeit);
  }
  function vorzeichenKlasse(min) {
    return min > 0.5 ? 'plus' : (min < -0.5 ? 'minus' : '');
  }
  function ganzeZahl(text) {
    const z = R.leseZahl(text);
    return z === null ? null : Math.round(z);
  }

  /* ---------- Hinweise ---------- */

  let toastTimer = null;
  function toast(text, art) {
    const el = $('#toast');
    el.className = 'hinweis toast ' + (art || 'ok');
    el.innerHTML = '<p>' + esc(text) + '</p>';
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 4000);
  }
  function fehler(text) {
    toast(text, 'fehler');
  }

  /* ---------- Dialog ---------- */

  let dialogAbschluss = null;
  /**
   * Zeigt einen Dialog. knoepfe: [{ text, wert, art, aktion(knopf) }]
   * aktion darf false zurückgeben (Dialog bleibt offen) oder einen Wert.
   * Ergebnis: Wert des Knopfes, bei Abbruch (Esc) null.
   */
  function dialog(opt) {
    if (dialogAbschluss) dialogAbschluss(null);
    return new Promise((resolve) => {
      const dlg = $('#dialog');
      $('#dialog-titel').textContent = opt.titel;
      $('#dialog-inhalt').innerHTML = opt.html || '';
      const kn = $('#dialog-knoepfe');
      kn.innerHTML = '';
      let fertig = false;
      const abschluss = (wert) => {
        if (fertig) return;
        fertig = true;
        dialogAbschluss = null;
        if (dlg.open) dlg.close();
        resolve(wert);
      };
      dialogAbschluss = abschluss;
      for (const k of opt.knoepfe) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'knopf ' + (k.art || '');
        b.textContent = k.text;
        if (k.id) b.id = k.id;
        b.addEventListener('click', async () => {
          if (!k.aktion) { abschluss(k.wert); return; }
          const r = await k.aktion(b);
          if (r === false) return;
          abschluss(r === undefined ? k.wert : r);
        });
        kn.appendChild(b);
      }
      dlg.oncancel = (ev) => { ev.preventDefault(); abschluss(null); };
      dlg.onclose = () => { if (!dlg.open) abschluss(null); }
      dlg.showModal();
      // Nicht das erste Feld markieren lassen: Am iPhone öffnet sich eine schon markierte
      // Auswahlliste (z. B. „Schule“) beim Antippen sonst oft nicht. Stattdessen die Überschrift.
      const titelEl = $('#dialog-titel');
      titelEl.tabIndex = -1;
      titelEl.focus();
      if (opt.beimOeffnen) opt.beimOeffnen(dlg);
    });
  }

  /* ================= Speicher ================= */

  function standardEinst() {
    const d = new Date();
    let j = d.getFullYear();
    if (d.getMonth() < 7) j--; // Schuljahr beginnt am 1. August
    return {
      name: '', amt: '',
      schuljahrBeginn: j + '-08-01', schuljahrEnde: (j + 1) + '-07-31',
      schulen: [], urStunden: null, sollWocheStunden: 40,
      uebertragStunden: 0, stichtag: heute(),
      vorlagen: [],
      geaendertAm: '',
    };
  }

  async function laden() {
    const [eintraege, ausnahmen, taetigkeiten, einst, uhr, geraet] = await Promise.all([
      S.alle('eintraege'), S.alle('ausnahmen'), S.alle('taetigkeiten'),
      S.wert('einstellungen'), S.wert('stoppuhr'), S.wert('geraet'),
    ]);
    const aenderungen = [];
    for (const e of eintraege) e.taetigkeiten = R.taetigkeitenVon(e); // ältere Einträge: nur eine Tätigkeit
    zustand.eintraege = eintraege;
    zustand.ausnahmen = ausnahmen;
    zustand.taetigkeiten = taetigkeiten;
    if (!taetigkeiten.length) {
      zustand.taetigkeiten = STANDARD_TAETIGKEITEN.map((name, i) => ({
        id: 'std-' + R.pad2(i + 1), name, reihenfolge: i * 10, ausgeblendet: false, geaendertAm: '',
      }));
      for (const t of zustand.taetigkeiten) aenderungen.push({ bereich: 'taetigkeiten', daten: t });
    }
    zustand.einst = einst ? Object.assign(standardEinst(), einst) : standardEinst();
    if (!Array.isArray(zustand.einst.vorlagen)) zustand.einst.vorlagen = [];
    if (!einst) aenderungen.push({ bereich: 'werte', schluessel: 'einstellungen', daten: zustand.einst });
    zustand.uhr = uhr || null;
    if (zustand.uhr) zustand.uhr.taetigkeiten = R.taetigkeitenVon(zustand.uhr);
    zustand.geraet = geraet || { ersterStart: zeitstempel() };
    if (!geraet) aenderungen.push({ bereich: 'werte', schluessel: 'geraet', daten: zustand.geraet });
    umbenennen(aenderungen);
    if (aenderungen.length) await S.schreiben(aenderungen);
  }

  /** Wendet UMBENENNUNGEN auf Tätigkeitsliste, Einträge und Stoppuhr an. */
  function umbenennen(aenderungen) {
    const neuName = (n) => (Object.prototype.hasOwnProperty.call(UMBENENNUNGEN, n) ? UMBENENNUNGEN[n] : n);
    for (const t of zustand.taetigkeiten) {
      if (t.geloescht || neuName(t.name) === t.name) continue;
      const ziel = neuName(t.name);
      const doppelt = zustand.taetigkeiten.some((x) => x !== t && !x.geloescht && x.name === ziel);
      if (doppelt) {
        if (t.ausgeblendet) continue;
        t.ausgeblendet = true; // neuer Name gibt es schon: alten nur ausblenden
      } else {
        t.name = ziel;
      }
      aenderungen.push({ bereich: 'taetigkeiten', daten: t });
    }
    const mitNeuenNamen = (x) => {
      const alt = R.taetigkeitenVon(x);
      const neu = [...new Set(alt.map(neuName))];
      if (neu.length === alt.length && neu.every((n, i) => n === alt[i])) return false; // nichts umzubenennen
      x.taetigkeiten = neu;
      x.taetigkeit = neu.join(', ');
      return true;
    };
    for (const e of zustand.eintraege) {
      if (mitNeuenNamen(e)) aenderungen.push({ bereich: 'eintraege', daten: e });
    }
    if (zustand.uhr && mitNeuenNamen(zustand.uhr)) {
      aenderungen.push({ bereich: 'werte', schluessel: 'stoppuhr', daten: zustand.uhr });
    }
  }

  async function speichere(aenderungen) {
    try {
      await S.schreiben(aenderungen);
      return true;
    } catch (e) {
      fehler('Speichern hat nicht geklappt: ' + (e && e.message ? e.message : e));
      return false;
    }
  }
  function ersetze(liste, datensatz) {
    const i = liste.findIndex((x) => x.id === datensatz.id);
    if (i >= 0) liste[i] = datensatz; else liste.push(datensatz);
  }

  async function eintraegeSpeichern(liste, weitere) {
    const ts = zeitstempel();
    for (const e of liste) e.geaendertAm = ts;
    const ok = await speichere(liste.map((e) => ({ bereich: 'eintraege', daten: e })).concat(weitere || []));
    if (ok) for (const e of liste) ersetze(zustand.eintraege, e);
    return ok;
  }
  async function geraetSpeichern(teil) {
    const neu = Object.assign({}, zustand.geraet, teil);
    if (await speichere([{ bereich: 'werte', schluessel: 'geraet', daten: neu }])) zustand.geraet = neu;
  }
  async function einstSpeichern(neu) {
    neu = Object.assign({}, neu, { geaendertAm: zeitstempel() });
    const ok = await speichere([{ bereich: 'werte', schluessel: 'einstellungen', daten: neu }]);
    if (ok) zustand.einst = neu;
    return ok;
  }
  async function taetSpeichern(liste) {
    const ts = zeitstempel();
    for (const t of liste) t.geaendertAm = ts;
    const ok = await speichere(liste.map((t) => ({ bereich: 'taetigkeiten', daten: t })));
    if (ok) for (const t of liste) ersetze(zustand.taetigkeiten, t);
    return ok;
  }

  function neuerEintrag(daten) {
    const ts = zeitstempel();
    return Object.assign({
      id: R.neueId(), datum: heute(), von: '', bis: '', dauer: 0, pausenMinuten: 0,
      quelle: 'nachgetragen', schule: '', taetigkeiten: [], taetigkeit: '', ustd: null, notiz: '',
      erstelltAm: ts, geaendertAm: ts, geloescht: false,
    }, daten);
  }

  /* ================= Auswahllisten ================= */

  /** Bereich einer Tätigkeit: gespeicherter Bereich, sonst nach Name, sonst „Sonstiges“. */
  function bereichVon(t) {
    if (t.bereich && BEREICHE.some((b) => b[0] === t.bereich)) return t.bereich;
    return Object.prototype.hasOwnProperty.call(BEREICH_VON_NAME, t.name) ? BEREICH_VON_NAME[t.name] : 'sonstiges';
  }
  const abc = (a, b) => a.localeCompare(b, 'de', { sensitivity: 'base' });
  /** Sortiert nach Bereich, innerhalb des Bereichs alphabetisch. */
  function nachBereich(liste) {
    const pos = (t) => BEREICHE.findIndex((b) => b[0] === bereichVon(t));
    return liste.slice().sort((a, b) => pos(a) - pos(b) || abc(a.name, b.name));
  }
  function bereichOptionen(wert) {
    return BEREICHE.map(([id, titel]) => '<option value="' + id + '"' + (id === wert ? ' selected' : '') + '>' + esc(titel) + '</option>').join('');
  }
  function sichtbareTaet() {
    return nachBereich(zustand.taetigkeiten.filter((t) => !t.geloescht && !t.ausgeblendet));
  }
  function alleSchulen() {
    const s = zustand.einst.schulen.slice();
    for (const e of R.aktive(zustand.eintraege)) if (e.schule && !s.includes(e.schule)) s.push(e.schule);
    return s;
  }

  /** Auswahlliste für die Schule */
  function fuelleAuswahl(sel, wert) {
    const namen = zustand.einst.schulen.slice();
    if (wert && !namen.includes(wert)) namen.push(wert);
    sel.innerHTML = '<option value="">– ohne Schule –</option>' +
      namen.map((n) => '<option value="' + esc(n) + '">' + esc(n) + '</option>').join('') +
      '<option value="' + NEU + '">+ Neue Schule …</option>';
    sel.value = wert || '';
    sel.dataset.vorher = sel.value;
  }

  /** Tätigkeiten als Ankreuz-Knöpfe (mehrere wählbar) */
  function fuelleChips(box, gewaehlt) {
    gewaehlt = gewaehlt || [];
    const liste = sichtbareTaet().map((t) => ({ name: t.name, bereich: bereichVon(t) }));
    for (const g of gewaehlt) {
      // ausgeblendete oder alte Tätigkeiten eines Eintrags trotzdem zeigen
      if (!liste.some((x) => x.name === g)) liste.push({ name: g, bereich: bereichVon({ name: g }) });
    }
    const chip = (n) => '<label class="chip"><input type="checkbox" value="' + esc(n) + '"' +
      (gewaehlt.includes(n) ? ' checked' : '') + '><span><span class="chip-text">' +
      esc(n).replace(/\//g, '/<wbr>').replace(/\b([A-ZÄÖÜ])-/g, '$1\u2011') + '</span></span></label>';
    box.innerHTML = BEREICHE.map(([id, titel]) => {
      const namen = liste.filter((x) => x.bereich === id).map((x) => x.name).sort(abc);
      if (!namen.length) return '';
      return '<div class="chip-gruppe" role="group" aria-label="' + esc(titel) + '">' +
        '<p class="chip-titel" aria-hidden="true">' + esc(titel) + '</p>' +
        '<div class="chip-raster">' + namen.map(chip).join('') + '</div></div>';
    }).join('') +
      '<button type="button" class="chip-neu">+ Eigene Tätigkeit …</button>';
  }
  function leseChips(box) {
    return $$('input:checked', box).map((i) => i.value);
  }

  function alleAuswahlenAuffrischen() {
    for (const sel of $$('select[data-auswahl]')) fuelleAuswahl(sel, sel.dataset.vorher || '');
    for (const box of $$('.chips[data-auswahl]')) fuelleChips(box, leseChips(box));
  }

  /** Eingabezeile für einen neuen Namen zeigen. fertigMit(name) wird nach dem Hinzufügen aufgerufen. */
  function neuEingabe(behaelter, istSchule, zurueck, fertigMit) {
    behaelter.hidden = false;
    behaelter.classList.toggle('mit-bereich', !istSchule);
    behaelter.innerHTML =
      '<label class="neu-name-feld">' + (istSchule ? 'Name der neuen Schule' : 'Name der neuen Tätigkeit') +
      ' <input type="text" class="neu-name" autocomplete="off" maxlength="80"></label>' +
      (istSchule ? '' : '<label class="neu-bereich-feld">Bereich <select class="neu-bereich">' + bereichOptionen('sonstiges') + '</select></label>') +
      '<button type="button" class="knopf neu-ok">Hinzufügen</button>' +
      '<button type="button" class="knopf leise neu-abbr" aria-label="Abbrechen">✕</button>';
    const eingabe = $('.neu-name', behaelter);
    eingabe.focus();
    const schliessen = () => { behaelter.hidden = true; behaelter.innerHTML = ''; };
    $('.neu-abbr', behaelter).onclick = () => { schliessen(); if (zurueck) zurueck.focus(); };
    const ok = async () => {
      const name = eingabe.value.trim().replace(/\s+/g, ' ');
      if (!name) { eingabe.focus(); return; }
      const neuerName = istSchule ? await schuleHinzu(name) : await taetHinzu(name, $('.neu-bereich', behaelter).value);
      if (!neuerName) return;
      alleAuswahlenAuffrischen();
      fertigMit(neuerName);
      schliessen();
    };
    $('.neu-ok', behaelter).onclick = ok;
    eingabe.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ok(); } });
  }

  /** "+ Neue Schule …" in der Schul-Auswahl */
  function bindeNeu(sel, behaelter) {
    sel.addEventListener('change', () => {
      if (sel.value !== NEU) { sel.dataset.vorher = sel.value; return; }
      sel.value = sel.dataset.vorher || '';
      neuEingabe(behaelter, true, sel, (name) => { fuelleAuswahl(sel, name); sel.focus(); });
    });
  }
  /** "+ Eigene Tätigkeit …" bei den Ankreuz-Knöpfen */
  function bindeChipNeu(box, behaelter) {
    box.addEventListener('click', (ev) => {
      if (!ev.target.closest('.chip-neu')) return;
      neuEingabe(behaelter, false, box, (name) => {
        const gew = leseChips(box);
        if (!gew.includes(name)) gew.push(name);
        fuelleChips(box, gew);
      });
    });
  }

  function chipsHTML(id, titel) {
    return '<fieldset class="feld"><legend>' + (titel || 'Tätigkeiten') +
      ' <span class="hilfe">(eine oder mehrere)</span></legend>' +
      '<div class="chips" id="' + id + '" data-auswahl="taetigkeiten" role="group"></div></fieldset>';
  }

  async function schuleHinzu(name) {
    const vorhanden = zustand.einst.schulen.find((s) => s.toLowerCase() === name.toLowerCase());
    if (vorhanden) return vorhanden;
    const ok = await einstSpeichern(Object.assign({}, zustand.einst, { schulen: zustand.einst.schulen.concat(name) }));
    if (ok) { renderSchulenListe(); alleAuswahlenAuffrischen(); }
    return ok ? name : null;
  }
  async function taetHinzu(name, bereich) {
    const vorhanden = zustand.taetigkeiten.find((t) => !t.geloescht && t.name.toLowerCase() === name.toLowerCase());
    if (vorhanden) {
      if (vorhanden.ausgeblendet) await taetSpeichern([Object.assign({}, vorhanden, { ausgeblendet: false })]);
      renderTaetListe();
      return vorhanden.name;
    }
    const max = zustand.taetigkeiten.reduce((m, t) => Math.max(m, t.reihenfolge || 0), 0);
    const ok = await taetSpeichern([{ id: R.neueId(), name, bereich: bereich || 'sonstiges', reihenfolge: max + 10, ausgeblendet: false, geaendertAm: '' }]);
    if (ok) { renderTaetListe(); alleAuswahlenAuffrischen(); }
    return ok ? name : null;
  }

  function ustdOptionen(wert) {
    let h = '<option value="">– keine –</option>';
    for (let i = 1; i <= 10; i++) {
      h += '<option value="' + i + '"' + (Number(wert) === i ? ' selected' : '') + '>' + i + '. Stunde</option>';
    }
    return h;
  }

  /* ================= Eintrags-Formular (Nachtragen und Bearbeiten) ================= */

  function formularHTML(p) {
    return (p === 'nt' ? '<div class="vorlagen-leiste" id="nt-vorlagen" data-vorlagen="nt" hidden></div>' : '') +
      '<label>Schule <select id="' + p + '-schule" data-auswahl="schule"></select></label>' +
      '<div class="neu-zeile" id="' + p + '-sneu" hidden></div>' +
      chipsHTML(p + '-taet') +
      '<div class="neu-zeile" id="' + p + '-neu" hidden></div>' +
      '<label>Datum <input type="date" id="' + p + '-datum"></label>' +
      '<div class="umschalter" role="radiogroup" aria-label="Art der Zeitangabe">' +
      '  <label><input type="radio" name="' + p + '-art" value="vonbis" checked><span>von–bis</span></label>' +
      '  <label><input type="radio" name="' + p + '-art" value="dauer"><span>Dauer</span></label>' +
      '</div>' +
      '<div id="' + p + '-vonbis">' +
      '  <div class="felder2">' +
      '    <div class="zeitfeld"><label>von <input type="time" id="' + p + '-von"></label>' +
      '      <button type="button" class="knopf jetzt" data-jetzt="' + p + '-von">Jetzt</button></div>' +
      '    <div class="zeitfeld"><label>bis <input type="time" id="' + p + '-bis"></label>' +
      '      <button type="button" class="knopf jetzt" data-jetzt="' + p + '-bis">Jetzt</button></div>' +
      '  </div>' +
      '  <label>Pause in Minuten <span class="hilfe">(optional)</span>' +
      '    <input type="text" inputmode="numeric" id="' + p + '-pause" placeholder="0" autocomplete="off"></label>' +
      '</div>' +
      '<div id="' + p + '-dauer" hidden>' +
      '  <div class="zeitzeile">' +
      '    <label>Stunden <input type="text" inputmode="numeric" id="' + p + '-h" placeholder="0" autocomplete="off"></label>' +
      '    <label>Minuten <input type="text" inputmode="numeric" id="' + p + '-min" placeholder="0" autocomplete="off"></label>' +
      '  </div>' +
      '</div>' +
      '<details id="' + p + '-mehr"><summary>Unterrichtsstunde und Notiz (optional)</summary>' +
      '  <label>Unterrichtsstunde <select id="' + p + '-ustd">' + ustdOptionen(null) + '</select></label>' +
      '  <label>Notiz <textarea id="' + p + '-notiz" maxlength="500" placeholder="Kürzel, z. B. A. B. – keine vollen Namen"></textarea></label>' +
      '</details>' +
      '<p class="meldung" id="' + p + '-meldung" role="alert" hidden></p>';
  }

  function formularArt(p, art) {
    if (art) {
      for (const r of $$('input[name="' + p + '-art"]')) r.checked = r.value === art;
    }
    const a = ($('input[name="' + p + '-art"]:checked') || {}).value || 'vonbis';
    $('#' + p + '-vonbis').hidden = a !== 'vonbis';
    $('#' + p + '-dauer').hidden = a !== 'dauer';
    return a;
  }

  function formularBinden(p) {
    fuelleAuswahl($('#' + p + '-schule'), '');
    fuelleChips($('#' + p + '-taet'), []);
    bindeNeu($('#' + p + '-schule'), $('#' + p + '-sneu'));
    bindeChipNeu($('#' + p + '-taet'), $('#' + p + '-neu'));
    for (const r of $$('input[name="' + p + '-art"]')) r.addEventListener('change', () => formularArt(p));
    for (const b of $$('[data-jetzt^="' + p + '-"]')) {
      b.addEventListener('click', () => {
        $('#' + b.dataset.jetzt).value = jetztZeit();
        if (!$('#' + p + '-datum').value) $('#' + p + '-datum').value = heute();
      });
    }
  }

  function formularSetzen(p, e) {
    fuelleAuswahl($('#' + p + '-schule'), e.schule || '');
    fuelleChips($('#' + p + '-taet'), R.taetigkeitenVon(e));
    $('#' + p + '-datum').value = e.datum || heute();
    const mitZeit = !!(e.von && e.bis);
    formularArt(p, mitZeit || !e.dauer ? 'vonbis' : 'dauer');
    $('#' + p + '-von').value = e.von || '';
    $('#' + p + '-bis').value = e.bis || '';
    $('#' + p + '-pause').value = e.pausenMinuten ? String(e.pausenMinuten) : '';
    $('#' + p + '-h').value = !mitZeit && e.dauer ? String(Math.floor(e.dauer / 60)) : '';
    $('#' + p + '-min').value = !mitZeit && e.dauer ? String(e.dauer % 60) : '';
    $('#' + p + '-ustd').value = e.ustd ? String(e.ustd) : '';
    $('#' + p + '-notiz').value = e.notiz || '';
    $('#' + p + '-mehr').open = !!(e.ustd || e.notiz);
    $('#' + p + '-meldung').hidden = true;
  }

  /** Liest das Formular. Rückgabe: Daten-Objekt oder null (Fehler wird angezeigt). */
  function formularLesen(p, original) {
    const meldung = $('#' + p + '-meldung');
    const fehlerZeigen = (text, feld) => {
      meldung.textContent = text;
      meldung.hidden = false;
      if (feld) $('#' + p + '-' + feld).focus();
      return null;
    };
    meldung.hidden = true;
    const d = {
      schule: $('#' + p + '-schule').value === NEU ? '' : $('#' + p + '-schule').value,
      taetigkeiten: leseChips($('#' + p + '-taet')),
      datum: $('#' + p + '-datum').value,
      ustd: $('#' + p + '-ustd').value ? Number($('#' + p + '-ustd').value) : null,
      notiz: $('#' + p + '-notiz').value.trim(),
    };
    if (!d.taetigkeiten.length) {
      fehlerZeigen('Bitte mindestens eine Tätigkeit wählen.');
      const erstes = $('#' + p + '-taet input');
      if (erstes) erstes.focus();
      return null;
    }
    d.taetigkeit = d.taetigkeiten.join(', ');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.datum)) return fehlerZeigen('Bitte ein Datum eintragen.', 'datum');
    if (formularArt(p) === 'vonbis') {
      d.von = $('#' + p + '-von').value;
      d.bis = $('#' + p + '-bis').value;
      if (!d.von) return fehlerZeigen('Bitte „von“ eintragen.', 'von');
      if (!d.bis) return fehlerZeigen('Bitte „bis“ eintragen.', 'bis');
      const pauseText = $('#' + p + '-pause').value;
      d.pausenMinuten = pauseText.trim() === '' ? 0 : ganzeZahl(pauseText);
      if (d.pausenMinuten === null || d.pausenMinuten < 0) return fehlerZeigen('Die Pause bitte als ganze Minuten eintragen.', 'pause');
      const unveraendert = original && original.von === d.von && original.bis === d.bis;
      if (d.bis <= d.von && !unveraendert) {
        return fehlerZeigen('„bis“ muss nach „von“ liegen. Über Mitternacht bitte zwei Einträge anlegen.', 'bis');
      }
      d.dauer = R.dauerAusVonBis(d.von, d.bis, d.pausenMinuten);
      if (d.dauer <= 0) return fehlerZeigen('Die Pause ist länger als die Arbeitszeit.', 'pause');
    } else {
      const ht = $('#' + p + '-h').value, mt = $('#' + p + '-min').value;
      const h = ht.trim() === '' ? 0 : R.leseZahl(ht);
      const m = mt.trim() === '' ? 0 : ganzeZahl(mt);
      if (h === null || h < 0 || m === null || m < 0) return fehlerZeigen('Bitte Stunden und Minuten als Zahlen eintragen.', 'h');
      d.dauer = Math.round(h * 60) + m;
      if (d.dauer <= 0) return fehlerZeigen('Bitte eine Dauer eintragen, z. B. 1 h 30 min.', 'h');
      if (d.dauer > 24 * 60) return fehlerZeigen('Die Dauer ist länger als ein Tag.', 'h');
      d.von = '';
      d.bis = '';
      d.pausenMinuten = 0;
    }
    return d;
  }

  /* ================= Erfassen: Nachtragen ================= */

  function nachtragenAufbauen() {
    const form = $('#nachtragen');
    form.innerHTML = formularHTML('nt') +
      '<button type="submit" class="knopf gross primaer" id="nt-speichern">Eintrag speichern</button>' +
      '<button type="button" class="knopf leise breit" id="nt-kopieren">Letzten Eintrag kopieren</button>';
    formularBinden('nt');
    $('#nt-datum').value = heute();
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const d = formularLesen('nt');
      if (!d) return;
      const e = neuerEintrag(Object.assign(d, { quelle: 'nachgetragen' }, zustand.ntVorlage ? { vorlage: zustand.ntVorlage } : {}));
      zustand.ntVorlage = '';
      if (!(await eintraegeSpeichern([e]))) return;
      geraetSpeichern({ zuletztSchule: e.schule });
      toast('Gespeichert: ' + R.taetigkeitText(e) + ', ' + R.fmtStunden(e.dauer));
      for (const id of ['nt-von', 'nt-bis', 'nt-pause', 'nt-h', 'nt-min', 'nt-notiz']) $('#' + id).value = '';
      $('#nt-ustd').value = '';
      renderAlles();
    });
    $('#nt-kopieren').addEventListener('click', () => {
      const letzter = R.aktive(zustand.eintraege).slice()
        .sort((a, b) => String(b.erstelltAm).localeCompare(String(a.erstelltAm)))[0];
      if (!letzter) { toast('Es gibt noch keinen Eintrag zum Kopieren.', 'fehler'); return; }
      formularSetzen('nt', Object.assign({}, letzter, { datum: heute() }));
      toast('Letzter Eintrag übernommen – bitte prüfen und speichern.');
      $('#nt-schule').focus();
    });
  }

  /* ================= Eintrag bearbeiten ================= */

  async function bearbeiten(id) {
    const e = zustand.eintraege.find((x) => x.id === id);
    if (!e) return;
    const quelle = e.quelle === 'stoppuhr' ? 'Mit der Stoppuhr erfasst.' : 'Nachgetragen.';
    const ergebnis = await dialog({
      titel: 'Eintrag bearbeiten',
      html: formularHTML('be') + '<p class="leise">' + quelle + '</p>',
      beimOeffnen: () => { formularBinden('be'); formularSetzen('be', e); },
      knoepfe: [
        {
          text: 'Speichern', art: 'primaer', id: 'be-speichern',
          aktion: async () => {
            const d = formularLesen('be', e);
            if (!d) return false;
            const neu = Object.assign({}, e, d);
            if (!(await eintraegeSpeichern([neu]))) return false;
            toast('Änderung gespeichert.');
            return true;
          },
        },
        {
          text: 'Löschen', art: 'gefahr', id: 'be-loeschen',
          aktion: async (knopf) => {
            if (!knopf.dataset.scharf) {
              knopf.dataset.scharf = '1';
              knopf.textContent = 'Wirklich löschen?';
              const m = $('#be-meldung');
              m.textContent = 'Soll dieser Eintrag wirklich gelöscht werden? Zum Bestätigen noch einmal auf „Wirklich löschen?“ tippen.';
              m.hidden = false;
              knopf.focus();
              return false;
            }
            if (!(await eintraegeSpeichern([Object.assign({}, e, { geloescht: true })]))) return false;
            toast('Eintrag gelöscht.');
            return true;
          },
        },
        {
          text: 'Als Vorlage speichern', art: 'leise', id: 'be-vorlage',
          aktion: () => {
            const taet = leseChips($('#be-taet'));
            const mitZeit = formularArt('be') === 'vonbis';
            return { alsVorlage: {
              name: taet.join(', ').slice(0, 60),
              schule: $('#be-schule').value === NEU ? '' : $('#be-schule').value,
              taetigkeiten: taet,
              von: mitZeit ? $('#be-von').value : '',
              bis: mitZeit ? $('#be-bis').value : '',
              wochentag: R.wochentag($('#be-datum').value || e.datum),
            } };
          },
        },
        { text: 'Abbrechen', art: 'leise', wert: null },
      ],
    });
    renderAlles();
    if (ergebnis && ergebnis.alsVorlage) await vorlageDialog(ergebnis.alsVorlage);
  }

  /* ================= Vorlagen für wiederkehrende Tätigkeiten ================= */

  const WOCHENTAG_NAMEN = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

  function vorlagen() {
    return Array.isArray(zustand.einst.vorlagen) ? zustand.einst.vorlagen : [];
  }
  function vorlagenSpeichern(liste) {
    return einstSpeichern(Object.assign({}, zustand.einst, { vorlagen: liste }));
  }
  function vorlageZeit(v) {
    return v.von && v.bis ? R.fmtZeit(v.von) + '–' + R.fmtZeit(v.bis) : '';
  }
  function vorlageText(v) {
    return [
      Number.isInteger(v.wochentag) ? 'jeden ' + WOCHENTAG_NAMEN[v.wochentag] : '',
      vorlageZeit(v), v.schule, (v.taetigkeiten || []).join(', '),
    ].filter(Boolean).join(' · ');
  }

  /** Knöpfe „Vorlage übernehmen“ über Nachtragen und Stoppuhr */
  function renderVorlagenLeisten() {
    const l = vorlagen();
    for (const box of $$('[data-vorlagen]')) {
      box.hidden = !l.length;
      box.innerHTML = l.length ? '<p class="chip-titel">Vorlage übernehmen</p><div class="vorlagen-knoepfe">' +
        l.map((v) => '<button type="button" class="knopf klein vorlage-knopf" data-vorlage="' + esc(v.id) + '">' +
          esc(v.name) + '</button>').join('') + '</div>' : '';
    }
  }

  /** Füllt Nachtragen (p = 'nt') oder Stoppuhr (p = 'uhr') mit einer Vorlage */
  function vorlageAnwenden(p, v) {
    fuelleAuswahl($('#' + p + '-schule'), v.schule || '');
    fuelleChips($('#' + p + '-taet'), v.taetigkeiten || []);
    if (p === 'nt') {
      if (v.von && v.bis) {
        formularArt('nt', 'vonbis');
        $('#nt-von').value = v.von;
        $('#nt-bis').value = v.bis;
      }
      zustand.ntVorlage = v.id;
      toast('Vorlage „' + v.name + '“ übernommen – Datum prüfen und speichern.');
    } else {
      zustand.uhrVorlage = v.id;
      toast('Vorlage „' + v.name + '“ übernommen – jetzt Start tippen.');
    }
  }

  /** Offene Vorschläge an einem Tag: Vorlagen mit diesem Wochentag, noch nicht erledigt. */
  function vorschlaegeFuer(datum) {
    if (datum > heute()) return [];
    const w = R.isoWoche(datum);
    const a = R.ausnahmenMap(zustand.ausnahmen).get(R.wochenId(w.jahr, w.kw));
    if (a && a.sollStunden === 0) return []; // Ferienwoche o. Ä.
    const wt = R.wochentag(datum);
    const amTag = R.aktive(zustand.eintraege).filter((e) => e.datum === datum);
    return vorlagen().filter((v) => v.wochentag === wt && (v.ab || '') <= datum &&
      !(v.ausgelassen || []).includes(datum) &&
      !amTag.some((e) => e.vorlage === v.id || (v.von && e.von === v.von)));
  }
  function vorschlagZeilen(datum) {
    return vorschlaegeFuer(datum).map((v) => '<li class="vorschlag">' +
      '<span class="vs-text"><small>Vorschlag</small>' + esc([vorlageZeit(v), v.name].filter(Boolean).join(' ')) + '</span>' +
      '<span class="vs-knoepfe">' +
      '<button type="button" class="knopf klein primaer" data-vs-ok="' + esc(v.id) + '" data-datum="' + datum + '">Übernehmen</button>' +
      '<button type="button" class="knopf klein leise" data-vs-weg="' + esc(v.id) + '" data-datum="' + datum + '"' +
      ' aria-label="' + esc(v.name) + ' ist ausgefallen">Ausgefallen</button></span></li>').join('');
  }

  async function vorschlagUebernehmen(id, datum, ausWoche) {
    const v = vorlagen().find((x) => x.id === id);
    if (!v) return;
    if (!(v.von && v.bis)) {
      // ohne Uhrzeit: Nachtragen mit Vorlage öffnen
      nachtragenAm(datum, ausWoche);
      vorlageAnwenden('nt', v);
      return;
    }
    const taet = (v.taetigkeiten || []).slice();
    const e = neuerEintrag({
      datum, von: v.von, bis: v.bis, dauer: R.dauerAusVonBis(v.von, v.bis, 0), schule: v.schule || '',
      taetigkeiten: taet, taetigkeit: taet.join(', '), vorlage: v.id,
    });
    if (await eintraegeSpeichern([e])) {
      toast('Übernommen: ' + v.name + ', ' + R.fmtStunden(e.dauer));
      renderAlles();
    }
  }
  async function vorschlagAusgefallen(id, datum) {
    const liste = vorlagen().map((v) => (v.id !== id ? v
      : Object.assign({}, v, { ausgelassen: (v.ausgelassen || []).concat(datum).slice(-200) })));
    if (await vorlagenSpeichern(liste)) {
      toast('Vorschlag ausgeblendet.');
      renderAlles();
    }
  }

  /** Dialog: Vorlage anlegen oder ändern (v = vorhandene Vorlage oder Vorbelegung) */
  async function vorlageDialog(v) {
    const neu = !v.id;
    const tagOpt = '<option value="">– kein fester Tag –</option>' + WOCHENTAG_NAMEN.map((n, i) =>
      '<option value="' + i + '"' + (v.wochentag === i ? ' selected' : '') + '>jeden ' + n + '</option>').join('');
    const r = await dialog({
      titel: neu ? 'Neue Vorlage' : 'Vorlage ändern',
      html: '<label>Name der Vorlage <input type="text" id="vd-name" maxlength="60" autocomplete="off" value="' +
          esc(v.name || '') + '" placeholder="z. B. MSD-Team"></label>' +
        '<label>Schule <select id="vd-schule" data-auswahl="schule"></select></label>' +
        '<div class="neu-zeile" id="vd-sneu" hidden></div>' +
        chipsHTML('vd-taet') +
        '<div class="neu-zeile" id="vd-neu" hidden></div>' +
        '<div class="felder2"><label>von <span class="hilfe">(optional)</span><input type="time" id="vd-von" value="' + esc(v.von || '') + '"></label>' +
        '<label>bis <input type="time" id="vd-bis" value="' + esc(v.bis || '') + '"></label></div>' +
        '<label>Wochentag <span class="hilfe">(für Vorschläge)</span><select id="vd-tag">' + tagOpt + '</select></label>' +
        '<p class="leise">Mit Wochentag erscheint an diesem Tag unter „Heute“ und in der Woche ein Vorschlag. ' +
        'Ein Tipp auf „Übernehmen“ legt den Eintrag an.</p>' +
        '<p class="meldung" id="vd-meldung" role="alert" hidden></p>',
      beimOeffnen: () => {
        fuelleAuswahl($('#vd-schule'), v.schule || '');
        fuelleChips($('#vd-taet'), v.taetigkeiten || []);
        bindeNeu($('#vd-schule'), $('#vd-sneu'));
        bindeChipNeu($('#vd-taet'), $('#vd-neu'));
      },
      knoepfe: [
        {
          text: 'Speichern', art: 'primaer', id: 'vd-ok',
          aktion: () => {
            const fehler = (text, feld) => {
              const m = $('#vd-meldung');
              m.textContent = text;
              m.hidden = false;
              if (feld) $('#' + feld).focus();
              return false;
            };
            const name = $('#vd-name').value.trim().replace(/\s+/g, ' ');
            const taet = leseChips($('#vd-taet'));
            const von = $('#vd-von').value, bis = $('#vd-bis').value;
            if (!name) return fehler('Bitte einen Namen für die Vorlage eintragen.', 'vd-name');
            if (!taet.length) return fehler('Bitte mindestens eine Tätigkeit wählen.');
            if (!!von !== !!bis) return fehler('Bitte „von“ und „bis“ beide eintragen oder beide leer lassen.', von ? 'vd-bis' : 'vd-von');
            if (von && bis <= von && bis !== '00:00') return fehler('„bis“ muss nach „von“ liegen.', 'vd-bis');
            const tag = $('#vd-tag').value;
            return {
              name, taetigkeiten: taet, von, bis,
              schule: $('#vd-schule').value === NEU ? '' : $('#vd-schule').value,
              wochentag: tag === '' ? null : Number(tag),
            };
          },
        },
        { text: 'Abbrechen', art: 'leise', wert: null },
      ],
    });
    if (!r) return;
    const liste = vorlagen().slice();
    const fertig = Object.assign({ id: R.neueId(), ab: R.montagVon(heute()), ausgelassen: [] }, v, r);
    const i = liste.findIndex((x) => x.id === fertig.id);
    if (i >= 0) liste[i] = fertig;
    else liste.push(fertig);
    if (await vorlagenSpeichern(liste)) {
      toast(neu ? 'Vorlage „' + fertig.name + '“ gespeichert.' : 'Vorlage geändert.');
      renderVorlagenListe();
      renderAlles();
    }
  }

  function renderVorlagenListe() {
    const ul = $('#vorlagen-liste');
    if (!ul) return;
    const l = vorlagen();
    ul.innerHTML = l.length ? l.map((v) => '<li data-vl-id="' + esc(v.id) + '">' +
      '<span class="name">' + esc(v.name) + '<small>' + esc(vorlageText(v)) + '</small></span>' +
      '<button type="button" class="knopf" data-vl="aendern" aria-label="Vorlage ' + esc(v.name) + ' ändern">Ändern</button>' +
      '<button type="button" class="knopf gefahr" data-vl="loeschen" aria-label="Vorlage ' + esc(v.name) + ' löschen">Löschen</button></li>').join('')
      : '<li class="leer">Noch keine Vorlagen.</li>';
  }

  async function vorlageAktion(ev) {
    const knopf = ev.target.closest('[data-vl]');
    if (!knopf) return;
    const id = knopf.closest('[data-vl-id]').dataset.vlId;
    const v = vorlagen().find((x) => x.id === id);
    if (!v) return;
    if (knopf.dataset.vl === 'aendern') { await vorlageDialog(v); return; }
    const ja = await dialog({
      titel: 'Vorlage löschen?',
      html: '<p>Die Vorlage <strong>' + esc(v.name) + '</strong> wird gelöscht. Einträge, die du damit angelegt hast, bleiben erhalten.</p>',
      knoepfe: [
        { text: 'Löschen', art: 'gefahr', wert: true, id: 'vl-loeschen-ok' },
        { text: 'Abbrechen', art: 'leise', wert: null },
      ],
    });
    if (!ja) return;
    if (await vorlagenSpeichern(vorlagen().filter((x) => x.id !== id))) {
      toast('Vorlage gelöscht.');
      renderVorlagenListe();
      renderAlles();
    }
  }

  function eintragZeile(e) {
    const zeit = e.von && e.bis ? R.fmtZeit(e.von) + '–' + R.fmtZeit(e.bis) : 'ohne Uhrzeit';
    const ustd = e.ustd ? ' (' + e.ustd + '. Std.)' : '';
    const zusatz = [e.schule, e.pausenMinuten ? 'Pause ' + e.pausenMinuten + ' min' : '', e.notiz]
      .filter(Boolean).join(' · ');
    return '<li><button type="button" class="eintrag" data-id="' + esc(e.id) + '">' +
      '<span class="zeit">' + zeit + '</span>' +
      '<span class="was">' + esc(R.taetigkeitText(e)) + ustd + (zusatz ? '<small>' + esc(zusatz) + '</small>' : '') + '</span>' +
      '<span class="dauer">' + R.fmtStunden(e.dauer) + '</span></button></li>';
  }

  /* ================= Stoppuhr ================= */

  async function uhrSpeichern(uhr, weitere) {
    const ok = await speichere([{ bereich: 'werte', schluessel: 'stoppuhr', daten: uhr }].concat(weitere || []));
    if (ok) zustand.uhr = uhr;
    return ok;
  }

  async function uhrStart() {
    const taet = leseChips($('#uhr-taet'));
    if (!taet.length) {
      toast('Bitte zuerst mindestens eine Tätigkeit wählen.', 'fehler');
      const erstes = $('#uhr-taet input');
      if (erstes) erstes.focus();
      return;
    }
    const schule = $('#uhr-schule').value === NEU ? '' : $('#uhr-schule').value;
    const vorlage = zustand.uhrVorlage || '';
    zustand.uhrVorlage = '';
    if (await uhrSpeichern({ schule, taetigkeiten: taet, taetigkeit: taet.join(', '), vorlage, start: jetzt(), pausen: [], bestaetigtAm: 0 })) {
      geraetSpeichern({ zuletztSchule: schule });
      renderUhr();
    }
  }

  async function uhrPause() {
    const uhr = JSON.parse(JSON.stringify(zustand.uhr));
    if (R.istPausiert(uhr)) uhr.pausen[uhr.pausen.length - 1].ende = jetzt();
    else uhr.pausen.push({ beginn: jetzt(), ende: null });
    await uhrSpeichern(uhr);
    renderUhr();
  }

  /** Beendet die Stoppuhr zum Zeitpunkt "ende" und speichert den Eintrag (in einer Transaktion). */
  async function uhrBeenden(ende, zusatz, folgeUhr) {
    const uhr = zustand.uhr;
    const e = neuerEintrag(Object.assign(R.eintragAusUhr(uhr, ende), uhr.vorlage ? { vorlage: uhr.vorlage } : {}, zusatz || {}));
    const uhrAenderung = { bereich: 'werte', schluessel: 'stoppuhr', daten: folgeUhr || null };
    if (!(await eintraegeSpeichern([e], [uhrAenderung]))) return null;
    zustand.uhr = folgeUhr || null;
    return e;
  }

  async function uhrEnde(ende) {
    const e = await uhrBeenden(ende || jetzt());
    if (!e) return;
    renderAlles();
    await notizNachfragen(e);
  }

  async function notizNachfragen(e) {
    const zeit = e.von && e.bis ? R.fmtZeit(e.von) + '–' + R.fmtUhr(e.bis) : '';
    await dialog({
      titel: 'Gespeichert',
      html: '<p><strong>' + esc(R.taetigkeitText(e)) + '</strong><br>' + tagText(e.datum, true) + ', ' + zeit +
        ' · ' + R.fmtStunden(e.dauer) + '</p>' +
        '<p class="leise">Möchtest du noch etwas ergänzen? Du kannst das auch überspringen.</p>' +
        '<label>Unterrichtsstunde <select id="nn-ustd">' + ustdOptionen(e.ustd) + '</select></label>' +
        '<label>Notiz <textarea id="nn-notiz" maxlength="500" placeholder="Kürzel, z. B. A. B. – keine vollen Namen">' +
        esc(e.notiz) + '</textarea></label>',
      knoepfe: [
        {
          text: 'Ergänzen', art: 'primaer', id: 'nn-speichern',
          aktion: async () => {
            const ustd = $('#nn-ustd').value ? Number($('#nn-ustd').value) : null;
            const notiz = $('#nn-notiz').value.trim();
            if (ustd !== e.ustd || notiz !== e.notiz) {
              const aktuell = zustand.eintraege.find((x) => x.id === e.id) || e;
              await eintraegeSpeichern([Object.assign({}, aktuell, { ustd, notiz })]);
            }
            return true;
          },
        },
        { text: 'Überspringen', art: 'leise', wert: null, id: 'nn-ueberspringen' },
      ],
    });
    renderAlles();
  }

  async function uhrWechseln() {
    const uhr = zustand.uhr;
    await dialog({
      titel: 'Tätigkeit wechseln',
      html: '<p class="leise">„' + esc(R.taetigkeitText(uhr)) + '“ wird jetzt beendet und gespeichert. ' +
        'Die neue Tätigkeit startet sofort.</p>' +
        '<label>Schule <select id="ws-schule" data-auswahl="schule"></select></label>' +
        '<div class="neu-zeile" id="ws-sneu" hidden></div>' +
        chipsHTML('ws-taet', 'Neue Tätigkeiten') +
        '<div class="neu-zeile" id="ws-neu" hidden></div>' +
        '<details><summary>Zur beendeten Tätigkeit ergänzen (optional)</summary>' +
        '<label>Unterrichtsstunde <select id="ws-ustd">' + ustdOptionen(null) + '</select></label>' +
        '<label>Notiz <textarea id="ws-notiz" maxlength="500" placeholder="Kürzel, z. B. A. B. – keine vollen Namen"></textarea></label>' +
        '</details><p class="meldung" id="ws-meldung" role="alert" hidden></p>',
      beimOeffnen: () => {
        fuelleAuswahl($('#ws-schule'), uhr.schule);
        fuelleChips($('#ws-taet'), []);
        bindeNeu($('#ws-schule'), $('#ws-sneu'));
        bindeChipNeu($('#ws-taet'), $('#ws-neu'));
      },
      knoepfe: [
        {
          text: 'Wechseln', art: 'primaer', id: 'ws-ok',
          aktion: async () => {
            const taet = leseChips($('#ws-taet'));
            if (!taet.length) {
              $('#ws-meldung').textContent = 'Bitte mindestens eine neue Tätigkeit wählen.';
              $('#ws-meldung').hidden = false;
              return false;
            }
            const schule = $('#ws-schule').value === NEU ? '' : $('#ws-schule').value;
            const t = jetzt();
            const zusatz = {
              ustd: $('#ws-ustd').value ? Number($('#ws-ustd').value) : null,
              notiz: $('#ws-notiz').value.trim(),
            };
            const folge = { schule, taetigkeiten: taet, taetigkeit: taet.join(', '), start: t, pausen: [], bestaetigtAm: 0 };
            const e = await uhrBeenden(t, zusatz, folge);
            if (!e) return false;
            geraetSpeichern({ zuletztSchule: schule });
            toast('Gespeichert: ' + R.taetigkeitText(e) + ' (' + R.fmtStunden(e.dauer) + '). Jetzt läuft: ' + taet.join(', '));
            return true;
          },
        },
        { text: 'Abbrechen', art: 'leise', wert: null },
      ],
    });
    renderAlles();
  }

  let nachfrageOffen = false;
  async function nachfragePruefen() {
    const uhr = zustand.uhr;
    if (!uhr || nachfrageOffen || !R.sollNachfragen(uhr, jetzt())) return;
    nachfrageOffen = true;
    try {
      const wahl = await dialog({
        titel: 'Läuft das noch?',
        html: '<p>Die Stoppuhr für <strong>' + esc(R.taetigkeitText(uhr)) + '</strong> läuft seit ' +
          esc(zeitpunktText(uhr.start)) + '.</p><p>Vielleicht wurde nur vergessen, sie zu stoppen?</p>',
        knoepfe: [
          { text: 'Ja, weiter', art: 'primaer', wert: 'weiter', id: 'nf-weiter' },
          { text: 'Endzeit eintragen', wert: 'ende', id: 'nf-ende' },
        ],
      });
      if (wahl === 'weiter') {
        await uhrSpeichern(Object.assign({}, zustand.uhr, { bestaetigtAm: jetzt() }));
      } else if (wahl === 'ende') {
        await endzeitEintragen();
      }
    } finally {
      nachfrageOffen = false;
    }
    renderAlles();
  }

  async function endzeitEintragen() {
    const uhr = zustand.uhr;
    const start = R.datumZeit(uhr.start);
    const ende = await dialog({
      titel: 'Endzeit eintragen',
      html: '<p>Start: ' + esc(zeitpunktText(uhr.start)) + '</p>' +
        '<div class="felder2"><label>Datum <input type="date" id="ez-datum" value="' + start.datum + '"></label>' +
        '<label>Endzeit <input type="time" id="ez-zeit"></label></div>' +
        '<p class="meldung" id="ez-meldung" role="alert" hidden></p>',
      knoepfe: [
        {
          text: 'Speichern', art: 'primaer', id: 'ez-ok',
          aktion: () => {
            const d = $('#ez-datum').value, z = $('#ez-zeit').value;
            const m = $('#ez-meldung');
            const zeige = (t) => { m.textContent = t; m.hidden = false; return false; };
            if (!d || !z) return zeige('Bitte Datum und Endzeit eintragen.');
            const ms = R.zuDate(d).getTime() + R.zeitZuMin(z) * 60000;
            if (ms <= uhr.start) return zeige('Die Endzeit muss nach dem Start liegen.');
            if (ms > jetzt()) return zeige('Die Endzeit darf nicht in der Zukunft liegen.');
            if (ms - uhr.start > 24 * 3600e3) return zeige('Bitte eine Endzeit innerhalb von 24 Stunden nach dem Start eintragen.');
            return ms;
          },
        },
        { text: 'Abbrechen', art: 'leise', wert: null },
      ],
    });
    if (ende) await uhrEnde(ende);
  }

  /* ================= Anzeigen ================= */

  function renderUhr() {
    const uhr = zustand.uhr;
    $('#uhr-bereit').hidden = !!uhr;
    $('#uhr-laeuft').hidden = !uhr;
    if (!uhr) {
      const schule = $('#uhr-schule');
      const vorher = schule.dataset.gesetzt ? schule.value : (zustand.geraet.zuletztSchule || '');
      fuelleAuswahl(schule, vorher === NEU ? '' : vorher);
      schule.dataset.gesetzt = '1';
      fuelleChips($('#uhr-taet'), leseChips($('#uhr-taet')));
    } else {
      $('#uhr-anz-taet').textContent = R.taetigkeitText(uhr);
      const s = R.datumZeit(uhr.start);
      const seit = s.datum === heute() ? R.fmtUhr(s.zeit) : R.WOCHENTAGE_KURZ[R.wochentag(s.datum)] + ' ' +
        R.fmtDatumKurz(s.datum) + ', ' + R.fmtUhr(s.zeit);
      $('#uhr-anz-info').textContent = (uhr.schule ? uhr.schule + ' · ' : '') + 'seit ' + seit;
      const pausiert = R.istPausiert(uhr);
      $('#uhr-pause').textContent = pausiert ? 'Weiter' : 'Pause';
      $('#uhr-pause').classList.toggle('primaer', pausiert);
      $('#uhr-anz-status').textContent = pausiert
        ? 'Pause seit ' + R.fmtUhr(R.datumZeit(uhr.pausen[uhr.pausen.length - 1].beginn).zeit) : '';
    }
    uhrTick();
  }

  function uhrTick() {
    const uhr = zustand.uhr;
    const band = $('#hinweis-uhr');
    // „Erfassen“ führt bei laufender Stoppuhr gleich zur Stoppuhr
    const tab = $('.tabs a[data-tab="erfassen"]');
    if (tab) tab.setAttribute('href', uhr ? '#stoppuhr' : '#erfassen');
    const info = $('#erf-uhr-info');
    if (!uhr) {
      band.hidden = true;
      if (info) info.textContent = 'Zeit mitlaufen lassen';
      return;
    }
    const text = R.fmtUhrzeitDauer(R.vergangenMs(uhr, jetzt()));
    if (info) info.textContent = (R.istPausiert(uhr) ? 'Pause' : 'läuft') + ' · ' + text;
    const zeitEl = $('#uhr-anz-zeit');
    if (zeitEl.textContent !== text) zeitEl.textContent = text;
    band.hidden = zustand.ansicht === 'erfassen';
    if (!band.hidden) {
      $('#hinweis-uhr-text').textContent = 'Stoppuhr ' + (R.istPausiert(uhr) ? '(Pause)' : 'läuft') + ': ' +
        R.taetigkeitText(uhr) + ' · ' + text;
    }
  }

  function renderHeute() {
    const d = heute();
    $('#heute-titel').textContent = 'Heute, ' + tagText(d, true);
    const liste = R.sortiereEintraege(R.aktive(zustand.eintraege).filter((e) => e.datum === d));
    const vs = vorschlagZeilen(d);
    $('#heute-vorschlaege').innerHTML = vs;
    $('#heute-vorschlaege').hidden = !vs;
    $('#heute-liste').innerHTML = liste.length ? liste.map(eintragZeile).join('')
      : '<li class="leer">Noch keine Einträge heute.</li>';
    $('#heute-summe').textContent = R.fmtStunden(R.summe(liste));
  }

  function sicherungFaellig() {
    if (!R.aktive(zustand.eintraege).length) return false;
    const bezug = zustand.geraet.letzteSicherung || zustand.geraet.ersterStart;
    return !bezug || jetzt() - Date.parse(bezug) > ERINNERUNG_TAGE * 864e5;
  }

  function renderErinnerung() {
    const neu = $('#hinweis-neu');
    if (neu) neu.hidden = zustand.eintraege.length > 0;
    const el = $('#erinnerung-sicherung');
    if (!sicherungFaellig()) { el.innerHTML = ''; return; }
    const text = zustand.geraet.letzteSicherung
      ? 'Deine letzte Sicherung ist älter als ' + ERINNERUNG_TAGE + ' Tage.'
      : 'Du hast noch keine Sicherung erstellt.';
    el.innerHTML = '<div class="hinweis"><p>' + text + ' Eine Übertragungsdatei schützt deine Einträge.</p>' +
      '<a class="knopf klein" href="#einstellungen" data-ziel="sicherung">Jetzt sichern</a></div>';
  }

  /* ---------- Woche ---------- */

  function renderWoche() {
    const { jahr, kw } = zustand.woche;
    $('#woche-titel').textContent = R.fmtWoche(jahr, kw);
    const amap = R.ausnahmenMap(zustand.ausnahmen);
    const z = R.wochenZahlen(jahr, kw, zustand.eintraege, zustand.einst, amap);
    const aktiv = R.aktive(zustand.eintraege);
    const h = heute();
    let html = '';
    for (let i = 0; i < 7; i++) {
      const d = R.plusTage(z.montag, i);
      const liste = R.sortiereEintraege(aktiv.filter((e) => e.datum === d));
      const klasse = 'karte tag' + (liste.length ? '' : ' leer-tag') + (d === h ? ' heute' : '');
      html += '<section class="' + klasse + '" data-tag="' + d + '" aria-label="' + tagText(d) + '">';
      if (!liste.length) {
        // leerer Tag: Antippen öffnet „Nachtragen“ mit diesem Datum
        const vs = vorschlagZeilen(d);
        html += '<button type="button" class="tag-kopf tag-leer-knopf" data-nachtragen="' + d + '">' +
          '<span>' + tagText(d) + '</span><span class="tag-plus">+ Nachtragen</span></button>' +
          (vs ? '<ul class="liste vorschlaege">' + vs + '</ul>' : '') + '</section>';
        continue;
      }
      html += '<div class="tag-kopf"><span>' + tagText(d) + '</span><span class="tag-summe">' +
        R.fmtStunden(R.summe(liste)) + '</span></div>';
      if (liste.length) {
        const b = R.bloecke(liste);
        const teile = b.bloecke.map((x) => R.fmtZeit(x.von) + '–' + R.fmtUhr(x.bis));
        if (b.ohneZeit) teile.push('+ ' + R.fmtStunden(b.ohneZeit));
        html += '<p class="bloecke">' + teile.join(' · ') + '</p>' +
          '<ul class="liste">' + liste.map(eintragZeile).join('') + '</ul>' +
          (vorschlagZeilen(d) ? '<ul class="liste vorschlaege">' + vorschlagZeilen(d) + '</ul>' : '') +
          '<button type="button" class="knopf klein leise tag-mehr" data-nachtragen="' + d + '">+ Nachtragen an diesem Tag</button>';
      }
      html += '</section>';
    }
    $('#woche-tage').innerHTML = html;

    const beginn = R.rechenBeginn(zustand.einst);
    let sollText = 'Soll';
    if (z.ausnahme) sollText += ' (' + esc(z.ausnahme.grund || 'geändert') + ')';
    let notiz = 'Saldo bis ' + tagText(z.sonntag, true) + ', gezählt ab ' + R.fmtDatum(beginn) + '.';
    if (z.sonntag < beginn) notiz = 'Diese Woche liegt vor dem Stichtag (' + R.fmtDatum(beginn) + ') und zählt nicht zum Saldo.';
    $('#woche-summen').innerHTML =
      '<h2>Summen dieser Woche</h2><dl class="zahlen">' +
      '<dt>Ist</dt><dd id="w-ist">' + R.fmtStunden(z.ist) + '</dd>' +
      '<dt>' + sollText + '</dt><dd id="w-soll">' + R.fmtStunden(z.soll) + '</dd>' +
      '<dt>Plus/Minus dieser Woche</dt><dd id="w-diff" class="' + vorzeichenKlasse(z.differenz) + '">' +
      R.fmtStunden(z.differenz, { vorzeichen: true }) + '</dd>' +
      '<dt class="gesamt">Saldo gesamt (inkl. Übertrag)</dt><dd id="w-saldo" class="gesamt ' +
      vorzeichenKlasse(z.saldo) + '">' + R.fmtStunden(z.saldo, { vorzeichen: true }) + '</dd>' +
      '</dl><p class="leise">' + notiz + '</p>' +
      '<button type="button" class="knopf breit" id="soll-aendern">Soll dieser Woche ändern</button>';
  }

  async function sollAendern() {
    const { jahr, kw } = zustand.woche;
    const id = R.wochenId(jahr, kw);
    const alt = R.ausnahmenMap(zustand.ausnahmen).get(id);
    const std = zustand.einst.sollWocheStunden || 0;
    const art = !alt ? 'standard' : (alt.sollStunden === 0 ? 'null' : 'eigen');
    const grundOpt = (w) => GRUENDE.map((g) => '<option' + (g === w ? ' selected' : '') + '>' + g + '</option>').join('');
    const radio = (wert, text) => '<label class="inline"><input type="radio" name="sa-art" value="' + wert + '"' +
      (art === wert ? ' checked' : '') + '> ' + text + '</label>';
    const wahl = await dialog({
      titel: 'Soll für ' + R.fmtWoche(jahr, kw),
      html: radio('standard', 'Standard (' + R.fmtStunden(std * 60) + ')') +
        radio('null', '0 h mit Grund') + radio('eigen', 'Eigener Wert') +
        '<div id="sa-eigen"><label>Soll in Stunden <input type="text" inputmode="decimal" id="sa-wert" value="' +
        (art === 'eigen' ? String(alt.sollStunden).replace('.', ',') : '') + '" placeholder="z. B. 32,5"></label></div>' +
        '<div id="sa-grund-feld"><label>Grund <select id="sa-grund">' + grundOpt(alt ? alt.grund : 'Ferien') + '</select></label></div>' +
        '<p class="meldung" id="sa-meldung" role="alert" hidden></p>',
      beimOeffnen: () => {
        const sichtbar = () => {
          const a = $('input[name="sa-art"]:checked').value;
          $('#sa-eigen').hidden = a !== 'eigen';
          $('#sa-grund-feld').hidden = a === 'standard';
        };
        for (const r of $$('input[name="sa-art"]')) r.addEventListener('change', sichtbar);
        sichtbar();
      },
      knoepfe: [
        {
          text: 'Speichern', art: 'primaer', id: 'sa-ok',
          aktion: () => {
            const a = $('input[name="sa-art"]:checked').value;
            if (a === 'standard') return { art: a };
            let wert = 0;
            if (a === 'eigen') {
              wert = R.leseZahl($('#sa-wert').value);
              if (wert === null || wert < 0 || wert > 80) {
                $('#sa-meldung').textContent = 'Bitte eine Stundenzahl eintragen, z. B. 32,5.';
                $('#sa-meldung').hidden = false;
                return false;
              }
            }
            return { art: a, wert, grund: $('#sa-grund').value };
          },
        },
        { text: 'Abbrechen', art: 'leise', wert: null },
      ],
    });
    if (!wahl) return;
    const ts = zeitstempel();
    let datensatz;
    if (wahl.art === 'standard') {
      if (!alt) return;
      datensatz = Object.assign({}, alt, { geloescht: true, geaendertAm: ts });
    } else {
      datensatz = { id, jahr, kw, sollStunden: wahl.wert, grund: wahl.grund, geaendertAm: ts, geloescht: false };
    }
    if (await speichere([{ bereich: 'ausnahmen', daten: datensatz }])) {
      ersetze(zustand.ausnahmen, datensatz);
      toast('Soll dieser Woche gespeichert.');
    }
    renderAlles();
  }

  /* ---------- Übersicht ---------- */

  function renderUebersicht() {
    const sel = $('#ueb-schule');
    const schulen = alleSchulen();
    if (zustand.uebSchule !== null && !schulen.includes(zustand.uebSchule)) zustand.uebSchule = null;
    sel.innerHTML = '<option value="__alle__">Alle Schulen</option>' +
      schulen.map((s) => '<option value="' + esc(s) + '">' + esc(s) + '</option>').join('');
    sel.value = zustand.uebSchule === null ? '__alle__' : zustand.uebSchule;

    const einst = zustand.einst;
    const amap = R.ausnahmenMap(zustand.ausnahmen);
    const grenze = R.plusTage(R.montagVon(heute()), 6);
    const schule = zustand.uebSchule;
    const zeilen = R.wochenUebersicht(zustand.eintraege, einst, amap, grenze, schule);
    const f = (m, v) => (m === null ? '–' : R.fmtStunden(m, { ohneEinheit: true, vorzeichen: v }));
    const kwZelle = (z) => '<th scope="row"><span class="kw">KW ' + z.kw + '</span>' +
      '<small>' + R.fmtDatumKurz(z.montag) + '–' + R.fmtDatumKurz(z.sonntag) + '</small>' +
      (z.ausnahme ? '<small class="grund">' + esc(z.ausnahme.grund || 'Soll geändert') + '</small>' : '') + '</th>';
    let html;
    if (!zeilen.length) {
      html = '<p>Bitte in den Einstellungen Beginn und Ende des Schuljahres eintragen.</p>';
    } else if (schule !== null) {
      const sum = zeilen.reduce((s, z) => s + z.ist, 0);
      html = '<div class="tabelle-huelle"><table id="ueb-tab"><caption>Ist-Stunden für ' + esc(schule) +
        ' nach Kalenderwochen, neueste oben. Soll und Saldo gibt es nur für alle Schulen zusammen.</caption>' +
        '<thead><tr><th scope="col">Woche</th><th scope="col">Ist (h)</th></tr></thead><tbody>' +
        zeilen.slice().reverse().map((z) => '<tr>' + kwZelle(z) + '<td>' + f(z.ist) + '</td></tr>').join('') +
        '</tbody><tfoot><tr><td>Summe</td><td>' + f(sum) + '</td></tr></tfoot></table></div>';
    } else {
      const gez = zeilen.filter((z) => z.gezaehlt);
      const sIst = gez.reduce((s, z) => s + z.ist, 0);
      const sSoll = gez.reduce((s, z) => s + z.soll, 0);
      const ue = (einst.uebertragStunden || 0) * 60;
      const letzter = gez.length ? gez[gez.length - 1].saldo : ue;
      html = '<div class="tabelle-huelle"><table id="ueb-tab"><caption>Alle Werte in Stunden, nach Kalenderwochen, neueste oben. Gezählt ab ' +
        R.fmtDatum(R.rechenBeginn(einst)) + ' bis ' + R.fmtDatum(grenze) + ' (Ende der aktuellen Woche).</caption>' +
        '<thead><tr><th scope="col">Woche</th><th scope="col">Ist</th><th scope="col">Soll</th>' +
        '<th scope="col">+/−</th><th scope="col">Saldo</th></tr></thead><tbody>' +
        zeilen.slice().reverse().map((z) => '<tr class="' + (z.gezaehlt ? '' : 'nicht-gezaehlt') + '" data-kw="' + z.jahr + '-' + z.kw + '">' +
          kwZelle(z) + '<td>' + f(z.ist) + '</td><td>' + f(z.soll) + '</td><td class="' + vorzeichenKlasse(z.differenz || 0) + '">' +
          f(z.differenz, true) + '</td><td class="' + vorzeichenKlasse(z.saldo || 0) + '">' + f(z.saldo, true) + '</td></tr>').join('') +
        '<tr><th scope="row">Übertrag</th><td></td><td></td><td></td><td class="' + vorzeichenKlasse(ue) + '">' +
        f(ue, true) + '</td></tr></tbody><tfoot><tr><td>Summe</td><td>' + f(sIst) + '</td><td>' + f(sSoll) + '</td><td>' + f(sIst - sSoll, true) +
        '</td><td id="ueb-saldo" class="' + vorzeichenKlasse(letzter) + '">' + f(letzter, true) + '</td></tr></tfoot></table></div>';
    }
    $('#ueb-tabelle').innerHTML = html;
  }

  /* ---------- Einstellungen ---------- */

  function renderEinst() {
    const e = zustand.einst;
    const ue = e.uebertragStunden || 0;
    const zahl = (z) => (z === null || z === undefined ? '' : String(z).replace('.', ','));
    $('#ansicht-einstellungen').innerHTML =
      '<section class="karte"><h2>Kurzanleitung</h2>' +
      '<p>Installieren, einrichten, erfassen, sichern – alles Wichtige auf einer Seite.</p>' +
      '<a class="knopf breit" id="link-anleitung" href="anleitung.html">Kurzanleitung öffnen</a></section>' +
      '<form class="karte" id="einst-form" novalidate>' +
      '<h2>Einstellungen</h2>' +
      '<h3>Persönliche Angaben</h3>' +
      '<p class="leise">Nur für den späteren Tätigkeitsnachweis. Bleibt im Gerät.</p>' +
      '<label>Name <input type="text" id="es-name" autocomplete="name" value="' + esc(e.name) + '"></label>' +
      '<label>Amtsbezeichnung <input type="text" id="es-amt" placeholder="z. B. Sonderschullehrerin" value="' + esc(e.amt) + '"></label>' +
      '<h3>Schuljahr</h3><div class="felder2">' +
      '<label>Beginn <input type="date" id="es-beginn" value="' + esc(e.schuljahrBeginn) + '"></label>' +
      '<label>Ende <input type="date" id="es-ende" value="' + esc(e.schuljahrEnde) + '"></label></div>' +
      '<h3>Arbeitszeit</h3><div class="felder2">' +
      '<label>UR-Stunden pro Woche <input type="text" inputmode="decimal" id="es-ur" value="' + zahl(e.urStunden) + '" placeholder="z. B. 24"></label>' +
      '<label>Zeitstunden pro Woche (Soll) <input type="text" inputmode="decimal" id="es-soll" value="' + zahl(e.sollWocheStunden) + '" placeholder="z. B. 40"></label></div>' +
      '<h3>Übertrag Plus-/Minusstunden</h3>' +
      '<div class="felder2"><label>Art <select id="es-ue-art"><option value="plus"' + (ue >= 0 ? ' selected' : '') +
      '>Plusstunden</option><option value="minus"' + (ue < 0 ? ' selected' : '') + '>Minusstunden</option></select></label>' +
      '<label>Stunden <input type="text" inputmode="decimal" id="es-ue" value="' + zahl(Math.abs(ue) || '') + '" placeholder="0"></label></div>' +
      '<label>Stichtag <span class="hilfe">– ab diesem Tag (einschließlich) wird gerechnet</span>' +
      '<input type="date" id="es-stichtag" value="' + esc(e.stichtag) + '"></label>' +
      '<p class="meldung" id="es-meldung" role="alert" hidden></p>' +
      '<button type="submit" class="knopf gross primaer" id="es-speichern">Einstellungen speichern</button>' +
      '</form>' +

      '<section class="karte" aria-labelledby="sch-titel"><h2 id="sch-titel">Schulen</h2>' +
      '<ul class="zeilen-liste" id="schulen-liste"></ul>' +
      '<div class="neu-zeile"><label>Neue Schule <input type="text" id="sch-neu" placeholder="z. B. GS Musterstadt" maxlength="80"></label>' +
      '<button type="button" class="knopf" id="sch-hinzu">Hinzufügen</button></div></section>' +

      '<section class="karte" aria-labelledby="ta-titel"><h2 id="ta-titel">Tätigkeiten</h2>' +
      '<p class="leise">Die Tätigkeiten stehen nach Bereichen geordnet, innerhalb eines Bereichs alphabetisch. ' +
      'Mit „Ändern“ kannst du Name und Bereich ändern. Ausgeblendete Tätigkeiten erscheinen nicht mehr in der Auswahl. Alte Einträge bleiben erhalten.</p>' +
      '<ul class="zeilen-liste" id="taet-liste"></ul>' +
      '<div class="neu-zeile mit-bereich"><label class="neu-name-feld">Neue Tätigkeit <input type="text" id="ta-neu" maxlength="80"></label>' +
      '<label class="neu-bereich-feld">Bereich <select id="ta-bereich">' + bereichOptionen('sonstiges') + '</select></label>' +
      '<button type="button" class="knopf" id="ta-hinzu">Hinzufügen</button></div></section>' +

      '<section class="karte" aria-labelledby="vl-titel"><h2 id="vl-titel">Vorlagen</h2>' +
      '<p class="leise">Für regelmäßige Tätigkeiten (z. B. MSD-Team jeden Montag): Eine Vorlage füllt Schule, ' +
      'Tätigkeiten und Uhrzeit mit einem Tipp aus. Mit Wochentag erscheint an diesem Tag ein Vorschlag.</p>' +
      '<ul class="zeilen-liste" id="vorlagen-liste"></ul>' +
      '<button type="button" class="knopf breit" id="vl-neu">+ Neue Vorlage</button></section>' +

      '<section class="karte" id="sicherung" aria-labelledby="si-titel"><h2 id="si-titel">Sicherung und Übertragung</h2>' +
      '<div id="sicherung-info"></div>' +
      '<p>Die Übertragungsdatei enthält alle Einträge, Wochen-Ausnahmen, Einstellungen und Tätigkeiten. ' +
      'Damit sicherst du deine Daten und bringst sie auf ein anderes Gerät (iPhone ↔ Laptop). ' +
      'Beim Einlesen wird zusammengeführt, nicht überschrieben.</p>' +
      '<button type="button" class="knopf breit primaer" id="si-export">Übertragungsdatei erstellen</button>' +
      '<p></p><label class="knopf breit" for="si-datei">Datei einlesen</label>' +
      '<input type="file" id="si-datei" accept=".json,application/json" class="unsichtbar">' +
      '<p class="hinweis"><span>Am iPhone immer die installierte App öffnen, nicht Safari – die beiden haben getrennte Speicher.</span></p>' +
      '</section>' +

      '<section class="karte"><h2>Über diese App</h2>' +
      '<div class="info-zeile"><span>Version</span><span>' + APP_VERSION + '</span></div>' +
      '<div class="info-zeile"><span>Speicher dauerhaft</span><span id="info-dauerhaft">' +
      (zustand.dauerhaft ? 'ja' : 'nicht bestätigt') + '</span></div>' +
      '<p class="leise">Alle Daten bleiben nur in diesem Gerät. Nichts wird an einen Server geschickt.</p>' +
      '<p class="leise">Freie Software unter der MIT-Lizenz. Export mit SheetJS (Apache-2.0), docx, jsPDF und ' +
      'jsPDF-AutoTable (MIT).</p></section>';

    $('#einst-form').addEventListener('submit', einstFormSpeichern);
    const schNeu = async () => {
      const name = $('#sch-neu').value.trim().replace(/\s+/g, ' ');
      if (!name) return;
      if (await schuleHinzu(name)) { $('#sch-neu').value = ''; toast('Schule hinzugefügt.'); }
    };
    $('#sch-hinzu').addEventListener('click', schNeu);
    $('#sch-neu').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); schNeu(); } });
    const taNeu = async () => {
      const name = $('#ta-neu').value.trim().replace(/\s+/g, ' ');
      if (!name) return;
      if (await taetHinzu(name, $('#ta-bereich').value)) { $('#ta-neu').value = ''; toast('Tätigkeit hinzugefügt.'); alleAuswahlenAuffrischen(); }
    };
    $('#ta-hinzu').addEventListener('click', taNeu);
    $('#ta-neu').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); taNeu(); } });
    $('#si-export').addEventListener('click', exportieren);
    $('#si-datei').addEventListener('change', async (ev) => {
      const datei = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (datei) await einlesen(datei);
    });
    renderSchulenListe();
    renderTaetListe();
    renderVorlagenListe();
    renderSicherung();
  }

  async function einstFormSpeichern(ev) {
    ev.preventDefault();
    const m = $('#es-meldung');
    const zeige = (t, feld) => { m.textContent = t; m.hidden = false; $('#' + feld).focus(); };
    m.hidden = true;
    const ur = $('#es-ur').value.trim() === '' ? null : R.leseZahl($('#es-ur').value);
    const soll = R.leseZahl($('#es-soll').value);
    const ueText = $('#es-ue').value.trim();
    const ue = ueText === '' ? 0 : R.leseZahl(ueText);
    const beginn = $('#es-beginn').value, ende = $('#es-ende').value;
    if (!beginn || !ende || beginn >= ende) return zeige('Bitte Beginn und Ende des Schuljahres prüfen.', 'es-beginn');
    if (ur !== null && (ur < 0 || ur > 40)) return zeige('Bitte die UR-Stunden als Zahl eintragen.', 'es-ur');
    if (soll === null || soll < 0 || soll > 60) return zeige('Bitte die Zeitstunden pro Woche als Zahl eintragen, z. B. 40.', 'es-soll');
    if (ue === null || ue < 0) return zeige('Bitte den Übertrag als Zahl eintragen, z. B. 3,5.', 'es-ue');
    const neu = Object.assign({}, zustand.einst, {
      name: $('#es-name').value.trim(), amt: $('#es-amt').value.trim(),
      schuljahrBeginn: beginn, schuljahrEnde: ende,
      urStunden: ur, sollWocheStunden: soll,
      uebertragStunden: ($('#es-ue-art').value === 'minus' ? -1 : 1) * ue,
      stichtag: $('#es-stichtag').value,
    });
    if (await einstSpeichern(neu)) { toast('Einstellungen gespeichert.'); renderAlles(); }
  }

  function renderSchulenListe() {
    const ul = $('#schulen-liste');
    if (!ul) return;
    const s = zustand.einst.schulen;
    ul.innerHTML = s.length ? s.map((n, i) => '<li><span class="name">' + esc(n) + '</span>' +
      '<button type="button" class="knopf" data-sch-umbenennen="' + i + '">Ändern</button>' +
      '<button type="button" class="knopf gefahr" data-sch-entfernen="' + i + '" aria-label="' + esc(n) + ' entfernen">Entfernen</button></li>').join('')
      : '<li class="leer">Noch keine Schule eingetragen.</li>';
  }

  async function namenDialog(titel, alt) {
    return dialog({
      titel,
      html: '<label>Name <input type="text" id="nd-name" maxlength="80" value="' + esc(alt) + '"></label>',
      beimOeffnen: () => $('#nd-name').focus(),
      knoepfe: [
        { text: 'Speichern', art: 'primaer', id: 'nd-ok', aktion: () => $('#nd-name').value.trim().replace(/\s+/g, ' ') || false },
        { text: 'Abbrechen', art: 'leise', wert: null },
      ],
    });
  }

  async function schuleAktion(ev) {
    const um = ev.target.closest('[data-sch-umbenennen]');
    const weg = ev.target.closest('[data-sch-entfernen]');
    if (!um && !weg) return;
    const schulen = zustand.einst.schulen.slice();
    const i = Number((um || weg).dataset.schUmbenennen ?? (um || weg).dataset.schEntfernen);
    if (um) {
      const name = await namenDialog('Schule umbenennen', schulen[i]);
      if (!name || name === schulen[i]) return;
      schulen[i] = name;
    } else {
      const ja = await dialog({
        titel: 'Schule entfernen?',
        html: '<p><strong>' + esc(schulen[i]) + '</strong> wird aus der Auswahl entfernt. ' +
          'Einträge mit dieser Schule bleiben erhalten.</p>',
        knoepfe: [
          { text: 'Entfernen', art: 'gefahr', wert: true, id: 'sch-entfernen-ok' },
          { text: 'Abbrechen', art: 'leise', wert: null, id: 'sch-entfernen-abbrechen' },
        ],
      });
      if (!ja) return;
      schulen.splice(i, 1);
    }
    if (await einstSpeichern(Object.assign({}, zustand.einst, { schulen }))) {
      toast(um ? 'Schule umbenannt. Alte Einträge behalten den alten Namen.' : 'Schule entfernt. Alte Einträge bleiben erhalten.');
      renderSchulenListe();
      alleAuswahlenAuffrischen();
    }
  }

  function taetSortiert() {
    return nachBereich(zustand.taetigkeiten.filter((t) => !t.geloescht));
  }
  function renderTaetListe() {
    const ul = $('#taet-liste');
    if (!ul) return;
    const liste = taetSortiert();
    ul.innerHTML = BEREICHE.map(([id, titel]) => {
      const teil = liste.filter((t) => bereichVon(t) === id);
      if (!teil.length) return '';
      return '<li class="zwischentitel">' + esc(titel) + '</li>' + teil.map((t) =>
        '<li class="' + (t.ausgeblendet ? 'ausgeblendet' : '') + '" data-taet="' + esc(t.id) + '">' +
        '<span class="name">' + esc(t.name) + '</span>' +
        '<button type="button" class="knopf" data-ta="aendern" aria-label="' + esc(t.name) + ' ändern">Ändern</button>' +
        '<button type="button" class="knopf" data-ta="sichtbar">' + (t.ausgeblendet ? 'Einblenden' : 'Ausblenden') + '</button></li>').join('');
    }).join('');
  }

  /** Dialog: Name und Bereich einer Tätigkeit ändern. Rückgabe { name, bereich } oder null. */
  function taetDialog(t) {
    return dialog({
      titel: 'Tätigkeit ändern',
      html: '<label>Name <input type="text" id="td-name" maxlength="80" value="' + esc(t.name) + '"></label>' +
        '<label>Bereich <select id="td-bereich">' + bereichOptionen(bereichVon(t)) + '</select></label>' +
        '<p class="meldung" id="td-meldung" role="alert" hidden></p>',
      knoepfe: [
        {
          text: 'Speichern', art: 'primaer', id: 'td-ok',
          aktion: () => {
            const name = $('#td-name').value.trim().replace(/\s+/g, ' ');
            const doppelt = zustand.taetigkeiten.some((x) => x.id !== t.id && !x.geloescht && x.name.toLowerCase() === name.toLowerCase());
            if (!name || doppelt) {
              $('#td-meldung').textContent = name ? 'Diese Tätigkeit gibt es schon.' : 'Bitte einen Namen eintragen.';
              $('#td-meldung').hidden = false;
              return false;
            }
            return { name, bereich: $('#td-bereich').value };
          },
        },
        { text: 'Abbrechen', art: 'leise', wert: null },
      ],
    });
  }

  async function taetAktion(ev) {
    const knopf = ev.target.closest('[data-ta]');
    if (!knopf) return;
    const id = knopf.closest('[data-taet]').dataset.taet;
    const t = Object.assign({}, zustand.taetigkeiten.find((x) => x.id === id));
    const aktion = knopf.dataset.ta;
    if (aktion === 'sichtbar') {
      t.ausgeblendet = !t.ausgeblendet;
    } else if (aktion === 'aendern') {
      const r = await taetDialog(t);
      if (!r || (r.name === t.name && r.bereich === bereichVon(t))) return;
      t.name = r.name;
      t.bereich = r.bereich;
    }
    if (await taetSpeichern([t])) {
      renderTaetListe();
      alleAuswahlenAuffrischen();
      const neuerKnopf = $('[data-taet="' + CSS.escape(id) + '"] [data-ta="' + aktion + '"]');
      if (neuerKnopf) neuerKnopf.focus();
    }
  }

  function renderSicherung() {
    const el = $('#sicherung-info');
    if (!el) return;
    const g = zustand.geraet;
    const f = (ts) => (ts ? zeitpunktText(Date.parse(ts)) : 'noch nie');
    el.innerHTML = '<div class="info-zeile"><span>Letzte Sicherung</span><span id="si-letzte">' + f(g.letzteSicherung) + '</span></div>' +
      '<div class="info-zeile"><span>Letzte Übertragung</span><span id="si-uebertragung">' + f(g.letzteUebertragung) + '</span></div>' +
      (sicherungFaellig() ? '<p class="hinweis"><span>Zeit für eine neue Sicherung: Bitte eine Übertragungsdatei erstellen und gut aufheben.</span></p>' : '');
  }

  /* ================= Sicherung und Übertragung ================= */

  function uebertragungsDaten() {
    return {
      format: DATEI_FORMAT,
      formatVersion: 1,
      appVersion: APP_VERSION,
      erstelltAm: zeitstempel(),
      einstellungen: zustand.einst,
      taetigkeiten: zustand.taetigkeiten,
      eintraege: zustand.eintraege,
      ausnahmen: zustand.ausnahmen,
      // Eine laufende Stoppuhr wird bewusst NICHT übertragen.
    };
  }

  function herunterladen(datei) {
    const url = URL.createObjectURL(datei);
    const a = document.createElement('a');
    a.href = url;
    a.download = datei.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  /**
   * Gibt eine Datei aus: am iPhone/Tablet über das Teilen-Menü, sonst als Download.
   * Rückgabe: true = geteilt/heruntergeladen, false = abgebrochen.
   */
  async function dateiAusgeben(datei, titel) {
    const mobil = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (mobil && navigator.canShare && navigator.canShare({ files: [datei] })) {
      try {
        await navigator.share({ files: [datei], title: titel });
        return true;
      } catch (e) {
        if (e && e.name === 'AbortError') return false;
        if (e && e.name === 'NotAllowedError') {
          // Nach längerer Vorbereitung verlangt Safari ein erneutes Tippen.
          const r = await dialog({
            titel: 'Datei ist fertig',
            html: '<p>' + esc(datei.name) + '</p>',
            knoepfe: [
              {
                text: 'Teilen oder sichern', art: 'primaer', id: 'teilen-ok',
                aktion: async () => {
                  try {
                    await navigator.share({ files: [datei], title: titel });
                    return 'ok';
                  } catch (e2) {
                    return e2 && e2.name === 'AbortError' ? 'abbruch' : 'download';
                  }
                },
              },
              { text: 'Abbrechen', art: 'leise', wert: 'abbruch' },
            ],
          });
          if (r === 'ok') return true;
          if (r === 'abbruch' || r === null) return false;
        }
      }
    }
    herunterladen(datei);
    return true;
  }

  async function exportieren() {
    const name = 'msd-zeit-' + heute() + '.json';
    const text = JSON.stringify(uebertragungsDaten(), null, 1);
    const datei = new File([text], name, { type: 'application/json' });
    if (!(await dateiAusgeben(datei, 'MSD-Zeit Übertragungsdatei'))) return; // abgebrochen: nicht als Sicherung zählen
    await geraetSpeichern({ letzteSicherung: zeitstempel() });
    toast('Übertragungsdatei erstellt: ' + name);
    renderSicherung();
    renderErinnerung();
  }

  /* ================= Bericht exportieren ================= */

  function vorTagen(ts) {
    if (!ts) return 'noch nie';
    const tage = Math.round((R.zuDate(heute()) - R.zuDate(R.datumAus(new Date(ts)))) / 864e5);
    const wann = tage <= 0 ? 'heute' : tage === 1 ? 'gestern' : 'vor ' + tage + ' Tagen';
    return wann + ' (' + R.fmtDatum(R.datumAus(new Date(ts))) + ')';
  }

  function berichtStandard() {
    const h = heute();
    const w = R.isoWoche(h);
    return { art: 'monat', woche: w.jahr + '-' + w.kw, monat: h.slice(0, 7), von: R.montagVon(h), bis: h, schule: null, format: 'pdf' };
  }

  /** Wochen und Monate des Schuljahres für die Auswahl */
  function berichtListen() {
    const e = zustand.einst;
    const h = heute();
    const wochen = [];
    const beginn = e.schuljahrBeginn || h, ende = e.schuljahrEnde || h;
    for (let mo = R.montagVon(beginn); mo <= ende; mo = R.plusTage(mo, 7)) {
      const w = R.isoWoche(mo);
      wochen.push({ wert: w.jahr + '-' + w.kw, text: 'KW ' + w.kw + ' · ' + R.fmtDatumKurz(mo) + '–' + R.fmtDatum(R.plusTage(mo, 6)) });
    }
    const monate = [];
    for (let m = beginn.slice(0, 7); m <= ende.slice(0, 7);) {
      const [j, mm] = m.split('-').map(Number);
      monate.push({ wert: m, text: R.fmtMonat(j, mm - 1) });
      m = mm === 12 ? (j + 1) + '-01' : j + '-' + R.pad2(mm + 1);
    }
    const hw = R.isoWoche(h);
    if (!wochen.some((x) => x.wert === hw.jahr + '-' + hw.kw)) {
      const mo = R.montagVon(h);
      wochen.push({ wert: hw.jahr + '-' + hw.kw, text: 'KW ' + hw.kw + ' · ' + R.fmtDatumKurz(mo) + '–' + R.fmtDatum(R.plusTage(mo, 6)) });
    }
    if (!monate.some((x) => x.wert === h.slice(0, 7))) {
      monate.push({ wert: h.slice(0, 7), text: R.fmtMonat(Number(h.slice(0, 4)), Number(h.slice(5, 7)) - 1) });
    }
    return { wochen, monate };
  }

  /** Zeitraum aus der Auswahl: { von, bis, text, teil } oder { fehler } */
  function berichtZeitraum() {
    const b = zustand.bericht;
    const e = zustand.einst;
    if (b.art === 'woche') {
      const [j, kw] = b.woche.split('-').map(Number);
      const mo = R.montagDerWoche(j, kw);
      return { von: mo, bis: R.plusTage(mo, 6), text: 'Woche: ' + R.fmtWoche(j, kw), teil: j + '-KW' + R.pad2(kw) };
    }
    if (b.art === 'monat') {
      const [j, m] = b.monat.split('-').map(Number);
      return { von: b.monat + '-01', bis: R.datumAus(new Date(j, m, 0)), text: 'Monat: ' + R.fmtMonat(j, m - 1), teil: b.monat };
    }
    if (b.art === 'schuljahr') {
      if (!e.schuljahrBeginn || !e.schuljahrEnde) return { fehler: 'Bitte in den Einstellungen das Schuljahr eintragen.' };
      const bis = e.schuljahrEnde < heute() ? e.schuljahrEnde : heute();
      if (bis < e.schuljahrBeginn) return { fehler: 'Das Schuljahr hat noch nicht begonnen.' };
      return { von: e.schuljahrBeginn, bis, teil: 'Schuljahr-' + R.schuljahrText(e).replace('/', '-'),
        text: 'Zeitraum: Schuljahr ' + R.schuljahrText(e) + ' (' + R.fmtDatum(e.schuljahrBeginn) + ' bis ' + R.fmtDatum(bis) + ')' };
    }
    if (!b.von || !b.bis) return { fehler: 'Bitte Beginn und Ende des Zeitraums eintragen.' };
    if (b.von > b.bis) return { fehler: 'Der Beginn muss vor dem Ende liegen.' };
    if (R.zuDate(b.bis) - R.zuDate(b.von) > 400 * 864e5) return { fehler: 'Bitte höchstens etwa ein Jahr wählen.' };
    return { von: b.von, bis: b.bis, text: 'Zeitraum: ' + R.fmtDatum(b.von) + ' bis ' + R.fmtDatum(b.bis), teil: b.von + '_bis_' + b.bis };
  }

  function berichtErzeugen(z) {
    return R.berichtDaten({
      eintraege: zustand.eintraege, einst: zustand.einst, ausnahmen: zustand.ausnahmen,
      von: z.von, bis: z.bis, schule: zustand.bericht.schule, zeitraumText: z.text,
    });
  }

  function renderBericht() {
    const b = zustand.bericht;
    // Hinweise vor dem Export
    let hinweise = '<div class="hinweis"><p id="ber-uebertragung">Letzte Übertragung vom anderen Gerät: <strong>' +
      vorTagen(zustand.geraet.letzteUebertragung) + '</strong>. Einträge, die nur auf dem anderen Gerät stehen, ' +
      'sind erst nach dem Einlesen der Übertragungsdatei im Bericht.</p></div>';
    if (zustand.uhr) {
      const s = R.datumZeit(zustand.uhr.start);
      hinweise += '<div class="hinweis laeuft"><p id="ber-uhr">Gerade läuft eine Stoppuhr (' + esc(R.taetigkeitText(zustand.uhr)) +
        ' seit ' + R.fmtUhr(s.zeit) + '). Diese Zeit ist noch nicht im Bericht – erst nach „Ende“.</p></div>';
    }
    $('#ber-hinweise').innerHTML = hinweise;

    for (const r of $$('input[name="ber-art"]')) r.checked = r.value === b.art;
    for (const r of $$('input[name="ber-format"]')) r.checked = r.value === b.format;
    const listen = berichtListen();
    $('#ber-woche').innerHTML = listen.wochen.map((w) => '<option value="' + w.wert + '">' + w.text + '</option>').join('');
    $('#ber-woche').value = b.woche;
    $('#ber-monat').innerHTML = listen.monate.map((m) => '<option value="' + m.wert + '">' + m.text + '</option>').join('');
    $('#ber-monat').value = b.monat;
    $('#ber-von').value = b.von;
    $('#ber-bis').value = b.bis;
    $('#ber-woche-feld').hidden = b.art !== 'woche';
    $('#ber-monat-feld').hidden = b.art !== 'monat';
    $('#ber-frei-feld').hidden = b.art !== 'frei';
    const schulen = alleSchulen();
    if (b.schule !== null && !schulen.includes(b.schule)) b.schule = null;
    $('#ber-schule').innerHTML = '<option value="__alle__">Alle Schulen</option>' +
      schulen.map((s) => '<option value="' + esc(s) + '">' + esc(s) + '</option>').join('');
    $('#ber-schule').value = b.schule === null ? '__alle__' : b.schule;
    berichtVorschau();
  }

  function berichtVorschau() {
    const z = berichtZeitraum();
    const el = $('#ber-vorschau');
    $('#ber-meldung').hidden = true;
    if (z.fehler) { el.textContent = z.fehler; return; }
    const d = berichtErzeugen(z);
    const n = d.eintraege.length;
    el.textContent = z.text.replace(/^(Zeitraum|Monat|Woche): /, '') + ' · ' + (n === 1 ? '1 Eintrag' : n + ' Einträge') + ' in ' +
      (d.wochen.length === 1 ? '1 Kalenderwoche' : d.wochen.length + ' Kalenderwochen') + ' · ' + R.fmtStunden(d.summe.ist);
  }

  function berichtAuswahlLesen() {
    const b = zustand.bericht;
    b.art = ($('input[name="ber-art"]:checked') || {}).value || 'monat';
    b.format = ($('input[name="ber-format"]:checked') || {}).value || 'pdf';
    b.woche = $('#ber-woche').value || b.woche;
    b.monat = $('#ber-monat').value || b.monat;
    b.von = $('#ber-von').value;
    b.bis = $('#ber-bis').value;
    const sch = $('#ber-schule').value;
    b.schule = sch === '__alle__' ? null : sch;
    $('#ber-woche-feld').hidden = b.art !== 'woche';
    $('#ber-monat-feld').hidden = b.art !== 'monat';
    $('#ber-frei-feld').hidden = b.art !== 'frei';
    berichtVorschau();
  }

  async function berichtErstellen() {
    berichtAuswahlLesen();
    const z = berichtZeitraum();
    const m = $('#ber-meldung');
    if (z.fehler) { m.textContent = z.fehler; m.hidden = false; return; }
    const b = zustand.bericht;
    const knopf = $('#ber-erstellen');
    knopf.disabled = true;
    knopf.textContent = 'Wird erstellt …';
    try {
      const daten = berichtErzeugen(z);
      const name = window.MSDExport.dateiname(z.teil, b.schule, b.format);
      const datei = await window.MSDExport.erstelle(daten, b.format, name);
      if (await dateiAusgeben(datei, 'MSD-Tätigkeitsnachweis')) toast('Bericht erstellt: ' + name);
    } catch (e) {
      m.textContent = 'Der Bericht konnte nicht erstellt werden: ' + (e && e.message ? e.message : e);
      m.hidden = false;
    } finally {
      knopf.disabled = false;
      knopf.textContent = 'Bericht erstellen';
    }
  }

  function gueltigerEintrag(e) {
    return e && typeof e.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.datum) && Number.isFinite(e.dauer) &&
      (typeof e.taetigkeit === 'string' || Array.isArray(e.taetigkeiten));
  }

  function anzahlText(n, einzahl, mehrzahl) {
    return n + ' ' + (n === 1 ? einzahl : mehrzahl);
  }

  async function einlesen(datei) {
    let daten;
    try {
      daten = JSON.parse(await datei.text());
    } catch (e) {
      await dialog({ titel: 'Datei nicht lesbar', html: '<p>Diese Datei ist keine Übertragungsdatei der MSD-Zeiterfassung.</p>', knoepfe: [{ text: 'OK', art: 'primaer' }] });
      return;
    }
    if (!daten || daten.format !== DATEI_FORMAT) {
      await dialog({ titel: 'Falsche Datei', html: '<p>Diese Datei ist keine Übertragungsdatei der MSD-Zeiterfassung.</p>', knoepfe: [{ text: 'OK', art: 'primaer' }] });
      return;
    }
    const fremdE = (daten.eintraege || []).filter(gueltigerEintrag);
    const fremdA = (daten.ausnahmen || []).filter((a) => a && typeof a.id === 'string' && Number.isFinite(a.sollStunden));
    const fremdT = (daten.taetigkeiten || []).filter((t) => t && typeof t.id === 'string' && typeof t.name === 'string');
    const rE = R.zusammenfuehren(zustand.eintraege, fremdE);
    const rA = R.zusammenfuehren(zustand.ausnahmen, fremdA, { einfach: true });
    const rT = R.zusammenfuehren(zustand.taetigkeiten, fremdT, { einfach: true, gleicherName: (t) => t.name.trim().toLowerCase() });
    const fe = daten.einstellungen;
    const einstNeu = fe && typeof fe === 'object' && String(fe.geaendertAm || '') > String(zustand.einst.geaendertAm || '');

    const teile = [];
    if (rE.neu) teile.push([rE.neu, rE.neu + (rE.neu === 1 ? ' neuer' : ' neue')]);
    if (rE.geaendert) teile.push([rE.geaendert, rE.geaendert + (rE.geaendert === 1 ? ' geänderter' : ' geänderte')]);
    if (rE.geloescht) teile.push([rE.geloescht, rE.geloescht + (rE.geloescht === 1 ? ' gelöschter' : ' gelöschte')]);
    let haupt = '';
    if (teile.length) {
      haupt = teile.map((t) => t[1]).join(', ') + ' ' + (teile[teile.length - 1][0] === 1 ? 'Eintrag' : 'Einträge');
    }
    const weitere = [];
    const nA = rA.neu + rA.geaendert + rA.geloescht;
    if (nA) weitere.push(anzahlText(nA, 'Wochen-Ausnahme', 'Wochen-Ausnahmen'));
    const nT = rT.neu + rT.geaendert;
    if (nT) weitere.push(anzahlText(nT, 'Tätigkeit', 'Tätigkeiten'));
    if (einstNeu) weitere.push('neuere Einstellungen');
    const schreibenListe = rE.schreiben.length + rA.schreiben.length + rT.schreiben.length;

    if (!haupt && !weitere.length) {
      if (schreibenListe) {
        await speichere([].concat(
          rE.schreiben.map((d) => ({ bereich: 'eintraege', daten: d })),
          rA.schreiben.map((d) => ({ bereich: 'ausnahmen', daten: d })),
          rT.schreiben.map((d) => ({ bereich: 'taetigkeiten', daten: d }))));
        await laden();
      }
      await geraetSpeichern({ letzteUebertragung: zeitstempel() });
      await dialog({
        titel: 'Nichts Neues',
        html: '<p id="ein-zusammenfassung">Die Datei enthält nichts Neues. Alles ist schon vorhanden.</p>',
        knoepfe: [{ text: 'OK', art: 'primaer', id: 'ein-ok' }],
      });
      renderAlles();
      return;
    }
    const frage = (haupt || 'Keine neuen Einträge') + ' – übernehmen?';
    const ja = await dialog({
      titel: 'Datei einlesen',
      html: '<p id="ein-zusammenfassung"><strong>' + esc(frage) + '</strong></p>' +
        (weitere.length ? '<p>Außerdem: ' + esc(weitere.join(', ')) + '.</p>' : '') +
        '<p class="leise">Es wird zusammengeführt: Gleiche Einträge werden nicht doppelt angelegt, ' +
        'die neuere Version gewinnt, gelöschte Einträge bleiben gelöscht.</p>',
      knoepfe: [
        { text: 'Übernehmen', art: 'primaer', wert: true, id: 'ein-ok' },
        { text: 'Abbrechen', art: 'leise', wert: null, id: 'ein-abbrechen' },
      ],
    });
    if (!ja) return;
    const aenderungen = [].concat(
      rE.schreiben.map((d) => ({ bereich: 'eintraege', daten: d })),
      rA.schreiben.map((d) => ({ bereich: 'ausnahmen', daten: d })),
      rT.schreiben.map((d) => ({ bereich: 'taetigkeiten', daten: d })));
    if (einstNeu) {
      const e = Object.assign(standardEinst(), fe);
      if (!Array.isArray(e.schulen)) e.schulen = [];
      aenderungen.push({ bereich: 'werte', schluessel: 'einstellungen', daten: e });
    }
    if (!(await speichere(aenderungen))) return;
    try {
      await laden();
    } catch (e) {
      fehler('Daten konnten nicht neu geladen werden.');
    }
    await geraetSpeichern({ letzteUebertragung: zeitstempel() });
    toast('Übernommen: ' + (haupt || weitere.join(', ')));
    renderEinst();
    renderAlles();
  }

  /* ================= Navigation ================= */

  const ANSICHTEN = ['erfassen', 'woche', 'uebersicht', 'bericht', 'einstellungen'];
  /** Unterseiten von „Erfassen“ (eigene Adresse, damit „Zurück“ funktioniert) */
  const ERFASSEN_UNTER = ['stoppuhr', 'nachtragen'];

  function zeigeAnsicht() {
    let ziel = location.hash.replace('#', '');
    if (!zustand.ersteAnsicht) {
      // Beim Öffnen der App mit laufender Stoppuhr gleich die Stoppuhr zeigen
      zustand.ersteAnsicht = true;
      if ((ziel === '' || ziel === 'erfassen') && zustand.uhr) {
        ziel = 'stoppuhr';
        history.replaceState(null, '', '#stoppuhr');
      }
    }
    let name = ERFASSEN_UNTER.includes(ziel) ? 'erfassen' : ziel;
    if (!ANSICHTEN.includes(name)) name = 'erfassen';
    const unter = name === 'erfassen' ? (ERFASSEN_UNTER.includes(ziel) ? ziel : 'auswahl') : null;
    const wechsel = zustand.ansicht !== name || zustand.erfassenUnter !== unter;
    zustand.ansicht = name;
    zustand.erfassenUnter = unter;
    for (const a of ANSICHTEN) $('#ansicht-' + a).hidden = a !== name;
    if (unter === 'nachtragen' && wechsel) {
      $('#nach-zurueck').setAttribute('href', zustand.nachtragenAusWoche ? '#woche' : '#erfassen');
      $('#nach-zurueck').textContent = zustand.nachtragenAusWoche ? '← Zurück zur Woche' : '← Zurück';
    }
    zustand.nachtragenAusWoche = false;
    if (name === 'erfassen') {
      $('#erf-auswahl').hidden = unter !== 'auswahl';
      $('#uhr').hidden = unter !== 'stoppuhr';
      $('#nach').hidden = unter !== 'nachtragen';
    }
    for (const l of $$('.tabs a')) {
      if (l.dataset.tab === name) l.setAttribute('aria-current', 'page');
      else l.removeAttribute('aria-current');
    }
    if (name === 'einstellungen' && (wechsel || !$('#einst-form'))) renderEinst();
    renderAlles();
    if (wechsel) window.scrollTo(0, 0);
  }

  function renderAlles() {
    if (!zustand.bereit) return;
    renderUhr();
    renderHeute();
    renderVorlagenLeisten();
    renderErinnerung();
    if (zustand.ansicht === 'woche') renderWoche();
    if (zustand.ansicht === 'uebersicht') renderUebersicht();
    if (zustand.ansicht === 'bericht') renderBericht();
    if (zustand.ansicht === 'einstellungen') renderSicherung();
  }

  /* ================= Service Worker (offline und Aktualisierung) ================= */

  function swAnmelden() {
    if (!('serviceWorker' in navigator)) return;
    let neuLaden = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (neuLaden) location.reload();
    });
    const zeigeUpdate = (worker) => {
      const el = $('#hinweis-update');
      el.hidden = false;
      el.innerHTML = '<p>Neue Version verfügbar' + (zustand.uhr ? ' – die Stoppuhr läuft danach weiter' : '') + '.</p>' +
        '<button type="button" class="knopf klein primaer" id="update-laden">Neu laden</button>';
      $('#update-laden').onclick = () => {
        neuLaden = true;
        worker.postMessage({ typ: 'jetzt-aktivieren' });
      };
    };
    navigator.serviceWorker.register('sw.js').then((reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) zeigeUpdate(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        if (!w) return;
        w.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) zeigeUpdate(w);
        });
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    }).catch(() => { /* offline-Betrieb nicht möglich, App funktioniert trotzdem */ });
  }

  /* ================= Start ================= */

  async function start() {
    const hinweise = $('#hinweise');
    hinweise.innerHTML =
      '<div class="hinweis" id="hinweis-update" hidden></div>' +
      '<div class="hinweis laeuft" id="hinweis-uhr" hidden><p id="hinweis-uhr-text"></p>' +
      '<a class="knopf klein" href="#stoppuhr">Zur Stoppuhr</a></div>' +
      '<div class="hinweis toast" id="toast" hidden role="status"></div>';

    try {
      await laden();
    } catch (e) {
      $('#inhalt').innerHTML = '<section class="karte"><h2>Speicher nicht verfügbar</h2>' +
        '<p>Die App kann auf diesem Gerät keine Daten speichern (' + esc(e && e.message) + '). ' +
        'Bitte nicht im privaten Modus öffnen und die installierte App verwenden.</p></section>';
      return;
    }
    zustand.bereit = true;
    zustand.woche = R.isoWoche(heute());
    zustand.bericht = berichtStandard();
    S.dauerhaftAnfordern().then((ok) => {
      zustand.dauerhaft = ok;
      const el = $('#info-dauerhaft');
      if (el) el.textContent = ok ? 'ja' : 'nicht bestätigt';
    });

    nachtragenAufbauen();
    fuelleAuswahl($('#uhr-schule'), zustand.geraet.zuletztSchule || '');
    $('#uhr-schule').dataset.gesetzt = '1';
    fuelleChips($('#uhr-taet'), []);
    bindeNeu($('#uhr-schule'), $('#uhr-sneu'));
    bindeChipNeu($('#uhr-taet'), $('#uhr-neu'));
    if (zustand.geraet.zuletztSchule !== undefined) fuelleAuswahl($('#nt-schule'), zustand.geraet.zuletztSchule);

    $('#uhr-start').addEventListener('click', uhrStart);
    $('#uhr-pause').addEventListener('click', uhrPause);
    $('#uhr-wechseln').addEventListener('click', uhrWechseln);
    $('#uhr-ende').addEventListener('click', () => uhrEnde());
    $('#dialog-form').addEventListener('submit', (ev) => ev.preventDefault());

    document.addEventListener('click', (ev) => {
      const e = ev.target.closest('.eintrag[data-id]');
      if (e) { bearbeiten(e.dataset.id); return; }
      if (ev.target.closest('#soll-aendern')) { sollAendern(); return; }
      const nt = ev.target.closest('[data-nachtragen]');
      if (nt) { nachtragenAm(nt.dataset.nachtragen); return; }
      const vsOk = ev.target.closest('[data-vs-ok]');
      if (vsOk) { vorschlagUebernehmen(vsOk.dataset.vsOk, vsOk.dataset.datum, zustand.ansicht === 'woche'); return; }
      const vsWeg = ev.target.closest('[data-vs-weg]');
      if (vsWeg) { vorschlagAusgefallen(vsWeg.dataset.vsWeg, vsWeg.dataset.datum); return; }
      const vk = ev.target.closest('[data-vorlage]');
      if (vk) {
        const v = vorlagen().find((x) => x.id === vk.dataset.vorlage);
        if (v) vorlageAnwenden(vk.closest('[data-vorlagen]').dataset.vorlagen, v);
        return;
      }
      if (ev.target.closest('#vl-neu')) { vorlageDialog({}); return; }
      if (ev.target.closest('#vorlagen-liste')) { vorlageAktion(ev); return; }
      const ziel = ev.target.closest('[data-ziel="sicherung"]');
      if (ziel) setTimeout(() => { const s = $('#sicherung'); if (s) s.scrollIntoView(); }, 50);
      if (ev.target.closest('#schulen-liste')) schuleAktion(ev);
      if (ev.target.closest('#taet-liste')) taetAktion(ev);
    });
    $('#woche-zurueck').addEventListener('click', () => wocheBlaettern(-7));
    $('#woche-vor').addEventListener('click', () => wocheBlaettern(7));
    $('#woche-heute').addEventListener('click', () => { zustand.woche = R.isoWoche(heute()); renderWoche(); });
    $('#ueb-schule').addEventListener('change', (ev) => {
      zustand.uebSchule = ev.target.value === '__alle__' ? null : ev.target.value;
      renderUebersicht();
    });

    $('#bericht-form').addEventListener('change', berichtAuswahlLesen);
    $('#bericht-form').addEventListener('submit', (ev) => { ev.preventDefault(); berichtErstellen(); });

    window.addEventListener('hashchange', zeigeAnsicht);
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const vorher = JSON.stringify(zustand.uhr);
        await laden();
        if (JSON.stringify(zustand.uhr) !== vorher) renderUhr();
      } catch (e) { /* alter Stand bleibt */ }
      renderAlles();
      nachfragePruefen();
    });

    let letzterTag = heute();
    setInterval(() => {
      uhrTick();
      if (heute() !== letzterTag) { letzterTag = heute(); renderAlles(); }
    }, 1000);

    zeigeAnsicht();
    swAnmelden();
    nachfragePruefen();
  }

  /** Aus der Woche: „Nachtragen“ mit diesem Datum öffnen; „Zurück“ führt in die Woche. */
  function nachtragenAm(datum, ausWoche) {
    $('#nt-datum').value = datum;
    $('#nt-meldung').hidden = true;
    zustand.nachtragenAusWoche = ausWoche !== false;
    location.hash = '#nachtragen';
  }

  function wocheBlaettern(tage) {
    const mo = R.montagDerWoche(zustand.woche.jahr, zustand.woche.kw);
    zustand.woche = R.isoWoche(R.plusTage(mo, tage));
    renderWoche();
  }

  // Für Tests und spätere Erweiterungen (Export): Zugriff auf den Zustand.
  window.MSDApp = { zustand, version: APP_VERSION, uebertragungsDaten };

  start();
})();
