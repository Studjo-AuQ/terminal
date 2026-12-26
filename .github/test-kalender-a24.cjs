/* A24: tatsächliches Kalendermodell, ohne Netzwerk/Browser. */
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const t=(kategorie,von,bis=von,ort=kategorie)=>({kategorie,von,bis,ort});
const daten={stand:'2026-12-22',termine:[
  t('schliessungstage','2026-12-23','2027-01-05'),
  t('andachten','2026-12-22'),t('weitere','2026-12-22'),t('werkstattfeste','2026-12-22'),
  t('andachten','2026-12-23'),t('weitere','2027-01-06'),t('andachten','2027-01-06'),
  t('werkstattfeste','2027-01-07'),t('andachten','2027-01-08'),
  t('weitere','2027-02-31')],schulferien:[{von:'2026-12-21',bis:'2027-01-06',name:'Ferien'}]};
let mode='ok',abgerufen=0;
const ctx=vm.createContext({window:{},document:{readyState:'loading',addEventListener(){}},
  navigator:{onLine:true},console:{warn(){}},setTimeout,clearTimeout,fetch:async()=>{
    abgerufen++;
    if(mode==='fehler')throw Error('offline');
    return {ok:true,headers:{get:()=>mode==='cache'?'cache':null},json:async()=>daten};
  }});
for(const p of ['js/feiertage.js','js/betriebsstatus.js','js/kalender.js'])vm.runInContext(fs.readFileSync(p,'utf8'),ctx,{filename:p});
const C=ctx.window.StudjoKalender,F=ctx.window.StudjoFeiertage;
const day=s=>new Date(...s.split('-').map((v,i)=>Number(v)-(i===1?1:0)),12);
(async()=>{
 assert.equal(C.tagesInfo(day('2026-12-22')).betrieb.status,'unbekannt');
 assert(C.naechsteTermine(null).unbekannt);
 assert.match(C.datenHinweis(),/geladen/);
 mode='fehler';assert.equal(await C.datenBereit(true),null);assert.match(C.datenHinweis(),/nicht geladen/);
 mode='ok';await Promise.all([C.datenBereit(),C.datenBereit()]);assert.equal(abgerufen,2);
 for(const [d,w,j] of [['2026-12-26',52,2026],['2026-12-28',53,2026],['2027-01-01',53,2026],['2027-01-04',1,2027],['2024-12-30',1,2025],['2020-12-31',53,2020],['2027-03-29',13,2027]]){
   const kw=C.kalenderwoche(day(d));assert.equal(kw.woche,w,d);assert.equal(kw.jahr,j,d);
 }
 const info=d=>C.tagesInfo(day(d));
 const farbe=d=>C.farbKategorie(info(d));
 assert.equal(farbe('2026-12-21'),'ferien');
 assert.equal(info('2026-12-21').betriebOffen,true);
 assert.equal(farbe('2026-12-22'),'werkstattfeste');
 assert.deepEqual(Array.from(C.tagesKategorien(info('2026-12-22'))),['werkstattfeste','andachten','weitere','ferien']);
 assert.equal(farbe('2026-12-23'),'schliessungstage');
 assert.deepEqual(Array.from(C.tagesKategorien(info('2026-12-24'))),['schliessungstage','feiertag','ferien']);
 assert.equal(farbe('2027-01-06'),'andachten');
 assert.equal(farbe('2027-01-07'),'werkstattfeste');
 assert.equal(farbe('2027-01-08'),'andachten');
 assert.equal(farbe('2027-05-06'),'feiertag');
 assert.equal(farbe('2027-05-07'),'brueckentag');
 assert.equal(farbe('2027-01-09'),null);
 for(const [date,start,n] of [['2026-12-22','2026-12-22',3],['2026-12-23','2026-12-23',2],['2026-12-26','2027-01-06',2],['2027-01-06','2027-01-06',2],['2027-01-07','2027-01-07',1]]){
   const r=C.naechsteTermine(daten,day(date));assert.equal(F.datumSchluessel(r.datum),start,date);assert.equal(r.termine.length,n,date);
 }
 assert.equal(C.naechsteTermine(daten,day('2027-02-01')).datum,null);
 mode='cache';await C.datenBereit(true);assert.match(C.datenHinweis(),/Gespeicherte/);
 mode='fehler';await C.datenBereit(true);assert.match(C.datenHinweis(),/Gespeicherte/);assert.equal(farbe('2026-12-23'),'schliessungstage');
 mode='ok';await C.datenBereit(true);assert.match(C.datenHinweis(),/Termindaten geladen/);
 // Speech uses the actual common controller, marks one section and stops safely.
 let last,cancels=0;
 const speech={cancel(){cancels++},getVoices(){return [{lang:'de-DE',localService:true}]},speak(a){last=a;a.onstart()}};
 ctx.window.speechSynthesis=speech;
 ctx.window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
 const element=text=>{const attrs=new Map(),classes=new Set();return {innerText:text,classes,
   classList:{add:x=>classes.add(x),remove:(...xs)=>xs.forEach(x=>classes.delete(x))},
   getAttribute:k=>attrs.get(k),setAttribute:(k,v)=>attrs.set(k,v)}};
 const button=element('Ohr'),one=element('10:00 – 11:00 Uhr'),two=element('Zweiter Abschnitt'),status={textContent:''};
 button.setAttribute('aria-label','Tagesinformationen vorlesen');
 C.leseAbschnitte(button,[one,two],status);
 assert.equal(last.text,'von 10:00 bis 11:00 Uhr');
 assert(one.classes.has('is-reading'));assert.equal(button.getAttribute('aria-pressed'),'true');
 last.onend();assert(!one.classes.has('is-reading'));assert(two.classes.has('is-reading'));
 const alt=last;C.leseAbschnitte(button,[one,two],status);assert(!two.classes.has('is-reading'));assert.equal(button.getAttribute('aria-pressed'),'false');
 alt.onend();assert(!one.classes.has('is-reading'));assert(cancels>=2);
 // Service worker marks only cache fallbacks of the calendar's source JSON.
 const sw=fs.readFileSync('sw.js','utf8');
 const fn=sw.slice(sw.indexOf('function markiereTerminCache('),sw.indexOf('async function netzwerkZuerst('));
 const swContext=vm.createContext({URL,Headers,Response,self:{registration:{scope:'https://example.test/terminal/'}}});
 vm.runInContext(fn,swContext);
 const cache=new Response('{"termine":[]}');
 assert.equal(swContext.markiereTerminCache({url:'https://example.test/terminal/data/termine.json?v=1'},cache).headers.get('X-Studjo-Datenstand'),'cache');
 const pdf=new Response('pdf');
 assert.equal(swContext.markiereTerminCache({url:'https://example.test/terminal/foo.pdf'},pdf),pdf);
 console.log('PASS: A24 – ISO-Wochenjahr, Terminfarben, Überlagerungen, Schließungen, neue Termine, fehlender und gespeicherter Stand');
})().catch(e=>{console.error(e);process.exitCode=1;});
