# MSD-Zeiterfassung (MSD-Zeit)

Ein Werkzeug **nur für die Lehrkraft** im Mobilen Sonderpädagogischen Dienst
(MSD) in Bayern. Damit erfasst du deine Arbeitszeit schnell, auch unterwegs
am iPhone. Plus- und Minusstunden werden automatisch berechnet. Die App läuft
als installierbare Web-App (PWA) auf iPhone und Laptop und funktioniert nach
dem ersten Laden komplett offline.

## Kurzanleitung
In der App gibt es eine Kurzanleitung (`anleitung.html`): erreichbar unter
**Einstellungen → Kurzanleitung öffnen** und, solange noch keine Einträge da sind,
über einen Hinweis auf der Startseite. Sie funktioniert auch offline und eignet sich
zum Weitergeben an Kolleg:innen.

## Adresse
**https://werkzeuge-schule.github.io/msd-zeit/**

Kurzanleitung: https://werkzeuge-schule.github.io/msd-zeit/anleitung.html

> Früher lag die App unter `fr1sch.github.io/msd/werkzeuge/msd-zeit/`. Die Daten
> ziehen nicht automatisch mit um: In der alten App eine Übertragungsdatei
> erstellen und in der neuen App einlesen.

## Installation

**iPhone (Safari)**
1. Die Adresse der App in **Safari** öffnen.
2. Unten auf **Teilen** tippen (Quadrat mit Pfeil nach oben).
3. **Zum Home-Bildschirm** wählen und **Hinzufügen** tippen.
4. Ab jetzt die App immer über das Symbol „MSD-Zeit“ auf dem Home-Bildschirm öffnen.

**Laptop (Chrome oder Edge)**
1. Die Adresse der App öffnen.
2. In der Adresszeile auf das Symbol **App installieren** klicken
   (oder Menü ⋮ → „App installieren“ bzw. „Apps → Diese Website als App installieren“).

> **Wichtig am iPhone:** Immer die installierte App öffnen, nicht Safari – die
> beiden haben getrennte Speicher. Einträge in Safari sieht die App nicht und umgekehrt.

## Zeit erfassen

Unter „Erfassen“ wählst du zuerst **Stoppuhr** oder **Nachtragen**; „← Zurück“
führt wieder zur Auswahl. Läuft die Stoppuhr, öffnet „Erfassen“ gleich die Stoppuhr.
Die Tätigkeiten stehen nach Bereichen geordnet (Mit Schüler:in, Gespräche und
Beratung, Vorbereitung und Material, Organisation, Sonstiges), darin alphabetisch.
Den Bereich einer Tätigkeit änderst du in den Einstellungen mit „Ändern“.

### Stoppuhr
1. Schule wählen und eine oder mehrere Tätigkeiten antippen (angetippte Felder sind dunkelgrün
   gefüllt), dann **Start** tippen.
2. Während sie läuft, siehst du die vergangene Zeit, die Tätigkeit und die Startzeit.
   - **Pause / Weiter:** Pausen werden später abgezogen.
   - **Wechseln:** Neue Tätigkeit(en) (und ggf. Schule) wählen. Die laufende Tätigkeit
     wird genau zu diesem Zeitpunkt gespeichert, die neue startet sofort – ohne Lücke.
   - **Ende:** Der Eintrag wird mit Anfangs- und Endzeit gespeichert. Danach kannst
     du Notiz und Unterrichtsstunde ergänzen oder überspringen.
3. Die Zeit wird immer aus dem gespeicherten Startzeitpunkt berechnet. Sie stimmt also
   auch, wenn du die App schließt, das iPhone sperrst oder neu startest.
4. Läuft die Uhr länger als 8 Stunden oder über Mitternacht, fragt die App beim
   Öffnen: **„Läuft das noch?“** – mit „Ja, weiter“ oder „Endzeit eintragen“.

### Nachtragen
Schule und Datum wählen und **eine oder mehrere Tätigkeiten** antippen
(z. B. „Elterngespräch“ und „Beratung Lehrkraft“ im selben Termin). Dann umschalten:
- **von–bis** (mit Knopf „Jetzt“ und optionaler Pause) oder
- **Dauer** (z. B. 1 h 30 min) – dann bleiben von und bis leer.

Mit **„Letzten Eintrag kopieren“** füllst du das Formular mit dem zuletzt
angelegten Eintrag (Datum: heute). Unter „+ Eigene Tätigkeit …“ legst du neue
Tätigkeiten an; sie bleiben dauerhaft in der Liste.

Jeder Eintrag lässt sich später antippen, **bearbeiten** oder **löschen** –
in der Liste „Heute“ oder in der Wochenansicht. Vor dem Löschen fragt die App nach.
In der Wochenansicht öffnet ein Tipp auf einen leeren Tag „Nachtragen“ mit diesem Datum.

