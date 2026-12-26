/* ══════════════════════════════════════════════════════
   termine-komfort.js
   Komfortfunktionen ausschließlich für termine.html

   - aktueller Tag wird nach dem Laden automatisch angezeigt
   - Button "Nächster Termin" in der zweiten Navigationszeile
   - berücksichtigt neu beginnende Andachten, Werkstattfeste, Schließungstage,
     weitere Termine
   - Schulferien werden bei "Nächster Termin" bewusst ignoriert
   - barrierefreies Popup mit Vorlesen und Schließen
   ══════════════════════════════════════════════════════ */

(function () {
  'use strict';

  const KATEGORIEN = {
    andachten: {
      name: 'Andacht/Gespräch',
      icon: '⛪'
    },
    werkstattfeste: {
      name: 'Werkstattfest',
      icon: '🎉'
    },
    schliessungstage: {
      name: 'Schließungstag',
      icon: '🔒'
    },
    weitere: {
      name: 'Weiterer Termin',
      icon: '📌'
    }
  };

  const MONATE = [
    'Januar','Februar','März','April','Mai','Juni',
    'Juli','August','September','Oktober','November','Dezember'
  ];

  const WOCHENTAGE = [
    'Sonntag','Montag','Dienstag','Mittwoch',
    'Donnerstag','Freitag','Samstag'
  ];

  let letzterFokus = null;
  let letzterGefundenerTermin = null;

  function htmlSicher(text) {
    return String(text ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function bildPfad(bild) {
    let pfad = String(bild || '').trim();
    if (!pfad) return '';

    if (/^(?:https?:|data:|blob:|\/)/i.test(pfad)) {
      return pfad;
    }

    pfad = pfad.replace(/^\.\//, '');

    return pfad.startsWith('img/')
      ? pfad
      : 'img/' + pfad;
  }

  function bereinigterOrt(termin) {
    return String(
      termin?.ort ||
      termin?.titel ||
      ''
    )
      .replace(/^\s*(?:Betriebsstätte|BST)\s+/i, '')
      .trim();
  }

  function datumText(datum) {
    return (
      WOCHENTAGE[datum.getDay()] + ', ' +
      datum.getDate() + '. ' +
      MONATE[datum.getMonth()] + ' ' +
      datum.getFullYear()
    );
  }

  function tageDifferenz(von, bis) {
    const a = new Date(
      von.getFullYear(),
      von.getMonth(),
      von.getDate()
    );

    const b = new Date(
      bis.getFullYear(),
      bis.getMonth(),
      bis.getDate()
    );

    return Math.round((b - a) / 86400000);
  }

  function relativeBezeichnung(datum) {
    const heute = window.StudjoKalender.heuteBerlin();
    heute.setHours(0, 0, 0, 0);

    const diff = tageDifferenz(heute, datum);

    if (diff === 0) return 'Heute';
    if (diff === 1) return 'Morgen';
    return 'In ' + diff + ' Tagen';
  }

  function injiziereStyles() {
    if (document.getElementById('studjo-termine-komfort-styles')) {
      return;
    }

    const style = document.createElement('style');
    style.id = 'studjo-termine-komfort-styles';

    style.textContent = `
      .studjo-naechster-overlay {
        display:none;
        position:fixed;
        inset:0;
        z-index:2300;
        background:rgba(0,0,0,.62);
        align-items:center;
        justify-content:center;
        padding:18px;
      }

      .studjo-naechster-dialog {
        width:min(540px,100%);
        max-height:90vh;
        overflow-y:auto;
        position:relative;
        background:#fff;
        border-radius:18px;
        box-shadow:0 12px 44px rgba(0,0,0,.34);
        padding:24px 22px 22px;
        color:#0f2f37;
      }

      .studjo-naechster-aktionen {
        position:absolute;
        top:10px;
        right:10px;
        display:flex;
        gap:8px;
      }

      .studjo-naechster-iconbtn {
        width:44px;
        height:44px;
        border:0;
        border-radius:50%;
        background:#f1f2f3;
        color:#0f2f37;
        font:inherit;
        font-size:1.15rem;
        font-weight:900;
        cursor:pointer;
        display:flex;
        align-items:center;
        justify-content:center;
      }

      .studjo-naechster-iconbtn.aktiv {
        background:#ffe600;
      }

      .studjo-naechster-titel {
        margin:0 104px 4px 0;overflow-wrap:anywhere;
        color:#b61f29;
        font-size:1.35rem;
        line-height:1.2;
        font-weight:900;
      }

      .studjo-naechster-relative {
        display:inline-block;
        margin:8px 0 5px;
        padding:5px 10px;
        border-radius:999px;
        background:#fdebed;
        color:#a71923;
        font-size:.82rem;
        font-weight:900;
      }

      .studjo-naechster-datum {
        margin:4px 0 14px;
        font-size:1.05rem;
        font-weight:900;
      }

      .studjo-naechster-liste {
        display:flex;
        flex-direction:column;
        gap:10px;
      }

      .studjo-naechster-eintrag {
        position:relative;
        border:1px solid #e1e5e8;
        border-left:5px solid var(--kal-accent,#b61f29);
        border-radius:12px;
        padding:12px 13px;overflow-wrap:anywhere;
        background:var(--kal-bg,#f8f9fa);
        line-height:1.45;
        min-height:70px;
      }

      .studjo-naechster-eintrag:has(.studjo-naechster-bild) {padding-right:76px;}
      .studjo-naechster-kategorie {
        display:block;
        margin-bottom:3px;
        color:#394247;
        font-size:.76rem;
        font-weight:900;
        text-transform:uppercase;
        letter-spacing:.03em;
      }

      .studjo-naechster-ort {
        display:block;
        font-size:1.05rem;
        font-weight:900;
        color:#0f2f37;
      }

      .studjo-naechster-detail {
        display:block;
        margin-top:4px;
        color:#4f565a;
        font-size:.92rem;
      }

      .studjo-naechster-bild {
        position:absolute;
        top:11px;
        right:11px;
        width:52px;
        height:52px;
        border-radius:8px;
        object-fit:cover;
        border:1px solid #d8dde0;
        background:#fff;
      }

      .studjo-naechster-leer {
        padding:16px;
        border-radius:12px;
        background:#f5f6f7;
        color:#5f676c;
        font-weight:700;
      }

      .studjo-naechster-dialog .is-reading {
        background:#ffe600 !important;
        color:#000 !important;
        border-radius:7px;
        box-shadow:0 0 0 4px rgba(255,230,0,.30) !important;
      }

      .studjo-naechster-footer {
        display:flex;
        justify-content:flex-start;
        margin-top:16px;
      }

      .studjo-naechster-kalenderbtn {
        border:2px solid #b61f29;
        border-radius:999px;
        background:#fff;
        color:#b61f29;
        padding:10px 16px;
        font:inherit;
        font-size:.9rem;
        font-weight:900;
        cursor:pointer;
      }

      .studjo-naechster-kalenderbtn:hover,
      .studjo-naechster-kalenderbtn:focus-visible {
        background:#b61f29;
        color:#fff;
        outline:3px solid rgba(182,31,41,.18);
      }

      .studjo-naechster-kalenderbtn[hidden] {
        display:none !important;
      }

      @media (max-width:430px) {
        .studjo-naechster-dialog {
          padding:22px 16px 18px;
        }

        .studjo-naechster-eintrag:has(.studjo-naechster-bild) {padding-right:68px;}

        .studjo-naechster-bild {
          width:46px;
          height:46px;
        }
      }
    `;

    document.head.appendChild(style);
  }

  function popupMarkup() {
    return `
      <div id="studjo-naechster-overlay"
           class="studjo-naechster-overlay"
           role="dialog"
           aria-modal="true"
           aria-labelledby="studjo-naechster-titel">

        <div class="studjo-naechster-dialog">
          <div class="studjo-naechster-aktionen">
            <button type="button"
                    id="studjo-naechster-vorlesen"
                    class="studjo-naechster-iconbtn"
                    aria-label="Nächsten Termin vorlesen"
                    title="Vorlesen">👂</button>

            <button type="button"
                    id="studjo-naechster-schliessen"
                    class="studjo-naechster-iconbtn"
                    aria-label="Fenster schließen"
                    title="Schließen">✕</button>
          </div>

          <h2 id="studjo-naechster-titel"
              class="studjo-naechster-titel">
            Nächster Termin
          </h2>

          <div id="studjo-naechster-inhalt"></div>
          <div id="studjo-naechster-status" class="studjo-kal-vorlesestatus" role="status"></div>

          <div class="studjo-naechster-footer">
            <button type="button"
                    id="studjo-naechster-kalender"
                    class="studjo-naechster-kalenderbtn"
                    hidden>
              📅 Im Kalender zeigen
            </button>
          </div>
        </div>
      </div>
    `;
  }

  function stoppeVorlesen(){window.StudjoKalender?.stoppeVorlesen();}
  function schliessePopup() {
    stoppeVorlesen();

    const overlay = document.getElementById(
      'studjo-naechster-overlay'
    );

    if (overlay) overlay.style.display = 'none';

    if (
      letzterFokus &&
      typeof letzterFokus.focus === 'function'
    ) {
      letzterFokus.focus();
    }
  }

  function injizierePopup() {
    if (document.getElementById('studjo-naechster-overlay')) {
      return;
    }

    document.body.insertAdjacentHTML(
      'beforeend',
      popupMarkup()
    );

    const overlay = document.getElementById(
      'studjo-naechster-overlay'
    );

    overlay.addEventListener('click', event => {
      if (event.target === overlay) schliessePopup();
    });

    document
      .getElementById('studjo-naechster-schliessen')
      .addEventListener('click', schliessePopup);

    document
      .getElementById('studjo-naechster-vorlesen')
      .addEventListener('click', function () {
        vorlesenPopup(this);
      });

    document
      .getElementById('studjo-naechster-kalender')
      .addEventListener('click', zeigeNaechstenTerminImKalender);

    document.addEventListener('keydown', event => {
      if(overlay.style.display!=='flex')return;
      if(event.key==='Escape'){event.preventDefault();schliessePopup();}
      else if(event.key==='Tab'){
        const buttons=Array.from(overlay.querySelectorAll('button:not([hidden]):not([disabled])'));
        const first=buttons[0],last=buttons.at(-1);
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
      }
    });
  }

  function terminHtml(termin) {
    const cfg = KATEGORIEN[termin.kategorie];
    const ort = bereinigterOrt(termin) || cfg.name;
    const bild = bildPfad(termin.bild);

    const bildHtml = bild
      ? `<img src="${htmlSicher(bild)}"
              class="studjo-naechster-bild"
              alt="Gebäude ${htmlSicher(ort)}"
              onerror="this.style.display='none'">`
      : '';

    const details = [];

    if (termin.uhrzeit) {
      details.push(
        `<span class="studjo-naechster-detail">🕐 ${htmlSicher(termin.uhrzeit)}</span>`
      );
    }

    if (termin.ansprechpartner) {
      details.push(
        `<span class="studjo-naechster-detail">👤 ${htmlSicher(termin.ansprechpartner)}</span>`
      );
    }

    if (termin.hinweis) {
      details.push(
        `<span class="studjo-naechster-detail">${htmlSicher(termin.hinweis)}</span>`
      );
    }

    return `
      <div class="studjo-naechster-eintrag kal-kategorie-${termin.kategorie}"
           data-vorlesen-naechster>
        ${bildHtml}
        <span class="studjo-naechster-kategorie">
          ${htmlSicher(cfg.icon + ' ' + cfg.name)}
        </span>
        <span class="studjo-naechster-ort">
          ${htmlSicher(ort)}
        </span>
        ${details.join('')}
      </div>
    `;
  }

  async function oeffneNaechstenTermin(button) {
    stoppeVorlesen();
    letzterFokus = button;

    const daten=await window.StudjoKalender.datenBereit();
    injizierePopup();
    const gefunden=window.StudjoKalender.naechsteTermine(daten);
    letzterGefundenerTermin = gefunden;

    const inhalt = document.getElementById(
      'studjo-naechster-inhalt'
    );

    const kalenderButton = document.getElementById(
      'studjo-naechster-kalender'
    );

    if (kalenderButton) {
      kalenderButton.hidden =
        !gefunden.datum ||
        !gefunden.termine.length;
    }

    if (!gefunden.datum || !gefunden.termine.length) {
      inhalt.innerHTML = `
        <div class="studjo-naechster-leer"
             data-vorlesen-naechster>
          ${gefunden.unbekannt?'Die Termine konnten nicht geladen werden.':'Aktuell ist kein neu beginnender Termin eingetragen.'}
        </div>
      `;
    } else {
      inhalt.innerHTML = `
        <div class="studjo-naechster-relative"
             data-vorlesen-naechster>
          ${htmlSicher(relativeBezeichnung(gefunden.datum))}
        </div>

        <div class="studjo-naechster-datum"
             data-vorlesen-naechster>
          ${htmlSicher(datumText(gefunden.datum))}
        </div>

        <div class="studjo-naechster-liste">
          ${gefunden.termine.map(terminHtml).join('')}
        </div>
      `;
    }

    const overlay = document.getElementById('studjo-naechster-overlay');
    document.getElementById('studjo-naechster-status').textContent=window.StudjoKalender.datenHinweis();
    overlay.style.display = 'flex';

    document
      .getElementById('studjo-naechster-schliessen')
      .focus();
  }

  function vorlesenPopup(button) {
    const overlay=document.getElementById('studjo-naechster-overlay');
    window.StudjoKalender.leseAbschnitte(button,
      overlay.querySelectorAll('.studjo-naechster-titel,[data-vorlesen-naechster]'),
      document.getElementById('studjo-naechster-status'));
  }
  function zeigeNaechstenTerminImKalender() {
    const datum=letzterGefundenerTermin?.datum;
    if(!datum)return;
    schliessePopup();
    window.StudjoKalender.springeZu(datum,'ke',{fokus:true});
  }
  function initialisieren(){
    injiziereStyles();
    // kalender.js erzeugt die Navigation beim DOM-Start vor diesem Modul.
    const button=document.getElementById('ke-naechster-termin');
    if(button)button.addEventListener('click',()=>oeffneNaechstenTermin(button));
  }

  if (document.readyState === 'loading') {
    document.addEventListener(
      'DOMContentLoaded',
      initialisieren,
      { once: true }
    );
  } else {
    initialisieren();
  }

})();
