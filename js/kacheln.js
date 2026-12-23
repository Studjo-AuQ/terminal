/* ══════════════════════════════════════════════════════
   kacheln.js – Kacheln auf der Startseite individuell anordnen
   Studjo Infoterminal | Evangelisches Johanneswerk

   Läuft nur dort, wo es ein .card-grid gibt (also nur auf
   index.html) – auf jeder anderen Seite tut diese Datei einfach
   nichts. Keine Änderung an der bestehenden Kachel-Liste in
   index.html nötig: die Reihenfolge/Sichtbarkeit wird rein per
   JavaScript auf die vorhandenen Elemente angewendet.

   Speicherung: ausschließlich lokal auf diesem Gerät
   (localStorage) – passt zum Grundsatz "offline, kein Account,
   keine Cloud". Auf einem geteilten Kiosk-Tablet gilt die zuletzt
   eingestellte Reihenfolge für alle, die das Gerät danach nutzen;
   das ist ohne ein Benutzerkonto-System nicht anders lösbar.

   Bedienung:
     - ✏️-Button (im Footer, neben dem QR-Code) schaltet den
       Anordnen-Modus ein/aus.
     - Im Anordnen-Modus bekommt jede Kachel ◀ (nach vorne),
       ✕ (ausblenden) und ▶ (nach hinten). Bereits ausgeblendete
       Kacheln werden im Anordnen-Modus gedimmt mit einem einzelnen
       "↺ Wieder anzeigen"-Button gezeigt.
     - Ein "Zurücksetzen"-Button (erscheint nur im Anordnen-Modus)
       stellt die ursprüngliche Reihenfolge/Sichtbarkeit wieder her.
   ══════════════════════════════════════════════════════ */

