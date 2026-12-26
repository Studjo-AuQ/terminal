/* ══════════════════════════════════════════════════════
   sw.js – Service Worker für das Studjo Terminal
   Version 64

   - lädt beim Installieren den stabilen lokalen Terminal-Kern vor
     (HTML, CSS, JS, JSON, Schriften, Bilder und PDF.js)
   - rollierende Speiseplan-PDFs werden dynamisch aus data/speiseplan-kurz.json synchronisiert
   - externe Angebote wie ConSense, LearningApps, VRR/Mobil.NRW und andere
     Fremdserver werden bewusst nicht gespeichert
   - ein neuer Worker wird nur aktiviert, wenn das vollständige lokale
     Offline-Paket erfolgreich aufgebaut wurde
   - HEAD-Anfragen der Speiseplan-Erkennung können offline auf bereits
     gespeicherte PDF-Dateien zurückgreifen
   - Runtime-Cache wird vor dem Precache bevorzugt, damit im Hintergrund
     aktualisierte Dateien beim nächsten Aufruf auch tatsächlich genutzt werden
   - Query-Parameter bei Network-first-Dateien werden beim Speichern
     normalisiert, damit z. B. ?v=<Zeitstempel> den Cache nicht aufbläht
   ══════════════════════════════════════════════════════ */

const CACHE_PREFIX  = 'studjo-terminal-';
const CACHE_VERSION = 'v64';
const PRECACHE = CACHE_PREFIX + CACHE_VERSION + '-precache';
const RUNTIME  = CACHE_PREFIX + CACHE_VERSION + '-runtime';
const SPEISEPLAN_CACHE = CACHE_PREFIX + CACHE_VERSION + '-speiseplaene';

