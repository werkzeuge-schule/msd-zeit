/*
 * MSD-Zeiterfassung – Speicher (IndexedDB, nur im Gerät)
 *
 * Datenbank "msd-zeit", Speicherbereiche:
 *   eintraege     – Arbeitszeit-Einträge            (Schlüssel: id)
 *   ausnahmen     – Wochen-Ausnahmen vom Soll       (Schlüssel: id = "JJJJ-Www")
 *   taetigkeiten  – Tätigkeitsliste                 (Schlüssel: id)
 *   werte         – einzelne Werte: "einstellungen", "stoppuhr", "geraet"
 *
 * Alle Funktionen geben Promises zurück. Fehler werden an den Aufrufer
 * weitergereicht; die App fängt sie mit try/catch ab.
 */
(function (global) {
  'use strict';

  const NAME = 'msd-zeit';
  const VERSION = 1;
  let dbPromise = null;

  function oeffnen() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      let anfrage;
      try {
        anfrage = indexedDB.open(NAME, VERSION);
      } catch (e) {
        reject(e);
        return;
      }
      anfrage.onupgradeneeded = () => {
        const db = anfrage.result;
        for (const s of ['eintraege', 'ausnahmen', 'taetigkeiten']) {
          if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('werte')) db.createObjectStore('werte');
      };
      anfrage.onsuccess = () => resolve(anfrage.result);
      anfrage.onerror = () => reject(anfrage.error);
      anfrage.onblocked = () => reject(new Error('Datenbank ist blockiert. Bitte andere Fenster der App schließen.'));
    });
    dbPromise.catch(() => { dbPromise = null; });
    return dbPromise;
  }

  function anfrageZuPromise(a) {
    return new Promise((resolve, reject) => {
      a.onsuccess = () => resolve(a.result);
      a.onerror = () => reject(a.error);
    });
  }

  async function alle(bereich) {
    const db = await oeffnen();
    return anfrageZuPromise(db.transaction(bereich).objectStore(bereich).getAll());
  }

  async function wert(schluessel) {
    const db = await oeffnen();
    return anfrageZuPromise(db.transaction('werte').objectStore('werte').get(schluessel));
  }

  /**
   * Schreibt mehrere Änderungen in EINER Transaktion (alles oder nichts).
   * aenderungen: [{ bereich, daten }]                 → put (eintraege/ausnahmen/taetigkeiten)
   *              [{ bereich: 'werte', schluessel, daten }]   → put; daten === null → löschen
   */
  async function schreiben(aenderungen) {
    const db = await oeffnen();
    const bereiche = [...new Set(aenderungen.map((a) => a.bereich))];
    return new Promise((resolve, reject) => {
      const t = db.transaction(bereiche, 'readwrite');
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('Speichern abgebrochen'));
      for (const a of aenderungen) {
        const s = t.objectStore(a.bereich);
        if (a.bereich === 'werte') {
          if (a.daten === null) s.delete(a.schluessel);
          else s.put(a.daten, a.schluessel);
        } else {
          s.put(a.daten);
        }
      }
    });
  }

  /** Bittet den Browser, die Daten nicht von selbst zu löschen. */
  async function dauerhaftAnfordern() {
    try {
      if (navigator.storage && navigator.storage.persist) {
        if (await navigator.storage.persisted()) return true;
        return await navigator.storage.persist();
      }
    } catch (e) { /* nicht unterstützt */ }
    return false;
  }

  global.MSDSpeicher = { oeffnen, alle, wert, schreiben, dauerhaftAnfordern };
})(typeof window !== 'undefined' ? window : globalThis);