### Vorlagen für regelmäßige Tätigkeiten
In den Einstellungen unter **Vorlagen** (oder beim Bearbeiten eines Eintrags mit
**Als Vorlage speichern**) legst du Vorlagen an: Name, Schule, Tätigkeiten, auf
Wunsch Uhrzeit und Wochentag. Über Stoppuhr und Nachtragen füllt ein Tipp auf die
Vorlage das Formular aus. Hat die Vorlage einen Wochentag, erscheint an diesem Tag
(ab der Woche, in der sie angelegt wurde) unter „Heute“ und in der Woche ein
**Vorschlag**: **Übernehmen** legt den Eintrag an, **Ausgefallen** blendet ihn aus.
Es wird nie automatisch etwas eingetragen. In Wochen mit Soll 0 (z. B. Ferien)
erscheinen keine Vorschläge. Vorlagen gehören zu den Einstellungen und werden mit
der Übertragungsdatei übertragen.

## Woche und Übersicht
- **Woche:** Kalenderwoche nach ISO (Montag bis Sonntag) mit Arbeitszeit-Blöcken,
  Tätigkeiten, Tagesstunden sowie Ist, Soll, Plus/Minus und Saldo gesamt
  (inklusive Übertrag). Mit **„Soll dieser Woche ändern“** setzt du für Ferien,
  Krankheit, Feiertage oder Fortbildung 0 h oder einen eigenen Wert.
- **Übersicht:** alle Kalenderwochen des Schuljahres bis zur aktuellen Woche
  (neueste oben) mit Ist, Soll, Plus/Minus, laufendem Saldo und dem Grund bei
  geändertem Soll; auch nach einer Schule filterbar (dann nur Ist-Stunden).

**So wird gerechnet:** Das Wochen-Soll wird gleichmäßig auf Montag bis Freitag
verteilt. Gezählt wird ab dem **Stichtag** (einschließlich); der **Übertrag** ist
dein Stand an diesem Tag. Der Saldo zählt bis zum Ende der angezeigten Woche
(in der Übersicht: bis zum Ende der aktuellen Woche).

## Bericht exportieren (Tätigkeitsnachweis)
Im Bereich **Bericht**:
1. **Zeitraum** wählen: Woche, Monat, ganzes Schuljahr (bis heute) oder frei (von–bis).
2. **Schule** wählen: alle oder eine bestimmte.
3. **Format** wählen: Excel, Word oder PDF – dann **Bericht erstellen**.

Am iPhone öffnet sich das Teilen-Menü (z. B. „In Dateien sichern“, Mail, AirDrop),
am Laptop wird die Datei heruntergeladen. Der Dateiname sieht so aus:
`MSD-Taetigkeitsnachweis_2026-03_GS-Musterstadt.pdf`.

Vor dem Export zeigt die App, wann zuletzt Daten vom anderen Gerät eingelesen
wurden („Letzte Übertragung: vor 5 Tagen“). Einträge, die nur auf dem anderen Gerät
stehen, fehlen sonst im Bericht. Eine gerade laufende Stoppuhr ist noch nicht enthalten.

**Aufbau (Word und PDF, A4 hochkant):**
- Kopf: „MSD-Einsatz an der [Schule] im Schuljahr [2026/27]“, Name und
  Amtsbezeichnung, „([x] UR-Stunden = [y] Zeitstunden pro Woche)“, Zeitraum.
- Pro Kalenderwoche eine Überschrift (z. B. „KW 10 vom 02.03. bis 06.03.2026“) und eine
  Tabelle: Tag mit Datum und Stunden · Arbeitszeit-Blöcke (z. B. „08.00–12.15 Uhr“,
  reine Dauer-Einträge als „+ 1,50 h“) · Tätigkeiten, eine pro Zeile, mit „(1. Std.)“
  und Notiz.
- Unter jeder Woche: „Wochenarbeitszeit in Zeitstunden: … (… diese Woche; Saldo gesamt …)“,
  bei geändertem Soll mit Grund (z. B. „Ferien“).
- Am Ende: Summe des Zeitraums, Soll, Differenz, Saldo.
- Bei einer einzelnen Schule stehen die Stunden dieser Schule im Bericht; Plus/Minus
  und Saldo beziehen sich immer auf die gesamte Arbeitszeit (alle Schulen).

**Excel:** Blatt „Einträge“ (alle Einzeleinträge: Datum, KW, Wochentag, von, bis,
Stunden, Pause, Schule, Tätigkeit, Std., Notiz), Blatt „Wochen“ (Ist, Soll, Differenz,
Saldo, Grund; Summen als Formeln) und Blatt „Kopf“. Datum und Stunden sind echte
Zahlen, du kannst also weiterrechnen.

Der Export funktioniert auch offline. Die Word-Datei kannst du danach noch bearbeiten.

## Sicherung und Übertragung (Einstellungen)
- **Übertragungsdatei erstellen:** Eine Datei `msd-zeit-JJJJ-MM-TT.json` mit allen
  Einträgen, Wochen-Ausnahmen, Einstellungen und Tätigkeiten. Am iPhone öffnet sich
  das Teilen-Menü (z. B. „In Dateien sichern“ oder AirDrop), am Laptop wird die Datei
  heruntergeladen. Eine laufende Stoppuhr wird nicht übertragen.