const OFFLINE_DATEIEN = [
  './',

  /* Root */
  "abfahrt.html",
  "anzeige busse.html",
  "arbeitssicherheit.html",
  "bildungsangebote.html",
  "bistropdf.html",
  "bistroplan.pdf",
  "datenschutz.html",
  "dingdong.mp3",
  "faq.html",
  "favicon.ico",
  "fluchtundrettungsplan.html",
  "impressum.html",
  "index.html",
  "infofilme.html",
  "learningapp-arbeitssicherheit.html",
  "learningapp-gewalt.html",
  "learningapp-wr.html",
  "losung.html",
  "manifest.webmanifest",
  "nachrichten-allgemein.html",
  "neuigkeiten.html",
  "offline.html",
  "opnv.html",
  "pflegezentrale.html",
  "speiseplan-ansicht.html",
  "speiseplan.html",
  "termine.html",
  "uebersicht.html",
  "verhaltenbeikonflikten.html",
  "werkstattordnung.html",
  "wetter.html",
  "wochenmotto.html",
  "wrfb.html",

  /* Lernspiele werden NICHT vorgeladen.
     Erst nach bewusster Navigation online abrufen und im Runtime-Cache speichern. */

  /* CSS */
  "css/a11y.css",
  "css/seitenkopf.css",
  "js/seitenkopf.js",
  "css/speiseplan-ansicht.css",
  "css/pdf-ansicht.css",
  "css/style-index.css",
  "css/style-news.css",
  "css/style.css",
  "css/wochenmotto.css",

  /* JavaScript */
  "js/a11y.js",
  "js/feiertage.js",
  "js/betriebsstatus.js",
  "js/zeit-vorlesen.js",
  "js/gong.js",
  "js/tageskarte.js",
  "js/kacheln.js",
  "js/kalender.js",
  "js/nachrichten-deeplink.js",
  "js/offline.js",
  "js/pflegezentrale-link.js",
  "js/script.js",
  "js/speiseplan-ansicht.js",
  "js/pdf-ansicht.js",
  "js/speiseplan-heute.js",
  "js/ticker.js",
  "js/termine-komfort.js",
  "js/ui-a11y.js",
  "js/wochenmotto.js",

  /* Daten */
  "data/aba.json",
  "data/kobinet.json",
  "data/losungen.json",
  "data/nachrichten.json",
  "data/neuigkeiten.json",
  "data/tagesschau.json",
  "data/tagesinfo.json",
  "data/speiseplan-kurz.json",
  "data/termine.json",
  "data/ticker.json",
  "data/wetter.json",
  "data/wochenmottos.json",

  /* Schriften */
  "fonts/nunito-sans-v19-latin-600.woff2",
  "fonts/nunito-sans-v19-latin-700.woff2",
  "fonts/nunito-sans-v19-latin-800.woff2",
  "fonts/nunito-sans-v19-latin-regular.woff2",

  /* Bilder */
  "img/aba.jpg",
  "img/aba_andacht.jpg",
  "img/aba_basteln.jpg",
  "img/aba_bewegung.jpg",
  "img/aba_bewegungtanz.jpg",
  "img/aba_buntefitnesskiste.jpg",
  "img/aba_chor.jpg",
  "img/aba_dart.jpg",
  "img/aba_diamontpainting.jpg",
  "img/aba_digitalemedien.jpg",
  "img/aba_disco.jpg",
  "img/aba_entspannung.jpg",
  "img/aba_erstehilfe.jpg",
  "img/aba_gesellschaftsspiele.jpg",
  "img/aba_gespraechskreis.jpg",
  "img/aba_kicker.jpg",
  "img/aba_lesenschreiben.jpg",
  "img/aba_mobil.jpg",
  "img/aba_modeschmuck.jpg",
  "img/aba_motorikballspiele.jpg",
  "img/aba_naturkreativ.jpg",
  "img/aba_sitztanz.jpg",
  "img/aba_snoezelen.jpg",
  "img/aba_spazieren.jpg",
  "img/aba_spielefarbenzahlen.jpg",
  "img/aba_spielspassbewegung.jpg",
  "img/aba_sportbewegung.jpg",
  "img/aba_tanzworkshop.jpg",
  "img/aba_tischtennis.jpg",
  "img/aba_tischtenniskicker.jpg",
  "img/aba_umwelt.jpg",
  "img/aba_vorlesen.jpg",
  "img/aba_walken.jpg",
  "img/aba_zirkus.jpg",
  "img/abfahrt.jpg",
  "img/app.jpg",
  "img/apple-touch-icon.png",
  "img/arbeitssicherheit.jpg",
  "img/aussenpraktikum.jpg",
  "img/berufsfelder.jpg",
  "img/bildung.jpg",
  "img/bistro.jpg",
  "img/brandschutz.jpg",
  "img/bst-adh.jpg",
  "img/bst-aufderheide.jpg",
  "img/bst-dannenbaum.jpg",
  "img/bst-db.jpg",
  "img/bst-fbs.jpg",
  "img/bst-freisenberg.jpg",
  "img/bst-kerkhagen.jpg",
  "img/bst-kh.jpg",
  "img/bst-ki.jpg",
  "img/bst-kierspe.jpg",
  "img/bst-wd.jpg",
  "img/bst-wefelshohl.jpg",
  "img/bst-werdohl.jpg",
  "img/bst-whs.jpg",
  "img/essen.jpg",
  "img/ev_bbb.jpg",
  "img/faq-arbeit.jpg",
  "img/faq-beschwerde.jpg",
  "img/faq-blanko.jpg",
  "img/faq-entgelt.jpg",
  "img/faq-krank.jpg",
  "img/faq-quali.jpg",
  "img/faq-sonstiges.jpg",
  "img/faq-urlaub.jpg",
  "img/faq-wr.jpg",
  "img/faq-zeiten.jpg",
  "img/faq.jpg",
  "img/fem.jpg",
  "img/fem_konzept.jpg",
  "img/filme.jpg",
  "img/flucht.jpg",
  "img/flyer.jpg",
  "img/gewalt.jpg",
  "img/gewaltschutzkonzept.jpg",
  "img/header.jpg",
  "img/icon-192-v2.png",
  "img/icon-512-maskable-v2.png",
  "img/icon-1024-maskable-v2.png",
  "img/icon-512-v2.png",
  "img/icon-1024-v2.png",
  "img/kompetenzen_im_bbb.jpg",
  "img/kontakt.jpg",
  "img/liebe.jpg",
  "img/lohn.jpg",
  "img/losung.jpg",
  "img/neues.jpg",
  "img/news.jpg",
  "img/notfall.jpg",
  "img/opnv.jpg",
  "img/personal.jpg",
  "img/ppp_vorstellung_wr.jpg",
  "img/qr-terminal.jpg",
  "img/regeln.jpg",
  "img/screenshot-neuigkeiten.png",
  "img/screenshot-startseite.png",
  "img/screenshot-wochenmotto.png",
  "img/soziale_akt.jpg",
  "img/speiseplan_diese_woche.jpg",
  "img/speiseplan_kommende_kommende_woche.jpg",
  "img/speiseplan_kommende_woche.jpg",
  "img/studjo_logo_kfz.png",
  "img/termine.jpg",
  "img/text.jpg",
  "img/video.jpg",
  "img/werkstattrat.jpg",
  "img/wetter.jpg",
  "img/wochenmotto.jpg",
  "img/zuhoeren.jpg",
  "img/zusammenarbeit.jpg",

  /* PDF.js */
  "pdfjs/pdf.min.mjs",
  "pdfjs/pdf.worker.min.mjs",
  /* Speiseplan-PDFs werden dynamisch aus data/speiseplan-kurz.json synchronisiert. */
];

