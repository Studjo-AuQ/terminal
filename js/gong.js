/* ══════════════════════════════════════════════════════
   gong.js – Klingelzeichen für die Arbeitszeiten
   Studjo Infoterminal | Evangelisches Johanneswerk

   Diese Datei enthält nur:
     1. Gong-Engine (Zeitplan, Ton, Freischaltung)
     2. Navigation zurück zur Startseite

   Die komplette Offline-/PWA-Logik liegt jetzt in offline.js.
   Weil gong.js bereits auf praktisch allen Terminal-Seiten eingebunden
   ist, lädt es offline.js lediglich als kleinen Bootstrap nach. Dadurch
   wird der Service Worker auch dann registriert, wenn eine Unterseite
   direkt geöffnet wird.

   Zusätzlich wird ui-a11y.js als zentrale Tastatur-/Dialog-Hilfe
   nachgeladen. Dadurch müssen die vielen vorhandenen HTML-Seiten
   nicht einzeln mit identischem Dialog-Code gepflegt werden.
   ══════════════════════════════════════════════════════ */

(function () {

  /* ════════════════════════════════════════════════════
     1. GONG-ENGINE
     ════════════════════════════════════════════════════ */
  // Lokale, nicht personenbezogene Einstellungen. Speicherfehler
  // dürfen den Gong und insbesondere die Unterseiten-Navigation nicht stoppen.
  const GONG_AKTIV_KEY = 'studjo-gong-aktiv';
  const GONG_SIGNAL_KEY = 'studjo-gong-signale-v1';
  function gongLiesSpeicher(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function gongSchreibSpeicher(key,wert) {
    try { localStorage.setItem(key,wert); return true; } catch { return false; }
  }
  let gongAktiv = (gongLiesSpeicher(GONG_AKTIV_KEY) !== 'false');
  let gongAudioContext = null;
  let gongBuffer       = null;
  let gongBereit       = false;
  let gongFehlerArt    = null;
  let gongTag = '';
  const gongHeuteAusgeloest = new Set();
  let gongBetriebsAnfrage = null;
  let gongDokumentBereit = false;
  let gongSignalAnfrage = false;
  const gongStatusListener  = [];
  const gongSignalListener = [];
  let gongSpielt = false;

  function gongStatus() {
    return { aktiv: gongAktiv, bereit: gongBereit, fehler: gongFehlerArt };
  }

  function gongSichtbarenButtonErklaeren() {
    const btn =
      document.getElementById(
        'zk-gong-btn'
      );

    if (!btn) return;

    if (
      gongAktiv &&
      !gongBereit &&
      !gongFehlerArt
    ) {
      btn.setAttribute(
        'aria-label',
        'Klingelzeichen aktivieren – Glocke einmal anklicken'
      );

      btn.title =
        'Klingelzeichen aktivieren – einmal anklicken';
    }
  }

  function gongStatusMelden() {
    const status = gongStatus();

    gongStatusListener.forEach(fn => {
      try { fn(status); } catch (e) {
        /* Ein fehlerhafter Seiten-Callback darf den Gong nicht stoppen. */
      }
    });

    /* Die Startseite setzt ihren sichtbaren Glocken-Status ebenfalls
       über einen Listener. Dieser kleine Nachlauf präzisiert bei
       gesperrtem Browser-Audio anschließend die Bedienhinweise. */
    window.setTimeout(
      gongSichtbarenButtonErklaeren,
      0
    );
  }

  function gongHoleContext() {
    if (gongAudioContext) return gongAudioContext;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) {
      gongFehlerArt = 'nicht_unterstuetzt';
      return null;
    }
    gongAudioContext = new Ctx();
    return gongAudioContext;
  }

  function gongLadeDatei() {
    const ctx = gongHoleContext();
    if (!ctx) {
      gongStatusMelden();
      return;
    }

    fetch('dingdong.mp3')
      .then(antwort => {
        if (!antwort.ok) throw new Error('HTTP ' + antwort.status);
        return antwort.arrayBuffer();
      })
      .then(daten => ctx.decodeAudioData(daten))
      .then(dekodiert => {
        gongBuffer = dekodiert;
        gongFehlerArt = null;

        /* Sofort versuchen:
           Wenn der Browser / die Site-Berechtigung Autoplay bereits
           erlaubt, wird der Gong ohne zusätzlichen Klick bereit. */
        gongVersucheFreischaltung();

        gongStatusMelden();
      })
      .catch(() => {
        gongFehlerArt = 'datei';
        gongStatusMelden();
      });
  }

  function gongVersucheFreischaltung() {
    const ctx = gongHoleContext();
    if (!ctx) return;

    if (ctx.state === 'running') {
      if (!gongBereit) {
        gongBereit = true;
        gongStatusMelden();
      }
      return;
    }

    ctx.resume()
      .then(() => {
        const neu = (ctx.state === 'running');
        if (neu !== gongBereit) {
          gongBereit = neu;
          gongStatusMelden();
        }
      })
      .catch(() => {
        /* Die nächste Nutzer-Interaktion versucht es erneut. */
      });
  }

  ['touchstart', 'click', 'keydown'].forEach(ereignis =>
    document.addEventListener(ereignis, gongVersucheFreischaltung, { passive: true })
  );

  function gongSpiele(nochOft) {
    // Auch beim zweiten Schlag Ausschalten bzw. fehlende Audiofreigabe beachten.
    if (nochOft <= 0 || !gongAktiv || !gongBuffer ||
        !gongAudioContext || gongAudioContext.state !== 'running') {
      gongSpielt=false;return false;
    }
    try {
      const quelle = gongAudioContext.createBufferSource();
      quelle.buffer = gongBuffer;
      quelle.connect(gongAudioContext.destination);
      quelle.onended = () => {
        if (nochOft > 1) setTimeout(() => gongSpiele(nochOft - 1), 300);
        else gongSpielt=false;
      };
      quelle.start(0);
      const warAmSpielen=gongSpielt;
      gongSpielt=true;
      if(!warAmSpielen)for(const fn of gongSignalListener){
        try{fn();}catch{} // Vorlesehinweise dürfen kein Signal verhindern.
      }
      return true;
    } catch { gongSpielt=false;return false; }
  }

  // Auf der Startseite und Kalender-/Speiseplanseiten sind die gemeinsamen
  // Module bereits vorhanden. Auf anderen bisherigen Gong-Seiten nach dem
  // DOM-Aufbau nur fehlende Module in der richtigen Reihenfolge nachladen.
  function gongLadeModul(datei) {
    return new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = 'js/' + datei;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => { script.remove(); reject(Error(datei)); };
      document.head.appendChild(script);
    });
  }

  function gongAktualisiereBetrieb(force=false) {
    if (!gongDokumentBereit || !gongAktiv) return Promise.resolve();
    if (gongBetriebsAnfrage) return gongBetriebsAnfrage;
    gongBetriebsAnfrage = Promise.resolve().then(async () => {
      if (!window.StudjoFeiertage) await gongLadeModul('feiertage.js');
      if (!window.StudjoBetriebsstatus) await gongLadeModul('betriebsstatus.js');
      const B = window.StudjoBetriebsstatus;
      // Bei gemischtem Cache/fehlendem Modul niemals zur alten Wochentagslogik zurückfallen.
      if (B?.gongSignal) await B.laden(force);
    }).catch(() => {
      // Bei fehlenden Modulen/Daten bleibt der Gong still; nächster Abruf versucht es erneut.
    }).finally(() => { gongBetriebsAnfrage = null; });
    return gongBetriebsAnfrage;
  }

  function gongSignalJetzt() {
    if (!gongAktiv || gongBetriebsAnfrage || !gongBuffer ||
        !gongAudioContext || gongAudioContext.state !== 'running') return null;
    const B = window.StudjoBetriebsstatus;
    return B?.gongSignal ? B.gongSignal(B.jetzt()) : null;
  }

  // Nur der aktuelle Betriebstag wird gespeichert; Navigation oder Reload
  // innerhalb derselben Signalminute dürfen kein zweites Signal erzeugen.
  function gongGespeicherteSignale(datum) {
    try {
      const stand = JSON.parse(gongLiesSpeicher(GONG_SIGNAL_KEY));
      return stand?.datum === datum && Array.isArray(stand.signale)
        ? stand.signale.filter(x => typeof x === 'string') : [];
    } catch { return []; }
  }

  function gongSchonGespielt(signal) {
    if (gongTag !== signal.datum) {
      gongTag = signal.datum;
      gongHeuteAusgeloest.clear();
    }
    if (gongHeuteAusgeloest.has(signal.name)) return true;
    if (gongGespeicherteSignale(signal.datum).includes(signal.name)) {
      gongHeuteAusgeloest.add(signal.name);
      return true;
    }
    return false;
  }

  function gongAusloesen(erwartet) {
    // Nach einer asynchronen Sperre erneut Uhrzeit, Freigabe und Betriebsstatus
    // prüfen. Kein Nachholen eines Signals außerhalb seiner Minute.
    const signal = gongSignalJetzt();
    if (!signal || signal.datum !== erwartet.datum || signal.name !== erwartet.name ||
        gongSchonGespielt(signal)) return;
    if (!gongSpiele(signal.anzahl)) return;
    gongHeuteAusgeloest.add(signal.name);
    const signale = [...new Set([...gongGespeicherteSignale(signal.datum),...gongHeuteAusgeloest])];
    gongSchreibSpeicher(GONG_SIGNAL_KEY, JSON.stringify({datum:signal.datum,signale}));
  }

  function gongPruefeZeit() {
    if (gongSignalAnfrage) return;
    const signal = gongSignalJetzt();
    if (!signal || gongSchonGespielt(signal)) return;
    // In Browsern mit Web Locks auch zeitgleich offene Terminal-Tabs
    // koordinieren. Ohne Web Locks bleibt die lokale Dublettenprüfung aktiv.
    if (typeof navigator.locks?.request === 'function') {
      gongSignalAnfrage = true;
      Promise.resolve().then(() => navigator.locks.request(
        'studjo-gong-signal', {ifAvailable:true}, lock => { if (lock) gongAusloesen(signal); }
      )).catch(() => gongAusloesen(signal))
        .finally(() => { gongSignalAnfrage = false; });
    } else gongAusloesen(signal);
  }

  function gongStarteBetriebspruefung() {
    gongDokumentBereit = true;
    gongAktualisiereBetrieb();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', gongStarteBetriebspruefung, {once:true});
  } else gongStarteBetriebspruefung();
  window.addEventListener('pageshow', () => gongAktualisiereBetrieb(true));
  window.addEventListener('online', () => gongAktualisiereBetrieb(true));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) gongAktualisiereBetrieb(true);
  });
  setInterval(gongPruefeZeit, 1000);
  setInterval(() => gongAktualisiereBetrieb(), 5 * 60 * 1000);

  // Die Schalterstellung gilt innerhalb desselben Browserprofils auch
  // dann, wenn noch eine andere Terminal-Seite geöffnet ist.
  window.addEventListener('storage', event => {
    if (event.key !== GONG_AKTIV_KEY) return;
    gongAktiv = event.newValue !== 'false';
    if (gongAktiv) {
      gongVersucheFreischaltung();
      gongAktualisiereBetrieb(true);
    }
    gongStatusMelden();
  });

  window.studjoGong = {
    istAktiv: () => gongAktiv,
    status:   gongStatus,
    spieltGerade: () => gongSpielt,
    aufSignal: fn => { if(typeof fn==='function')gongSignalListener.push(fn); },

    umschalten: () => {
      /* Wichtig für die Bedienung:
         Wenn der Gong eingeschaltet, aber vom Browser noch gesperrt ist,
         bedeutet der erste Glocken-Klick „Ton freischalten“ und NICHT
         „Gong ausschalten“. */
      if (
        gongAktiv &&
        !gongBereit &&
        !gongFehlerArt
      ) {
        gongVersucheFreischaltung();
        gongStatusMelden();
        return true;
      }

      gongAktiv = !gongAktiv;

      gongSchreibSpeicher(GONG_AKTIV_KEY, String(gongAktiv));

      if (gongAktiv) {
        gongVersucheFreischaltung();
        gongAktualisiereBetrieb(true);
      }

      gongStatusMelden();
      return gongAktiv;
    },

    aktivieren: () => {
      gongAktiv = true;

      gongSchreibSpeicher(GONG_AKTIV_KEY, 'true');

      gongVersucheFreischaltung();
      gongAktualisiereBetrieb(true);
      gongStatusMelden();
      return true;
    },

    aufStatusAenderung: (fn) => {
      gongStatusListener.push(fn);
      fn(gongStatus());

      window.setTimeout(
        gongSichtbarenButtonErklaeren,
        0
      );
    },
  };

  gongLadeDatei();

  /* Schon beim Seitenaufruf einmal versuchen.
     Das ist erlaubt, wenn der Browser für diese Site Autoplay bereits
     freigegeben hat. Bei gesperrtem Autoplay passiert nichts Schädliches;
     die nächste echte Nutzeraktion versucht es erneut. */
  gongVersucheFreischaltung();

  document.addEventListener(
    'DOMContentLoaded',
    () => {
      window.setTimeout(
        gongSichtbarenButtonErklaeren,
        0
      );
    },
    { once: true }
  );


  /* ════════════════════════════════════════════════════
     2. NAVIGATION ZURÜCK ZUR STARTSEITE
     Bestehendes Verhalten bleibt erhalten.
     ════════════════════════════════════════════════════ */
  document.addEventListener('DOMContentLoaded', () => {
    /* Dateiname-Migration:
       Die frühere interne Seite nachrichten.html heißt nun eindeutig
       neuigkeiten.html. So funktioniert die Startseiten-Kachel auch,
       wenn die alte nachrichten.html gelöscht wurde. */
    document.querySelectorAll('a[href="nachrichten.html"]').forEach(link => {
      link.setAttribute('href', 'neuigkeiten.html');
    });

    document.querySelectorAll('a.back-button, a.footer-home-link').forEach(link => {
      /* Manche Seiten enthalten eingebettete iframes.
         Deren interne Navigation kann zusätzliche History-Einträge erzeugen.
         Links mit data-direct-link sollen deshalb IMMER ihr href-Ziel öffnen
         und dürfen nicht durch history.back() abgefangen werden. */
      if (link.hasAttribute('data-direct-link')) {
        return;
      }

      link.addEventListener('click', (e) => {
        if (window.history.length > 1) {
          e.preventDefault();
          window.history.back();
        }
      });
    });
  });

})();