- **Datei einlesen:** Die Daten werden **zusammengeführt**, nicht überschrieben.
  Vorher siehst du eine Zusammenfassung, z. B. „12 neue, 3 geänderte Einträge – übernehmen?“.
  Bei gleichen Einträgen gewinnt die neuere Version, gelöschte bleiben gelöscht,
  nichts wird doppelt angelegt.
- **So überträgst du zwischen iPhone und Laptop:** auf dem einen Gerät Datei
  erstellen, auf dem anderen einlesen – und für den Abgleich in beide Richtungen
  danach umgekehrt.
- Die App zeigt „Letzte Sicherung“ und „Letzte Übertragung“ an und erinnert dich
  freundlich, wenn die letzte Sicherung älter als 14 Tage ist.

## Datenschutz
- Alle Daten bleiben **nur auf deinem Gerät** (IndexedDB im Browser). Es gibt keinen
  Server, kein Konto und keine Verbindung zu fremden Diensten.
- Die App bittet den Browser, die Daten dauerhaft aufzubewahren. Trotzdem gilt:
  Wer die Website-Daten löscht oder die App vom Home-Bildschirm entfernt, löscht
  auch die Einträge. **Regelmäßig eine Übertragungsdatei erstellen!**
- Die Übertragungsdatei enthält deine Arbeitszeiten und deinen Namen. Bewahre sie
  sicher auf (z. B. in einem dienstlich erlaubten Speicher) und versende sie nicht
  unverschlüsselt.
- In Notizen bitte **nur Kürzel** verwenden (z. B. „A. B.“), keine vollen Namen von
  Schülerinnen und Schülern.
- Keine echten Daten in das Repository, in Beispiele oder Tests.

## Neue Version
Erscheint eine neue Version, zeigt die App „Neue Version verfügbar – Neu laden“.
Eine laufende Stoppuhr läuft danach weiter, weil sie im Gerät gespeichert ist.

## Aufbau des Programms
Alle Berechnungen liegen getrennt in `js/rechnen.js` (z. B. `wochenZahlen`,
`wochenUebersicht`, `bloecke`, `berichtDaten`). `berichtDaten` stellt den Inhalt des
Tätigkeitsnachweises zusammen; `js/export.js` setzt ihn nur noch in Excel, Word und
PDF um.

Seit Version 1.1 kann ein Eintrag mehrere Tätigkeiten haben (Feld `taetigkeiten`,
eine Liste). Ältere Einträge mit nur einer Tätigkeit (Feld `taetigkeit`) werden
automatisch übernommen, auch beim Einlesen älterer Übertragungsdateien.

Seit Version 1.4 haben Tätigkeiten ein Feld `bereich`; fehlt es, ergibt sich der
Bereich aus dem Namen (`BEREICH_VON_NAME` in `js/app.js`), sonst „Sonstiges“.
Vorlagen liegen in den Einstellungen (`einstellungen.vorlagen`); Einträge aus einer
Vorlage tragen deren `vorlage`-Kennung.

## Dateien
| Datei | Inhalt |
|---|---|
| `index.html` | die Seite |
| `anleitung.html` | Kurzanleitung |
| `LICENSE` | Lizenz (MIT) |
| `app.css` | Gestaltung |
| `js/rechnen.js` | Rechnen und Formatieren (ohne Bildschirm) |
| `js/speicher.js` | Speicher im Gerät (IndexedDB) |
| `js/app.js` | Bedienung |
| `js/export.js` | Bericht als Excel, Word, PDF |
| `lib/` | fertige Bibliotheken für den Export (siehe Lizenzen) |
| `sw.js` | Service Worker (offline, Aktualisierung) |
| `manifest.webmanifest`, `icons/` | Installation als App |
| `tests/` | automatische Tests (Playwright, nur erfundene Daten) |

Tests starten: `node tests/test.js`

## Lizenzen
- Die App selbst und das Uhr-Symbol stehen unter der **MIT-Lizenz** (Datei `LICENSE`).
  Andere dürfen sie nutzen, kopieren und verändern, wenn der Lizenzhinweis erhalten bleibt.
- Für den Bericht liegen diese fertigen Bibliotheken als Dateien im Ordner `lib/`
  (kein Laden aus dem Internet); die Lizenztexte liegen daneben:

| Datei | Bibliothek | Version | Lizenz |
|---|---|---|---|
| `lib/xlsx.mini.min.js` | SheetJS Community Edition | 0.18.5 | Apache-2.0 (`lib/LICENSE-xlsx.txt`) |
| `lib/docx.iife.js` | docx | 9.16.2 | MIT (`lib/LICENSE-docx.txt`) |
| `lib/jspdf.umd.min.js` | jsPDF | 4.2.1 | MIT (`lib/LICENSE-jspdf.txt`) |
| `lib/jspdf.plugin.autotable.min.js` | jsPDF-AutoTable | 5.0.9 | MIT (`lib/LICENSE-jspdf-autotable.txt`) |

- Für die Tests wird Playwright (Apache-2.0) benutzt; es ist nicht Teil der App.