function absolut(pfad) {
  return new URL(pfad, self.registration.scope).href;
}

const PRELOAD_PARALLEL = 8;

const SPEISEPLAN_KURZ_PFAD = 'data/speiseplan-kurz.json';
const SPEISEPLAN_META_PFAD = '__studjo-speiseplan-cache-meta__.json';

function speiseplanQuellenAusDaten(daten) {
  const quellen = new Set();

  Object.values(daten?.tage || {}).forEach(eintrag => {
    const quelle = String(eintrag?.quelle || '').trim().replace(/^\.\//, '');

    /* Nur eigene PDF-Dateien aus dem vorgesehenen Ordner zulassen. */
    if (
      /^speiseplaene\/[^/?#]+\.pdf$/i.test(quelle) &&
      !quelle.includes('..')
    ) {
      quellen.add(quelle);
    }
  });

  return [...quellen].sort();
}

function speiseplanSignatur(daten, quellen) {
  return JSON.stringify({
    stand: String(daten?.stand || ''),
    quellen
  });
}

function istRollierendesPdf(url) {
  const basis = new URL(self.registration.scope);
  return url.origin === basis.origin && url.pathname.startsWith(basis.pathname) &&
    /^speiseplaene\/[^/]+\.pdf$/i.test(url.pathname.slice(basis.pathname.length));
}

function vollstaendigePdfAntwort(antwort) {
  return Boolean(antwort && antwort.status === 200 &&
    !antwort.headers.get('Content-Range') &&
    !/text\/html/i.test(antwort.headers.get('Content-Type') || ''));
}

function alteSpeiseplanCaches(namen) {
  return namen.filter(name => /^studjo-terminal-v\d+-speiseplaene$/.test(name) && name !== SPEISEPLAN_CACHE)
    .sort((a,b) => Number(b.match(/-v(\d+)-/)[1]) - Number(a.match(/-v(\d+)-/)[1]));
}

async function fehlendeSpeiseplanUrls(cache, urls) {
  const fehlt = await Promise.all(urls.map(async url =>
    vollstaendigePdfAntwort(await cache.match(url)) ? null : url));
  return fehlt.filter(Boolean);
}

// Meta und tatsächliche Cache-Einträge müssen übereinstimmen, z.B. auch nach
// einer Speicherverdrängung durch den Browser.
async function speiseplanCacheVollstaendig() {
  const cache = await caches.open(SPEISEPLAN_CACHE);
  const meta = await cache.match(absolut(SPEISEPLAN_META_PFAD));
  if (!meta) return false;
  try {
    const daten = JSON.parse(await meta.text());
    if (!Array.isArray(daten.quellen) || !daten.quellen.length ||
        !daten.quellen.every(pfad => istRollierendesPdf(new URL(pfad, self.registration.scope)))) return false;
    return (await fehlendeSpeiseplanUrls(cache, daten.quellen.map(absolut))).length === 0;
  } catch (e) { return false; }
}

async function alteSpeiseplanCachesBereinigen() {
  // Niemals einen brauchbaren Altbestand löschen, solange der neue Satz
  // nicht vollständig ist. Nur aktive Worker rufen diese Funktion auf.
  if (!(await speiseplanCacheVollstaendig())) return;
  await Promise.all(alteSpeiseplanCaches(await caches.keys()).map(name => caches.delete(name)));
}

async function speiseplanPdfsAusDatenSynchronisieren(daten) {
  const quellen = speiseplanQuellenAusDaten(daten);
  if (!quellen.length) {
    console.warn('[Studjo SW] Keine Speiseplan-PDFs in', SPEISEPLAN_KURZ_PFAD, 'referenziert.');
    return false;
  }

  const cache = await caches.open(SPEISEPLAN_CACHE);
  const metaUrl = absolut(SPEISEPLAN_META_PFAD);
  const signatur = speiseplanSignatur(daten, quellen);
  const metaTreffer = await cache.match(metaUrl);
  let gleich = false;
  if (metaTreffer) {
    try { gleich = await metaTreffer.text() === signatur; } catch (e) {}
  }
  const sollUrls = quellen.map(absolut);
  // Bei identischem Stand nur evtl. fehlende Einzeldateien nachladen.
  const nachladen = gleich ? await fehlendeSpeiseplanUrls(cache, sollUrls) : sollUrls;
  // Ein alter Metadatensatz darf nicht als vollständig gelten, wenn ein neuer
  // Satz gerade versucht wird. Alte PDF-Inhalte bleiben als Fallback erhalten.
  if (!gleich) await cache.delete(metaUrl);

  const fehler = [];
  let naechsterIndex = 0;
  async function arbeiter() {
    while (true) {
      const index = naechsterIndex++;
      if (index >= nachladen.length) return;
      const url = nachladen[index];
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        const antwort = await fetch(url, { cache: 'reload', signal: controller.signal });
        if (!vollstaendigePdfAntwort(antwort)) throw new Error('Unvollständige PDF-Antwort: ' + antwort.status);
        await cache.put(url, antwort.clone());
      } catch (fehlerObjekt) {
        fehler.push(url);
        console.warn('[Studjo SW] Speiseplan-PDF nicht aktualisiert:', url, fehlerObjekt);
      } finally { clearTimeout(timer); }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, nachladen.length) }, () => arbeiter()));

  if (fehler.length || (await fehlendeSpeiseplanUrls(cache, sollUrls)).length) {
    throw new Error('Speiseplan-PDF-Synchronisierung unvollständig.');
  }

  // Erst nach vollständigem Erfolg alte Wochen aus dem neuen Satz entfernen.
  const soll = new Set(sollUrls);
  await Promise.all((await cache.keys()).filter(request =>
    request.url !== metaUrl && !soll.has(request.url)).map(request => cache.delete(request)));
  await cache.put(metaUrl, new Response(signatur, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
  }));
  console.info('[Studjo SW] Speiseplan-PDFs vollständig:', sollUrls.length, 'nachgeladen:', nachladen.length);
  return true;
}

