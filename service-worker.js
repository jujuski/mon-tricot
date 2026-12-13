"use strict";

// Changer VERSION pour chaque livraison qui modifie une ressource de APP_SHELL.
const VERSION = "2026-12-13.11";
const CACHE_PREFIX = `mon-tricot:${encodeURIComponent(self.registration.scope)}:`;
const CACHE_NAME = `${CACHE_PREFIX}${VERSION}`;
const APP_SHELL = [
  "./", "./index.html", "./style.css", "./pwa.js", "./documents.js", "./reader.js", "./app.js",
  "./vendor/pdfjs/pdf.min.mjs",
  "./vendor/pdfjs/pdf.worker.min.mjs",
  "./vendor/pdfjs/standard_fonts/FoxitDingbats.pfb",
  "./vendor/pdfjs/standard_fonts/FoxitFixed.pfb",
  "./vendor/pdfjs/standard_fonts/FoxitFixedBold.pfb",
  "./vendor/pdfjs/standard_fonts/FoxitFixedBoldItalic.pfb",
  "./vendor/pdfjs/standard_fonts/FoxitFixedItalic.pfb",
  "./vendor/pdfjs/standard_fonts/FoxitSerif.pfb",
  "./vendor/pdfjs/standard_fonts/FoxitSerifBold.pfb",
  "./vendor/pdfjs/standard_fonts/FoxitSerifBoldItalic.pfb",
  "./vendor/pdfjs/standard_fonts/FoxitSerifItalic.pfb",
  "./vendor/pdfjs/standard_fonts/FoxitSymbol.pfb",
  "./vendor/pdfjs/standard_fonts/LiberationSans-Bold.ttf",
  "./vendor/pdfjs/standard_fonts/LiberationSans-BoldItalic.ttf",
  "./vendor/pdfjs/standard_fonts/LiberationSans-Italic.ttf",
  "./vendor/pdfjs/standard_fonts/LiberationSans-Regular.ttf",
  "./vendor/pdfjs/wasm/jbig2.wasm",
  "./vendor/pdfjs/wasm/openjpeg.wasm",
  "./vendor/pdfjs/wasm/openjpeg_nowasm_fallback.js",
  "./vendor/pdfjs/wasm/qcms_bg.wasm",
  "./manifest.webmanifest", "./icons/icon.svg", "./icons/icon-192.png",
  "./icons/icon-512.png", "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png", "./icons/favicon-32.png", "./icons/favicon.ico"
];
const resourceURLs = new Set(APP_SHELL.map((path) => new URL(path, self.registration.scope).href));
const indexURL = new URL("./index.html", self.registration.scope).href;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    // Une réinstallation du même numéro ne doit pas altérer un cache déjà actif.
    if ((await caches.keys()).includes(CACHE_NAME)) return;
    const cache = await caches.open(CACHE_NAME);
    try {
      // cache:reload évite un assemblage de fichiers provenant du cache HTTP précédent.
      await cache.addAll([...resourceURLs].map((url) => new Request(url, { cache: "reload" })));
    } catch (error) {
      await caches.delete(CACHE_NAME);
      throw error; // L'ancienne version continue à fonctionner si un fichier manque.
    }
    // Pas de skipWaiting automatique : l'utilisateur choisit quand recharger.
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "ACTIVATE_UPDATE") event.waitUntil(self.skipWaiting());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.href.startsWith(scope.href)) return;
  url.search = "";
  url.hash = "";
  const navigation = request.mode === "navigate";
  // Seul le shell de cette application est intercepté, jamais les autres sites.
  if (!navigation && !resourceURLs.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(navigation ? indexURL : url.href);
    if (cached) return cached;
    return fetch(request);
  })());
});
