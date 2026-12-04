# CLAUDE.md

Hinweise für Claude zu diesem Repository: die MSD-Zeiterfassung, ein Werkzeug
für Lehrkräfte im Mobilen Sonderpädagogischen Dienst (MSD) in Bayern.
Keine Schüler-App. Veröffentlicht über GitHub Pages unter
https://werkzeuge-schule.github.io/msd-zeit/ (Zweig `main`, Ordner `/`).

## Regeln

- **Gestaltung:** aufgeräumte normale Bedienung, iPhone hochkant und Laptop,
  Tippflächen mindestens 44 px, Schrift mindestens 16 px, Kontrast nach WCAG AA.
  Alles auf Deutsch.
- **Dateien:** Die App besteht aus mehreren Dateien (index.html, anleitung.html,
  Manifest, Service Worker, Icons, Ordner `js/` und `lib/`).
- **Bibliotheken:** Nur als Datei im Ordner `lib/` (kein CDN zur Laufzeit), nur
  mit freier Lizenz (z. B. MIT, Apache). Lizenztext nach `lib/`, Eintrag in
  `LICENSE` und in der `LIESMICH.md`.
- **Datenschutz:** Personenbezogene Daten nur lokal im Gerät (IndexedDB), niemals
  im Repository und nie an einen Server. Keine Netzwerkaufrufe zu fremden
  Servern, keine Statistik, keine fremden Skripte oder Schriften. Beispiele und
  Tests nur mit erfundenen Daten (z. B. „GS Musterstadt“, „Erika Mustermann“,
  Kürzel „A. B.“).
- **Gleicher Ursprung:** Alle Projekte der Organisation `werkzeuge-schule` mit
  GitHub Pages teilen sich die Adresse `werkzeuge-schule.github.io` und könnten
  die Daten der App im Browser lesen. Dort deshalb nur eigene Werkzeuge ohne
  fremden Code veröffentlichen, keine Schüler-Apps.

## Pflege

- Bei jeder Änderung an einer Datei der App die Version erhöhen: `VERSION` in
  `sw.js` und `APP_VERSION` in `js/app.js` (müssen gleich sein). Neue Dateien in
  die Liste `DATEIEN` in `sw.js` aufnehmen.
- Datenformat: Ein Eintrag hat `taetigkeiten` (Liste); ältere Einträge mit
  `taetigkeit` (Text) müssen weiter gelesen werden.
- Tätigkeiten haben ein Feld `bereich` (fehlt es: nach Name, sonst „Sonstiges“).
  Vorlagen liegen in `einstellungen.vorlagen`; es wird nie automatisch etwas
  eingetragen, nur vorgeschlagen.
- Tests: `node tests/test.js` (Playwright, ohne weitere Pakete; optional
  `TEST_BILDER=<Ordner>` für Bildschirmfotos).
- Reicht der Arbeitsspeicher für die ganze Testreihe nicht, Tests einzeln laufen
  lassen: `node tests/test.js "<Teil des Testnamens>"`.
