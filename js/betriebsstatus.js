/* Gemeinsame, UI-unabhängige Studjo-Betriebs- und Essensregeln.
   feiertage.js vor diesem Skript laden. Keine zusätzliche Datenquelle. */
(function () {
  'use strict';
  const F = window.StudjoFeiertage;
  if (!F) return;
  let daten = null, anfrage = null, zuletzt = 0, gespeichert = false;

  function gueltigesDatum(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [j,m,t] = s.split('-').map(Number);
    const d = new Date(j,m-1,t,12);
    return F.datumSchluessel(d) === s;
  }

  function gueltigeDaten(d) {
    return !!d && Array.isArray(d.termine) && d.termine.every(t =>
      t && typeof t === 'object' && typeof t.kategorie === 'string' &&
      (t.kategorie !== 'schliessungstage' ||
        (gueltigesDatum(t.von) && gueltigesDatum(t.bis || t.von) && (t.bis || t.von) >= t.von)));
  }

  // Ein bekannter Feiertag bleibt auch ohne geladenen Terminbestand geschlossen.
  function bewerte(tag, bestand) {
    const key = F.datumSchluessel(tag);
    const liste = Array.isArray(bestand?.termine) ? bestand.termine : [];
    const sch = liste.find(t => t?.kategorie === 'schliessungstage' &&
      gueltigesDatum(t.von) && gueltigesDatum(t.bis || t.von) &&
      key >= t.von && key <= (t.bis || t.von));
    if (sch) return {status:'geschlossen', art:'schliessung',
      grund:String(sch.ort || sch.titel || 'Betriebsurlaub').trim().replace(/^\s*(?:Betriebsstätte|BST)\s+/i,'') || 'Betriebsurlaub'};
    const fest = F.pruefeFeiertagOderBrueckentag(tag);
    if (fest) return {status:'geschlossen', art:fest.typ, grund:fest.name, istWochenende:fest.istWochenende};
    if (tag.getDay() === 0 || tag.getDay() === 6)
      return {status:'geschlossen', art:'wochenende', grund:'Wochenende'};
    if (!gueltigeDaten(bestand)) return {status:'unbekannt', art:'unbekannt', grund:'Schließungstage konnten nicht geprüft werden.'};
    return {status:'geoeffnet', art:'arbeitstag', grund:''};
  }

  // Das Kalenderdatum wird in der Zeitzone des Betriebs bestimmt, nicht UTC.
  function jetzt() {
    const parts = new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',
      year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',
      second:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
    const p = Object.fromEntries(parts.map(x=>[x.type,x.value]));
    return new Date(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);
  }

  function essensZiel(zeit, {montagVor7=false}={}) {
    const wt = zeit.getDay();
    const danach = zeit.getHours()>13 || (zeit.getHours()===13 && zeit.getMinutes()>=15);
    if (wt===0 || wt===6 || (wt===5 && danach) || (montagVor7 && wt===1 && zeit.getHours()<7)) return null;
    const ziel = new Date(zeit);
    if (danach) ziel.setDate(ziel.getDate()+1);
    ziel.setHours(12,0,0,0);
    return {ziel, wochentagIndex:(ziel.getDay()+6)%7, label:danach?'Morgen':'Heute', istFolgetag:danach};
  }

  function essen(zeit, bestand, optionen={}) {
    const heute = bewerte(zeit,bestand);
    if (heute.status==='geschlossen' && heute.art!=='wochenende')
      return {...heute,ziel:zeit,label:'Heute'};
    const tag = essensZiel(zeit,optionen);
    if (!tag) return {status:'pause',ziel:zeit,label:'Heute',grund:'Anzeige des Essens wieder ab Montagmorgen.'};
    if (heute.status!=='geoeffnet') return {...heute,ziel:zeit,label:'Heute'};
    return {...tag,...bewerte(tag.ziel,bestand)};
  }

  function laden(force=false) {
    if (anfrage) return anfrage;
    if (!force && zuletzt && Date.now()-zuletzt<5*60*1000)
      return Promise.resolve(daten);
    zuletzt=Date.now();
    const ctl = new AbortController();
    const timer=setTimeout(()=>ctl.abort(),6500);
    anfrage=Promise.resolve().then(()=>fetch('data/termine.json?v='+zuletzt,{cache:'no-store',signal:ctl.signal}))
      .then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json();})
      .then(d=>{if(!gueltigeDaten(d))throw Error('Ungültige Termindaten');daten=d;gespeichert=navigator.onLine===false;})
      .catch(()=>{gespeichert=!!daten;})
      .finally(()=>{clearTimeout(timer);anfrage=null;})
      .then(()=>daten);
    return anfrage;
  }

  window.StudjoBetriebsstatus={bewerte,gueltigeDaten,jetzt,essensZiel,essen,laden,
    gespeicherterStand:()=>gespeichert || (typeof navigator!=='undefined' && navigator.onLine===false)};
})();
