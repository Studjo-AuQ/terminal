/* Feste Regressionstests am tatsächlichen Regelcode; kein Browser/Netz nötig. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const termine = {
  termine: [{kategorie: 'schliessungstage', von: '2027-01-05', bis: '2027-01-05', ort: 'Testschließung'}],
  schulferien: [{von: '2027-01-04', bis: '2027-01-08', name: 'Testferien'}]
};
const meals = {tage: Object.fromEntries(['2027-01-04','2027-01-05','2027-01-06','2027-01-08']
  .map(d => [d, {a1:'Testmenü 1', a2:'Testmenü 2'}]))};
const context = vm.createContext({
  window: {addEventListener() {}},
  document: {readyState:'loading', addEventListener() {}},
  console, URLSearchParams,
  fetch: async url => ({
    ok: true, json: async () => {
      if (url.startsWith('data/termine.json?')) return termine;
      if (url.startsWith('data/speiseplan-kurz.json?')) return meals;
      throw new Error('Unerwarteter Abruf: ' + url);
    }
  })
});
const read = path => fs.readFileSync(path, 'utf8');
// Startseiten-Kopf: Funktionen und reservierte Rasterplätze erhalten.
const startHtml=read('index.html');
const startTitel=startHtml.slice(startHtml.indexOf('<div class="start-title-shell">'),startHtml.indexOf('<!-- ══ INFO-POPUP'));
const titleText=startTitel.match(/<h1 id="seitenanfang">([\s\S]*?)<\/h1>/)?.[1]?.replace(/<[^>]+>/g,'');
assert.equal(titleText,'Willkommen am Studjo | Terminal');
const downButton=startTitel.match(/<button\b[^>]*\bid="scroll-down-btn"[^>]*>/)?.[0];
const infoButton=startTitel.match(/<button\b[^>]*\bid="start-info-btn"[^>]*>/)?.[0];
assert(downButton?.includes("document.getElementById('seitenende').scrollIntoView")&&downButton.includes('aria-label='));
assert(infoButton?.includes("document.getElementById('info-popup').style.display='flex'")&&infoButton.includes('aria-label='));
assert(!/style=/.test(downButton)&&!/style=/.test(infoButton));
assert(/grid-template-columns:\s*var\(--start-control-size\)\s+minmax\(0, 1fr\)\s+var\(--start-control-size\)/.test(startHtml));
assert(startHtml.includes('grid-template-areas: "runter titel info"')&&startHtml.includes('clamp(44px, 6vw, 52px)'));
assert(startHtml.includes('@container start-title (max-width: 14rem)'));
assert(startHtml.includes('grid-template-areas: "titel titel" "runter info"'));
// Der Testhinweis darf später entfallen, aber nicht wieder überlagern.
if (/>TESTUMGEBUNG</.test(startHtml)) {
  assert(startHtml.includes('<div class="start-test-notice">TESTUMGEBUNG</div>'));
  const hinweisCss=startHtml.match(/\.start-test-notice\s*\{[^}]+\}/)?.[0];
  assert(hinweisCss&&!/position:\s*(fixed|absolute)/.test(hinweisCss));
}
console.log('PASS: Startseiten-Kopf – Raster, vollständige Überschrift, Buttonfunktionen und Testhinweis');

for (const path of ['js/feiertage.js','js/betriebsstatus.js','js/kalender.js','js/tageskarte.js']) {
  vm.runInContext(read(path), context, {filename:path});
}
// Ausschließlich im Test die privaten Regeln des zweiten IIFE erreichbar machen.
// A15: tatsächliche Pflegezentrale-Regeln und Sammelaktion isoliert prüfen.
const pflegeHtml=read('pflegezentrale.html');
// A17: Der native GitHub-Archivlink bleibt vom JSON-Backup getrennt.
const backupPanel=pflegeHtml.slice(pflegeHtml.indexOf('<section id="panel-backup"'),pflegeHtml.indexOf('</section>',pflegeHtml.indexOf('<section id="panel-backup"')));
const repoBackupLink=backupPanel.match(/<a\b[^>]*\bid="repo-backup-download"[^>]*>/)?.[0];
assert(repoBackupLink?.includes('href="https://github.com/Studjo-AuQ/terminal/archive/refs/heads/main.zip"'));
assert(repoBackupLink.includes('target="_blank"')&&repoBackupLink.includes('rel="noopener noreferrer"'));
assert(backupPanel.includes('id="backup-download"')&&backupPanel.includes('id="backup-import"')&&backupPanel.includes('accept=".json,application/json"'));
console.log('PASS: A17 – GitHub-ZIP-Direktlink und getrennte JSON-Sicherung');
const regeln=pflegeHtml.slice(pflegeHtml.indexOf('function pflegeHeute('),pflegeHtml.indexOf('// Ende A15-Regeln'));
const bereinigung=pflegeHtml.slice(pflegeHtml.indexOf('function pflegeBereinigen('),pflegeHtml.indexOf("$('term-prune').addEventListener"));
assert(regeln.startsWith('function pflegeHeute(')&&bereinigung.startsWith('function pflegeBereinigen('));
const tage=[
  {id:'alt',von:'2026-12-19',bis:'2026-12-21'},
  {id:'heute',von:'2026-12-22'},
  {id:'laufend',von:'2026-12-19',bis:'2026-12-22'},
  {id:'winter',von:'2026-12-23',bis:'2027-01-05'},
  {id:'alt-einzel',von:'2026-12-20'},
  {id:'kaputt',von:'2026-02-31',bis:'2026-03-01'},
  {id:'falsch',von:'2026-12-19',bis:'2026-12-18'},
  {id:'unbekannt',von:'2026-12-01',bis:'?'}
];
const ferien=[
  {id:'alt',von:'2026-10-01',bis:'2026-10-10'},
  {id:'laufend',von:'2026-12-20',bis:'2027-01-05'},
  {id:'ohne-ende',von:'2026-10-01'}
];
let gespeichert=0,rendered=0,confirmCalls=0,erlaubt=false,edit='',meldung='';
const pflegeState={termine:{termine:tage.slice(),schulferien:ferien.slice()}};
const pctx=vm.createContext({
  state:pflegeState,saveState:()=>gespeichert++,renderTerms:()=>rendered++,
  $:id=>id==='term-json-preview'?{classList:{contains:()=>true}}:{value:edit},
  confirm:()=>{confirmCalls++;return erlaubt;},status:(id,s)=>{meldung=s;}
});
vm.runInContext(regeln+'\n'+bereinigung,pctx);
assert.equal(pctx.pflegeHeute(new Date('2026-12-21T23:30:00Z')),'2026-12-22','Berliner Tagesgrenze');
const heute='2026-12-22',ids=x=>Array.from(x,v=>v.id);
assert.deepEqual(ids(pctx.pflegeAktuelleEintraege(tage,heute)),['heute','laufend','winter','kaputt','falsch','unbekannt']);
assert.deepEqual(Array.from(pctx.pflegeZeitListe(tage,'vergangen',heute),x=>x.i),[0,4],'Originalindizes bewahren');
assert.equal(pctx.pflegeZeitListe(tage,'alle',heute).length,tage.length);
assert.equal(pctx.pflegeZeitListe(tage,'aktuell',heute).length,6);
assert.deepEqual(ids(pctx.pflegeAktuelleEintraege(ferien,heute,true)),['laufend','ohne-ende']);
assert.equal(pctx.pflegeAbgelaufen(tage[3],'2027-01-05'),false);
assert.equal(pctx.pflegeAbgelaufen(tage[3],'2027-01-06'),true);
vm.runInContext("pflegeHeute=()=> '2026-12-22'",pctx);
pctx.pflegeBereinigen('term'); // Abbruch
assert.equal(gespeichert,0);assert.equal(pflegeState.termine.termine.length,8);
edit='0';erlaubt=true;pctx.pflegeBereinigen('term'); // laufender Editor
assert.equal(gespeichert,0);assert(meldung.includes('Bearbeitung'));assert.equal(confirmCalls,1);
edit='';pctx.pflegeBereinigen('term');
assert.equal(gespeichert,1);assert.equal(rendered,1);
assert.deepEqual(ids(pflegeState.termine.termine),['heute','laufend','winter','kaputt','falsch','unbekannt']);
assert.equal(pflegeState.termine.schulferien.length,3);
pctx.pflegeBereinigen('holiday');
assert.deepEqual(ids(pflegeState.termine.schulferien),['laufend','ohne-ende']);
assert.equal(pflegeState.termine.termine.length,6);
assert.equal(gespeichert,2);
pctx.pflegeBereinigen('term');assert.equal(gespeichert,2);
console.log('PASS: Pflegezentrale – Zeitfilter, Originalindizes, Schutz laufender/ungültiger Daten, Bestätigung und getrennte Sammelbereinigung');


// A16: Originalcode zum gezielten Repo-Abgleich, ohne Netzwerk oder Browser.
async function testPflegeRepo(){
  const src=pflegeHtml;
  const abschnitt=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert(i>=0&&j>i,a);return src.slice(i,j);};
  const source=[
    abschnitt('function textHash(','function loadRepoBaseline('),
    abschnitt('function kanonisch(','function loadStored('),
    abschnitt('function normalizeNews(','function normalizeTerminBild('),
    abschnitt('function tickerObject(','function newsExportObject('),
    abschnitt('function pflegeGueltigesDatum(','function pflegeAbgelaufen('),
    abschnitt('const PFLEGE_REPO_BEREICHE=',"for(const bereich of ['news','term'])")
  ].join('\n');
  const raw=Object.fromEntries(Object.entries({
    'neuigkeiten.json':{schemaVersion:2,stand:'2026-12-22',nachrichten:[{id:'news-test',datum:'2026-12-22',titel:'Test',symbol:'📚',tickerAktiv:true,tickerVon:'2026-12-22',tickerBis:''}],tickerNur:[{id:'ticker-test',symbol:'📢',text:'Hinweis',link:'',von:'',bis:''}]},
    'ticker.json':{schemaVersion:1,stand:'2026-12-22',maxEintraege:5,eintraege:[{id:'news-test',typ:'nachricht',symbol:'📚',text:'Test',link:'neuigkeiten.html#news-test',von:'2026-12-22',bis:''},{id:'ticker-test',typ:'ticker',symbol:'📢',text:'Hinweis',link:'',von:'',bis:''}]},
    'termine.json':{schemaVersion:2,stand:'2026-12-22',termine:[{id:'schluss-test',kategorie:'schliessungstage',von:'2026-12-23',bis:'2027-01-05'}],schulferien:[{name:'Testferien',von:'2026-12-21',bis:'2027-01-05'}]},
    'tagesinfo.json':{schemaVersion:3,anzahl:3,stand:'2026-12-22',vorgaben:[{id:'tages-test',von:'2026-12-22T00:00',bis:'2026-12-22T23:59',plaetze:[{modus:'auto'},{modus:'auto'},{modus:'auto'}],ausblenden:[]}]}
  }).map(([n,x])=>[n,JSON.stringify(x)]));
  const buttons={},msgs={},calls=[];
  let erlaubt=true,failStore=false,failName='',baselineSaves=0,localSaves=0,reset=[];
  const old={news:{entwurf:'N'},termine:{entwurf:'T'},tagesinfo:{entwurf:'K'},aba:{entwurf:'A'}};
  const mocks={
    state:{...old},repoBaseline:{'aba.json':{hash:'vorher'},'termine.json':{hash:'alt'}},hadStored:false,
    TK:context.window.StudjoTageskarte,TAGES_TYPEN:Object.fromEntries(['auto','termine','aba','motto','losung','wetter','essen','nachricht'].map(k=>[k,{}])),
    REPO_RAW:'https://example.invalid/',STORAGE_KEY:'test',
    todayIso:()=> '2026-12-22', normalizeTermin:x=>x,normalizeTagesinfo:x=>x,
    $:id=>buttons[id]??(buttons[id]={disabled:false,classList:{contains:()=>true,add(){}}}),
    fetchText:async url=>{const n=url.split('/').pop();calls.push(n);if(n===failName)throw Error('Abruf fehlgeschlagen');return raw[n];},
    localStorage:{setItem:(k,v)=>{if(failStore)throw Error('Speicher voll');localSaves++;}},
    saveRepoBaseline:()=>{baselineSaves++;return true;},confirm:()=>erlaubt,
    status:(id,s,kind)=>{msgs[id]={s,kind}},
    resetNewsForm:()=>reset.push('news'),resetTickerForm:()=>reset.push('ticker'),
    resetTermForm:()=>reset.push('term'),resetHolidayForm:()=>reset.push('holiday'),
    resetTagesForm:()=>reset.push('tages'),renderNews(){},renderTerms(){},renderTagesPreview(){},renderTageskarte(){}
  };
  const ctx=vm.createContext(mocks);vm.runInContext(source,ctx);
  const oldTerms=mocks.state.termine,oldTages=mocks.state.tagesinfo,oldAba=mocks.state.aba;
  erlaubt=false;await ctx.pflegeRepoLaden('news');assert.equal(localSaves,0);assert.equal(mocks.state.news,old.news);assert.equal(baselineSaves,0);
  erlaubt=true;failName='ticker.json';await ctx.pflegeRepoLaden('news');assert.equal(localSaves,0);assert.equal(mocks.state.news,old.news);
  failName='';const ticker=raw['ticker.json'];
  // A changed ticker must never become the comparison baseline.
  const real=JSON.parse(ticker);
  raw['ticker.json']=JSON.stringify({...real,eintraege:[]});
  await ctx.pflegeRepoLaden('news');assert.equal(localSaves,0);assert.equal(baselineSaves,0);
  raw['ticker.json']=ticker;failStore=true;await ctx.pflegeRepoLaden('news');assert.equal(mocks.state.news,old.news);assert.equal(baselineSaves,0);
  failStore=false;calls.length=0;await ctx.pflegeRepoLaden('news');
  assert.deepEqual(calls.sort(),['neuigkeiten.json','ticker.json']);assert.equal(localSaves,1);assert.equal(baselineSaves,1);
  assert.equal(mocks.state.news.nachrichten.length,JSON.parse(raw['neuigkeiten.json']).nachrichten.length);
  assert.equal(mocks.repoBaseline['neuigkeiten.json'].hash,ctx.textHash(raw['neuigkeiten.json']));
  assert.equal(mocks.repoBaseline['ticker.json'].hash,ctx.textHash(ticker));
  assert.equal(mocks.state.termine,oldTerms);assert.equal(mocks.state.tagesinfo,oldTages);assert.equal(mocks.state.aba,oldAba);
  assert.deepEqual(reset,['news','ticker']);
  calls.length=0;await ctx.pflegeRepoLaden('term');assert.deepEqual(calls,['termine.json']);assert.equal(mocks.state.termine.termine.length,JSON.parse(raw['termine.json']).termine.length);
  assert.equal(mocks.repoBaseline['termine.json'].hash,ctx.textHash(raw['termine.json']));assert.equal(mocks.state.tagesinfo,oldTages);
  const saved=mocks.state.termine,oldHash=mocks.repoBaseline['termine.json'].hash,termRaw=raw['termine.json'];raw['termine.json']='{"schemaVersion":2}';
  await ctx.pflegeRepoLaden('term');assert.equal(mocks.state.termine,saved);assert.equal(mocks.repoBaseline['termine.json'].hash,oldHash);raw['termine.json']=termRaw;
  calls.length=0;await ctx.pflegeRepoLaden('tages');assert.deepEqual(calls,['tagesinfo.json']);assert.equal(mocks.repoBaseline['tagesinfo.json'].hash,ctx.textHash(raw['tagesinfo.json']));
  assert.equal(mocks.state.termine,saved);assert.equal(mocks.state.aba,oldAba);assert.equal(mocks.repoBaseline['aba.json'].hash,'vorher');
  assert.equal(localSaves,3);assert.equal(baselineSaves,3);assert.deepEqual(reset,['news','ticker','term','holiday','tages']);
  // A23: every preview source must load/validate before a snapshot or working state is replaced.
  const sourceLoader=abschnitt('const TAGES_QUELLEN=','function tagesPreviewDaten(');
  Object.assign(raw,{
    'aba.json':JSON.stringify({angebote:[{id:'a',name:'Test'}],standorte:[{id:'s'}],programm:{gueltigVon:'2026-04-01',gueltigBis:'2027-03-31'}}),
    'wochenmottos.json':JSON.stringify({wochenmottos:[{woche:1,motto:'Test'}]}),
    'losungen.json':JSON.stringify({'2026-12-23':{losung:'Test'}}),
    'wetter.json':JSON.stringify({staedte:[{stadt:'Lüdenscheid',tage:[]}]}),
    'speiseplan-kurz.json':JSON.stringify({tage:{}})
  });
  vm.runInContext("let tagesRepoSnapshot=null,tagesRepoZeit='',tagesRepoFehler='',tagesPreviewMode='draft',tagesPreviewJetzt=true;"+sourceLoader,ctx);
  const localOriginal=mocks.state.tagesinfo;
  calls.length=0;await ctx.loadTagesPreviewData(false);
  assert.equal(calls.length,7);assert.equal(new Set(calls).size,7);
  const snapshot=vm.runInContext('tagesRepoSnapshot',ctx);
  assert(snapshot&&snapshot.admin&&snapshot.wetter);
  assert.equal(vm.runInContext('tagesPreviewMode',ctx),'repo');assert.equal(mocks.state.tagesinfo,localOriginal);
  failName='wetter.json';calls.length=0;await ctx.loadTagesPreviewData(true);
  assert.equal(vm.runInContext('tagesRepoSnapshot',ctx),snapshot);assert.equal(mocks.state.tagesinfo,localOriginal);
  assert(vm.runInContext('tagesRepoFehler',ctx));
  failName='';const abaRaw=raw['aba.json'];raw['aba.json']='{"angebote":[]}';
  await ctx.loadTagesPreviewData(true);assert.equal(vm.runInContext('tagesRepoSnapshot',ctx),snapshot);assert.equal(mocks.state.tagesinfo,localOriginal);
  raw['aba.json']=abaRaw;calls.length=0;await ctx.loadTagesPreviewData(true);
  assert.equal(calls.length,7);assert.equal(mocks.repoBaseline['tagesinfo.json'].hash,ctx.textHash(raw['tagesinfo.json']));
  assert.equal(mocks.state.termine,saved);assert.equal(mocks.state.aba,oldAba);
  console.log('PASS: A23 – sieben Repo-Quellen, getrennte Vorschau, vollständiger Abruf, Struktur- und Fehlerprüfung, Schutz lokaler Entwürfe');
  console.log('PASS: A16 – gezielter Repo-Abgleich, exakte Hashes, Abbruch, Daten-/Abruf-/Speicherfehler und Rubrikentrennung');
}

const F = context.window.StudjoFeiertage;
const C = context.window.StudjoKalender;
const B = context.window.StudjoBetriebsstatus;
const R = context.window.StudjoTageskarte;
const day = (s, h=12, m=0) => {
  const [y,mo,d] = s.split('-').map(Number);
  return new Date(y,mo-1,d,h,m);
};
const iso = d => F.datumSchluessel(d);
(async () => {
  await testPflegeRepo();
  await C.datenBereit(true);
  const betriebsferien={termine:[{kategorie:'schliessungstage',von:'2026-12-23',bis:'2027-01-05',ort:'Betriebsferien'}],schulferien:[]};
  // A18: Der nächste reale Arbeitsbeginn wird auch vor/innerhalb der Betriebsferien korrekt bestimmt.
  const frei={termine:[],schulferien:[{von:'2027-01-04',bis:'2027-01-08'}]};
  const beginn=(d,h=12,m=0,dat=betriebsferien)=>B.naechsterArbeitsbeginn(day(d,h,m),dat);
  for(const [d,h,m] of [['2026-12-22',15,15],['2026-12-23',7,59],['2026-12-24',9,0],['2026-12-26',14,0],['2027-01-01',8,0],['2027-01-05',18,0]]){
    const ziel=beginn(d,h,m);
    assert.equal(iso(ziel),'2027-01-06',d);
    assert.equal(ziel.getHours(),8);
    assert(B.arbeitsphase(day(d,h,m),betriebsferien).danach.info.includes('06.01.'));
  }
  assert.equal(iso(beginn('2027-01-06',7,59)),'2027-01-06');
  assert.equal(B.arbeitsphase(day('2027-01-06',7,59),betriebsferien).danach.info,'Heute, 8:00 Uhr');
  assert.equal(B.arbeitsphase(day('2026-12-22',18),betriebsferien).jetzt.status,'Freizeit');
  assert.equal(B.arbeitsphase(day('2026-12-23',8),betriebsferien).jetzt.status,'Studjo geschlossen');
  assert.equal(B.arbeitsphase(day('2026-12-23',8),betriebsferien).jetzt.info,'Betriebsferien');
  assert.equal(iso(beginn('2027-05-05',15,15,frei)),'2027-05-10','Feiertag, Brückentag, Wochenende');
  assert.equal(iso(beginn('2027-01-08',14,45,frei)),'2027-01-11','Freitag bis Montag; Schulferien ignoriert');
  assert.equal(iso(beginn('2027-01-04',7,59,frei)),'2027-01-04','Schulferien sind offen');
  assert.equal(beginn('2027-01-06',7,59,null),null);
  assert.equal(B.arbeitsphase(day('2027-01-06',8),null).jetzt.status,'Betriebsstatus unklar');
  assert.equal(B.arbeitsphase(day('2026-12-25',8),null).jetzt.status,'Studjo geschlossen');
  assert.equal(B.arbeitsphase(day('2026-12-25',8),null).danach.status,'Arbeitsbeginn unklar');
  for(const [h,m,jetzt,danach,info] of [
    [7,59,'Vor der Arbeit','Arbeitsbeginn','noch 1 Min.'],
    [8,0,'Arbeitszeit','Pause','noch 2 Std.'],
    [9,59,'Arbeitszeit','Pause','noch 1 Min.'],
    [10,0,'Pause','Arbeitszeit','noch 20 Min.'],
    [10,20,'Arbeitszeit','Mittagspause','noch 1 Std. 40 Min.'],
    [12,0,'Mittagspause','Arbeitszeit','noch 1 Std.'],
    [13,0,'Arbeitszeit','Feierabend','noch 2 Std. 15 Min.'],
    [15,14,'Arbeitszeit','Feierabend','noch 1 Min.'],
    [15,15,'Freizeit','Arbeitsbeginn','seit 15:15 Uhr']
  ]){
    const p=B.arbeitsphase(day('2027-01-06',h,m),frei);
    assert.equal(p.jetzt.status,jetzt,h+':'+m);assert.equal(p.danach.status,danach);assert.equal(p.jetzt.info,info);
  }
  for(const d of ['2027-01-05','2027-01-08']){
    assert.equal(B.arbeitsphase(day(d,14,44),frei).danach.info,'14:45 Uhr');
    assert.equal(B.arbeitsphase(day(d,14,45),frei).jetzt.status,'Freizeit');
  }
  assert.equal(B.arbeitsphase(day('2027-01-12',14,45),frei).jetzt.status,'Arbeitszeit','zweiter Dienstag normal');
  assert(read('index.html').includes('B.arbeitsphase(jetzt,betriebsdaten)'));
  assert(!read('index.html').includes('minutenBisNaechsteArbeit'));
  console.log('PASS: A18 – Arbeitsbeginn nach Schließung, alle Phasengrenzen, verkürzte Tage und unbekannter Datenstand');
  // A18.1: Layout-Schutz; echte Umbruch-/Überlaufprüfung separat im Browser.
  const zeitKachel=read('index.html');
  assert(zeitKachel.includes('grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr))'));
  assert(zeitKachel.includes('class="zk-mini-label">Jetzt:</span>'));
  assert(zeitKachel.includes('class="zk-mini-label">Danach:</span>'));
  assert(!zeitKachel.includes('zk-pfeil-phase'));
  assert(!zeitKachel.includes('zk-mini-bald'));
  assert(/\.zk-datum-klein, \.zk-mini-heading, \.zk-mini-countdown, \.zk-mini-zeit\s*\{[^}]*overflow-wrap: normal;[^}]*word-break: normal;[^}]*hyphens: none;/.test(zeitKachel));
  console.log('PASS: A18.1 – adaptives Phasenraster und Schutz vor Worttrennung');
  // A19: exakte Signale aus dem gemeinsamen Arbeitsphasen-Zeitplan.
  for(const [h,m,name,anzahl] of [[8,0,'arbeitsbeginn',1],[10,0,'pause1-beginn',1],
      [10,20,'pause1-ende',2],[12,0,'mittag-beginn',1],[13,0,'mittag-ende',2],[15,15,'feierabend',2]]){
    const signal=B.gongSignal(day('2027-01-06',h,m),frei);
    assert.equal(signal.name,name);assert.equal(signal.anzahl,anzahl);assert.equal(signal.datum,'2027-01-06');
    for(const d of ['2026-12-23','2026-12-24','2027-01-05','2027-01-09','2027-05-06','2027-05-07']){
      assert.equal(B.gongSignal(day(d,h,m),betriebsferien),null,d+' '+h+':'+m);
    }
    assert.equal(B.gongSignal(day('2027-01-06',h,m),null),null,'fehlende Termine');
  }
  assert.equal(B.gongSignal(day('2027-01-04',8),frei).name,'arbeitsbeginn','Schulferien ignorieren');
  assert.equal(B.gongSignal(day('2027-01-06',8,1),frei),null,'nicht nachholen');
  for(const d of ['2027-01-05','2027-01-08']){
    assert.equal(B.gongSignal(day(d,14,45),frei).anzahl,2);
    assert.equal(B.gongSignal(day(d,15,15),frei),null);
  }
  assert.equal(B.gongSignal(day('2027-01-12',14,45),frei),null);
  assert.equal(B.gongSignal(day('2027-01-12',15,15),frei).anzahl,2);
  await require('./test-gong.cjs')();
  // A20: Alle Minuten sämtlicher Arbeits-/Pausenphasen, einschließlich
  // normalem und verkürztem Arbeitstag. Kein neuer Zeitplan in der UI.
  const orientierung=(d,h,m,bestand=frei)=>B.arbeitsphase(day(d,h,m),bestand);
  const phasenVorlage=[
    [480,600,'Arbeitszeit','Gleich ist Pause.','zk-orange'],
    [600,620,'Pause','Gleich geht die Arbeit weiter.','zk-gruen'],
    [620,720,'Arbeitszeit','Gleich ist Mittagspause.','zk-orange'],
    [720,780,'Mittagspause','Gleich geht die Arbeit weiter.','zk-gruen'],
  ];
  for(const [d,ende] of [['2027-01-06',915],['2027-01-05',885],['2027-01-08',885],['2027-01-12',915]]){
    const phasen=[...phasenVorlage,[780,ende,'Arbeitszeit','Gleich ist Feierabend.','zk-rot']];
    for(const [start,schluss,status,hinweis,css] of phasen){
      let vorher=6;
      for(let minute=start;minute<schluss;minute++){
        const p=orientierung(d,Math.floor(minute/60),minute%60);
        const r=p.jetzt.restzeit,rest=schluss-minute;
        assert.equal(p.jetzt.status,status);
        assert.equal(r.minuten,rest);
        assert.equal(r.dauer,schluss-start);
        assert.equal(r.segmente,Math.ceil(6*rest/(schluss-start)));
        assert(r.segmente>=1&&r.segmente<=vorher,'Segmente nehmen bis zum Wechsel nur ab');
        assert.equal(r.hinweis?.text??null,rest<=5?hinweis:null);
        if(rest<=5){
          assert.equal(r.hinweis.css,css);
          assert.equal(r.hinweis.icon,p.danach.icon);
        }
        assert.equal(p.danach.restzeit,undefined);
        vorher=r.segmente;
      }
    }
    assert.equal(orientierung(d,Math.floor(ende/60),ende%60).jetzt.restzeit,undefined,'nach Feierabend keine Segmente');
    assert.equal(orientierung(d,7,55).jetzt.restzeit,undefined,'vor Arbeitsbeginn kein Balken');
  }
  assert.equal(orientierung('2027-01-06',9,0).jetzt.restzeit.segmente,3);
  assert.equal(orientierung('2027-01-06',9,35).jetzt.restzeit.segmente,2);
  assert.equal(orientierung('2027-01-06',9,59).jetzt.restzeit.segmente,1);
  assert.equal(orientierung('2027-01-06',10,0).jetzt.restzeit.segmente,6);
  for(const d of ['2026-12-23','2026-12-24','2027-01-05','2027-01-09','2027-05-06','2027-05-07']){
    assert.equal(orientierung(d,9,55,betriebsferien).jetzt.restzeit,undefined,d);
  }
  assert.equal(orientierung('2027-01-06',9,55,null).jetzt.restzeit,undefined,'fehlender Bestand');
  assert.equal(orientierung('2027-01-06',9,55,{termine:[{kategorie:'schliessungstage',von:'2027-02-31'}]}).jetzt.restzeit,undefined,'ungültiger Bestand');
  assert.equal(orientierung('2027-01-04',9,55).jetzt.restzeit.hinweis.text,'Gleich ist Pause.','Schulferien sind Arbeitstage');
  assert(zeitKachel.includes('id="zk-a-restzeit" aria-hidden="true" hidden'));
  assert(zeitKachel.includes('id="zk-a-hinweis" hidden'));
  console.log('PASS: A20 – Restzeitanteile, alle Phasenminuten, 5-Minuten-Hinweise, Schließungen und fehlende Daten');
  // A21: dieselbe Arbeitsfolge für Übersicht und Jetzt/Danach-Anzeige.
  const ablauf=(d,h,m,bestand=frei)=>B.tagesablauf(day(d,h,m),bestand);
  for(const [d,ende] of [['2027-01-06','15:15'],['2027-01-05','14:45'],['2027-01-08','14:45'],['2027-01-12','15:15']]){
    const vor=ablauf(d,7,59);
    assert.equal(vor.zeilen.length,6);
    assert.equal(vor.zeilen[0].zustand,'danach');
    assert.equal(vor.zeilen[5].zeit,'Ab '+ende+' Uhr');
    const grenze=ende==='14:45'?885:915;
    for(let minute=480;minute<=grenze;minute++){
      const h=Math.floor(minute/60),m=minute%60;
      const p=orientierung(d,h,m),z=ablauf(d,h,m).zeilen;
      const jetzt=z.findIndex(x=>x.zustand==='jetzt');
      assert(jetzt>=0);
      assert.equal(z.filter(x=>x.zustand==='jetzt').length,1);
      assert.equal(z[jetzt].status,minute===grenze?'Feierabend':p.jetzt.status);
      assert.equal(z[jetzt].icon,p.jetzt.icon);
      assert(z.slice(0,jetzt).every(x=>x.zustand==='vorbei'));
      if(minute<grenze){
        assert.equal(z[jetzt+1].zustand,'danach');
        assert.equal(z[jetzt+1].status,p.danach.status);
        assert.equal(z[jetzt+1].icon,p.danach.icon);
      }
      assert(z.filter(x=>x.status==='Arbeitszeit').every(x=>x.icon==='🛠️'));
    }
  }
  for(const d of ['2026-12-23','2026-12-24','2027-01-05','2027-01-09','2027-05-06','2027-05-07']){
    const p=ablauf(d,9,55,betriebsferien);
    assert.equal(p.status,'geschlossen');
    assert.equal(p.zeilen.length,0);
    assert.equal(p.meldung.titel,'Studjo geschlossen');
  }
  assert(ablauf('2026-12-23',8,0,betriebsferien).meldung.weiter.includes('06.01.2027'));
  assert.equal(ablauf('2027-01-06',9,0,null).status,'unbekannt');
  assert.equal(ablauf('2027-01-06',9,0,null).zeilen.length,0);
  assert(zeitKachel.includes('aria-expanded="false" aria-controls="zk-tagesablauf"'));
  assert(zeitKachel.includes('id="zk-tagesablauf" class="zk-tagesablauf" aria-labelledby="zk-ablauf-titel" hidden'));
  console.log('PASS: A21 – gleicher Zeitplan, Arbeitszeit-Symbol, Tagesablauf, Phasenmarkierung und Schließungen');
  // A22: natürliche, exakt aus der laufenden Phase abgeleitete Ansage.
  const sprich=(d,h,m,bestand=frei,cache=false)=>B.zeitAnsage(day(d,h,m),bestand,cache);
  const texte=(...args)=>Array.from(sprich(...args).abschnitte,x=>x.text);
  const normal='2027-01-06';
  for(const [rest,erwartet] of [[1,'ganz kurz'],[5,'ganz kurz'],[6,'kurz'],[15,'kurz'],
      [16,'eine Weile'],[30,'eine Weile'],[31,'länger'],[60,'länger'],[61,'recht lange'],[120,'recht lange']]){
    const tm=600-rest, result=texte(normal,Math.floor(tm/60),tm%60);
    assert(result[0].endsWith('Das dauert '+(rest<=15?'nur noch ':'noch ')+erwartet+'.'),result[0]);
    assert.equal(result[1],'Danach ist Pause.');
  }
  assert.deepEqual(texte(normal,11,35),['Jetzt ist Arbeitszeit. Noch 25 Minuten. Das dauert noch eine Weile.','Danach ist Mittagspause.']);
  assert(texte(normal,9,59)[0].includes('Noch eine Minute.'));
  assert(texte(normal,9,0)[0].includes('Noch eine Stunde.'));
  assert(texte(normal,8,59)[0].includes('Noch eine Stunde und eine Minute.'));
  assert(texte(normal,8,20)[0].includes('Noch eine Stunde und 40 Minuten.'));
  assert(texte(normal,8,0)[0].includes('Noch 2 Stunden.'));
  assert.deepEqual(texte(normal,7,59),['Die Arbeit hat noch nicht begonnen. Noch eine Minute. Das dauert nur noch ganz kurz.','Danach beginnt die Arbeit.']);
  assert.equal(texte(normal,10,0)[1],'Danach ist Arbeitszeit.');
  assert.equal(texte(normal,12,0)[1],'Danach ist Arbeitszeit.');
  for(const d of ['2027-01-05','2027-01-08']){
    assert.deepEqual(texte(d,14,44),['Jetzt ist Arbeitszeit. Noch eine Minute. Das dauert nur noch ganz kurz.','Danach ist Feierabend.']);
    assert.equal(texte(d,14,45)[0],'Jetzt hast du Freizeit.');
  }
  assert.equal(texte(normal,15,15)[1],'Die Arbeit beginnt wieder morgen um acht Uhr.');
  const winter={termine:[{kategorie:'schliessungstage',von:'2026-12-23',bis:'2027-01-05',ort:'Winterferien'}]};
  assert.deepEqual(texte('2026-12-23',8,0,winter),['Studjo ist heute geschlossen. Es sind Winterferien.','Die Arbeit beginnt wieder am Mittwoch, dem sechsten Januar 2027, um acht Uhr.']);
  // A22.1: alle Ordnungszahlen über die vollständige Betriebslogik
  // simulieren, nicht nur den Formatierer isoliert testen. Je Datum
  // einen tatsächlich geöffneten Zieltag wählen und die Vortage schließen.
  const ordinale='ersten zweiten dritten vierten fünften sechsten siebten achten neunten zehnten elften zwölften dreizehnten vierzehnten fünfzehnten sechzehnten siebzehnten achtzehnten neunzehnten zwanzigsten einundzwanzigsten zweiundzwanzigsten dreiundzwanzigsten vierundzwanzigsten fünfundzwanzigsten sechsundzwanzigsten siebenundzwanzigsten achtundzwanzigsten neunundzwanzigsten dreißigsten einunddreißigsten'.split(' ');
  for(let nummer=1;nummer<=31;nummer++){
    let ziel;
    for(let monat=0;monat<12;monat++){
      const kandidat=new Date(2027,monat,nummer,8);
      if(kandidat.getMonth()===monat&&B.bewerte(kandidat,frei).status==='geoeffnet'){ziel=kandidat;break;}
    }
    assert(ziel,'kein gültiger Arbeitstag für '+nummer);
    const von=new Date(ziel),bis=new Date(ziel);von.setDate(von.getDate()-3);bis.setDate(bis.getDate()-1);
    const geschlossen={termine:[{kategorie:'schliessungstage',von:F.datumSchluessel(von),bis:F.datumSchluessel(bis),ort:'Testschließung'}]};
    const ansage=B.zeitAnsage(von,geschlossen).abschnitte[1].text;
    assert(ansage.includes(', dem '+ordinale[nummer-1]+' '),ansage);
    assert(ansage.endsWith(' um acht Uhr.'),ansage);
    const p=B.arbeitsphase(von,geschlossen);
    assert.equal(p.jetzt.status,'Studjo geschlossen');
    assert(p.danach.info.includes(String(nummer).padStart(2,'0')+'.'),'sichtbares Datum blieb numerisch');
    assert(p.danach.info.includes('8:00 Uhr'),'sichtbare Uhrzeit unverändert');
  }
  const schaltjahr={termine:[{kategorie:'schliessungstage',von:'2028-02-25',bis:'2028-02-28',ort:'Testschließung'}]};
  assert.equal(texte('2028-02-25',9,0,schaltjahr)[1],'Die Arbeit beginnt wieder am Dienstag, dem neunundzwanzigsten Februar, um acht Uhr.');
  console.log('PASS: A22.1 – alle 31 Ordnungszahlen über den tatsächlichen Arbeitsbeginn; sichtbare Daten unverändert');
  assert(texte('2026-12-25',12,0,null)[0].includes('geschlossen'));
  assert(texte('2026-12-25',12,0,null)[1].includes('unklar'));
  assert(texte(normal,9,0,null)[0].includes('nicht verfügbar'));
  assert(texte(normal,9,0,frei,true)[0].startsWith('Ich nutze gespeicherte Termine.'));
  assert.equal(sprich(normal,9,0).schluessel,sprich(normal,9,1).schluessel);
  assert.notEqual(sprich(normal,9,59).schluessel,sprich(normal,10,0).schluessel);
  // Jede Minute der regulären/verkürzten Folge: Titel und positive
  // Restzeit stimmen mit der tatsächlich angezeigten Phase überein.
  for(const d of [normal,'2027-01-05','2027-01-08']){
    for(let tm=480;tm<915;tm++){
      const h=Math.floor(tm/60),m=tm%60,p=B.arbeitsphase(day(d,h,m),frei);
      const ansage=texte(d,h,m);
      if(p.jetzt.restzeit){
        assert(ansage[0].startsWith('Jetzt ist '+p.jetzt.status+'.'));
        assert.equal(ansage[1],'Danach ist '+p.danach.status+'.');
        assert(!/Noch 0 Minuten|NaN|undefined/.test(ansage[0]));
      } else assert.equal(ansage[0],'Jetzt hast du Freizeit.');
    }
  }
  await require('./test-zeit-vorlesen.cjs')();
  console.log('PASS: A22 – Fokusansage, Restzeitstufen, Sondertage und Vorlese-Steuerung');
  for(const d of ['2026-12-23','2026-12-24','2026-12-25','2027-01-01','2027-01-05']){
    assert.equal(B.bewerte(day(d),betriebsferien).status,'geschlossen',d);
    assert.equal(B.essen(day(d,13,16),betriebsferien).label,'Heute',d);
  }
  assert.equal(B.bewerte(day('2027-01-06'),betriebsferien).status,'geoeffnet');
  assert.equal(B.bewerte(day('2027-01-04'),termine).status,'geoeffnet');
  assert.equal(B.essen(day('2026-12-22',13,14),betriebsferien).status,'geoeffnet');
  assert.equal(B.essen(day('2026-12-22',13,15),betriebsferien).status,'geschlossen');
  assert.equal(B.essen(day('2026-12-22',13,15),betriebsferien).label,'Morgen');
  assert.equal(B.essen(day('2027-01-05',13,15),betriebsferien).label,'Heute');
  assert.equal(B.bewerte(day('2027-01-06'),null).status,'unbekannt');
  assert.equal(B.bewerte(day('2026-12-24'),null).status,'geschlossen');
  assert.equal(B.bewerte(day('2027-05-07'),null).status,'geschlossen');
  assert.equal(B.bewerte(day('2027-01-06'),{termine:[{kategorie:'schliessungstage',von:'2027-02-31'}]}).status,'unbekannt');
  assert.equal(B.essen(day('2027-01-08',13,15),termine).status,'pause');
  assert.equal(B.essen(day('2027-01-04',6,59),termine,{montagVor7:true}).status,'pause');
  assert.equal(B.essen(day('2027-01-04',7),termine,{montagVor7:true}).status,'geoeffnet');

  for (const d of ['2026-12-24','2026-12-25','2026-12-31','2027-01-01','2027-01-02',
    '2027-03-26','2027-03-29','2027-05-06','2027-05-07','2027-05-27','2027-05-28']) {
    assert.equal(F.istArbeitsfreierTag(day(d)),true,d);
  }
  assert.equal(iso(F.naechsterArbeitstag(day('2027-05-05'))),'2027-05-10');
  assert.equal(C.tagesInfo(day('2027-01-04')).betriebOffen,true,'Schulferien sind keine Schließung');
  assert.equal(C.tagesInfo(day('2027-01-05')).betriebOffen,false);
  assert.equal(C.tagesInfo(day('2027-01-05')).primaer.art,'schliessung');

  assert.equal(iso(R.essensZieldatum(day('2027-01-04',13,14)).ziel),'2027-01-04');
  assert.equal(iso(R.essensZieldatum(day('2027-01-04',13,15)).ziel),'2027-01-05');
  assert.equal(R.essensZieldatum(day('2027-01-08',13,15)),null);
  assert.equal(R.essensZieldatum(day('2027-01-09')),null);
  for (const [d,h,m,wanted] of [
    ['2027-01-04',13,14,true], ['2027-01-04',13,15,false],
    ['2027-01-05',12,0,false], ['2027-01-08',12,0,true], ['2027-01-08',13,15,false]
  ]) {
    const now=day(d,h,m);
    const info=await R.kandidatTerminUndBesonderes(now,now,termine);
    assert.equal(Boolean(await R.kandidatEssen(now,info,meals)),wanted,d+' '+h+':'+m);
  }
  assert.equal((await R.kandidatTerminUndBesonderes(day('2027-01-04'),day('2027-01-04'),termine)).besonderes,null);

  const stamp='31.12.2026, 12:00 Uhr', newStamp='01.01.2027, 12:00 Uhr';
  const december={stadt:'Bochum',datenstand:stamp,veraltet:false,
    tage:[{datum:'31.12.',min:-1,max:4},{datum:'01.01.',min:0,max:5}]};
  assert.equal(iso(R.wetterPrognoseDatum(december.tage[1],R.wetterStandDatum(stamp))),'2027-01-01');
  assert.equal(R.wetterStandDatum('31.02.2027, 10:00 Uhr'),null);
  assert(R.wetterHeutigePrognose({aktualisiert:stamp},december,day('2026-12-31')));
  assert.equal(R.wetterHeutigePrognose({aktualisiert:newStamp},december,day('2027-01-01')),null);
  const january={...december,datenstand:newStamp,tage:[{datum:'01.01.',min:0,max:5}]};
  assert(R.wetterHeutigePrognose({aktualisiert:newStamp},january,day('2027-01-01')));
  assert.equal(R.wetterHeutigePrognose({aktualisiert:newStamp},{...january,veraltet:true},day('2027-01-01')),null);
  assert.equal(R.wetterHeutigePrognose({aktualisiert:newStamp},{...january,tage:[{datum:'01.01.',min:0,max:'5'}]},day('2027-01-01')),null);
  // A23: deterministic fixtures (the live weather, terms and greetings change).
  const real={
    admin:{anzahl:3,vorgaben:[
      {id:'alt',von:'2026-10-26T00:00',bis:'2026-10-26T23:59',aktiv:true},
      {id:'gruss',art:'gruss',jaehrlich:true,von:'2026-12-23T00:00',bis:'2026-12-30T23:59',hinweis:'🎄 Wir wünschen Dir einen guten Übergang ins neue Jahr'}
    ]},
    termine:betriebsferien,aba:{angebote:[]},mottos:{wochenmottos:[{woche:1,motto:'Testmotto'}]},
    losungen:{'2026-12-23':{losung:'Testlosung'}},essen:meals,
    wetter:{aktualisiert:'23.12.2026, 05:20 Uhr',staedte:[{stadt:'Lüdenscheid',datenstand:'23.12.2026, 05:20 Uhr',tage:[{datum:'23.12.',min:4,max:5}]}]}
  };
  const model=(d,h=12,m=0,override={})=>R.berechne({...real,...override},day(d,h,m));
  const types=m=>Array.from(m.items,x=>x.typ);
  const x=model('2026-12-23');
  assert.deepEqual(types(x),['besonderes','wetter','losung']);
  assert(x.grussText.includes('Übergang ins neue Jahr'));assert.equal(x.vorgabe,null);
  assert(!model('2026-12-22').grussText);
  assert(model('2026-12-30',23,59).grussText);
  assert(!model('2026-12-31',0,0).grussText);
  assert(model('2027-12-23').grussText);
  assert(!model('2025-12-23').grussText);
  const gruss=real.admin.vorgaben.find(v=>v.art==='gruss');
  assert.equal(R.regelStatus(gruss,day('2027-01-01')),'Geplant');
  assert.equal(R.regelStatus(real.admin.vorgaben[0],day('2026-12-23')),'Abgelaufen');
  assert.equal(R.regelStatus({von:'2026-02-31T12:00',bis:'2026-02-31T13:00'},day('2026-12-23')),'Ungültig');
  const manual={id:'test',von:'2026-12-23T09:00',bis:'2026-12-23T10:00',plaetze:[{modus:'auto'},{modus:'wetter'},{modus:'aba'}],hinweis:'Testhinweis'};
  const admin={...real.admin,vorgaben:[...real.admin.vorgaben,manual]};
  const mit=model('2026-12-23',9,0,{admin});
  // A23.1: Platz 1 ist geschützt; der explizite Wetterwunsch bleibt auf Platz 2.
  assert.deepEqual(types(mit),['besonderes','wetter','losung']);
  const auto={modus:'auto'}, news={modus:'nachricht',nachricht:{id:'kobinet-test',quelleKey:'kobinet',quelle:'Kobinet',titel:'Testmeldung'}};
  const news2={modus:'nachricht',nachricht:{...news.nachricht,id:'kobinet-test-2',titel:'Zweite Testmeldung'}};
  const news3={modus:'nachricht',nachricht:{...news.nachricht,id:'kobinet-test-3',titel:'Dritte Testmeldung'}};
  const mitPlaetzen=(plaetze,override={})=>model('2026-12-23',9,0,{...override,admin:{...admin,vorgaben:[...real.admin.vorgaben,{...manual,plaetze}]}});
  // Der konkrete Fehlerfall: Platz 3 darf wegen der Schließung nicht entfallen.
  const kobi=mitPlaetzen([auto,auto,news]);
  assert.deepEqual(types(kobi),['besonderes','wetter','nachricht']);
  assert(kobi.items[2].href.startsWith('nachrichten-allgemein.html?quelle=kobinet&id=kobinet-test&'));
  assert.equal(kobi.grussText,x.grussText);
  for(const i of [0,1,2]){
    const slots=[auto,auto,auto];slots[i]=news;
    const result=mitPlaetzen(slots);
    assert.equal(result.items.length,3);
    assert.equal(result.items[0].typ,'besonderes');
    assert.equal(result.items[Math.max(1,i)].typ,'nachricht');
  }
  const itemIds=m=>Array.from(m.items,k=>k.id);
  const two=['besonderes','nachricht-kobinet-test','nachricht-kobinet-test-2'];
  assert.deepEqual(itemIds(mitPlaetzen([news,auto,news2])),two);
  assert.deepEqual(itemIds(mitPlaetzen([news,news2,news3])),two);
  assert.deepEqual(itemIds(mitPlaetzen([news,news,news2])),two);
  assert.deepEqual(itemIds(mitPlaetzen([{modus:'aba'},news,news2])),two);
  const offen=mitPlaetzen([auto,auto,news],{termine:{termine:[],schulferien:[]}});
  assert.deepEqual(types(offen),['wetter','losung','nachricht']);
  console.log('PASS: A23.1 – geschützter Platz 1, feste Positionen, Nachricht auf Platz 3, fehlende und doppelte Wünsche');
  assert.equal(mit.hinweis,'Testhinweis');assert(mit.grussText.includes('Neujahr')||mit.grussText.includes('neue Jahr'));
  assert.equal(model('2026-12-23',10,1,{admin}).hinweis,'');
  assert.equal(model('2026-12-23',10,0,{admin}).hinweis,'Testhinweis');
  assert.equal(R.naechsteTageskartenGrenze(admin,day('2026-12-23',10,0)).getMinutes(),1);
  const cross={art:'gruss',id:'cross',jaehrlich:true,von:'2026-12-31T16:00',bis:'2027-01-02T18:00',hinweis:'Frohes neues Jahr!'};
  assert.equal(R.aktiveRegel({vorgaben:[cross]},day('2028-01-01'),true),cross);
  assert.equal(R.aktiveRegel({vorgaben:[cross]},day('2026-01-01'),true),null);
  assert.equal(R.aktiveRegel({vorgaben:[cross]},day('2027-01-02',18,1),true),null);
  assert.equal(R.zeitraum({...cross,bis:'2028-01-01T00:00'}),null);
  assert.deepEqual(types(model('2027-01-05')).filter(t=>t==='essen'||t==='aba'),[]);
  assert.equal(R.berechne({admin:{vorgaben:[manual]},termine:null},day('2026-12-23',9)).hinweis,'Testhinweis');
  assert(read('index.html').includes('js/tageskarte.js')&&!read('index.html').includes('istWeihnachtsUebergang'));
  assert(pflegeHtml.includes('js/tageskarte.js')&&read('sw.js').includes('"js/tageskarte.js"'));
  console.log('PASS: A23 – gemeinsame Auswahl, reservierte Plätze, unabhängige Hinweise, Jahreswechsel und Schutz alter Einträge');
  console.log('PASS: Feiertage, Brückentage, Schließungen, Schulferien, Essenszeiten und Wetter-Jahreswechsel');
})().catch(err=>{console.error(err);process.exitCode=1;});

// A24: eigener isolierter Modelltest im bestehenden Datenprüfungs-Workflow.
const a24=require('node:child_process').spawnSync(process.execPath,['.github/test-kalender-a24.cjs'],{stdio:'inherit'});
assert.equal(a24.status,0,'Kalenderregeln A24');