(function () {

  const REIHENFOLGE_SCHLUESSEL = 'studjo-kachel-reihenfolge';
  const AUSGEBLENDET_SCHLUESSEL = 'studjo-kachel-ausgeblendet';

  function starten() {
    const grid = document.querySelector('.card-grid');
    const toggleBtn = document.getElementById('kacheln-anordnen-btn');
    if (!grid || !toggleBtn) return; // nicht auf dieser Seite

    let bearbeitungsModus = false;

    function ladeListe(schluessel) {
      try {
        const roh = localStorage.getItem(schluessel);
        const liste = roh ? JSON.parse(roh) : null;
        // Die frühere AbA-Kachel wurde zu "Lernen & Angebote".
        // Bestehende individuelle Reihenfolge/Sichtbarkeit weiterverwenden.
        return Array.isArray(liste) && grid.querySelector('a[href="bildungsangebote.html"]')
          ? [...new Set(liste.map(href => href === 'aba.html' ? 'bildungsangebote.html' : href))]
          : liste;
      } catch (e) { return null; }
    }
    function speichereListe(schluessel, liste) {
      try { localStorage.setItem(schluessel, JSON.stringify(liste)); } catch (e) { /* localStorage evtl. blockiert - Änderung gilt dann nur bis zum Neuladen */ }
    }

    function alleKacheln() {
      return [...grid.querySelectorAll(':scope > a.card')];
    }

    /* Gespeicherte Reihenfolge anwenden: vorhandene Kacheln in der
       gemerkten Reihenfolge neu einsortieren. Kacheln, die (noch)
       nicht in der gemerkten Liste stehen - z. B. weil Marc später
       eine neue Kachel ergänzt hat - werden einfach hinten
       angehängt, in ihrer ursprünglichen Reihenfolge. */
    function wendeReihenfolgeAn() {
      const gemerkt = ladeListe(REIHENFOLGE_SCHLUESSEL);
      if (!gemerkt) return;
      const kacheln = alleKacheln();
      const nachHref = new Map(kacheln.map(k => [k.getAttribute('href'), k]));
      gemerkt.forEach(href => {
        const kachel = nachHref.get(href);
        if (kachel) { grid.appendChild(kachel); nachHref.delete(href); }
      });
      nachHref.forEach(kachel => grid.appendChild(kachel)); // neue, noch unbekannte Kacheln ans Ende
    }

    function wendeAusgeblendetAn() {
      const ausgeblendet = new Set(ladeListe(AUSGEBLENDET_SCHLUESSEL) || []);
      alleKacheln().forEach(kachel => {
        const href = kachel.getAttribute('href');
        kachel.style.display = (!bearbeitungsModus && ausgeblendet.has(href)) ? 'none' : '';
      });
    }

    function aktuelleReihenfolgeSpeichern() {
      speichereListe(REIHENFOLGE_SCHLUESSEL, alleKacheln().map(k => k.getAttribute('href')));
    }

    function kachelAusblenden(href) {
      const liste = ladeListe(AUSGEBLENDET_SCHLUESSEL) || [];
      if (!liste.includes(href)) liste.push(href);
      speichereListe(AUSGEBLENDET_SCHLUESSEL, liste);
    }
    function kachelEinblenden(href) {
      const liste = (ladeListe(AUSGEBLENDET_SCHLUESSEL) || []).filter(h => h !== href);
      speichereListe(AUSGEBLENDET_SCHLUESSEL, liste);
    }
    function istAusgeblendet(href) {
      return (ladeListe(AUSGEBLENDET_SCHLUESSEL) || []).includes(href);
    }

    function steuerungsKnopf(symbol, label) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = symbol;
      btn.setAttribute('aria-label', label);
      btn.style.cssText =
        'pointer-events:auto; border:none; border-radius:8px; background:rgba(255,255,255,0.92);' +
        'color:#0f2f37; font-size:1.05rem; font-weight:800; cursor:pointer; padding:6px 10px; line-height:1;' +
        'box-shadow:0 2px 6px rgba(0,0,0,0.25);';
      return btn;
    }

    /* Zeichnet die Bedienelemente einer einzelnen Kachel im
       Anordnen-Modus (oder entfernt sie wieder, wenn der Modus
       verlassen wird). */
    function kachelSteuerungAktualisieren(kachel, index, anzahl) {
      const bestehend = kachel.querySelector(':scope > .kachel-steuerung');
      if (bestehend) bestehend.remove();
      if (!bearbeitungsModus) {
        kachel.style.opacity = '';
        kachel.style.outline = '';
        return;
      }

      const href = kachel.getAttribute('href');
      const leiste = document.createElement('div');
      leiste.className = 'kachel-steuerung';
      leiste.style.cssText =
        'position:absolute; inset:0; display:flex; align-items:center; justify-content:center;' +
        'gap:8px; background:rgba(15,47,55,0.55); border-radius:inherit; z-index:5;';

      kachel.style.position = 'relative';
      kachel.style.outline = '2px dashed rgba(182,31,41,0.6)';

      if (istAusgeblendet(href)) {
        kachel.style.opacity = '.45';
        const wiederBtn = steuerungsKnopf('↺ Wieder anzeigen', 'Kachel wieder einblenden');
        wiederBtn.addEventListener('click', (e) => {
          e.preventDefault(); e.stopPropagation();
          kachelEinblenden(href);
          alleAktualisieren();
        });
        leiste.appendChild(wiederBtn);
      } else {
        kachel.style.opacity = '';
        const linksBtn = steuerungsKnopf('◀', 'Kachel nach vorne verschieben');
        const entfernenBtn = steuerungsKnopf('✕', 'Kachel ausblenden');
        const rechtsBtn = steuerungsKnopf('▶', 'Kachel nach hinten verschieben');

        linksBtn.disabled = index === 0;
        rechtsBtn.disabled = index === anzahl - 1;
        [linksBtn, rechtsBtn].forEach(b => { if (b.disabled) b.style.opacity = '.4'; });

        linksBtn.addEventListener('click', (e) => {
          e.preventDefault(); e.stopPropagation();
          const vorherige = kachel.previousElementSibling;
          if (vorherige) { grid.insertBefore(kachel, vorherige); aktuelleReihenfolgeSpeichern(); alleAktualisieren(); }
        });
        rechtsBtn.addEventListener('click', (e) => {
          e.preventDefault(); e.stopPropagation();
          const naechste = kachel.nextElementSibling;
          if (naechste) { grid.insertBefore(naechste, kachel); aktuelleReihenfolgeSpeichern(); alleAktualisieren(); }
        });
        entfernenBtn.addEventListener('click', (e) => {
          e.preventDefault(); e.stopPropagation();
          kachelAusblenden(href);
          alleAktualisieren();
        });

        leiste.appendChild(linksBtn);
        leiste.appendChild(entfernenBtn);
        leiste.appendChild(rechtsBtn);
      }

      kachel.appendChild(leiste);
    }

    function alleAktualisieren() {
      wendeAusgeblendetAn();
      const kacheln = alleKacheln();
      kacheln.forEach((kachel, i) => kachelSteuerungAktualisieren(kachel, i, kacheln.length));
    }

    /* ── Obere Leiste: Fertig + Zurücksetzen (nur im Anordnen-Modus) ── */
    let aktionsLeiste = null;
    function aktionsLeisteAnzeigen() {
      if (aktionsLeiste) return;
      aktionsLeiste = document.createElement('div');
      aktionsLeiste.style.cssText =
        'display:flex; justify-content:center; gap:14px; margin:0 0 14px;';

      const hinweis = document.createElement('div');
      hinweis.textContent = 'Anordnen-Modus: Kacheln verschieben oder ausblenden, dann "Fertig" antippen.';
      hinweis.style.cssText =
        'width:100%; text-align:center; font-size:0.85rem; color:#0f2f37; background:#fff3d6;' +
        'border:1px solid #e8d27a; border-radius:10px; padding:10px 14px; margin-bottom:10px;';

      const zuruecksetzenBtn = document.createElement('button');
      zuruecksetzenBtn.type = 'button';
      zuruecksetzenBtn.textContent = '↺ Zurücksetzen';
      zuruecksetzenBtn.style.cssText =
        'background:#f1f1f1; color:#0f2f37; border:none; border-radius:999px; padding:10px 20px;' +
        'font-size:0.95rem; font-weight:700; cursor:pointer;';
      zuruecksetzenBtn.addEventListener('click', () => {
        try {
          localStorage.removeItem(REIHENFOLGE_SCHLUESSEL);
          localStorage.removeItem(AUSGEBLENDET_SCHLUESSEL);
        } catch (e) {}
        location.reload();
      });

      const wrapper = document.createElement('div');
      wrapper.style.cssText = 'display:flex; flex-direction:column; align-items:center;';
      wrapper.appendChild(hinweis);
      wrapper.appendChild(zuruecksetzenBtn);
      aktionsLeiste = wrapper;
      grid.parentNode.insertBefore(aktionsLeiste, grid);
    }
    function aktionsLeisteEntfernen() {
      if (aktionsLeiste) { aktionsLeiste.remove(); aktionsLeiste = null; }
    }

    toggleBtn.addEventListener('click', () => {
      bearbeitungsModus = !bearbeitungsModus;
      toggleBtn.setAttribute('aria-pressed', String(bearbeitungsModus));
      toggleBtn.textContent = bearbeitungsModus ? '✓' : '✏️';
      toggleBtn.setAttribute('aria-label', bearbeitungsModus ? 'Anordnen beenden' : 'Kacheln anordnen');
      if (bearbeitungsModus) aktionsLeisteAnzeigen(); else aktionsLeisteEntfernen();
      alleAktualisieren();
    });

    // Beim Laden: gespeicherte Reihenfolge/Sichtbarkeit sofort anwenden
    wendeReihenfolgeAn();
    wendeAusgeblendetAn();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', starten);
  } else {
    starten();
  }

})();