let speiseplanSyncLaeuft = null;
function speiseplanPdfsSynchronisieren(aktiv = false) {
  if (speiseplanSyncLaeuft) return speiseplanSyncLaeuft;
  speiseplanSyncLaeuft = (async () => {
    let antwort = null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const online = await fetch(absolut(SPEISEPLAN_KURZ_PFAD), { cache: 'reload', signal: controller.signal });
      if (online.ok) antwort = online;
    } catch (e) {} finally { clearTimeout(timer); }
    if (!antwort) antwort = await ausCache(new Request(absolut(SPEISEPLAN_KURZ_PFAD)), true);
    if (!antwort) return false;
    const ok = await speiseplanPdfsAusDatenSynchronisieren(await antwort.clone().json());
    // Installieren kann parallel zum noch aktiven Vorgänger laufen. Erst
    // nach Aktivierung bzw. bei aktiven Abrufen alte Versions-PDFs räumen.
    if (ok && aktiv) await alteSpeiseplanCachesBereinigen();
    return ok;
  })().finally(() => { speiseplanSyncLaeuft = null; });
  return speiseplanSyncLaeuft;
}

async function offlineDateienLaden() {
  const cache = await caches.open(PRECACHE);
  const fehler = [];
  let naechsterIndex = 0;

  async function arbeiter() {
    while (true) {
      const index = naechsterIndex++;
      if (index >= OFFLINE_DATEIEN.length) return;

      const pfad = OFFLINE_DATEIEN[index];

      try {
        const url = absolut(pfad);
        const antwort = await fetch(url, { cache: 'reload' });

        if (!antwort.ok) {
          throw new Error('HTTP ' + antwort.status);
        }

        await cache.put(url, antwort.clone());

      } catch (fehlerObjekt) {
        fehler.push({ pfad, fehler: fehlerObjekt });
        console.warn(
          '[Studjo SW] Offline-Datei nicht geladen:',
          pfad,
          fehlerObjekt
        );
      }
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(PRELOAD_PARALLEL, OFFLINE_DATEIEN.length) },
      () => arbeiter()
    )
  );

  if (fehler.length) {
    /* Ein unvollständiger neuer Precache soll den funktionierenden alten
       Service Worker nicht ablösen. Beim nächsten Online-Aufruf versucht
       der Browser die Installation erneut. */
    await caches.delete(PRECACHE);
    throw new Error(
      'Offline-Paket unvollständig: ' + fehler.length + ' Datei(en) fehlen.'
    );
  }

  console.info(
    '[Studjo SW] Offline-Paket vollständig:',
    OFFLINE_DATEIEN.length,
    'Dateien/URLs'
  );
}