/* ══════════════════════════════════════════════════════
   OFFLINE-MODUL LADEN
   ══════════════════════════════════════════════════════ */
(function ladeStudjoOfflineModul() {
  if (!('serviceWorker' in navigator)) return;
  if (document.querySelector('script[data-studjo-offline]')) return;

  const script = document.createElement('script');
  script.src = 'js/offline.js';
  script.async = true;
  script.dataset.studjoOffline = 'true';
  script.onerror = () => {
    console.warn('[Studjo] offline.js konnte nicht geladen werden.');
  };
  document.head.appendChild(script);
})();


/* ══════════════════════════════════════════════════════
   UI-BARRIEREFREIHEIT LADEN
   ui-a11y.js ergänzt vorhandene Popups und Aufklappbereiche
   zentral um Tastaturbedienung, Fokusführung und ARIA.
   Außerdem zeigt es vor internen ConSense-Links einen verständlichen Hinweis.
   ══════════════════════════════════════════════════════ */
(function ladeStudjoUiA11y() {
  if (
    window.__studjoUiA11yAktiv ||
    document.querySelector(
      'script[data-studjo-ui-a11y]'
    )
  ) {
    return;
  }

  const script =
    document.createElement(
      'script'
    );

  script.src =
    'js/ui-a11y.js';

  script.async =
    true;

  script.dataset
    .studjoUiA11y =
      'true';

  script.onerror =
    () => {
      console.warn(
        '[Studjo] ui-a11y.js konnte nicht geladen werden.'
      );
    };

  document.head
    .appendChild(
      script
    );
})();


/* ══════════════════════════════════════════════════════
   STARTSEITEN-TICKER LADEN
   Läuft nur dort, wo eine .ticker-container vorhanden ist.
   ══════════════════════════════════════════════════════ */
(function ladeStudjoTicker() {
  if (
    window.__studjoTickerAktiv ||
    document.querySelector(
      'script[data-studjo-ticker]'
    )
  ) {
    return;
  }

  const script =
    document.createElement(
      'script'
    );

  script.src =
    'js/ticker.js';

  script.async =
    true;

  script.dataset
    .studjoTicker =
      'true';

  script.onerror =
    () => {
      console.warn(
        '[Studjo] ticker.js konnte nicht geladen werden.'
      );
    };

  document.head
    .appendChild(
      script
    );
})();
