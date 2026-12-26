/* A24: echte Terminseite und gemeinsames Kalender-Popup in Chromium. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {pathToFileURL}=require('node:url');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studjo-termine-'));
const daten={schemaVersion:2,stand:'2026-12-22',termine:[
  {kategorie:'schliessungstage',von:'2026-12-23',bis:'2027-01-05',ort:'Winterferien'},
  {kategorie:'weitere',von:'2026-12-22',ort:'Weiterer Termin'},
  {kategorie:'andachten',von:'2026-12-22',ort:'Testandacht'},
  {kategorie:'werkstattfeste',von:'2026-12-22',ort:'Testfest'},
  {kategorie:'andachten',von:'2026-12-16',ort:'Nur Andacht'},
  {kategorie:'werkstattfeste',von:'2026-12-17',ort:'Nur Fest'},
  {kategorie:'weitere',von:'2026-12-18',ort:'Nur Termin'},
  {kategorie:'weitere',von:'2027-03-11',ort:'Zukünftiger Termin'}
],schulferien:[{von:'2026-12-21',bis:'2027-01-06',name:'Weihnachtsferien'}]};
async function pruefe(){
  const frame=document.querySelector('iframe');
  const w=frame.contentWindow,d=frame.contentDocument,q=s=>d.querySelector(s),fehler=[];
  const fail=(ok,msg)=>{if(!ok)fehler.push(msg);};
  const warten=()=>new Promise(r=>setTimeout(r,20));
  for(let i=0;i<60&&!q('#ke-status')?.textContent.includes('Termindaten geladen');i++)await warten();
  fail(q('#ke-status')?.textContent.includes('Termindaten geladen'),'Termindaten nicht geladen');
  const rect=e=>e.getBoundingClientRect();
  const over=(a,b)=>a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1;
  let anzahl=0;
  for(const breite of [320,360,393,412,600,768,1024,1440]){
    frame.style.width=breite+'px';
    for(const schrift of [14,16,20,24,32]){
      d.documentElement.style.fontSize=schrift+'px';
      await warten();anzahl++;
      const kontext=breite+'/'+schrift+': ';
      const nav=q('.studjo-kal-nav'),head=q('.page-header-row'),kal=q('.studjo-kal-karte');
      for(const el of [nav,head,kal,...nav.children,...head.children,...d.querySelectorAll('#ke-raster button')]){
        const r=rect(el);fail(r.left>=-1&&r.right<=w.innerWidth+1,kontext+el.className+' außerhalb der Seite');
        // Der Heute-Rahmen ist CSS-Outline, Datum und Symbole dürfen nicht abgeschnitten sein.
        fail(el.scrollWidth<=el.clientWidth+3,kontext+el.className+' horizontaler Überlauf '+el.scrollWidth+'/'+el.clientWidth);
      }
      for(const els of [[...nav.children],[...head.children]])for(let i=0;i<els.length;i++)for(let j=i+1;j<els.length;j++)
        fail(!over(rect(els[i]),rect(els[j])),kontext+els[i].className+' überlagert '+els[j].className);
      for(const el of [...nav.querySelectorAll('button'),...head.querySelectorAll('button,a')])
        fail(rect(el).height>=43.5&&rect(el).width>=43.5,kontext+'Touchfläche zu klein '+el.textContent);
      if(breite<=680)fail(rect(q('#a11y-content-wrap')).bottom<=rect(q('#btn-help')).top+1,kontext+'H überdeckt den Inhaltsbereich');
    }
  }
  frame.style.width='393px';d.documentElement.style.fontSize='16px';await warten();
  const tag=iso=>q('[data-datum="'+iso+'"]');
  for(const [iso,k] of [['2026-12-16','andachten'],['2026-12-17','werkstattfeste'],['2026-12-18','weitere'],['2026-12-21','ferien'],['2026-12-22','werkstattfeste'],['2026-12-23','schliessungstage']])
    fail(tag(iso)?.dataset.kalFarbe===k,'Farbklasse '+iso);
  fail(q('#ke-kw').textContent==='Heute: KW 52','Aktuelle KW');
  fail(tag('2026-12-26').getAttribute('aria-current')==='date','Heute-Markierung');
  tag('2026-12-22').click();
  fail(tag('2026-12-22').getAttribute('aria-pressed')==='true','Auswahl');
  fail(tag('2026-12-22').textContent.includes('+2'),'Weitere Ereignisse nicht gezählt');
  for(const text of ['Testandacht','Testfest','Weiterer Termin','Schulferien'])fail(q('#ke-tagdetails').textContent.includes(text),'Tagesdetail fehlt: '+text);
  q('#ke-tagdetails .studjo-kal-ohr').click();
  fail(q('#ke-tagdetails .is-reading')!==null,'Vorlese-Hervorhebung');
  q('#ke-tagdetails .studjo-kal-ohr').click();
  fail(q('#ke-tagdetails .is-reading')===null,'Vorlesen Stopp');
  q('#ke-vor').click();fail(q('#ke-titel').textContent==='Januar 2027','Monatswechsel');
  fail(q('#ke-tagdetails').textContent.includes('Tippe auf einen Tag'),'Veraltete Tagesdetails');
  q('#ke-naechster-termin').click();await warten();
  fail(q('#studjo-naechster-inhalt')?.textContent.includes('11. März 2027'),'Nächster neu beginnender Termin');
  q('#studjo-naechster-kalender').click();
  fail(q('#ke-titel').textContent==='März 2027','Direkter Sprung');
  fail(tag('2027-03-11')?.getAttribute('aria-pressed')==='true','Auswahl beim Sprung');
  q('#ke-heute').click();await warten();
  fail(q('#ke-titel').textContent==='Dezember 2026','Heute-Sprung');
  q('#test-popup').click();await warten();
  fail(q('#kalender-overlay').style.display==='flex','Startseiten-Popup öffnen');
  fail(q('#kp-raster [data-datum="2026-12-23"]').dataset.kalFarbe==='schliessungstage','Gemeinsame Popup-Farben');
  fail(!q('#kp-naechster-termin'),'Nächster Termin darf nicht im Startseiten-Popup erscheinen');
  fail(!over(rect(q('#kalender-schliessen-btn')),rect(q('#kp-vor'))),'Popup-Schließen überdeckt Monatspfeil');
  q('#kalender-schliessen-btn').click();
  fail(q('#kalender-overlay').style.display==='none','Startseiten-Popup schließen');
  return {anzahl,fehler};
}
try{
 const basis=pathToFileURL(process.cwd()+'/').href;
 let html=fs.readFileSync('termine.html','utf8');
 // Reale HTML/CSS/JS; nur Uhr, JSON-Abruf und Audio werden für den Test simuliert.
 html=html.replace('<head>','<head><base href="'+basis+'"><script>'+
   'const RealDate=Date;window.Date=class extends RealDate{constructor(...a){super(...(a.length?a:["2026-12-26T14:00:00+01:00"]))}static now(){return +new RealDate("2026-12-26T14:00:00+01:00")}};'+
   'window.fetch=async()=>({ok:true,headers:{get:()=>null},json:async()=>('+JSON.stringify(daten)+')});'+
   'Object.defineProperty(window,"speechSynthesis",{value:{cancel(){},getVoices(){return []},speak(a){a.onstart?.()}}});window.SpeechSynthesisUtterance=class{constructor(t){this.text=t}};'+
   '</script>').replace('<script src="js/gong.js"></script>','<script>window.studjoGong={spieltGerade:()=>false,aufSignal(){}};</script>')
   .replace('</body>','<button id="test-popup" data-kalender-oeffnen hidden>Test Kalender</button></body>');
 fs.writeFileSync(path.join(dir,'terminseite.html'),html);
 const fixture=path.join(dir,'layout.html');
 fs.writeFileSync(fixture,'<!doctype html><meta charset="utf-8"><iframe style="width:393px;height:860px;border:0" src="terminseite.html"></iframe><script>document.querySelector("iframe").addEventListener("load",()=>('+pruefe.toString()+')().then(r=>document.body.dataset.result=encodeURIComponent(JSON.stringify(r))).catch(e=>document.body.dataset.result=encodeURIComponent(JSON.stringify({fehler:[String(e.stack)]}))));</script>');
 const chrome=[process.env.CHROME_BIN,'google-chrome','google-chrome-stable','chromium','chromium-browser'].filter(Boolean).find(c=>spawnSync(c,['--version'],{encoding:'utf8'}).status===0);
 assert(chrome,'Chromium/Chrome fehlt (CHROME_BIN kann gesetzt werden)');
 const proc=spawnSync(chrome,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--allow-file-access-from-files','--window-size=1600,1000','--user-data-dir='+path.join(dir,'profile'),'--virtual-time-budget=12000','--dump-dom',pathToFileURL(fixture).href],{encoding:'utf8',timeout:45000,maxBuffer:4*1024*1024});
 assert.equal(proc.status,0,proc.error?.message||proc.stderr?.slice(-1500));
 const result=proc.stdout.match(/data-result="([^"]+)"/)?.[1];assert(result,'Browser hat kein Layoutergebnis geliefert');
 const r=JSON.parse(decodeURIComponent(result));assert.equal(r.fehler.length,0,r.fehler.slice(0,40).join('\n'));
 console.log('PASS: A24 – '+r.anzahl+' Layoutkombinationen; Farben, Auswahl, Vorlesen, Kalendersprung und gemeinsames Popup');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