self.addEventListener('install', event => {
  event.waitUntil(
    offlineDateienLaden()
      .then(() =>
        speiseplanPdfsSynchronisieren()
          .catch(fehler => {
            console.warn(
              '[Studjo SW] Dynamische Speiseplan-PDFs konnten beim Installieren nicht vollständig synchronisiert werden:',
              fehler
            );
          })
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const namen = await caches.keys();
    const pdfAlt = new Set(alteSpeiseplanCaches(namen));
    // Erst alten Kern-/Runtime-Cache räumen, den alten PDF-Satz ggf. behalten.
    await Promise.all(namen.filter(name =>
      name.startsWith(CACHE_PREFIX) && name !== PRECACHE && name !== RUNTIME &&
      name !== SPEISEPLAN_CACHE && !pdfAlt.has(name)).map(name => caches.delete(name)));
    try { await alteSpeiseplanCachesBereinigen(); }
    catch (e) { console.warn('[Studjo SW] Alter PDF-Satz bleibt erhalten:', e); }
    await self.clients.claim();
  })());
});

function minimaleOfflineAntwort() {
  return new Response(
    '<!DOCTYPE html><html lang="de"><head><meta charset="UTF-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1.0">' +
    '<title>Kein Internet – Studjo Terminal</title></head>' +
    '<body style="font-family:-apple-system,Segoe UI,Arial,sans-serif;' +
    'text-align:center;padding:60px 20px;color:#0f2f37">' +
    '<div style="font-size:3rem">📶</div>' +
    '<h1 style="color:#b61f29;font-size:1.6rem">Kein Internet gerade</h1>' +
    '<p style="font-size:1.1rem">Diese Seite ist gerade nicht gespeichert.<br>' +
    'Bitte versuche es später noch einmal.<br><br>' +
    'ConSense und LearningApps brauchen Internet. Lernspiele müssen zuerst online geöffnet werden.</p>' +
    '<button onclick="location.reload()" style="font-size:1.1rem;font-weight:800;' +
    'color:#fff;background:#b61f29;border:0;border-radius:999px;' +
    'padding:14px 32px">Noch einmal versuchen</button>' +
    '</body></html>',
    {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' }
    }
  );
}

