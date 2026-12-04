/*
 * MSD-Zeiterfassung – Rechnen und Formatieren
 * Reine Funktionen ohne Bildschirm und ohne Speicher. Sie werden von der App
 * und später auch vom Export (Excel, Word, PDF) benutzt.
 *
 * Datumswerte: Zeichenkette "JJJJ-MM-TT" (Ortszeit).
 * Uhrzeiten:   Zeichenkette "HH:MM" (24 h).
 * Dauern:      ganze Minuten.
 */
(function (global) {
  'use strict';

  const WOCHENTAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
  const WOCHENTAGE_KURZ = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const MONATE_KURZ = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];

  const pad2 = (n) => String(n).padStart(2, '0');

  /* ---------- Datum ---------- */

  function datumAus(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function zuDate(iso) {
    const [j, m, t] = iso.split('-').map(Number);
    return new Date(j, m - 1, t);
  }
  function plusTage(iso, n) {
    const d = zuDate(iso);
    d.setDate(d.getDate() + n);
    return datumAus(d);
  }
  /** 0 = Montag … 6 = Sonntag */
  function wochentag(iso) {
    return (zuDate(iso).getDay() + 6) % 7;
  }
  function montagVon(iso) {
    return plusTage(iso, -wochentag(iso));
  }
  /** ISO-Kalenderwoche: { jahr, kw } */
  function isoWoche(iso) {
    const donnerstag = plusTage(iso, 3 - wochentag(iso));
    const jahr = Number(donnerstag.slice(0, 4));
    const ersterDo = plusTage(jahr + '-01-04', 3 - wochentag(jahr + '-01-04'));
    const kw = 1 + Math.round((zuDate(donnerstag) - zuDate(ersterDo)) / (7 * 864e5));
    return { jahr, kw };
  }
  /** Montag einer ISO-Woche als "JJJJ-MM-TT" */
  function montagDerWoche(jahr, kw) {
    const vierter = jahr + '-01-04';
    return plusTage(montagVon(vierter), (kw - 1) * 7);
  }
  function wochenId(jahr, kw) {
    return jahr + '-W' + pad2(kw);
  }
  function datumZeit(ms) {
    const d = new Date(ms);
    return { datum: datumAus(d), zeit: pad2(d.getHours()) + ':' + pad2(d.getMinutes()) };
  }

  /* ---------- Uhrzeit und Dauer ---------- */

  function zeitZuMin(z) {
    if (!z) return null;
    const [h, m] = z.split(':').map(Number);
    return h * 60 + m;
  }
  function minZuZeit(min) {
    min = ((min % 1440) + 1440) % 1440;
    return pad2(Math.floor(min / 60)) + ':' + pad2(min % 60);
  }
  /** Minuten zwischen von und bis abzüglich Pause; bis vor von = über Mitternacht */
  function dauerAusVonBis(von, bis, pause) {
    let d = zeitZuMin(bis) - zeitZuMin(von);
    if (d < 0) d += 1440;
    return Math.max(0, d - (pause || 0));
  }

  /* ---------- Formatieren (wie im Formular) ---------- */

  function zahl(wert, stellen) {
    return wert.toFixed(stellen).replace('.', ',');
  }
  /** 330 → "5,50 h"; mit vorzeichen: "+5,50 h" / "−5,50 h" */
  function fmtStunden(minuten, opt) {
    opt = opt || {};
    const h = Math.round(minuten / 60 * 100) / 100;
    let s = zahl(Math.abs(h), 2);
    if (h < 0) s = '−' + s;
    else if (opt.vorzeichen && h > 0) s = '+' + s;
    return opt.ohneEinheit ? s : s + ' h';
  }
  /** "08:00" → "08.00" */
  function fmtZeit(z) {
    return z ? z.replace(':', '.') : '';
  }
  function fmtUhr(z) {
    return z ? fmtZeit(z) + ' Uhr' : '';
  }
  /** "2026-03-02" → "02.03.2026" */
  function fmtDatum(iso) {
    if (!iso) return '';
    const [j, m, t] = iso.split('-');
    return t + '.' + m + '.' + j;
  }
  function fmtDatumKurz(iso) {
    const [, m, t] = iso.split('-');
    return t + '.' + m + '.';
  }
  function fmtMonat(jahr, monat0, kurz) {
    return (kurz ? MONATE_KURZ : MONATE)[monat0] + ' ' + jahr;
  }
  /** "KW 10 vom 02.03. bis 08.03.2026" */
  function fmtWoche(jahr, kw) {
    const mo = montagDerWoche(jahr, kw);
    return 'KW ' + kw + ' vom ' + fmtDatumKurz(mo) + ' bis ' + fmtDatum(plusTage(mo, 6));
  }
  /** Eingabe "1,5" oder "1.5" → 1.5; leer/ungültig → null */
  function leseZahl(text) {
    if (text === null || text === undefined) return null;
    const t = String(text).trim().replace(/\s/g, '').replace(',', '.');
    if (t === '') return null;
    const z = Number(t);
    return Number.isFinite(z) ? z : null;
  }

  /* ---------- Einträge ---------- */

  function aktive(eintraege) {
    return eintraege.filter((e) => !e.geloescht);
  }
  function sortiereEintraege(liste) {
    return liste.slice().sort((a, b) =>
      a.datum.localeCompare(b.datum) ||
      (zeitZuMin(a.von) ?? 9999) - (zeitZuMin(b.von) ?? 9999) ||
      String(a.erstelltAm || '').localeCompare(String(b.erstelltAm || '')));
  }
  function summe(liste) {
    return liste.reduce((s, e) => s + (e.dauer || 0), 0);
  }
  /**
   * Arbeitszeit-Blöcke eines Tages: direkt aneinander anschließende Einträge
   * (bis = von des nächsten) werden zusammengefasst.
   * Rückgabe: { bloecke: [{von, bis}], ohneZeit: Minuten }
   */
  function bloecke(eintraegeEinesTages) {
    const mitZeit = sortiereEintraege(eintraegeEinesTages.filter((e) => e.von && e.bis));
    const ergebnis = [];
    for (const e of mitZeit) {
      const letzter = ergebnis[ergebnis.length - 1];
      if (letzter && letzter.bis === e.von) letzter.bis = e.bis;
      else ergebnis.push({ von: e.von, bis: e.bis });
    }
    const ohneZeit = summe(eintraegeEinesTages.filter((e) => !(e.von && e.bis)));
    return { bloecke: ergebnis, ohneZeit };
  }

  /* ---------- Soll, Ist, Saldo ---------- */

  /** Tag, ab dem gerechnet wird (einschließlich). */
  function rechenBeginn(einst) {
    return einst.stichtag || einst.schuljahrBeginn || '1970-01-01';
  }
  /** Ausnahmen als Map wochenId → Ausnahme (nur nicht gelöschte) */
  function ausnahmenMap(ausnahmen) {
    const m = new Map();
    for (const a of ausnahmen || []) if (!a.geloescht) m.set(a.id, a);
    return m;
  }
  /** Soll einer Woche in Minuten (Standard oder Ausnahme) */
  function sollWoche(jahr, kw, einst, amap) {
    const a = amap.get(wochenId(jahr, kw));
    const stunden = a ? a.sollStunden : (einst.sollWocheStunden || 0);
    return stunden * 60;
  }
  /** Soll eines Tages: Wochensoll gleichmäßig auf Montag bis Freitag verteilt. */
  function sollTag(iso, einst, amap) {
    if (wochentag(iso) > 4) return 0;
    const w = isoWoche(iso);
    return sollWoche(w.jahr, w.kw, einst, amap) / 5;
  }
  /** Soll im Zeitraum [von, bis], nur Tage ab Rechenbeginn */
  function sollZeitraum(von, bis, einst, amap) {
    const beginn = rechenBeginn(einst);
    if (von < beginn) von = beginn;
    let s = 0;
    for (let d = von; d <= bis; d = plusTage(d, 1)) s += sollTag(d, einst, amap);
    return s;
  }
  /** Ist im Zeitraum [von, bis]; optional nur eine Schule; optional ab Rechenbeginn */
  function istZeitraum(eintraege, von, bis, opt) {
    opt = opt || {};
    if (opt.einst && von < rechenBeginn(opt.einst)) von = rechenBeginn(opt.einst);
    return summe(aktive(eintraege).filter((e) =>
      e.datum >= von && e.datum <= bis &&
      (opt.schule === undefined || opt.schule === null || e.schule === opt.schule)));
  }
  /** Saldo gesamt in Minuten bis einschließlich "bis", inkl. Übertrag */
  function saldoBis(bis, eintraege, einst, amap) {
    const beginn = rechenBeginn(einst);
    const uebertrag = (einst.uebertragStunden || 0) * 60;
    if (bis < beginn) return uebertrag;
    return uebertrag + istZeitraum(eintraege, beginn, bis) - sollZeitraum(beginn, bis, einst, amap);
  }
  /** Zahlen einer ISO-Woche */
  function wochenZahlen(jahr, kw, eintraege, einst, amap) {
    const mo = montagDerWoche(jahr, kw);
    const so = plusTage(mo, 6);
    const ist = istZeitraum(eintraege, mo, so);
    const soll = sollZeitraum(mo, so, einst, amap);
    return {
      montag: mo, sonntag: so, ist, soll, differenz: ist - soll,
      saldo: saldoBis(so, eintraege, einst, amap),
      ausnahme: amap.get(wochenId(jahr, kw)) || null,
    };
  }
  /**
   * Monatsübersicht des Schuljahres.
   * grenze: letzter Tag, bis zu dem Soll und Saldo zählen (z. B. Sonntag der aktuellen Woche).
   * schule: null = alle Schulen; sonst nur Ist dieser Schule (ohne Soll/Saldo).
   */
  function monatsUebersicht(eintraege, einst, amap, grenze, schule) {
    const zeilen = [];
    if (!einst.schuljahrBeginn || !einst.schuljahrEnde) return zeilen;
    const beginn = rechenBeginn(einst);
    let saldo = (einst.uebertragStunden || 0) * 60;
    let j = Number(einst.schuljahrBeginn.slice(0, 4));
    let m = Number(einst.schuljahrBeginn.slice(5, 7)) - 1;
    const endeSchluessel = einst.schuljahrEnde.slice(0, 7);
    for (let i = 0; i < 24; i++) {
      const schluessel = j + '-' + pad2(m + 1);
      if (schluessel > endeSchluessel) break;
      let von = schluessel + '-01';
      let bis = datumAus(new Date(j, m + 1, 0));
      if (von < einst.schuljahrBeginn) von = einst.schuljahrBeginn;
      if (bis > einst.schuljahrEnde) bis = einst.schuljahrEnde;
      const zeile = { jahr: j, monat: m, von, bis, ist: null, soll: null, differenz: null, saldo: null, gezaehlt: false };
      if (schule !== null && schule !== undefined) {
        zeile.ist = istZeitraum(eintraege, von, bis, { schule });
      } else if (von <= grenze && bis >= beginn) {
        const bisG = bis > grenze ? grenze : bis;
        zeile.ist = istZeitraum(eintraege, von, bisG, { einst });
        zeile.soll = sollZeitraum(von, bisG, einst, amap);
        zeile.differenz = zeile.ist - zeile.soll;
        saldo += zeile.differenz;
        zeile.saldo = saldo;
        zeile.gezaehlt = true;
      }
      zeilen.push(zeile);
      m++;
      if (m > 11) { m = 0; j++; }
    }
    return zeilen;
  }

  /**
   * Übersicht nach Kalenderwochen des Schuljahres (bis zur Woche, die "grenze" enthält).
   * schule: null = alle Schulen (mit Soll und Saldo); sonst nur Ist dieser Schule.
   */
  function wochenUebersicht(eintraege, einst, amap, grenze, schule) {
    const zeilen = [];
    if (!einst.schuljahrBeginn || !einst.schuljahrEnde) return zeilen;
    const beginn = rechenBeginn(einst);
    const letzter = grenze < einst.schuljahrEnde ? grenze : einst.schuljahrEnde;
    let saldo = (einst.uebertragStunden || 0) * 60;
    for (let mo = montagVon(einst.schuljahrBeginn); mo <= letzter; mo = plusTage(mo, 7)) {
      const so = plusTage(mo, 6);
      const w = isoWoche(mo);
      const z = { jahr: w.jahr, kw: w.kw, montag: mo, sonntag: so, ist: null, soll: null, differenz: null, saldo: null,
        gezaehlt: false, ausnahme: amap.get(wochenId(w.jahr, w.kw)) || null };
      if (schule !== null && schule !== undefined) {
        z.ist = istZeitraum(eintraege, mo, so, { schule });
      } else if (so >= beginn) {
        z.ist = istZeitraum(eintraege, mo, so, { einst });
        z.soll = sollZeitraum(mo, so, einst, amap);
        z.differenz = z.ist - z.soll;
        saldo += z.differenz;
        z.saldo = saldo;
        z.gezaehlt = true;
      } else {
        z.ist = istZeitraum(eintraege, mo, so);
      }
      zeilen.push(z);
    }
    return zeilen;
  }

  /* ---------- Tätigkeiten eines Eintrags ---------- */

  /** Liste der Tätigkeiten (neu: Feld "taetigkeiten"; ältere Einträge: Feld "taetigkeit") */
  function taetigkeitenVon(e) {
    if (e && Array.isArray(e.taetigkeiten) && e.taetigkeiten.length) return e.taetigkeiten.slice();
    return e && e.taetigkeit ? [e.taetigkeit] : [];
  }
  function taetigkeitText(e) {
    return taetigkeitenVon(e).join(', ');
  }

  /* ---------- Bericht (Tätigkeitsnachweis) ---------- */

  /** 40 → "40", 40.5 → "40,5" */
  function fmtZahlKurz(z) {
    if (z === null || z === undefined || z === '') return '';
    return String(Math.round(z * 100) / 100).replace('.', ',');
  }
  function schuljahrText(einst) {
    const j = Number(String(einst.schuljahrBeginn || '').slice(0, 4));
    return j ? j + '/' + pad2((j + 1) % 100) : '';
  }

  /**
   * Stellt den Inhalt des Tätigkeitsnachweises zusammen – unabhängig vom Format.
   * opt: { eintraege, einst, ausnahmen, von, bis, schule (null = alle), zeitraumText }
   */
  function berichtDaten(opt) {
    const einst = opt.einst;
    const amap = ausnahmenMap(opt.ausnahmen);
    const von = opt.von, bis = opt.bis;
    const schule = opt.schule === undefined ? null : opt.schule;
    const passt = (e) => schule === null || e.schule === schule;
    const imZeitraum = sortiereEintraege(aktive(opt.eintraege).filter((e) => e.datum >= von && e.datum <= bis && passt(e)));
    const schulenImBericht = [...new Set(imZeitraum.map((e) => e.schule).filter(Boolean))];
    const mitSchule = schule === null && schulenImBericht.length > 1;

    let titel;
    if (schule) titel = 'MSD-Einsatz an der ' + schule + ' im Schuljahr ' + schuljahrText(einst);
    else titel = 'MSD-Einsatz im Schuljahr ' + schuljahrText(einst) +
      (schulenImBericht.length ? ' (' + (schulenImBericht.length > 1 ? 'Schulen: ' : 'Schule: ') + schulenImBericht.join(', ') + ')' : '');
    const person = [einst.name, einst.amt].filter(Boolean).join(', ');
    let stunden = '';
    if (einst.urStunden !== null && einst.urStunden !== undefined && einst.urStunden !== '') {
      stunden = '(' + fmtZahlKurz(einst.urStunden) + ' UR-Stunden = ' + fmtZahlKurz(einst.sollWocheStunden) + ' Zeitstunden pro Woche)';
    } else if (einst.sollWocheStunden) {
      stunden = '(' + fmtZahlKurz(einst.sollWocheStunden) + ' Zeitstunden pro Woche)';
    }

    const wochen = [];
    for (let mo = montagVon(von); mo <= bis; mo = plusTage(mo, 7)) {
      const so = plusTage(mo, 6);
      const a = mo < von ? von : mo;
      const b = so > bis ? bis : so;
      const w = isoWoche(mo);
      const ausnahme = amap.get(wochenId(w.jahr, w.kw)) || null;
      const eintraegeWoche = imZeitraum.filter((e) => e.datum >= a && e.datum <= b);
      const tage = [];
      for (let d = a; d <= b; d = plusTage(d, 1)) {
        const liste = eintraegeWoche.filter((e) => e.datum === d);
        if (wochentag(d) > 4 && !liste.length) continue; // Wochenende nur mit Einträgen
        const bl = bloecke(liste);
        const zeiten = bl.bloecke.map((x) => fmtZeit(x.von) + '–' + fmtUhr(x.bis));
        if (bl.ohneZeit) zeiten.push('+ ' + fmtStunden(bl.ohneZeit));
        const taet = [];
        for (const e of liste) {
          const namen = taetigkeitenVon(e);
          const std = e.ustd ? ' (' + e.ustd + '. Std.)' : '';
          namen.forEach((n, i) => {
            let zeile = n + std;
            if (i === namen.length - 1) {
              if (mitSchule && e.schule) zeile += ' · ' + e.schule;
              if (e.notiz) zeile += ' – ' + e.notiz;
            }
            taet.push(zeile);
          });
        }
        tage.push({ datum: d, wochentag: WOCHENTAGE[wochentag(d)], datumText: fmtDatum(d), minuten: summe(liste), zeiten, taetigkeiten: taet });
      }
      if (!tage.length) continue;
      const ist = istZeitraum(opt.eintraege, a, b, { schule });
      const istAlle = istZeitraum(opt.eintraege, a, b);
      const soll = sollZeitraum(a, b, einst, amap);
      const differenz = istZeitraum(opt.eintraege, a, b, { einst }) - soll;
      const saldo = saldoBis(b, opt.eintraege, einst, amap);
      const erster = tage[0].datum, letzterTag = tage[tage.length - 1].datum;
      let zeile;
      const klammer = fmtStunden(differenz, { vorzeichen: true }) + ' diese Woche; Saldo gesamt ' + fmtStunden(saldo, { vorzeichen: true });
      if (schule !== null) {
        zeile = 'Wochenarbeitszeit in Zeitstunden an dieser Schule: ' + fmtStunden(ist) +
          ' (alle Schulen: ' + fmtStunden(istAlle) + '; ' + klammer + ')';
      } else {
        zeile = 'Wochenarbeitszeit in Zeitstunden: ' + fmtStunden(ist) + ' (' + klammer + ')';
      }
      if (ausnahme) zeile += ' – Sollzeit in dieser Woche ' + fmtStunden(ausnahme.sollStunden * 60) + ': ' + (ausnahme.grund || 'geändert');
      wochen.push({
        jahr: w.jahr, kw: w.kw, von: a, bis: b,
        titel: 'KW ' + w.kw + ' vom ' + fmtDatumKurz(erster) + ' bis ' + fmtDatum(letzterTag),
        grund: ausnahme ? (ausnahme.grund || 'geändert') : null,
        ohneTabelle: !eintraegeWoche.length && !!ausnahme,
        tage, ist, istAlle, soll, differenz, saldo, zeile,
      });
    }

    const ist = istZeitraum(opt.eintraege, von, bis, { schule });
    const istAlle = istZeitraum(opt.eintraege, von, bis);
    const soll = sollZeitraum(von, bis, einst, amap);
    const differenz = istZeitraum(opt.eintraege, von, bis, { einst }) - soll;
    const saldo = saldoBis(bis, opt.eintraege, einst, amap);
    const summen = [];
    if (schule !== null) {
      summen.push(['Summe des Zeitraums an dieser Schule', ist]);
      summen.push(['Summe des Zeitraums (alle Schulen)', istAlle]);
    } else {
      summen.push(['Summe des Zeitraums', ist]);
    }
    summen.push(['Soll', soll], ['Differenz', differenz], ['Saldo gesamt (inkl. Übertrag) zum ' + fmtDatum(bis), saldo]);

    return {
      titel, person, stunden, zeitraum: opt.zeitraumText || ('Zeitraum: ' + fmtDatum(von) + ' bis ' + fmtDatum(bis)),
      von, bis, schule, wochen, eintraege: imZeitraum,
      summe: { ist, istAlle, soll, differenz, saldo },
      summen: summen.map(([text, min]) => ({ text, minuten: min,
        wert: fmtStunden(min, { vorzeichen: text === 'Differenz' || text.startsWith('Saldo') }) })),
    };
  }

  /* ---------- Stoppuhr ---------- */

  /** Pausenzeit in ms bis zum Zeitpunkt "bis" (offene Pause läuft bis "bis") */
  function pausenMs(uhr, bis) {
    let s = 0;
    for (const p of uhr.pausen || []) {
      const b = Math.max(p.beginn, uhr.start);
      const e = Math.min(p.ende == null ? bis : p.ende, bis);
      if (e > b) s += e - b;
    }
    return s;
  }
  /** Vergangene Arbeitszeit in ms – immer aus dem gespeicherten Startzeitpunkt berechnet */
  function vergangenMs(uhr, jetzt) {
    return Math.max(0, jetzt - uhr.start - pausenMs(uhr, jetzt));
  }
  function istPausiert(uhr) {
    const p = (uhr.pausen || [])[uhr.pausen.length - 1];
    return !!(p && p.ende == null);
  }
  /** "01:23:45" */
  function fmtUhrzeitDauer(ms) {
    const s = Math.floor(ms / 1000);
    return pad2(Math.floor(s / 3600)) + ':' + pad2(Math.floor(s / 60) % 60) + ':' + pad2(s % 60);
  }
  /** Daten für einen Eintrag aus der Stoppuhr, beendet zum Zeitpunkt "ende" (ms) */
  function eintragAusUhr(uhr, ende) {
    const minute = 60000;
    const a = Math.floor(uhr.start / minute) * minute;
    const b = Math.floor(ende / minute) * minute;
    const pause = Math.round(pausenMs(uhr, ende) / minute);
    const s = datumZeit(uhr.start);
    return {
      datum: s.datum,
      von: s.zeit,
      bis: datumZeit(ende).zeit,
      pausenMinuten: pause,
      dauer: Math.max(0, Math.round((b - a) / minute) - pause),
      quelle: 'stoppuhr',
      schule: uhr.schule,
      taetigkeiten: taetigkeitenVon(uhr),
      taetigkeit: taetigkeitText(uhr),
    };
  }
  /** Soll nachgefragt werden „Läuft das noch?“ (über 8 Stunden oder über Mitternacht) */
  function sollNachfragen(uhr, jetzt) {
    const bezug = Math.max(uhr.start, uhr.bestaetigtAm || 0);
    return jetzt - bezug > 8 * 3600e3 || datumZeit(bezug).datum !== datumZeit(jetzt).datum;
  }

  /* ---------- Zusammenführen (Übertragungsdatei) ---------- */

  function neuer(a, b) {
    return String(a.geaendertAm || '') > String(b.geaendertAm || '');
  }
  /**
   * Führt eine Liste fremder Datensätze mit den eigenen zusammen.
   * Gleiche id: die neuere Version gewinnt. Gelöschte bleiben gelöscht.
   * Rückgabe: { schreiben: [...], neu, geaendert, geloescht }
   */
  function zusammenfuehren(eigene, fremde, opt) {
    opt = opt || {};
    const map = new Map(eigene.map((e) => [e.id, e]));
    const namen = opt.gleicherName ? new Set(eigene.map((e) => opt.gleicherName(e))) : null;
    const ergebnis = { schreiben: [], neu: 0, geaendert: 0, geloescht: 0 };
    for (const f of fremde || []) {
      if (!f || typeof f.id !== 'string') continue;
      const e = map.get(f.id);
      if (!e) {
        if (namen && namen.has(opt.gleicherName(f))) continue; // gleicher Name schon vorhanden
        ergebnis.schreiben.push(f); // auch Gelöschte merken, damit sie gelöscht bleiben
        if (!f.geloescht) ergebnis.neu++;
        continue;
      }
      if (opt.einfach) {
        // Wochen-Ausnahmen und Tätigkeiten: nur „die neuere Version gewinnt“
        if (neuer(f, e)) {
          ergebnis.schreiben.push(f);
          if (f.geloescht && !e.geloescht) ergebnis.geloescht++;
          else ergebnis.geaendert++;
        }
        continue;
      }
      if (e.geloescht) continue; // bleibt gelöscht
      if (f.geloescht) {
        ergebnis.schreiben.push(Object.assign({}, e, { geloescht: true, geaendertAm: neuer(f, e) ? f.geaendertAm : e.geaendertAm }));
        ergebnis.geloescht++;
        continue;
      }
      if (neuer(f, e)) {
        ergebnis.schreiben.push(f);
        ergebnis.geaendert++;
      }
    }
    return ergebnis;
  }

  /* ---------- Sonstiges ---------- */

  function neueId() {
    if (global.crypto && global.crypto.randomUUID) return global.crypto.randomUUID();
    const b = new Uint8Array(16);
    global.crypto.getRandomValues(b);
    return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  }

  global.MSDRechnen = {
    WOCHENTAGE, WOCHENTAGE_KURZ, MONATE, MONATE_KURZ, pad2,
    datumAus, zuDate, plusTage, wochentag, montagVon, isoWoche, montagDerWoche, wochenId, datumZeit,
    zeitZuMin, minZuZeit, dauerAusVonBis,
    fmtStunden, fmtZeit, fmtUhr, fmtDatum, fmtDatumKurz, fmtMonat, fmtWoche, leseZahl,
    aktive, sortiereEintraege, summe, bloecke,
    rechenBeginn, ausnahmenMap, sollWoche, sollTag, sollZeitraum, istZeitraum, saldoBis, wochenZahlen, monatsUebersicht,
    wochenUebersicht, taetigkeitenVon, taetigkeitText, fmtZahlKurz, schuljahrText, berichtDaten,
    pausenMs, vergangenMs, istPausiert, fmtUhrzeitDauer, eintragAusUhr, sollNachfragen,
    zusammenfuehren, neueId,
  };
})(typeof window !== 'undefined' ? window : globalThis);