/* ══════════════════════════════════════════════════════
   STARTSEITE: „Heute bei Studjo …“ – Tageskarte, Stufe 1

   Die Tageskarte wird bewusst NICHT als normale Navigationskachel
   angelegt. Sie wird automatisch direkt vor .card-grid eingefügt.
   So bleibt sie unabhängig von der individuell gespeicherten
   Kachel-Reihenfolge immer oberhalb von „Neuigkeiten“.

   Datenquellen:
     - data/termine.json über window.StudjoKalender
     - data/aba.json
     - data/wochenmottos.json
     - data/losungen.json
     - data/wetter.json
     - data/speiseplan-kurz.json (automatisch aus Speiseplan-PDFs erzeugt)
     - data/tagesinfo.json (spätere Admin-Vorgaben)

   Wichtige Regeln:
     - Schulferien werden hier NIE angezeigt.
     - Maximal ein Termin-Hinweis belegt einen Platz.
     - Montags hat das neue Wochenmotto Vorrang.
     - Wetter wird nur gezeigt, wenn wetter.json von heute ist.
     - Die übrige Auswahl ist pro Kalendertag stabil: Ein Neuladen
       der Seite erzeugt am selben Tag keine andere Zusammenstellung.
     - Mittagessen wird aus einem kleinen vorbereiteten JSON gelesen.
       Die OCR läuft einmalig in GitHub Actions, nicht auf dem Endgerät.
   ══════════════════════════════════════════════════════ */