async function ausCache(request, ignoreSearch = false) {
  const url = new URL(request.url);
  // Rollierende PDFs ausschließlich aus vollständigen PDF-Antworten bedienen.
  // Bei einem unvollständigen Versionswechsel stehen ältere Sätze bereit.
  if (istRollierendesPdf(url)) {
    const namen = [SPEISEPLAN_CACHE, ...alteSpeiseplanCaches(await caches.keys())];
    for (const name of namen) {
      const cache = await caches.open(name);
      const antwort = await cache.match(request, { ignoreSearch: true });
      if (vollstaendigePdfAntwort(antwort)) return antwort;
    }
  }
  const runtime = await caches.open(RUNTIME);
  const runtimeTreffer = await runtime.match(request, { ignoreSearch });
  if (runtimeTreffer && (!/\.pdf$/i.test(url.pathname) || vollstaendigePdfAntwort(runtimeTreffer))) return runtimeTreffer;

  const precache = await caches.open(PRECACHE);
  const precacheTreffer = await precache.match(request, { ignoreSearch });
  if (precacheTreffer && (!/\.pdf$/i.test(url.pathname) || vollstaendigePdfAntwort(precacheTreffer))) return precacheTreffer;
  return undefined;
}

function cacheSchluessel(request, ignoreSearch = false) {
  if (!ignoreSearch) return request;

  const url = new URL(request.url);
  url.search = '';
  url.hash = '';

  return new Request(url.href, { method: 'GET' });
}

async function offlineFallback() {
  const offline = await caches.match(
    absolut('offline.html'),
    { ignoreSearch: true }
  );

  return offline || minimaleOfflineAntwort();
}

async function antwortSpeichern(name, request, antwort, ignoreSearch = false) {
  // Speicherprobleme dürfen eine erfolgreich geladene Online-Antwort nicht
  // in einen Offline-Fehler verwandeln. Teil-PDFs (HTTP 206) nie cachen.
  if (!antwort?.ok || antwort.status === 206 ||
      (/\.pdf$/i.test(new URL(request.url).pathname) && !vollstaendigePdfAntwort(antwort))) return;
  try {
    const cache = await caches.open(name);
    await cache.put(cacheSchluessel(request, ignoreSearch), antwort.clone());
  } catch (fehler) {
    console.warn('[Studjo SW] Antwort konnte nicht gespeichert werden:', request.url, fehler);
  }
}

async function fetchUndSpeichern(request) {
  const antwort = await fetch(request);
  const url = new URL(request.url);
  // HTML ist auf GitHub Pages statisch; Query-Parameter sind App-Navigation,
  // kein unterschiedlicher HTML-Inhalt. Nicht bei beliebigen Assets kürzen.
  await antwortSpeichern(RUNTIME, request, antwort, /\.html$/i.test(url.pathname));
  return antwort;
}

// A24: Nur Termindaten kennzeichnen, nicht PDF- oder sonstige Antworten verändern.
function markiereTerminCache(request, antwort) {
  if (new URL(request.url).pathname !== new URL('data/termine.json',self.registration.scope).pathname) return antwort;
  const headers=new Headers(antwort.headers);
  headers.set('X-Studjo-Datenstand','cache');
  return new Response(antwort.body,{status:antwort.status,statusText:antwort.statusText,headers});
}

