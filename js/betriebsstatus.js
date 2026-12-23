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
  // Wiederverwendung auch bei sekündlicher Gong-/Uhr-Prüfung.
  const berlinUhr = new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',
    year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',
    second:'2-digit',hourCycle:'h23'});
  function jetzt() {
    const parts = berlinUhr.formatToParts(new Date());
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

  // Arbeitszeiten wie im bestehenden Studjo-Zeitplan (Freitag/1. Dienstag kürzer).
  const ARBEIT = {start:480,pause1:600,pause1Ende:620,pause2:720,pause2Ende:780,ende:915,kurz:885};
  function arbeitsende(tag){return tag.getDay()===5||(tag.getDay()===2&&tag.getDate()<=7)?ARBEIT.kurz:ARBEIT.ende;}

  // A21: dieselben Phasen, Zeiten und Symbole für Jetzt/Danach und die
  // ausklappbare Tagesstruktur. Kein zweiter Zeitplan.
  function arbeitsfolge(zeit){
    const arbeit=(von,bis,hinweis)=>({von,bis,css:'zk-gruen',icon:'🛠️',status:'Arbeitszeit',hinweis});
    const weiter='Gleich geht die Arbeit weiter.';
    const ende=arbeitsende(zeit);
    return [
      arbeit(ARBEIT.start,ARBEIT.pause1,'Gleich ist Pause.'),
      {von:ARBEIT.pause1,bis:ARBEIT.pause1Ende,css:'zk-orange',icon:'☕',status:'Pause',hinweis:weiter},
      arbeit(ARBEIT.pause1Ende,ARBEIT.pause2,'Gleich ist Mittagspause.'),
      {von:ARBEIT.pause2,bis:ARBEIT.pause2Ende,css:'zk-orange',icon:'🍽️',status:'Mittagspause',hinweis:weiter},
      arbeit(ARBEIT.pause2Ende,ende,'Gleich ist Feierabend.'),
      {von:ende,bis:null,css:'zk-rot',icon:'🏠',status:'Feierabend'}
    ];
  }

  // A19: Aus demselben Zeitplan wie arbeitsphase. Signale ausschließlich
  // in der vorgesehenen Minute und an einem bestätigten Arbeitstag.
  // Ohne expliziten Bestand wird der zuletzt erfolgreich geladene verwendet.
  function gongSignal(zeit,bestand=daten){
    const tm=zeit.getHours()*60+zeit.getMinutes();
    let name,anzahl;
    switch(tm){
      case ARBEIT.start: name='arbeitsbeginn'; anzahl=1; break;
      case ARBEIT.pause1: name='pause1-beginn'; anzahl=1; break;
      case ARBEIT.pause1Ende: name='pause1-ende'; anzahl=2; break;
      case ARBEIT.pause2: name='mittag-beginn'; anzahl=1; break;
      case ARBEIT.pause2Ende: name='mittag-ende'; anzahl=2; break;
      case arbeitsende(zeit): name='feierabend'; anzahl=2; break;
      default: return null;
    }
    if(bewerte(zeit,bestand).status!=='geoeffnet')return null;
    return {datum:F.datumSchluessel(zeit),name,anzahl};
  }

  // Suche jeden Kalendertag mit der vollständigen Schließungslogik, nicht nur den Wochentag.
  // Ohne gesicherte Daten darf kein Arbeitsbeginn behauptet werden.
  function naechsterArbeitsbeginn(zeit,bestand){
    if(!gueltigeDaten(bestand))return null;
    const tag=new Date(zeit); tag.setHours(8,0,0,0);
    if(tag<=zeit)tag.setDate(tag.getDate()+1);
    // Sicherheitsgrenze: bei jahrelanger Schließung keinen Termin erfinden.
    for(let i=0;i<3660;i++,tag.setDate(tag.getDate()+1)){
      if(bewerte(tag,bestand).status==='geoeffnet')return new Date(tag);
    }
    return null;
  }

  function minutenText(min){
    const h=Math.floor(min/60),m=min%60;
    return h?(h+' Std.'+(m?' '+m+' Min.':'')):(m+' Min.');
  }
  function uhrText(min){return Math.floor(min/60)+':'+String(min%60).padStart(2,'0')+' Uhr';}
  function arbeitsbeginnText(d,zeit){
    if(F.datumSchluessel(d)===F.datumSchluessel(zeit))return 'Heute, 8:00 Uhr';
    const wt=['So','Mo','Di','Mi','Do','Fr','Sa'][d.getDay()];
    return wt+' '+String(d.getDate()).padStart(2,'0')+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+
      (d.getFullYear()!==zeit.getFullYear()?d.getFullYear()+' ':' ')+'· 8:00 Uhr';
  }
  // Ein Modell für die aktuelle und die unmittelbar folgende Phase.
  function arbeitsphase(zeit,bestand){
    const betrieb=bewerte(zeit,bestand);
    const tm=zeit.getHours()*60+zeit.getMinutes(),ende=arbeitsende(zeit);
    const phase=(css,icon,status,info)=>({css,icon,status,info});
    const weiter=()=>{
      const ziel=naechsterArbeitsbeginn(zeit,bestand);
      return ziel?{...phase('zk-gruen','🌅','Arbeitsbeginn',arbeitsbeginnText(ziel,zeit)),beginn:ziel}:
        phase('zk-grau','❔','Arbeitsbeginn unklar','Termine prüfen');
    };
    if(betrieb.status==='unbekannt')return {
      jetzt:phase('zk-grau','❔','Betriebsstatus unklar','Termine nicht verfügbar'),danach:weiter()};
    if(betrieb.status==='geschlossen'){
      const wochenende=betrieb.art==='wochenende'||(betrieb.art==='feiertag'&&betrieb.istWochenende);
      const icon=wochenende?'🏠':betrieb.art==='schliessung'?'🔒':betrieb.art==='brueckentag'?'🌉':'🎉';
      return {jetzt:phase(wochenende?'zk-grau':'zk-lila',icon,'Studjo geschlossen',betrieb.grund),danach:weiter()};
    }
    if(tm<ARBEIT.start){
      const minuten=ARBEIT.start-tm;
      return {jetzt:{...phase('zk-blau','🌅','Vor der Arbeit','noch '+minutenText(minuten)),restminuten:minuten},danach:weiter()};
    }
    if(tm>=ende)return {jetzt:phase('zk-rot','🏠','Freizeit','seit '+uhrText(ende)),danach:weiter()};
    // A20/A21: Der aktuelle Abschnitt und sein Nachfolger stammen aus
    // der gemeinsamen Folge. Restzeit bleibt wie bisher auf sechs Segmente
    // aufgerundet und der Wechselhinweis erscheint nur in den letzten 5 Min.
    const folge=arbeitsfolge(zeit);
    const i=folge.findIndex(p=>p.bis!==null&&tm>=p.von&&tm<p.bis);
    const p=folge[i],n=folge[i+1];
    const danach=phase(n.css,n.icon,n.status,uhrText(n.von));
    const minuten=p.bis-tm,dauer=p.bis-p.von;
    const jetzt=phase(p.css,p.icon,p.status,'noch '+minutenText(minuten));
    jetzt.restzeit={minuten,dauer,segmente:Math.ceil(6*minuten/dauer),
      hinweis:minuten<=5?{text:p.hinweis,icon:n.icon,css:n.css}:null};
    return {jetzt,danach};
  }

  // A22: Für die Sprachausgabe nur strukturierte Werte desselben
  // Phasenmodells verwenden, keine Abkürzungen/Datumsstrings parsen.
  function restzeitGesprochen(minuten){
    const h=Math.floor(minuten/60),m=minuten%60;
    const teile=[];
    if(h)teile.push(h===1?'eine Stunde':h+' Stunden');
    if(m)teile.push(m===1?'eine Minute':m+' Minuten');
    const einordnung=minuten<=5?'Das dauert nur noch ganz kurz.':
      minuten<=15?'Das dauert nur noch kurz.':
      minuten<=30?'Das dauert noch eine Weile.':
      minuten<=60?'Das dauert noch länger.':'Das dauert noch recht lange.';
    return 'Noch '+teile.join(' und ')+'. '+einordnung;
  }

  // A22.1: Dativ-Ordnungszahlen nach "am ..., dem ..." explizit
  // formulieren, da Geräte etwa "6." teils als "sechs" vorlesen.
  const TAGWORTE=[
    'ersten','zweiten','dritten','vierten','fünften','sechsten','siebten','achten',
    'neunten','zehnten','elften','zwölften','dreizehnten','vierzehnten','fünfzehnten',
    'sechzehnten','siebzehnten','achtzehnten','neunzehnten','zwanzigsten',
    'einundzwanzigsten','zweiundzwanzigsten','dreiundzwanzigsten','vierundzwanzigsten',
    'fünfundzwanzigsten','sechsundzwanzigsten','siebenundzwanzigsten','achtundzwanzigsten',
    'neunundzwanzigsten','dreißigsten','einunddreißigsten'
  ];
  const UHRSTUNDEN=[
    'null','ein','zwei','drei','vier','fünf','sechs','sieben','acht','neun','zehn','elf',
    'zwölf','dreizehn','vierzehn','fünfzehn','sechzehn','siebzehn','achtzehn',
    'neunzehn','zwanzig','einundzwanzig','zweiundzwanzig','dreiundzwanzig'
  ];

  function arbeitsbeginnGesprochen(ziel,zeit){
    if(!ziel)return 'Wann die Arbeit beginnt, ist noch unklar.';
    const morgen=new Date(zeit);morgen.setDate(morgen.getDate()+1);
    let tag;
    if(F.datumSchluessel(ziel)===F.datumSchluessel(zeit))tag='heute';
    else if(F.datumSchluessel(ziel)===F.datumSchluessel(morgen))tag='morgen';
    else {
      const wt=['Sonntag','Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag'];
      const monate=['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
      tag='am '+wt[ziel.getDay()]+', dem '+TAGWORTE[ziel.getDate()-1]+' '+monate[ziel.getMonth()]+
        (ziel.getFullYear()!==zeit.getFullYear()?' '+ziel.getFullYear():'')+',';
    }
    return 'Die Arbeit beginnt wieder '+tag+' um '+UHRSTUNDEN[ziel.getHours()]+' Uhr.';
  }

  function zeitAnsage(zeit,bestand,gespeicherterStand=false){
    const p=arbeitsphase(zeit,bestand),a=p.jetzt,n=p.danach;
    const minuten=a.restzeit?.minuten??a.restminuten;
    let text,danach;
    if(Number.isInteger(minuten)&&minuten>0){
      text=(a.status==='Vor der Arbeit'?'Die Arbeit hat noch nicht begonnen.':'Jetzt ist '+a.status+'.')+' '+restzeitGesprochen(minuten);
      danach=n.status==='Arbeitsbeginn'?'Danach beginnt die Arbeit.':'Danach ist '+n.status+'.';
    }else if(a.status==='Freizeit'){
      text='Jetzt hast du Freizeit.';
      danach=arbeitsbeginnGesprochen(n.beginn,zeit);
    }else if(a.status==='Studjo geschlossen'){
      const grund=a.info.replace(/\p{Extended_Pictographic}|[\uFE0E\uFE0F\u200D]/gu,'').replace(/\s+/g,' ').trim().replace(/[.!?]+$/,'');
      text='Studjo ist heute geschlossen.'+(grund?(/^(Winterferien|Sommerferien|Betriebsferien)$/.test(grund)?' Es sind '+grund+'.':' Grund: '+grund+'.'):'');
      danach=arbeitsbeginnGesprochen(n.beginn,zeit);
    }else{
      text='Ich kann gerade nicht sagen, ob Studjo geöffnet ist. Die Termine sind nicht verfügbar.';
      danach='Wann die Arbeit beginnt, ist noch unklar.';
    }
    if(gespeicherterStand&&gueltigeDaten(bestand))text='Ich nutze gespeicherte Termine. '+text;
    return {
      // Bei einem echten Phasen- oder Betriebswechsel/Datumswechsel
      // eine laufende Ansage stoppen, aber nicht bei jeder neuen Restminute.
      schluessel:JSON.stringify([F.datumSchluessel(zeit),a.status,n.status,n.info,
        a.status==='Studjo geschlossen'?a.info:'',Boolean(gespeicherterStand)]),
      abschnitte:[{phase:'jetzt',text},{phase:'danach',text:danach}]
    };
  }

  // Auf Schließungstagen niemals einen fiktiven Arbeitsablauf erzeugen.
  // Optional bereits berechnete Phase übergeben, um die Suche nach dem
  // nächsten Arbeitsbeginn bei langen Schließungen nicht zu wiederholen.
  function tagesablauf(zeit,bestand,phasen){
    const betrieb=bewerte(zeit,bestand);
    if(betrieb.status!=='geoeffnet'){
      const p=phasen||arbeitsphase(zeit,bestand);
      return {status:betrieb.status,zeilen:[],meldung:{
        titel:p.jetzt.status,grund:p.jetzt.info,weiter:p.danach.status+': '+p.danach.info}};
    }
    const tm=zeit.getHours()*60+zeit.getMinutes(),folge=arbeitsfolge(zeit);
    const aktuell=folge.findIndex(p=>tm>=p.von&&(p.bis===null||tm<p.bis));
    const zeitText=m=>uhrText(m).replace(/^\d:/,'0$&');
    return {status:'geoeffnet',zeilen:folge.map((p,i)=>({
      status:p.status,icon:p.icon,css:p.css,
      zeit:p.bis===null?'Ab '+zeitText(p.von):zeitText(p.von).replace(' Uhr','')+' – '+zeitText(p.bis),
      zustand:i<aktuell?'vorbei':i===aktuell?'jetzt':i===aktuell+1?'danach':'spaeter'
    }))};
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

  window.StudjoBetriebsstatus={bewerte,gueltigeDaten,jetzt,essensZiel,essen,laden,naechsterArbeitsbeginn,arbeitsphase,gongSignal,tagesablauf,zeitAnsage,
    gespeicherterStand:()=>gespeichert || (typeof navigator!=='undefined' && navigator.onLine===false)};
})();
