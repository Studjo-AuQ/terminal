/* A23: gemeinsame, DOM- und abrufunabhängige Tageskartenberechnung. */
(function () {
  'use strict';
  const ANZAHL_STANDARD=3;
  const START_MONTAG_UTC=Date.UTC(2025,11,29);
  const WOCHE_MS=604800000;
  function isoDatum(datum) {
    return [
      datum.getFullYear(),
      String(datum.getMonth() + 1).padStart(2, '0'),
      String(datum.getDate()).padStart(2, '0')
    ].join('-');
  }

  function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function stabileSortierung(liste, datum, zusatz = '') {
    const tag = isoDatum(datum);
    return [...liste].sort((a, b) => {
      const ah = hash(tag + '|' + zusatz + '|' + (a.id || a.typ || a.text || 'a'));
      const bh = hash(tag + '|' + zusatz + '|' + (b.id || b.typ || b.text || 'b'));
      return ah - bh;
    });
  }

  function kuerzen(text, max = 112) {
    const sauber = String(text || '').replace(/\s+/g, ' ').trim();
    if (sauber.length <= max) return sauber;
    const teil = sauber.slice(0, max);
    const leer = teil.lastIndexOf(' ');
    return (leer > 60 ? teil.slice(0, leer) : teil).trim() + '…';
  }

  function parseIso(text) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text || '').trim());
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return isoDatum(d) === m[0] ? d : null;
  }

  function montag(datum) {
    const d = new Date(datum);
    d.setHours(0, 0, 0, 0);
    const tag = d.getDay();
    d.setDate(d.getDate() + (tag === 0 ? -6 : 1 - tag));
    return d;
  }

  function wochenSeitReferenz(daten, wochenMontag) {
    const ref = parseIso(daten?.programm?.referenzDatum) ||
                parseIso(daten?.programm?.gueltigVon) ||
                new Date(2026, 3, 1);
    return Math.round((wochenMontag - montag(ref)) / WOCHE_MS);
  }

  function nterWochentag(jahr, monat, wochentag, n) {
    const d = new Date(jahr, monat, 1);
    while (d.getDay() !== wochentag) d.setDate(d.getDate() + 1);
    d.setDate(d.getDate() + 7 * (Math.max(1, Number(n) || 1) - 1));
    return d;
  }

  function abaFindetStatt(daten, angebot, heute) {
    if (angebot.sichtbar === false || angebot.typ !== 'regelmaessig') return false;
    // Strukturierter Ausfall; alte Programme mit Anbieter-Kennzeichnung bleiben kompatibel.
    if (angebot.ausfall === true || /ausfall/i.test(angebot.anbieter || '')) return false;
    if (Number(angebot.wochentag) !== heute.getDay()) return false;

    const tag = new Date(heute);
    tag.setHours(0, 0, 0, 0);
    const ab = parseIso(angebot.aktivAb);
    const bis = parseIso(angebot.aktivBis);
    if ((angebot.aktivAb && !ab) || (angebot.aktivBis && !bis)) return false;
    if (ab && tag < ab) return false;
    if (bis && tag > bis) return false;

    const wm = montag(heute);
    const rhythmus = angebot.rhythmus || 'woechentlich';

    if (rhythmus === 'woechentlich') return true;

    if (rhythmus === '14taegig') {
      const diff = wochenSeitReferenz(daten, wm);
      const gerade = ((diff % 2) + 2) % 2 === 0;
      return angebot.referenzFindet === false ? !gerade : gerade;
    }

    if (rhythmus === 'monatlich') {
      const woche = Number(angebot.monatlichWoche || 1);
      if (!Number.isInteger(woche) || woche < 1 || woche > 5) return false;
      const soll = nterWochentag(
        heute.getFullYear(),
        heute.getMonth(),
        Number(angebot.wochentag) || 1,
        woche
      );
      return heute.getFullYear() === soll.getFullYear() &&
             heute.getMonth() === soll.getMonth() &&
             heute.getDate() === soll.getDate();
    }

    return false;
  }

  function kandidatAba(heute, betriebOffen, daten) {
    if (!betriebOffen || heute.getDay() === 0 || heute.getDay() === 6) return null;

    if (!daten || !Array.isArray(daten.angebote)) return null;

    const gueltigVon = parseIso(daten?.programm?.gueltigVon);
    const gueltigBis = parseIso(daten?.programm?.gueltigBis);
    const tag = new Date(heute);
    tag.setHours(0, 0, 0, 0);
    if (!gueltigVon || !gueltigBis || tag < gueltigVon || tag > gueltigBis) return null;

    const passend = daten.angebote.filter(a => abaFindetStatt(daten, a, heute));
    if (!passend.length) return null;

    const angebot = stabileSortierung(passend, heute, 'aba')[0];
    const standort = (daten.standorte || []).find(s => s.id === angebot.standort);
    const ort = standort?.kurzname || standort?.name || '';
    const zeit = String(angebot.zeit || '').trim();

    return {
      id: 'aba',
      typ: 'aba',
      rubrik: 'AbA-Tipp',
      emoji: '🧩',
      text: [angebot.name, ort, zeit].filter(Boolean).join(' · '),
      href: standort?.id ? 'bildungsangebote.html?aba=' + encodeURIComponent(standort.id) + '&tag=heute' : 'bildungsangebote.html?bereich=aba'
    };
  }

  function montagDerWocheUTC(datum) {
    const d = new Date(Date.UTC(datum.getFullYear(), datum.getMonth(), datum.getDate()));
    const tag = d.getUTCDay();
    const bisMontag = tag === 0 ? -6 : 1 - tag;
    d.setUTCDate(d.getUTCDate() + bisMontag);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  }

  function positiveModulo(zahl, teiler) {
    return ((zahl % teiler) + teiler) % teiler;
  }

  function kandidatMotto(heute, daten) {
    const liste = Array.isArray(daten?.wochenmottos) ? daten.wochenmottos : [];
    if (!liste.length) return null;

    const wochenSeitStart = Math.round((montagDerWocheUTC(heute) - START_MONTAG_UTC) / WOCHE_MS);
    const nr = positiveModulo(wochenSeitStart, liste.length) + 1;
    const eintrag = liste.find(m => Number(m.woche) === nr);
    if (!eintrag) return null;

    return {
      id: 'motto',
      typ: 'motto',
      rubrik: 'Wochenmotto',
      emoji: eintrag.emoji || '📖',
      text: kuerzen(eintrag.motto, 105),
      href: 'wochenmotto.html'
    };
  }

  function kandidatLosung(heute, daten) {
    const eintrag = daten?.[isoDatum(heute)];
    if (!eintrag || !eintrag.losung) return null;

    const stelle = String(eintrag.losung_stelle || '').trim();
    return {
      id: 'losung',
      typ: 'losung',
      rubrik: 'Losung',
      emoji: '⛪',
      text: kuerzen(eintrag.losung, 100) + (stelle ? ' · ' + stelle : ''),
      href: 'losung.html'
    };
  }


  function essensZieldatum(jetzt) {
    return window.StudjoBetriebsstatus?.essensZiel(jetzt) || null;
  }

  function kandidatEssen(jetzt, termindaten, daten) {
    const zielInfo = essensZieldatum(jetzt);
    // Weder an einem geschlossenen Tag noch für einen geschlossenen Folgetag werben.
    if (!zielInfo || !termindaten?.betriebOffen || !termindaten?.essenZielOffen) return null;

    const eintrag = daten?.tage?.[isoDatum(zielInfo.ziel)];
    const a1 = String(eintrag?.a1 || '').trim();
    const a2 = String(eintrag?.a2 || '').trim();

    /* Nur anzeigen, wenn beide ersten Menüs sicher erkannt wurden. */
    if (!a1 || !a2) return null;

    return {
      id: 'essen',
      typ: 'essen',
      rubrik: 'Mittagessen, zum Beispiel…',
      emoji: '🍽️',
      text: 'A1: ' + a1 + '\nA2: ' + a2,
      href: 'speiseplan.html'
    };
  }

  // Wetterdaten: Stand und Prognosetag getrennt prüfen (auch am Jahreswechsel).
  function wetterStandDatum(text) {
    const m = /^(\d{2})\.(\d{2})\.(\d{4})(?:,|\s|$)/.exec(String(text || '').trim());
    if (!m) return null;
    const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 12);
    return d.getFullYear() === Number(m[3]) && d.getMonth() === Number(m[2]) - 1 &&
      d.getDate() === Number(m[1]) ? d : null;
  }
  function wetterGleicherTag(a, b) {
    return !!a && !!b && a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }
  function wetterStadtStand(daten, stadt) {
    return wetterStandDatum(stadt?.datenstand || (!stadt?.veraltet ? daten?.aktualisiert : ''));
  }
  function wetterPrognoseDatum(tag, stand) {
    if (!stand || !tag) return null;
    const m = /^(\d{2})\.(\d{2})\.$/.exec(String(tag.datum || '').trim());
    if (!m) return null;
    // Das JSON enthält fünf Tage ab dem Abrufdatum, aber kein Jahr pro Tag.
    for (let i = 0; i < 5; i++) {
      const d = new Date(stand);
      d.setDate(d.getDate() + i);
      if (d.getDate() === Number(m[1]) && d.getMonth() + 1 === Number(m[2])) return d;
    }
    return null;
  }
  function wetterHeutigePrognose(daten, stadt, heute) {
    if (!stadt || stadt.veraltet === true ||
        !wetterGleicherTag(wetterStandDatum(daten?.aktualisiert), heute)) return null;
    const stand = wetterStadtStand(daten, stadt);
    if (!wetterGleicherTag(stand, heute) || !Array.isArray(stadt.tage)) return null;
    return stadt.tage.find(tag =>
      wetterGleicherTag(wetterPrognoseDatum(tag, stand), heute) &&
      Number.isFinite(tag.max) && Number.isFinite(tag.min)) || null;
  }
  function wetterKurztext(daten, heute) {
    const staedte = Array.isArray(daten?.staedte) ? daten.staedte : [];
    return ['Lüdenscheid', 'Bochum'].map(name => {
      const stadt = staedte.find(s => s?.stadt === name);
      const tag = wetterHeutigePrognose(daten, stadt, heute);
      return tag ? name + ': ' + (tag.emoji || '') + ' bis ' + tag.max + ' °C' : '';
    }).filter(Boolean).join('\n');
  }

  function kandidatWetter(heute, daten) {
    const text = wetterKurztext(daten, heute);
    if (!text) return null;

    return {
      id: 'wetter',
      typ: 'wetter',
      rubrik: 'Wetter',
      emoji: '☀️',
      /* Jeder Ort beginnt bewusst in einer eigenen Zeile. */
      text,
      href: 'wetter.html'
    };
  }

  function nachrichtenQuelleKey(n) {
    const direkt = String(n?.quelleKey || '').trim().toLowerCase();
    if (['leicht', 'tagesschau', 'kobinet'].includes(direkt)) return direkt;

    const quelle = String(n?.quelle || '').toLowerCase();
    if (quelle.includes('kobinet')) return 'kobinet';
    if (quelle.includes('tagesschau')) return 'tagesschau';
    return 'leicht';
  }

  function interneNachrichtenUrl(n, titel) {
    const params = new URLSearchParams();
    params.set('quelle', nachrichtenQuelleKey(n));

    const id = String(n?.id || '').trim();
    if (id) params.set('id', id);

    /* Titel bleibt als Rückwärtskompatibilitäts-Fallback erhalten. */
    params.set('titel', titel);

    return 'nachrichten-allgemein.html?' + params.toString();
  }

  function kandidatAdminNachricht(slot) {
    const n = slot && slot.nachricht;
    if (!n || !String(n.titel || n.title || '').trim()) return null;

    const titel = String(n.titel || n.title || '').trim();
    const quelle = String(n.quelle || '').trim();

    /* Manuell hervorgehobene Nachrichten bleiben auf der Studjo-Plattform.
       Der interne Link öffnet auf nachrichten-allgemein.html automatisch
       den passenden Anbieter-Tab und klappt genau diese Nachricht auf. */
    const href = interneNachrichtenUrl(n, titel);

    return {
      id: 'nachricht-' + String(n.id || hash(titel)).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80),
      typ: 'nachricht',
      rubrik: 'Wichtige Nachricht' + (quelle ? ' · ' + quelle : ''),
      emoji: String(n.emoji || '📰'),
      text: kuerzen(titel, 118),
      href,
      extern: false
    };
  }


  function kandidatTerminUndBesonderes(heute, jetzt, daten) {
    const B = window.StudjoBetriebsstatus;
    const b = B.bewerte(heute, daten);
    const ziel = essensZieldatum(jetzt);
    let besonderes = null;
    if (b.status === 'geschlossen' && b.art !== 'wochenende') {
      besonderes = {
        id:'besonderes', typ:'besonderes', rubrik:b.art==='feiertag'?'Feiertag':'Heute wichtig',
        emoji:b.art==='schliessung'?'🔒':b.art==='brueckentag'?'🌉':'🎉',
        text:b.grund+(b.art==='schliessung'?' · Studjo ist ganztägig geschlossen.':b.istWochenende?'':' · Studjo ist an diesem Tag geschlossen.'),
        href:'termine.html'
      };
    }
    const kategorien={andachten:['Andachten','⛪'],werkstattfeste:['Werkstattfeste','🎉'],weitere:['Weitere Termine','📌']};
    const iso=isoDatum(heute);
    const termine=(Array.isArray(daten?.termine)?daten.termine:[]).filter(t=>t &&
      Object.hasOwn(kategorien,t.kategorie) && parseIso(t.von) && parseIso(t.bis||t.von) &&
      iso>=t.von && iso<=(t.bis||t.von));
    let termin=null;
    if(termine.length){
      const x=termine[0],cfg=kategorien[x.kategorie];
      const details=[x.uhrzeit,x.ansprechpartner?'Ansprechpartner: '+x.ansprechpartner:'',x.hinweis].filter(Boolean).map(String);
      const zeit=details.find(t=>/\d{1,2}:\d{2}/.test(t))||'';
      const hinweis=details.find(t=>t!==zeit&&!/^Ansprechpartner:/i.test(t))||'';
      const ort=String(x.ort||x.titel||'').trim().replace(/^\s*(?:Betriebsstätte|BST)\s+/i,'').trim();
      termin={id:'termine',typ:'termine',rubrik:'Termin',emoji:cfg[1],
        text:(termine.length>1?termine.length+' Termine heute · ':'')+[ort||cfg[0],zeit,hinweis].filter(Boolean).join(' · '),href:'termine.html'};
    }
    return {termin,besonderes,betriebOffen:b.status==='geoeffnet',essenZielOffen:!!ziel&&B.bewerte(ziel.ziel,daten).status==='geoeffnet'};
  }

  // Datum/Uhrzeit sind Berliner Betriebs-Wandzeit wie in betriebsstatus.js.
  // Nur vollständig gültige Eingaben; Ende schließt die ganze Minute ein.
  function zeitwert(text, ende=false) {
    const m=/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(String(text||'').trim());
    if(!m)return null;
    const [,j,mo,t,h=ende?'23':'00',mi=ende?'59':'00',se=ende?'59':'00']=m;
    const d=new Date(+j,+mo-1,+t,+h,+mi,+se,ende?999:0);
    return d.getFullYear()===+j&&d.getMonth()===+mo-1&&d.getDate()===+t&&d.getHours()===+h&&d.getMinutes()===+mi&&d.getSeconds()===+se?d:null;
  }
  function zeitraum(v) {
    const von=zeitwert(v?.von||v?.datum),bis=zeitwert(v?.bis||v?.von||v?.datum,true);
    if(!von||!bis||bis<von)return null;
    if(v.jaehrlich){
      // Jahreswiederholung nur für Grüße, höchstens bis zum gleichen Datum im Folgejahr (exklusiv).
      if(v.art!=='gruss'||bis-von>=366*WOCHE_MS/7)return null;
      const folge=new Date(von);folge.setFullYear(von.getFullYear()+1);
      if(bis>=folge)return null;
    }
    return {von,bis};
  }
  function zeitraeume(v, jetzt) {
    const z=zeitraum(v);
    if(!z)return [];
    if(!v.jaehrlich)return [z];
    const out=[];
    for(const jahr of [jetzt.getFullYear()-1,jetzt.getFullYear(),jetzt.getFullYear()+1]){
      if(jahr<z.von.getFullYear())continue;
      const versatz=jahr-z.von.getFullYear();
      const verschiebe=d=>{
        const x=new Date(d),j=d.getFullYear()+versatz;x.setFullYear(j);
        return x.getMonth()===d.getMonth()&&x.getDate()===d.getDate()?x:null;
      };
      const von=verschiebe(z.von),bis=verschiebe(z.bis);
      if(von&&bis&&bis>=von)out.push({von,bis});
    }
    return out;
  }
  function aktivZeitraum(v, jetzt) {
    return v?.aktiv!==false?zeitraeume(v,jetzt).find(z=>jetzt>=z.von&&jetzt<=z.bis)||null:null;
  }
  function regelStatus(v, jetzt) {
    if(!zeitraum(v))return 'Ungültig';
    if(!v.jaehrlich&&zeitraum(v).bis<jetzt)return 'Abgelaufen';
    if(v.aktiv===false)return 'Deaktiviert';
    return aktivZeitraum(v,jetzt)?'Läuft gerade':'Geplant';
  }
  function aktiveRegel(admin,jetzt,gruss=false) {
    return (Array.isArray(admin?.vorgaben)?admin.vorgaben:[])
      .filter(v=>v&&(v.art==='gruss')===gruss)
      .map(v=>({v,z:aktivZeitraum(v,jetzt)})).filter(x=>x.z&&(!gruss||String(x.v.hinweis||'').trim()))
      .sort((a,b)=>b.z.von-a.z.von)[0]?.v||null;
  }
  function naechsteTageskartenGrenze(admin, jetzt) {
    const mitternacht=new Date(jetzt);mitternacht.setDate(mitternacht.getDate()+1);mitternacht.setHours(0,0,0,0);
    const essen=new Date(jetzt);essen.setHours(13,15,0,0);if(essen<=jetzt)essen.setDate(essen.getDate()+1);
    const kandidaten=[mitternacht,essen];
    for(const v of (Array.isArray(admin?.vorgaben)?admin.vorgaben:[])){
      if(!v||v.aktiv===false)continue;
      for(const z of zeitraeume(v,jetzt))kandidaten.push(z.von,new Date(z.bis.getTime()+1));
    }
    return kandidaten.filter(d=>d>jetzt).sort((a,b)=>a-b)[0]||null;
  }
  function istAusgeblendet(typ, vorgabe) {
    return Array.isArray(vorgabe?.ausblenden) && vorgabe.ausblenden.includes(typ);
  }
  function berechne(daten, jetzt) {
    const heute=new Date(jetzt);heute.setHours(12,0,0,0);
    const admin=daten.admin;
    const termindaten=kandidatTerminUndBesonderes(heute,jetzt,daten.termine);
    const aba=kandidatAba(heute,termindaten.betriebOffen,daten.aba);
    const motto=kandidatMotto(heute,daten.mottos),losung=kandidatLosung(heute,daten.losungen);
    const wetter=kandidatWetter(heute,daten.wetter),essen=kandidatEssen(jetzt,termindaten,daten.essen);
    const vorgabe=aktiveRegel(admin,jetzt),gruss=aktiveRegel(admin,jetzt,true);
    const diagnose=[];
      const anzahl = Math.max(
        1,
        Math.min(3, Number(admin?.anzahl) || ANZAHL_STANDARD)
      );

      const alle = [
        termindaten.besonderes,
        termindaten.termin,
        aba,
        motto,
        losung,
        wetter,
        essen
      ].filter(Boolean);

      const map = new Map(alle.map(k => [k.typ, k]));
      const auswahl = [];

      function aufnehmen(kandidat, ausdruecklich = false) {
        if (!kandidat || auswahl.length >= anzahl) return false;
        if (auswahl.some(k => k.id === kandidat.id)) return false;
        if (
          !ausdruecklich &&
          istAusgeblendet(kandidat.typ, vorgabe) &&
          kandidat.typ !== 'besonderes'
        ) return false;

        auswahl.push(kandidat);
        return true;
      }

      // 1. Schließung/Feiertag/Brückentag ist unverdrängbar.
      aufnehmen(termindaten.besonderes, true);

      /* Automatische Reihenfolge für freie Plätze: echter Termin zuerst,
         montags danach das neue Motto, anschließend stabile Tagesmischung. */
      const autoReihe = [];

      function autoMerken(kandidat) {
        if (
          !kandidat ||
          kandidat.typ === 'besonderes' ||
          istAusgeblendet(kandidat.typ, vorgabe)
        ) return;

        if (!autoReihe.some(x => x.id === kandidat.id)) {
          autoReihe.push(kandidat);
        }
      }

      autoMerken(termindaten.termin);
      if (heute.getDay() === 1) autoMerken(motto);

      stabileSortierung(
        alle.filter(kandidat =>
          kandidat.typ !== 'besonderes' &&
          kandidat.typ !== 'termine' &&
          !(heute.getDay() === 1 && kandidat.typ === 'motto')
        ),
        heute,
        'tageskarte'
      ).forEach(autoMerken);

      const plaetze = Array.isArray(vorgabe?.plaetze) ? vorgabe.plaetze.slice(0,anzahl) : null;
      if(termindaten.besonderes && vorgabe) {
        diagnose.push('Der geschützte Hinweis belegt Platz 1.');
        // Zuerst Automatikplätze verdrängen, nicht pauschal den letzten Platz.
        // Sind alle Plätze festgelegt, hat der frühere gültige Wunsch Vorrang.
        while(plaetze && plaetze.length > anzahl-auswahl.length) {
          let i=plaetze.findIndex(p=>!p?.modus||p.modus==='auto');
          if(i<0) {
            const gesehen=new Set();
            i=plaetze.findIndex(p=>{
              const k=p.modus==='nachricht'?kandidatAdminNachricht(p):map.get(p.modus);
              if(!k||k.id===termindaten.besonderes.id||gesehen.has(k.id))return true;
              gesehen.add(k.id);
              return false;
            });
          }
          if(i<0)i=plaetze.length-1;
          const entfernt=plaetze.splice(i,1)[0];
          if(entfernt?.modus&&entfernt.modus!=='auto')
            diagnose.push('Ein festgelegter Inhalt ('+entfernt.modus+') passt wegen des geschützten Hinweises nicht auf die Tageskarte.');
        }
      }
      const reserviert = new Set((plaetze||[]).filter(p=>p?.modus!=='auto'&&p?.modus!=='nachricht').map(p=>map.get(p?.modus)?.id).filter(Boolean));


      function naechsterAutoKandidat() {
        return autoReihe.find(k=>!reserviert.has(k.id)&&!auswahl.some(x=>x.id===k.id))||null;
      }

      if (plaetze && plaetze.length) {
        for (const slot of plaetze) {
          if (auswahl.length >= anzahl) break;

          const modus = String(slot?.modus || 'auto');
          let kandidat = null;
          let ausdruecklich = false;

          if (modus === 'auto') {
            kandidat = naechsterAutoKandidat();
          } else if (modus === 'nachricht') {
            kandidat = kandidatAdminNachricht(slot);
            ausdruecklich = true;
          } else {
            kandidat = map.get(modus) || null;
            ausdruecklich = true;
          }

          if(ausdruecklich && kandidat)reserviert.delete(kandidat.id);
          if (!aufnehmen(kandidat, ausdruecklich)) {
            if(ausdruecklich)diagnose.push('Ein festgelegter Inhalt ('+modus+') fehlt oder ist doppelt. Automatik ergänzt, sofern möglich.');
            aufnehmen(naechsterAutoKandidat(), false);
          }
        }

        reserviert.clear();
        while (auswahl.length < anzahl) {
          if (!aufnehmen(naechsterAutoKandidat(), false)) break;
        }

      } else {
        /* Rückwärtskompatibilität für ältere tagesinfo.json-Dateien. */
        (Array.isArray(vorgabe?.fixieren) ? vorgabe.fixieren : [])
          .forEach(typ => aufnehmen(map.get(typ), true));

        aufnehmen(termindaten.termin, false);
        if (heute.getDay() === 1) aufnehmen(motto, false);
        autoReihe.forEach(kandidat => aufnehmen(kandidat, false));
      }

    return {items:auswahl, vorgabe, gruss, hinweis:String(vorgabe?.hinweis||''), grussText:String(gruss?.hinweis||''), diagnose, kandidaten:alle, anzahl};
  }
  window.StudjoTageskarte={berechne,zeitwert,zeitraum,zeitraeume,regelStatus,aktiveRegel,naechsteTageskartenGrenze,
    kuerzen,essensZieldatum,kandidatTerminUndBesonderes,kandidatEssen,wetterHeutigePrognose,wetterPrognoseDatum,wetterStandDatum};
})();