async function netzwerkZuerst(
  request,
  timeoutMs,
  ignoreSearch = false,
  htmlFallback = false,
  cacheName = RUNTIME
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const antwort = await fetch(request, { signal: controller.signal });
    clearTimeout(timer);
    if (antwort && antwort.ok) {
      await antwortSpeichern(cacheName, request, antwort, ignoreSearch);
      return antwort;
    }
    const cacheTreffer = await ausCache(request, ignoreSearch);
    if (cacheTreffer) return markiereTerminCache(request, cacheTreffer);
    return antwort;
  } catch (fehler) {
    clearTimeout(timer);
    const cacheTreffer = await ausCache(request, ignoreSearch);
    if (cacheTreffer) return markiereTerminCache(request, cacheTreffer);
    if (htmlFallback) return offlineFallback();
    return Response.error();
  }
}

async function navigationCacheZuerst(request, event) {
  const cacheTreffer = await ausCache(request, true);
  const update = fetchUndSpeichern(request).catch(() => null);

  if (cacheTreffer) {
    event.waitUntil(update);
    return cacheTreffer;
  }

  const online = await update;
  if (online) return online;

  return offlineFallback();
}

async function dateiCacheZuerst(request, event) {
  const cacheTreffer = await ausCache(request, false);
  const update = fetchUndSpeichern(request).catch(() => null);

  if (cacheTreffer) {
    event.waitUntil(update);
    return cacheTreffer;
  }

  const online = await update;
  return online || Response.error();
}

function istStartseitenNavigation(url) {
  const scope = new URL(self.registration.scope);

  return url.pathname === scope.pathname ||
         url.pathname === scope.pathname + 'index.html';
}

function istDynamischeNavigation(url) {
  const scope = new URL(self.registration.scope);
  const basis = scope.pathname;

  return [
    basis + 'verhaltenbeikonflikten.html',
    basis + 'bildungsangebote.html',
    basis + 'speiseplan-ansicht.html',
    basis + 'bistropdf.html',
    basis + 'spiele/grenzen-kompass.html',
    basis + 'spiele/gewaltspirale.html',
    basis + 'spiele/ausmass-haeufigkeit.html',
    basis + 'neuigkeiten.html',
    basis + 'nachrichten-allgemein.html',
    basis + 'termine.html',
    basis + 'pflegezentrale.html'
  ].includes(url.pathname);
}

/* Die wichtigsten Startseiten-Dateien werden bewusst network-first
   geladen. Damit sieht die installierte Android-PWA Änderungen an der
   Tageskarte künftig beim normalen Öffnen und nicht erst nach einem
   manuellen Finger-Reload. Offline bleibt der Cache der Fallback. */
function istStartseitenKernDatei(url) {
  const scope = new URL(self.registration.scope);
  const basis = scope.pathname;

  return [
    basis + 'js/tageskarte.js',
    basis + 'js/kacheln.js',
    basis + 'js/a11y.js',
    basis + 'js/kalender.js',
    basis + 'js/betriebsstatus.js',
    basis + 'js/nachrichten-deeplink.js',
    basis + 'js/termine-komfort.js',
    basis + 'js/gong.js',
    basis + 'js/offline.js',
    basis + 'js/pflegezentrale-link.js',
    basis + 'js/speiseplan-ansicht.js',
    basis + 'js/pdf-ansicht.js',
    basis + 'css/pdf-ansicht.css',
    basis + 'css/speiseplan-ansicht.css',
    basis + 'css/style-index.css',
    basis + 'css/a11y.css',
    basis + 'css/seitenkopf.css',
    basis + 'js/seitenkopf.js'
  ].includes(url.pathname);
}


