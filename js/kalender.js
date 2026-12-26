/* ══════════════════════════════════════════════════════
   kalender.js – Kalender für das Studjo Terminal

   Datenquellen:
     1. js/feiertage.js
        NRW-Feiertage, Studjo-Zusatztage und Brückentage
     2. data/termine.json
        - Andachten
        - Werkstattfeste
        - Schließungstage
        - Weitere Termine
        - NRW-Schulferien

   Es gibt KEINEN direkten Abruf von Schulferien-Webseiten mehr.
   ══════════════════════════════════════════════════════ */

(function () {
  'use strict';

  function wartenAufFeiertageJs(cb) {
    if (window.StudjoFeiertage) {
      cb();
      return;
    }
    setTimeout(() => wartenAufFeiertageJs(cb), 50);
  }

  wartenAufFeiertageJs(function () {
    const F = window.StudjoFeiertage;

    let ansicht = heuteBerlin();
    let tagesstand = F.datumSchluessel(ansicht);
    let gespeichert = false;
    let ladeFehler = false;
    let schliessungstageKarte = new Map();
    let termineKarte = new Map();
    let schulferienListe = [];
    let datenGeladen = false;
    let betriebsdaten = null;
    let ladePromise = null;

    const ziele = [];

    const KATEGORIEN = {
      andachten:       { name: 'Andacht/Gespräch',       icon: '⛪', typ: 'termin' },
      werkstattfeste:  { name: 'Werkstattfeste',  icon: '🎉', typ: 'termin' },
      schliessungstage:{ name: 'Schließungstage', icon: '🔒', typ: 'schliessung' },
      weitere:         { name: 'Weitere Termine', icon: '📌', typ: 'termin' }
    };

    const PALETTE = {
      schliessungstage:{icon:'🔒',name:'Schließung',bg:'#fbe2e4',accent:'#a71923'},
      feiertag:{icon:'⭐',name:'Feiertag',bg:'#fbe2e4',accent:'#a71923'},
      brueckentag:{icon:'🌉',name:'Brückentag',bg:'#fbe2e4',accent:'#a71923'},
      werkstattfeste:{icon:'🎉',name:'Werkstattfest',bg:'#fff7dc',accent:'#966400'},
      andachten:{icon:'⛪',name:'Andacht/Gespräch',bg:'#e0f2e7',accent:'#246c3a'},
      weitere:{icon:'📌',name:'Weiterer Termin',bg:'#e1f5fe',accent:'#026295'},
      ferien:{icon:'🏖️',name:'Schulferien',bg:'#dedfe2',accent:'#535960'}
    };
    const PRIORITAET = Object.keys(PALETTE);

    function heuteBerlin() {
      return window.StudjoBetriebsstatus?.jetzt() || new Date();
    }
    // ISO 8601: Donnerstagsregel, unabhängig von Sommerzeit und Jahresgrenze.
    function kalenderwoche(datum) {
      const d = new Date(Date.UTC(datum.getFullYear(),datum.getMonth(),datum.getDate()));
      d.setUTCDate(d.getUTCDate()+4-(d.getUTCDay()||7));
      const jahr=d.getUTCFullYear();
      return {jahr, woche:Math.ceil(((d-Date.UTC(jahr,0,1))/86400000+1)/7)};
    }
    function naechsteTermine(daten, datum=heuteBerlin()) {
      if (!Array.isArray(daten?.termine)) return {datum:null,termine:[],unbekannt:true};
      const heute=F.datumSchluessel(datum);
      const liste=daten.termine.filter(t=>Object.hasOwn(KATEGORIEN,t?.kategorie) &&
        parseIsoDatum(t.von) && parseIsoDatum(t.bis||t.von) && (t.bis||t.von)>=t.von);
      const start=liste.map(t=>t.von).filter(v=>v>=heute).sort()[0];
      // Nur neu beginnende Termine, nicht die schon laufende Ferienperiode.
      return {datum:start?parseIsoDatum(start):null,termine:start?liste.filter(t=>t.von===start):[]};
    }
    function scrollVerhalten() {
      return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
    }

    function parseIsoDatum(text) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text || '').trim());
      if (!m) return null;

      const jahr = Number(m[1]);
      const monat = Number(m[2]) - 1;
      const tag = Number(m[3]);

      const d = new Date(jahr, monat, tag);

      if (
        d.getFullYear() !== jahr ||
        d.getMonth() !== monat ||
        d.getDate() !== tag
      ) {
        return null;
      }

      return d;
    }

    function fuegeMapArrayHinzu(map, schluessel, wert) {
      if (!map.has(schluessel)) map.set(schluessel, []);
      map.get(schluessel).push(wert);
    }

    function tageImBereich(vonText, bisText, callback) {
      const von = parseIsoDatum(vonText);
      const bis = parseIsoDatum(bisText || vonText);

      if (!von || !bis || bis < von) return;

      let d = new Date(von);
      let sicherheit = 0;

      while (d <= bis && sicherheit < 800) {
        callback(new Date(d));
        d = F.tagePlus(d, 1);
        sicherheit++;
      }
    }

    function bereinigterOrt(termin) {
      const roh = String(
        termin.ort ||
        termin.titel ||
        ''
      ).trim();

      return roh
        .replace(/^\s*(?:Betriebsstätte|BST)\s+/i, '')
        .trim();
    }

    function baueDatenstrukturen(daten) {
      const neueSchliessungen = new Map();
      const neueTermine = new Map();

      const liste = Array.isArray(daten.termine) ? daten.termine : [];

      liste.forEach(termin => {
        if(!Object.hasOwn(KATEGORIEN,termin?.kategorie))return;
        const cfg = KATEGORIEN[termin.kategorie];

        const von = termin.von;
        const bis = termin.bis || termin.von;

        tageImBereich(von, bis, datum => {
          const schluessel = F.datumSchluessel(datum);

          if (cfg.typ === 'schliessung') {
            const details = ['Studjo ist ganztägig geschlossen.'];

            if (
              termin.uhrzeit &&
              !/ganzt[aä]gig\s+geschlossen/i.test(termin.uhrzeit)
            ) {
              details.push(termin.uhrzeit);
            }

            if (termin.hinweis) {
              details.push(termin.hinweis);
            }

            fuegeMapArrayHinzu(
              neueSchliessungen,
              schluessel,
              {
                art: 'schliessung',
                kategorieKey:'schliessungstage', von:termin.von, bis:termin.bis||termin.von,
                titel: bereinigterOrt(termin) || 'Betriebsurlaub',
                details
              }
            );

          } else {
            const details = [];

            if (termin.uhrzeit) {
              details.push(termin.uhrzeit);
            }

            if (termin.ansprechpartner) {
              details.push('Ansprechpartner: ' + termin.ansprechpartner);
            }

            if (termin.hinweis) {
              details.push(termin.hinweis);
            }

            fuegeMapArrayHinzu(
              neueTermine,
              schluessel,
              {
                kategorie: cfg.name, kategorieKey:termin.kategorie, von:termin.von, bis:termin.bis||termin.von,
                icon: cfg.icon,
                titel: bereinigterOrt(termin) || cfg.name,
                details
              }
            );
          }
        });
      });

      const ferien = Array.isArray(daten.schulferien) ? daten.schulferien : [];

      schulferienListe = ferien
        .filter(f => parseIsoDatum(f.von) && parseIsoDatum(f.bis || f.von))
        .map(f => ({
          start: f.von,
          ende: f.bis || f.von,
          name: f.name || 'Schulferien'
        }))
        .sort((a,b) => a.start.localeCompare(b.start));

      schliessungstageKarte = neueSchliessungen;
      termineKarte = neueTermine;
      datenGeladen = true;
      betriebsdaten = daten;
    }

    function gueltigeTermindaten(daten) {
      return Array.isArray(daten?.termine) && Array.isArray(daten?.schulferien) &&
        (window.StudjoBetriebsstatus?.gueltigeDaten(daten) ?? true);
    }
    function datenHinweis() {
      if (!datenGeladen) return ladeFehler?'Termindaten konnten nicht geladen werden.':'Termine werden geladen …';
      const stand = typeof betriebsdaten?.stand==='string' && parseIsoDatum(betriebsdaten.stand)
        ? ' (Stand: '+parseIsoDatum(betriebsdaten.stand).toLocaleDateString('de-DE')+')':'';
      return (gespeichert || (typeof navigator!=='undefined' && navigator.onLine===false)
        ? 'Gespeicherte Termindaten – möglicherweise nicht aktuell':'Termindaten geladen')+stand+'.';
    }
    async function ladeDaten(force = false) {
      if (ladePromise) return ladePromise;
      if (datenGeladen && !force) return betriebsdaten;

      ladePromise = (async () => {
        try {
          if (
            !force &&
            window.StudjoTermineDaten &&
            gueltigeTermindaten(window.StudjoTermineDaten)
          ) {
            baueDatenstrukturen(window.StudjoTermineDaten);
            gespeichert = typeof navigator !== 'undefined' && navigator.onLine === false;
            ladeFehler = false;
            return betriebsdaten;
          }

          const pfad = 'data/termine.json';
          const antwort = await fetch(
            pfad + '?v=' + Date.now(),
            { cache: 'no-store' }
          );

          if (!antwort.ok) {
            throw new Error('HTTP ' + antwort.status + ' bei ' + pfad);
          }

          const daten = await antwort.json();

          if (!gueltigeTermindaten(daten)) throw new Error('Ungültige Termindaten');
          baueDatenstrukturen(daten);
          window.StudjoTermineDaten = daten;
          gespeichert = antwort.headers?.get('X-Studjo-Datenstand') === 'cache' || (typeof navigator !== 'undefined' && navigator.onLine === false);
          ladeFehler = false;

        } catch (fehler) {
          ladeFehler = true;
          gespeichert = datenGeladen;
          console.warn(
            '[Studjo Kalender] data/termine.json konnte nicht geladen werden:',
            fehler
          );
        }
        return betriebsdaten;
      })().finally(() => { ladePromise = null; });

      return ladePromise;
    }

    function schulferienFuerTag(schluessel) {
      return schulferienListe.find(
        f => schluessel >= f.start && schluessel <= f.ende
      ) || null;
    }

    function tagesInfo(datum) {
      const schluessel = F.datumSchluessel(datum);
      const besondereTage = [];

      const schliessungen = schliessungstageKarte.get(schluessel) || [];

      schliessungen.forEach(e => {
        besondereTage.push({
          art: 'schliessung',
          kategorieKey:e.kategorieKey,von:e.von,bis:e.bis,
          titel: e.titel,
          details: [...e.details]
        });
      });

      const fb = F.pruefeFeiertagOderBrueckentag(datum);

      if (fb) {
        besondereTage.push({
          art: fb.typ,
          titel: fb.name,
          details: fb.istWochenende
            ? []
            : ['Studjo ist an diesem Tag geschlossen.']
        });
      }

      const ferien = schulferienFuerTag(schluessel);
      const termine = termineKarte.get(schluessel) || [];

      return {
        primaer: besondereTage.length ? besondereTage[0] : null,
        // Ohne gültige Termindaten keinen offenen Betrieb unterstellen.
        betriebOffen: window.StudjoBetriebsstatus?.bewerte(datum,betriebsdaten).status === 'geoeffnet',
        betrieb:window.StudjoBetriebsstatus?.bewerte(datum,betriebsdaten) || {status:'unbekannt'},
        besondereTage,
        ferien,
        termine
      };
    }

    window.StudjoKalender = window.StudjoKalender || {};
    window.StudjoKalender.tagesInfo = tagesInfo;
    Object.assign(window.StudjoKalender,{datenBereit:ladeDaten,kalenderwoche,naechsteTermine,heuteBerlin,
      datenHinweis,scrollVerhalten,springeZu,leseAbschnitte,stoppeVorlesen,
      tagesKategorien, farbKategorie});

    function injiziereKalenderStyles() {
      if (document.getElementById('studjo-kalender-styles')) return;

      const style = document.createElement('style');
      style.id = 'studjo-kalender-styles';

      style.textContent = `
        ${PRIORITAET.map(k=>'.kal-kategorie-'+k+'{--kal-bg:'+PALETTE[k].bg+';--kal-accent:'+PALETTE[k].accent+';}').join('\n')}
        .studjo-kal-karte { container-type:inline-size; background:#fff;border-radius:18px;padding:18px;margin-bottom:22px;border:1px solid #eceeef;box-shadow:0 8px 24px rgba(15,47,55,.08);box-sizing:border-box;min-width:0; }
        .studjo-kal-nav {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-template-areas:"zurueck kopf kopf vor" "monat monat heute heute";align-items:center;gap:8px;margin-bottom:12px;}
        .studjo-kal-nav--eingebettet {grid-template-columns:minmax(0,1fr) minmax(0,1.35fr) minmax(0,1fr);grid-template-areas:"zurueck kopf vor" "naechster monat heute";}
        .studjo-kal-kopf {grid-area:kopf;margin:0;text-align:center;color:#b61f29;font-size:1.3rem;font-weight:800;line-height:1.2;overflow-wrap:anywhere;}
        .studjo-kal-monatblock {grid-area:monat;min-width:0;text-align:center;}
        .studjo-kal-monat {margin:0;color:#b61f29;font-size:1.15rem;font-weight:900;line-height:1.2;overflow-wrap:anywhere;}
        .studjo-kal-kw {display:block;margin-top:3px;color:#535960;font-size:.81rem;font-weight:700;line-height:1.2;}
        .studjo-kal-navbtn {width:44px;height:44px;border:none;border-radius:12px;background:#f2f3f5;color:#0f2f37;font:inherit;font-weight:900;cursor:pointer;}
        .studjo-kal-zurueck {grid-area:zurueck;justify-self:start;}
        .studjo-kal-vor {grid-area:vor;justify-self:end;}
        .studjo-kal-heute,.studjo-kal-naechster {min-width:0;min-height:44px;padding:6px;border:2px solid #b61f29;border-radius:12px;background:#fff;color:#b61f29;font:inherit;font-size:.85rem;font-weight:900;line-height:1.15;cursor:pointer;overflow-wrap:normal;}
        .studjo-kal-heute {grid-area:heute;justify-self:end;min-width:44px;}
        .studjo-kal-naechster {grid-area:naechster;background:#b61f29;color:#fff;justify-self:start;}
        .studjo-kal-heute:hover {background:#b61f29;color:#fff;}
        .studjo-kal-nav button:focus-visible,.studjo-kal-tag:focus-visible,.studjo-kal-ohr:focus-visible {outline:3px solid #16333a;outline-offset:2px;z-index:6;}
        .studjo-kal-wochentage,.studjo-kal-raster {display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;}
        .studjo-kal-wochentage {margin-bottom:5px;text-align:center;font-size:min(.8rem,18px);font-weight:900;color:#535960;}
        .studjo-kal-tag {position:relative;min-width:0;min-height:52px;border:1px solid #dfe3e6;border-radius:9px;padding:6px 1px 3px;background:#fff;color:#0f2f37;font:inherit;font-weight:700;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;z-index:1;}
        .studjo-kal-tag.kal-wochenende {background:#f6f7f8;color:#535960;}
        .studjo-kal-tag[data-kal-farbe] {background:var(--kal-bg);border-color:var(--kal-accent);color:#16333a;}
        .studjo-kal-tag.kal-heute {outline:3px solid #b61f29;outline-offset:-2px;z-index:4;}
        .studjo-kal-tag.kal-heute::after {content:"";position:absolute;top:3px;right:3px;width:7px;height:7px;border-radius:50%;background:#b61f29;}
        .studjo-kal-tag.kal-ausgewaehlt {box-shadow:inset 0 0 0 3px #16333a;z-index:3;}
        .studjo-kal-tag.kal-heute.kal-ausgewaehlt {box-shadow:inset 0 0 0 2px #fff,inset 0 0 0 4px #16333a;outline-offset:0;}
        .studjo-kal-tagnummer {font-size:min(1.12rem,max(17px,5vw));line-height:1.1;}
        .studjo-kal-symbole {display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:2px;min-height:13px;width:100%;font-size:clamp(11px,.73rem,16px);line-height:1.12;}
        .studjo-kal-symbol {display:inline-flex;align-items:center;justify-content:center;min-width:0;border-bottom:2px solid var(--kal-accent);border-radius:3px;background:var(--kal-bg);line-height:1.15;}
        .studjo-kal-mehr {font-size:clamp(10px,.65rem,13px);font-weight:900;}
        .studjo-kal-tag.kal-schliessung::before {content:"";position:absolute;top:0;left:5px;right:5px;height:4px;background:#b61f29;border-radius:8px 8px 3px 3px;z-index:2;}
        .studjo-kal-tag.kal-schliessung.kal-band-links::before {left:-3px;border-top-left-radius:0;}
        .studjo-kal-tag.kal-schliessung.kal-band-rechts::before {right:-3px;border-top-right-radius:0;}
        .studjo-kal-tag.kal-schliessung.kal-band-links.kal-band-rechts::before {border-radius:0;}
        .studjo-kal-legende {display:flex;flex-wrap:wrap;gap:6px;margin-top:12px;}
        .studjo-kal-legende span {display:inline-flex;align-items:center;gap:4px;padding:5px 8px;border-radius:999px;background:var(--kal-bg,#f3f4f5);color:#26363b;border:1px solid var(--kal-accent,#dadde0);font-size:.77rem;font-weight:800;line-height:1.2;}
        .studjo-kal-info {margin-top:12px;padding:12px;border-radius:12px;background:#f5f6f7;border-left:4px solid #b61f29;line-height:1.45;font-size:.95rem;color:#0f2f37;min-width:0;overflow-wrap:anywhere;scroll-margin-block:12px;}
        .studjo-kal-info-kopf {display:flex;gap:8px;align-items:center;justify-content:space-between;margin-bottom:8px;}
        .studjo-kal-info-titel {margin:0;font-size:1.05rem;font-weight:900;}
        .studjo-kal-ohr {flex:0 0 44px;width:44px;height:44px;border:1px solid #c8cdd0;border-radius:50%;background:#fff;font:inherit;font-size:1.25rem;cursor:pointer;}
        .studjo-kal-ohr.aktiv {background:#ffe600;}
        .studjo-kal-info-eintrag {background:var(--kal-bg,#fff);border-left:4px solid var(--kal-accent,#6a767b);border-radius:8px;padding:8px 10px;margin-top:7px;}
        .studjo-kal-info-eintrag strong {display:block;}
        .studjo-kal-info-eintrag p {margin:4px 0 0;}
        .studjo-kal-info-status {font-weight:800;}
        .studjo-kal-status,.studjo-kal-vorlesestatus {margin-top:8px;font-size:.78rem;color:#535960;text-align:center;}
        .studjo-kal-vorlesestatus:empty {display:none;}
        .studjo-kal-info .is-reading {background:#ffe600!important;color:#000!important;transform:none!important;}
        @container (max-width:19rem) {
          .studjo-kal-nav--eingebettet {grid-template-columns:repeat(4,minmax(0,1fr));grid-template-areas:"zurueck kopf kopf vor" "monat monat monat monat" "naechster naechster heute heute";}
          .studjo-kal-kopf {font-size:1.2rem;}
        }
        @media(max-width:480px) {
          .studjo-kal-karte {padding:10px;}
          .studjo-kal-raster,.studjo-kal-wochentage {gap:3px;}
          .studjo-kal-tag {min-height:49px;border-radius:7px;}
          .studjo-kal-nav {gap:5px;}
        }
        @media(prefers-reduced-motion:reduce) {.studjo-kal-info .is-reading {transition:none!important;}}
      `;
      document.head.appendChild(style);
    }

    function innererMarkup(idp) {
      const inline=idp==='ke';
      return `
        <div class="studjo-kal-nav ${inline?'studjo-kal-nav--eingebettet':''}">
          <button type="button" id="${idp}-zurueck" class="studjo-kal-navbtn studjo-kal-zurueck" aria-label="Vorheriger Monat">◀</button>
          <h2 class="studjo-kal-kopf" id="${idp}-kopf">📅 Kalender</h2>
          <button type="button" id="${idp}-vor" class="studjo-kal-navbtn studjo-kal-vor" aria-label="Nächster Monat">▶</button>
          ${inline?'<button type="button" id="ke-naechster-termin" class="studjo-kal-naechster" aria-label="Nächsten neu beginnenden Termin anzeigen">Nächster Termin</button>':''}
          <div class="studjo-kal-monatblock">
            <h3 id="${idp}-titel" class="studjo-kal-monat" aria-live="polite">Monat Jahr</h3>
            <span id="${idp}-kw" class="studjo-kal-kw"></span>
          </div>
          <button type="button" id="${idp}-heute" class="studjo-kal-heute" aria-label="Zum heutigen Tag springen">Heute</button>
        </div>
        <div class="studjo-kal-wochentage" aria-hidden="true">
          <div>Mo</div><div>Di</div><div>Mi</div><div>Do</div><div>Fr</div><div>Sa</div><div>So</div>
        </div>
        <div id="${idp}-raster" class="studjo-kal-raster" role="group" aria-labelledby="${idp}-titel"></div>
        <div class="studjo-kal-legende" aria-label="Erklärung der Kalenderfarben und Symbole">
          ${['werkstattfeste','schliessungstage','weitere','andachten','feiertag','brueckentag','ferien'].map(k=>'<span class="kal-kategorie-'+k+'">'+PALETTE[k].icon+' '+PALETTE[k].name+'</span>').join('')}
          <span>🔴 Heute</span><span>▣ Ausgewählter Tag</span>
        </div>
        <div id="${idp}-info" class="studjo-kal-info">
          <div id="${idp}-tagdetails" aria-live="polite">Tippe auf einen Tag für mehr Informationen.</div>
        </div>
        <div id="${idp}-status" class="studjo-kal-status" aria-live="polite"></div>
      `;
    }
    function registriereZiel(idp) {
      const ziel={idp,titelEl:document.getElementById(idp+'-titel'),kwEl:document.getElementById(idp+'-kw'),
        rasterEl:document.getElementById(idp+'-raster'),infoEl:document.getElementById(idp+'-tagdetails'),
        statusEl:document.getElementById(idp+'-status'),auswahl:null};
      ziele.push(ziel);
      function monatWechsel(delta) {
        stoppeVorlesen();
        ansicht=new Date(ansicht.getFullYear(),ansicht.getMonth()+delta,1);
        const heute=heuteBerlin();
        ziel.auswahl=ansicht.getFullYear()===heute.getFullYear()&&ansicht.getMonth()===heute.getMonth()?F.datumSchluessel(heute):null;
        zeichneAlle();
      }
      document.getElementById(idp+'-zurueck').addEventListener('click',()=>monatWechsel(-1));
      document.getElementById(idp+'-vor').addEventListener('click',()=>monatWechsel(1));
      document.getElementById(idp+'-heute').addEventListener('click',async ()=>{
        springeZu(heuteBerlin(),idp);
        await ladeDaten();
        zeichneAlle();
      });
      return ziel;
    }
    function springeZu(datum,idp='ke',{fokus=false}={}) {
      const ziel=ziele.find(z=>z.idp===idp);
      if(!ziel||!(datum instanceof Date)||!Number.isFinite(datum.getTime()))return false;
      stoppeVorlesen();
      ansicht=new Date(datum.getFullYear(),datum.getMonth(),1);
      ziel.auswahl=F.datumSchluessel(datum);
      zeichneAlle();
      if(fokus) {
        const tag=ziel.rasterEl.querySelector('[aria-pressed="true"]');
        tag?.focus({preventScroll:true});
        tag?.scrollIntoView({behavior:scrollVerhalten(),block:'center'});
      }
      return true;
    }

    function hatSchliessung(datum) {
      const info = tagesInfo(datum);
      return info.besondereTage.some(e => e.art === 'schliessung');
    }

    function tagesKategorien(info) {
      const schluessel=[
        ...info.besondereTage.map(e=>e.art==='schliessung'?'schliessungstage':e.art),
        ...info.termine.map(t=>t.kategorieKey),
        ...(info.ferien?['ferien']:[])
      ].filter(k=>PALETTE[k]);
      return PRIORITAET.filter(k=>schluessel.includes(k));
    }
    function farbKategorie(info) {return tagesKategorien(info)[0]||null;}
    function zeichneZiel(ziel) {
      const jahr=ansicht.getFullYear(),monat=ansicht.getMonth(),heute=heuteBerlin();
      ziel.titelEl.textContent=F.MONATE[monat]+' '+jahr;
      ziel.kwEl.textContent='Heute: KW '+kalenderwoche(heute).woche;
      ziel.statusEl.textContent=datenHinweis();
      const fokusDatum=ziel.rasterEl.contains(document.activeElement)?document.activeElement?.dataset?.datum:null;
      ziel.rasterEl.innerHTML='';
      const ersterTag=new Date(jahr,monat,1);
      for(let i=0;i<(ersterTag.getDay()+6)%7;i++){
        const leer=document.createElement('div');leer.setAttribute('aria-hidden','true');ziel.rasterEl.appendChild(leer);
      }
      const heuteKey=F.datumSchluessel(heute),tage=new Date(jahr,monat+1,0).getDate();
      for(let tag=1;tag<=tage;tag++){
        const datum=new Date(jahr,monat,tag),key=F.datumSchluessel(datum),info=tagesInfo(datum);
        const zelle=document.createElement('button');
        zelle.type='button';zelle.className='studjo-kal-tag';zelle.dataset.datum=key;
        if(datum.getDay()===0||datum.getDay()===6)zelle.classList.add('kal-wochenende');
        const farbe=farbKategorie(info);
        if(farbe){zelle.classList.add('kal-kategorie-'+farbe);zelle.dataset.kalFarbe=farbe;}
        if(farbe==='schliessungstage'){
          zelle.classList.add('kal-schliessung');
          if(datum.getDay()!==1&&hatSchliessung(F.tagePlus(datum,-1)))zelle.classList.add('kal-band-links');
          if(datum.getDay()!==0&&hatSchliessung(F.tagePlus(datum,1)))zelle.classList.add('kal-band-rechts');
        }
        if(key===heuteKey){zelle.classList.add('kal-heute');zelle.setAttribute('aria-current','date');}
        zelle.classList.toggle('kal-ausgewaehlt',key===ziel.auswahl);
        zelle.setAttribute('aria-pressed',String(key===ziel.auswahl));
        const tagEl=document.createElement('span');tagEl.className='studjo-kal-tagnummer';tagEl.textContent=tag;zelle.appendChild(tagEl);
        const symbolEl=document.createElement('span');symbolEl.className='studjo-kal-symbole';symbolEl.setAttribute('aria-hidden','true');
        const kategorien=tagesKategorien(info);
        // Zwei große Symbole; zusätzliche Kategorien oder mehrere Einträge werden gezählt.
        kategorien.slice(0,2).forEach(k=>{
          const el=document.createElement('span');el.className='studjo-kal-symbol kal-kategorie-'+k;el.textContent=PALETTE[k].icon;symbolEl.appendChild(el);
        });
        const mehr=info.besondereTage.length+info.termine.length+(info.ferien?1:0)-Math.min(kategorien.length,2);
        if(mehr>0){const el=document.createElement('span');el.className='studjo-kal-mehr';el.textContent='+'+mehr;symbolEl.appendChild(el);}
        zelle.appendChild(symbolEl);
        const label=[datum.toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long',year:'numeric'})];
        info.besondereTage.forEach(e=>label.push(PALETTE[e.art==='schliessung'?'schliessungstage':e.art]?.name+': '+e.titel));
        info.termine.forEach(t=>label.push(t.kategorie+': '+t.titel));
        if(info.ferien)label.push('Schulferien: '+info.ferien.name);
        if(key===heuteKey)label.push('Heute');
        zelle.setAttribute('aria-label',label.join(', '));
        zelle.addEventListener('click',()=>{
          stoppeVorlesen();
          ziel.auswahl=key;
          ziel.rasterEl.querySelectorAll('.studjo-kal-tag').forEach(el=>{
            const aktiv=el.dataset.datum===key;el.classList.toggle('kal-ausgewaehlt',aktiv);el.setAttribute('aria-pressed',String(aktiv));
          });
          zeigeTagInfo(ziel,datum);
          if(ziel.idp==='ke'&&window.matchMedia('(max-width:680px)').matches)
            ziel.infoEl.parentElement.scrollIntoView({behavior:scrollVerhalten(),block:'center'});
        });
        ziel.rasterEl.appendChild(zelle);
      }
      const auswahl=parseIsoDatum(ziel.auswahl);
      if(auswahl&&auswahl.getFullYear()===jahr&&auswahl.getMonth()===monat)zeigeTagInfo(ziel,auswahl);
      else {ziel.auswahl=null;ziel.infoEl.textContent='Tippe auf einen Tag für mehr Informationen.';}
      if(fokusDatum)ziel.rasterEl.querySelector('[data-datum="'+fokusDatum+'"]')?.focus({preventScroll:true});
    }
    function zeichneAlle(){stoppeVorlesen();ziele.forEach(zeichneZiel);}
    function htmlSicher(text) {
      return String(text??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');
    }
    function zeitraumText(e) {
      const a=parseIsoDatum(e.von),b=parseIsoDatum(e.bis);
      if(!a||!b||e.von===e.bis)return '';
      return 'Vom '+a.toLocaleDateString('de-DE')+' bis einschließlich '+b.toLocaleDateString('de-DE');
    }
    function zeigeTagInfo(ziel,datum) {
      const info=tagesInfo(datum),kw=kalenderwoche(datum);
      const istHeute=F.datumSchluessel(datum)===F.datumSchluessel(heuteBerlin());
      const b=info.betrieb;
      const status=b.status==='geschlossen'?'🔒 Studjo ist '+(istHeute?'heute':'an diesem Tag')+' geschlossen.':
        b.status==='geoeffnet'?'🛠️ Regulärer Arbeitstag bei Studjo.':'⚠️ Betriebsstatus konnte nicht geprüft werden.';
      function eintrag(k,titel,details=[],zusatz=''){
        return '<div class="studjo-kal-info-eintrag '+(k?'kal-kategorie-'+k:'')+'" data-kal-lesen><strong>'+htmlSicher(titel)+'</strong>'+
          [...(zusatz?[zusatz]:[]),...details].filter(Boolean).map(t=>'<p>'+htmlSicher(t)+'</p>').join('')+'</div>';
      }
      let html='<div class="studjo-kal-info-kopf"><div data-kal-lesen><h3 class="studjo-kal-info-titel">'+
        htmlSicher(datum.toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long',year:'numeric'}))+
        '</h3><span>Kalenderwoche '+kw.woche+(kw.jahr!==datum.getFullYear()?' ('+kw.jahr+')':'')+'</span></div>'+
        '<button type="button" class="studjo-kal-ohr" aria-label="Tagesinformationen vorlesen" aria-pressed="false" title="Tagesinformationen vorlesen">👂</button></div>';
      html+=eintrag(b.status==='geschlossen'&&b.art!=='wochenende'?'schliessungstage':null,status, b.art==='wochenende'?['Wochenende']:[]);
      info.besondereTage.forEach(e=>{
        const k=e.art==='schliessung'?'schliessungstage':e.art;
        html+=eintrag(k,PALETTE[k].icon+' '+e.titel,e.details.filter(d=>!/^Studjo ist .*geschlossen\.$/.test(d)),zeitraumText(e));
      });
      info.termine.forEach(t=>{html+=eintrag(t.kategorieKey,t.icon+' '+t.kategorie+': '+t.titel,t.details,zeitraumText(t));});
      if(info.ferien)html+=eintrag('ferien','🏖️ Schulferien: '+info.ferien.name,[],zeitraumText({von:info.ferien.start,bis:info.ferien.ende}));
      if(gespeichert||ladeFehler||(typeof navigator!=='undefined'&&navigator.onLine===false))
        html+='<p data-kal-lesen>'+htmlSicher(datenHinweis())+'</p>';
      html+='<div class="studjo-kal-vorlesestatus" role="status"></div>';
      ziel.infoEl.innerHTML=html;
      const btn=ziel.infoEl.querySelector('.studjo-kal-ohr');
      btn.addEventListener('click',()=>leseAbschnitte(btn,ziel.infoEl.querySelectorAll('[data-kal-lesen]'),ziel.infoEl.querySelector('.studjo-kal-vorlesestatus')));
    }

    // Gemeinsame abschnittsweise Sprachausgabe für Kalender und Terminseite.
    let leseLauf=null;
    function stoppeVorlesen(meldung='') {
      if(!leseLauf)return false;
      const lauf=leseLauf;leseLauf=null;clearTimeout(lauf.timer);
      lauf.elemente.forEach(e=>e.classList.remove('is-reading'));
      lauf.button.classList.remove('aktiv','info-ohr-aktiv');
      lauf.button.setAttribute('aria-pressed','false');
      lauf.button.setAttribute('aria-label',lauf.label);
      if(lauf.meldung)lauf.meldung.textContent=meldung;
      if(lauf.button.closest?.('#studjo-naechster-overlay')&&lauf.meldung&&!meldung)lauf.meldung.textContent=datenHinweis();
      try{window.speechSynthesis.cancel();}catch{}
      return true;
    }
    function leseAbschnitte(button,elemente,meldung=null) {
      if(leseLauf?.button===button){stoppeVorlesen();return;}
      stoppeVorlesen();
      const hinweis=t=>{if(meldung)meldung.textContent=t;else if(t)alert(t);};
      if(!window.speechSynthesis||typeof window.SpeechSynthesisUtterance!=='function'){hinweis('Dieser Browser kann nicht vorlesen.');return;}
      if(window.studjoGong?.spieltGerade?.()){hinweis('Der Gong ertönt. Tippe danach noch einmal auf das Ohr.');return;}
      elemente=Array.from(elemente).filter(e=>e.innerText?.trim());
      if(!elemente.length)return;
      window.studjoZeitVorlesen?.stoppen();
      window.a11yVorlesenStoppen?.();
      const sprache=window.speechSynthesis;
      sprache.cancel();
      const deutsche=(sprache.getVoices?.()||[]).filter(v=>/^de(?:[-_]|$)/i.test(v.lang));
      const stimme=deutsche.find(v=>v.localService&&v.default)||deutsche.find(v=>v.localService)||((typeof navigator==='undefined'||navigator.onLine!==false)?deutsche.find(v=>v.default)||deutsche[0]:undefined);
      const lauf={button,elemente,meldung,label:button.getAttribute('aria-label')||'Vorlesen',timer:null};
      leseLauf=lauf;hinweis('');button.classList.add('aktiv');button.setAttribute('aria-pressed','true');button.setAttribute('aria-label','Vorlesen stoppen');
      function weiter(i){
        if(leseLauf!==lauf)return;
        if(i>=elemente.length){stoppeVorlesen();return;}
        if(window.studjoGong?.spieltGerade?.()){stoppeVorlesen('Der Gong ertönt.');return;}
        const el=elemente[i],text=el.innerText.replace(/\p{Extended_Pictographic}/gu,'').replace(/(\d{1,2}[:.]\d{2})\s*[–—-]\s*(\d{1,2}[:.]\d{2})/g,'von $1 bis $2').replace(/\s+/g,' ').trim();
        if(!text){weiter(i+1);return;}
        try{
          const a=new window.SpeechSynthesisUtterance(text);a.lang='de-DE';a.rate=.9;if(stimme)a.voice=stimme;
          const fehler=()=>{if(leseLauf===lauf)stoppeVorlesen('Vorlesen gerade nicht möglich.');};
          a.onstart=()=>{if(leseLauf!==lauf)return;clearTimeout(lauf.timer);el.classList.add('is-reading');lauf.timer=setTimeout(fehler,Math.max(20000,text.length*180));};
          a.onend=()=>{if(leseLauf!==lauf)return;clearTimeout(lauf.timer);el.classList.remove('is-reading');weiter(i+1);};
          a.onerror=fehler;lauf.timer=setTimeout(fehler,8000);sprache.speak(a);
        }catch{stoppeVorlesen('Vorlesen gerade nicht möglich.');}
      }
      weiter(0);
    }

    let popupLetzterFokus = null;

    function injiziereAlsPopup() {
      if (document.getElementById('kalender-overlay')) return;

      const html = `
<div id="kalender-overlay"
     role="dialog"
     aria-modal="true"
     aria-labelledby="kp-kopf"
     style="display:none;position:fixed;inset:0;z-index:2100;
            background:rgba(0,0,0,.6);align-items:center;
            justify-content:center;padding:20px;">

  <div style="background:#fff;border-radius:16px;
              padding:62px 12px 16px;text-align:left;
              max-width:470px;width:100%;position:relative;container-type:inline-size;
              box-shadow:0 10px 40px rgba(0,0,0,.35);
              max-height:90vh;overflow-y:auto;box-sizing:border-box;">

    <button type="button"
            id="kalender-schliessen-btn"
            aria-label="Kalender schließen"
            style="position:absolute;top:10px;right:10px;
                   background:#f1f1f1;border:none;border-radius:50%;
                   width:44px;height:44px;font-size:1.1rem;
                   cursor:pointer;line-height:1;">✕</button>

    ${innererMarkup('kp')}
  </div>
</div>`;

      document.body.insertAdjacentHTML('beforeend',html);

      document.getElementById('kalender-overlay').addEventListener('click',e => {
        if (e.target === e.currentTarget) schliesseKalenderPopup();
      });

      document.getElementById('kalender-schliessen-btn')
        .addEventListener('click',schliesseKalenderPopup);

      document.addEventListener('keydown',e => {
        const overlay = document.getElementById('kalender-overlay');

        if (!overlay || overlay.style.display!=='flex')return;
        if(e.key==='Escape'){e.preventDefault();schliesseKalenderPopup();}
        else if(e.key==='Tab'){
          const buttons=Array.from(overlay.querySelectorAll('button:not([disabled])')).filter(b=>b.getClientRects().length);
          const first=buttons[0],last=buttons.at(-1);
          if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
          else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
        }
      });

      registriereZiel('kp');
    }

    async function oeffneKalenderPopup() {
      injiziereAlsPopup();

      const heute = heuteBerlin();
      ansicht = new Date(heute.getFullYear(), heute.getMonth(), 1);

      popupLetzterFokus = document.activeElement;

      const overlay = document.getElementById('kalender-overlay');
      overlay.style.display = 'flex';

      const ziel=ziele.find(z=>z.idp==='kp');
      ziel.auswahl=F.datumSchluessel(heute);
      zeichneAlle();
      document.getElementById('kp-heute').focus();

      await ladeDaten();
      zeichneAlle();
    }

    function schliesseKalenderPopup() {
      stoppeVorlesen();
      const overlay = document.getElementById('kalender-overlay');
      if (overlay) overlay.style.display = 'none';

      if (popupLetzterFokus) popupLetzterFokus.focus();
    }

    function renderAlsEingebettet(container) {
      container.innerHTML='<div class="studjo-kal-karte">'+innererMarkup('ke')+'</div>';
      const ziel=registriereZiel('ke');
      ziel.auswahl=F.datumSchluessel(heuteBerlin());
      zeichneAlle();
      ladeDaten().then(zeichneAlle);
    }

    function einrichten() {
      injiziereKalenderStyles();

      document.querySelectorAll('[data-kalender-oeffnen]').forEach(el => {
        el.addEventListener('click',e => {
          e.preventDefault();
          oeffneKalenderPopup();
        });
      });

      document.querySelectorAll('[data-kalender-einbetten]').forEach(container => {
        renderAlsEingebettet(container);
      });

      ladeDaten().then(zeichneAlle);
      // Bei App-Rückkehr bzw. Datumswechsel KW und Heute-Markierung erneuern.
      function pruefeDatum(){
        const heute=heuteBerlin(),key=F.datumSchluessel(heute);
        if(key!==tagesstand){
          const vorher=tagesstand;tagesstand=key;
          if(ziele.some(z=>z.auswahl===vorher)){
            ansicht=new Date(heute.getFullYear(),heute.getMonth(),1);
            ziele.forEach(z=>{if(z.auswahl===vorher)z.auswahl=key;});
          }
          zeichneAlle();
        }
      }
      setInterval(pruefeDatum,60000);
      window.addEventListener('pageshow',pruefeDatum);
      document.addEventListener('visibilitychange',()=>{if(document.hidden)stoppeVorlesen();else pruefeDatum();});
      window.addEventListener('online',()=>ladeDaten(true).then(zeichneAlle));
      window.addEventListener('offline',()=>{ziele.forEach(z=>z.statusEl.textContent=datenHinweis());});
      window.addEventListener('pagehide',()=>stoppeVorlesen());
      window.studjoGong?.aufSignal?.(()=>stoppeVorlesen('Der Gong ertönt. Tippe danach noch einmal auf das Ohr.'));
      document.addEventListener('click',e=>{if(e.target.closest?.('#btn-vorlesen'))stoppeVorlesen();},true);
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded',einrichten);
    } else {
      einrichten();
    }
  });
})();