(function () {
  'use strict';

  const ADMIN_DATEI = 'data/tagesinfo.json';

  let vorlesenAktiv = false;
  let aktuelleAussage = null;
  let tageskartenTimer = null;
  let aktualisierungLaeuft = false;
  let aktualisierungNochmal = false;

  function $(id) {
    return document.getElementById(id);
  }

  async function ladeJson(pfad, optional = false) {
    try {
      const antwort = await fetch(pfad + '?v=' + Date.now(), { cache: 'no-store' });
      if (!antwort.ok) throw new Error('HTTP ' + antwort.status + ' bei ' + pfad);
      return await antwort.json();
    } catch (fehler) {
      if (!optional) {
        console.warn('[Studjo Tageskarte] Daten konnten nicht geladen werden:', pfad, fehler);
      }
      return null;
    }
  }

  function planeTageskartenAktualisierung(admin, jetzt) {
    clearTimeout(tageskartenTimer);
    tageskartenTimer = null;

    const naechste = window.StudjoTageskarte.naechsteTageskartenGrenze(admin, jetzt);
    if (!naechste) return;

    const MAX_TIMEOUT = 2147480000;
    const wartezeit = Math.max(
      250,
      Math.min(MAX_TIMEOUT, naechste.getTime() - jetzt.getTime() + 150)
    );

    tageskartenTimer = setTimeout(() => {
      tageskarteAktualisieren();
    }, wartezeit);
  }

  function injiziereStyles() {
    if ($('studjo-tagesinfo-styles')) return;

    const style = document.createElement('style');
    style.id = 'studjo-tagesinfo-styles';
    style.textContent = `
      .tagesinfo-box {
        position:relative;
        width:100%;
        box-sizing:border-box;
        margin:0 0 18px;
        padding:7px 10px 10px;
        background:#eef0f1;
        border:1px solid #d9dddf;
        border-radius:18px;
        box-shadow:0 3px 12px rgba(15,47,55,.08);
      }

      .tagesinfo-kopf {
        display:flex;
        align-items:center;
        justify-content:space-between;
        gap:8px;
        margin-bottom:6px;
      }

      .tagesinfo-titel {
        margin:0;
        color:#0f2f37;
        font-size:1.05rem;
        font-weight:900;
        line-height:1.2;
      }

      .tagesinfo-ohr {
        flex:0 0 auto;
        width:36px;
        height:36px;
        border:2px solid #b61f29;
        border-radius:50%;
        background:#fff;
        color:#b61f29;
        font-size:1.15rem;
        line-height:1;
        cursor:pointer;
        display:flex;
        align-items:center;
        justify-content:center;
        padding:0;
        touch-action:manipulation;
      }

      .tagesinfo-ohr:hover,
      .tagesinfo-ohr:focus-visible {
        background:#fff6f6;
        outline:3px solid rgba(182,31,41,.18);
        outline-offset:2px;
      }

      .tagesinfo-ohr.aktiv {
        background:#ffe600;
        color:#111;
        border-color:#111;
      }

      .tagesinfo-liste {
        display:grid;
        grid-template-columns:repeat(3,minmax(0,1fr));
        gap:0;
        background:#fff;
        border-radius:14px;
        overflow:hidden;
        border:1px solid #e0e3e4;
      }

      .tagesinfo-item {
        min-width:0;
        display:grid;
        grid-template-columns:48px minmax(0,1fr);
        gap:10px;
        align-items:center;
        padding:14px 15px;
        color:#0f2f37;
        text-decoration:none;
        background:#fff;
        box-sizing:border-box;
        transition:background .15s ease;
      }

      .tagesinfo-item + .tagesinfo-item {
        border-left:1px solid #e2e5e6;
      }

      .tagesinfo-item:hover,
      .tagesinfo-item:focus-visible {
        background:#fff8f8;
        outline:none;
      }

      .tagesinfo-item.is-reading {
        background:#ffe600 !important;
        color:#111 !important;
        border-radius:0 !important;
        box-shadow:none !important;
        transform:none !important;
      }

      .tagesinfo-emoji {
        width:44px;
        height:44px;
        border-radius:12px;
        background:#f3f4f5;
        display:flex;
        align-items:center;
        justify-content:center;
        font-size:1.65rem;
        line-height:1;
      }

      .tagesinfo-item.is-reading .tagesinfo-emoji {
        background:rgba(255,255,255,.55);
      }

      .tagesinfo-inhalt {
        min-width:0;
      }

      .tagesinfo-rubrik {
        display:block;
        margin:0 0 3px;
        color:#6f7478;
        font-size:.66rem;
        font-weight:900;
        text-transform:uppercase;
        letter-spacing:.055em;
        line-height:1.15;
      }

      .tagesinfo-text {
        display:block;
        color:#a71923;
        font-size:1.02rem;
        font-weight:800;
        line-height:1.28;
        text-decoration:none;
        white-space:pre-line;
      }

      .tagesinfo-text::after {
        content:'  ›';
        text-decoration:none;
        white-space:nowrap;
      }

      .tagesinfo-item.is-reading .tagesinfo-rubrik,
      .tagesinfo-item.is-reading .tagesinfo-text {
        color:#111 !important;
      }

      .tagesinfo-ohr[hidden],.tagesinfo-status[hidden]{display:none;}
      .tagesinfo-status {
        margin:8px 2px 0;
        color:#74797c;
        font-size:.72rem;
        line-height:1.3;
      }

      @media (max-width:700px) {
        .tagesinfo-box {
          padding:6px 8px 9px;
          margin-bottom:16px;
        }

        .tagesinfo-kopf {
          margin:0 2px 5px;
        }

        .tagesinfo-titel {
          font-size:1rem;
        }

        .tagesinfo-ohr {
          width:34px;
          height:34px;
        }

        .tagesinfo-liste {
          grid-template-columns:1fr;
        }

        .tagesinfo-item {
          grid-template-columns:46px minmax(0,1fr);
          padding:12px 12px;
        }

        .tagesinfo-item + .tagesinfo-item {
          border-left:0;
          border-top:1px solid #e2e5e6;
        }

        .tagesinfo-emoji {
          width:42px;
          height:42px;
          font-size:1.55rem;
        }

        .tagesinfo-text {
          font-size:1rem;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function baueGrundgeruest(grid) {
    if ($('tagesinfo-box')) return $('tagesinfo-box');

    const box = document.createElement('section');
    box.id = 'tagesinfo-box';
    box.className = 'tagesinfo-box';
    box.setAttribute('aria-labelledby', 'tagesinfo-titel');
    box.innerHTML = `
      <div class="tagesinfo-kopf">
        <h2 class="tagesinfo-titel" id="tagesinfo-titel">Heute bei Studjo …</h2>
        <button type="button" class="tagesinfo-ohr" id="tagesinfo-ohr"
                aria-label="Die drei Tipps vorlesen" aria-pressed="false"
                title="Die drei Tipps vorlesen">👂</button>
      </div>
      <div class="tagesinfo-liste" id="tagesinfo-liste" aria-live="polite"></div>
      <p class="tagesinfo-status" id="tagesinfo-status" hidden></p>
    `;

    grid.parentNode.insertBefore(box, grid);
    $('tagesinfo-ohr').addEventListener('click', vorlesenUmschalten);
    return box;
  }

  function stoppVorlesen() {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    vorlesenAktiv = false;
    aktuelleAussage = null;
    document.querySelectorAll('#tagesinfo-box .is-reading')
      .forEach(el => el.classList.remove('is-reading'));

    const btn = $('tagesinfo-ohr');
    if (btn) {
      btn.classList.remove('aktiv');
      btn.setAttribute('aria-pressed', 'false');
    }
  }

  function vorlesenUmschalten() {
    if (!('speechSynthesis' in window)) {
      alert('Dein Browser unterstützt leider keine Sprachausgabe.');
      return;
    }

    if (vorlesenAktiv || window.speechSynthesis.speaking) {
      stoppVorlesen();
      return;
    }

    const zeilen = Array.from(document.querySelectorAll('#tagesinfo-liste .tagesinfo-item'));
    if (!zeilen.length) return;

    vorlesenAktiv = true;
    const btn = $('tagesinfo-ohr');
    btn.classList.add('aktiv');
    btn.setAttribute('aria-pressed', 'true');

    const elemente = [
      { text: 'Heute bei Studjo.', element: null },
      ...zeilen.map(zeile => ({
        text: (
          (zeile.querySelector('.tagesinfo-rubrik')?.textContent || '') + '. ' +
          (zeile.querySelector('.tagesinfo-text')?.textContent || '')
        ).replace(/\p{Extended_Pictographic}/gu, '').replace(/\s+/g, ' ').trim(),
        element: zeile
      }))
    ];

    function spiele(index) {
      if (!vorlesenAktiv || index >= elemente.length) {
        stoppVorlesen();
        return;
      }

      const abschnitt = elemente[index];
      aktuelleAussage = new SpeechSynthesisUtterance(abschnitt.text);
      aktuelleAussage.lang = 'de-DE';
      aktuelleAussage.rate = 0.9;

      aktuelleAussage.onstart = () => {
        document.querySelectorAll('#tagesinfo-box .is-reading')
          .forEach(el => el.classList.remove('is-reading'));
        if (abschnitt.element) abschnitt.element.classList.add('is-reading');
      };

      aktuelleAussage.onend = () => {
        setTimeout(() => spiele(index + 1), 180);
      };

      aktuelleAussage.onerror = stoppVorlesen;
      window.speechSynthesis.speak(aktuelleAussage);
    }

    spiele(0);
  }

  function rendere(kandidaten) {
    const liste = $('tagesinfo-liste');
    if (!liste) return;
    liste.replaceChildren();

    kandidaten.forEach(k => {
      const a = document.createElement('a');
      a.className = 'tagesinfo-item';
      a.href = k.href;
      if (k.extern) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      a.dataset.tagesinfoTyp = k.typ;
      a.setAttribute('aria-label', k.rubrik + ': ' + k.text + '. Mehr Informationen');

      const emoji = document.createElement('span');
      emoji.className = 'tagesinfo-emoji';
      emoji.setAttribute('aria-hidden', 'true');
      emoji.textContent = String(k.emoji || '');

      const inhalt = document.createElement('span');
      inhalt.className = 'tagesinfo-inhalt';
      inhalt.setAttribute('data-vorlesen', '');

      const rubrik = document.createElement('span');
      rubrik.className = 'tagesinfo-rubrik';
      rubrik.textContent = String(k.rubrik || '');

      const text = document.createElement('span');
      text.className = 'tagesinfo-text';
      text.textContent = String(k.text || '');

      inhalt.append(rubrik, text);
      a.append(emoji, inhalt);
      liste.appendChild(a);
    });
  }

  async function tageskarteAktualisieren() {
    const grid = document.querySelector('.card-grid');
    if (!grid) return;

    injiziereStyles();
    const box = baueGrundgeruest(grid);

    if (aktualisierungLaeuft) {
      aktualisierungNochmal = true;
      return;
    }

    aktualisierungLaeuft = true;

    try {
      if (vorlesenAktiv) stoppVorlesen();

      const kalenderDaten = window.StudjoKalender?.datenBereit(true);
      const [admin, , aba, mottos, losungen, wetter, essen] = await Promise.all([
        ladeJson(ADMIN_DATEI,true), kalenderDaten,
        ladeJson('data/aba.json'),ladeJson('data/wochenmottos.json'),
        ladeJson('data/losungen.json'),ladeJson('data/wetter.json'),ladeJson('data/speiseplan-kurz.json',true)
      ]);
      const jetzt=window.StudjoBetriebsstatus.jetzt();
      planeTageskartenAktualisierung(admin, jetzt);
      const model=window.StudjoTageskarte.berechne({admin,termine:window.StudjoTermineDaten,aba,mottos,losungen,wetter,essen},jetzt);
      const gruss=$('zk-weihnachtsgruss');
      if(gruss){gruss.textContent=model.grussText;gruss.hidden=!model.grussText;}
      const status=$('tagesinfo-status');
      status.textContent=model.hinweis;
      status.hidden=!model.hinweis;
      box.hidden=!model.items.length&&!model.hinweis;
      $('tagesinfo-ohr').hidden=!model.items.length;
      rendere(model.items);
    } finally {
      aktualisierungLaeuft = false;

      if (aktualisierungNochmal) {
        aktualisierungNochmal = false;
        setTimeout(() => tageskarteAktualisieren(), 0);
      }
    }
  }

  function starten() {
    tageskarteAktualisieren();
  }

  window.addEventListener('pagehide', () => {
    stoppVorlesen();
    clearTimeout(tageskartenTimer);
  });

  /* Beim Zurückkehren in die PWA aktuelle Uhrzeit und Admin-Regeln prüfen.
     Das ist besonders für 13:15 Uhr und längere Hintergrundphasen wichtig. */
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      tageskarteAktualisieren();
    }
  });

  window.addEventListener('pageshow', event => {
    if (event.persisted) tageskarteAktualisieren();
  });

  window.addEventListener('online', () => {
    tageskarteAktualisieren();
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', starten, { once: true });
  } else {
    starten();
  }

})();
