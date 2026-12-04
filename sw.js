/*
 * MSD-Zeiterfassung – Service Worker
 * Speichert alle Dateien der App zwischen, damit sie offline funktioniert.
 * WICHTIG: Bei jeder Änderung an einer Datei VERSION erhöhen
 * (und APP_VERSION in js/app.js gleich setzen).
 */
const VERSION = '1.2.0';
const CACHE = 'msd-zeit-' + VERSION;
const DATEIEN = [
  './',
  'index.html',
  'anleitung.html',
  'app.css',
  'js/rechnen.js',
  'js/speicher.js',
  'js/export.js',
  'js/app.js',
  'lib/xlsx.mini.min.js',
  'lib/docx.iife.js',
  'lib/jspdf.umd.min.js',
  'lib/jspdf.plugin.autotable.min.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (ev) => {
  // Kein automatisches skipWaiting: Die neue Version wartet, bis die Lehrkraft „Neu laden“ tippt.
  ev.waitUntil(caches.open(CACHE).then((c) => c.addAll(DATEIEN.map((d) => new Request(d, { cache: 'reload' })))));
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('msd-zeit-') && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (ev) => {
  if (ev.data && ev.data.typ === 'jetzt-aktivieren') self.skipWaiting();
});

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  ev.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const treffer = await cache.match(req, { ignoreSearch: true });
    if (treffer) return treffer;
    if (req.mode === 'navigate') {
      const seite = await cache.match('index.html');
      if (seite) return seite;
    }
    return fetch(req);
  })());
});