async function headNetzwerkOderCache(request) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  let online = null;
  try {
    online = await fetch(request, { signal: controller.signal });

    /* 404/410 und sonstige dauerhafte Client-Fehler nicht verdecken.
       Bei vorübergehenden Serverfehlern oder Offline darf ein vorhandenes
       vollständiges PDF weiterhin verwendet werden. */
    if (online && online.status < 500 && online.status !== 429) return online;
  } catch (fehler) {
    /* Offline: im Cache nach der zugehörigen GET-Datei suchen. */
  } finally { clearTimeout(timer); }

  const cacheTreffer = await ausCache(new Request(request.url, { method: 'GET' }), true);

  if (cacheTreffer) {
    return new Response(
      null,
      {
        status: cacheTreffer.status || 200,
        statusText: cacheTreffer.statusText || 'OK',
        headers: cacheTreffer.headers
      }
    );
  }

  return online || new Response(null, { status: 404, statusText: 'Offline – nicht gespeichert' });
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);

  /* Externe Server bewusst nicht verändern/cachen. */
  if (url.origin !== self.location.origin) return;

  /* Speiseplan-Skripte prüfen PDF-Dateien per HEAD. Offline kann dieser
     Test nun auf den bereits gespeicherten GET-Eintrag zurückgreifen. */
  if (request.method === 'HEAD') {
    event.respondWith(
      headNetzwerkOderCache(request)
    );
    return;
  }

  if (request.method !== 'GET') return;

  // Spielseiten erst bei einer echten Navigation laden, niemals bei automatischem Vorladen.
  // Alle Spielseiten sind eigenständige HTML-Dateien (keine externen Assets).
  const spielPfad = new URL(self.registration.scope).pathname + 'spiele/';
  if (url.pathname.startsWith(spielPfad) && /\.html$/i.test(url.pathname)) {
    if (request.mode !== 'navigate') {
      event.respondWith(new Response('Lernspiele werden nicht vorgeladen.', {
        status: 403, headers: {'Content-Type':'text/plain; charset=utf-8'}
      }));
    } else {
      event.respondWith(netzwerkZuerst(request, 9000, true, true));
    }
    return;
  }

  if (istRollierendesPdf(url)) {
    event.respondWith(netzwerkZuerst(request, 5000, true, false, SPEISEPLAN_CACHE));
    return;
  }

  if (request.mode === 'navigate') {
    if (istStartseitenNavigation(url)) {
      event.respondWith(
        netzwerkZuerst(request, 2500, true, true)
      );

    } else if (istDynamischeNavigation(url)) {
      /* Gewaltschutz sowie Nachrichten- und Terminseiten sollen Aenderungen
         zeitnah uebernehmen.
         Deshalb online zuerst die aktuelle Server-Version laden.
         Der Cache bleibt als Offline-/Fehler-Fallback erhalten. */
      event.respondWith(
        netzwerkZuerst(request, 4000, true, true)
      );

    } else {
      event.respondWith(
        navigationCacheZuerst(request, event)
      );
    }
    return;
  }

  if (istStartseitenKernDatei(url)) {
    event.respondWith(
      netzwerkZuerst(request, 3500, true, false)
    );
    return;
  }

  if (/\.html$/i.test(url.pathname)) {
    event.respondWith(
      netzwerkZuerst(request, 4000, true, true)
    );
    return;
  }

  if (
    url.pathname ===
    new URL(SPEISEPLAN_KURZ_PFAD, self.registration.scope).pathname
  ) {
    event.respondWith(
      netzwerkZuerst(request, 5000, true, false)
    );

    /* Die kleine JSON-Datei ist die Quelle der Wahrheit für die rollierenden
       Speiseplan-PDFs. Nur wenn ihre Signatur wechselt, werden PDFs neu geladen. */
    event.waitUntil(
      speiseplanPdfsSynchronisieren(true)
        .catch(fehler => {
          console.warn(
            '[Studjo SW] Speiseplan-PDFs konnten nicht vollständig synchronisiert werden:',
            fehler
          );
        })
    );
    return;
  }

  if (/\.(json|pdf)$/i.test(url.pathname)) {
    event.respondWith(
      netzwerkZuerst(request, 5000, true, false)
    );
    return;
  }

  event.respondWith(
    dateiCacheZuerst(request, event)
  );
});
