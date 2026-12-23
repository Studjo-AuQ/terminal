/* A19: Gong-Engine mit echten Regelmodulen, simulierten Browser-APIs,
   Uhr, Audioausgabe, Netz/Speicher und mehreren Terminal-Seiten. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const code={};
for(const file of ['feiertage.js','betriebsstatus.js','gong.js']){
  code[file]=fs.readFileSync('js/'+file,'utf8');
}
const AKTIV='studjo-gong-aktiv',SIGNAL='studjo-gong-signale-v1';
const winter={termine:[{kategorie:'schliessungstage',von:'2026-12-23',bis:'2027-01-05',ort:'Winterferien'}],schulferien:[]};
const frei={termine:[],schulferien:[]};

function seite({zeit='2027-01-06T07:00:00Z',daten=winter,speicher=new Map(),preloaded=false,
    netzFehler=false,offline=false,gesperrt=false,speicherFehler=false,locks=null}={}){
  const s={zeit,daten,netzFehler,offline,gesperrt,speicherFehler,speicher,schlaege:0,
    timer:[],intervalle:[],end:[],geladen:[],abrufe:0,fenster:{},dokument:{}};
  const add=(ziel,key,fn)=>{(ziel[key]??=[]).push(fn);};
  class Uhr extends Date{
    constructor(...args){super(...(args.length?args:[s.zeit]));}
    static now(){return new Date(s.zeit).getTime();}
  }
  class Audio{
    constructor(){this.state=s.gesperrt?'suspended':'running';this.destination={};s.audio=this;}
    resume(){if(!s.gesperrt)this.state='running';return Promise.resolve();}
    decodeAudioData(){return Promise.resolve({});}
    createBufferSource(){
      const src={connect(){},start(){s.schlaege++;s.end.push(src.onended||null);}};
      return src;
    }
  }
  const doc={readyState:'loading',hidden:false,
    getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[],
    addEventListener:(key,fn)=>add(s.dokument,key,fn),
    createElement:()=>({dataset:{},remove(){}}),
    head:{appendChild(script){
      const file=script.src.split('/').pop();
      if(file==='feiertage.js'||file==='betriebsstatus.js'){
        s.geladen.push(file);
        vm.runInContext(code[file],context,{filename:file});
        script.onload?.();
      }
    }}
  };
  const nav={get onLine(){return !s.offline;}};
  if(locks)nav.locks=locks;
  const localStorage={
    getItem:key=>{if(s.speicherFehler)throw Error('storage');return speicher.get(key)??null;},
    setItem:(key,val)=>{if(s.speicherFehler)throw Error('storage');speicher.set(key,val);}
  };
  const setTimeoutMock=(fn,ms)=>{const t={fn,ms,abgebrochen:false};s.timer.push(t);return t;};
  const context=vm.createContext({
    Date:Uhr,Intl,AbortController,document:doc,navigator:nav,localStorage,console,
    window:{AudioContext:Audio,addEventListener:(key,fn)=>add(s.fenster,key,fn),setTimeout:setTimeoutMock},
    setTimeout:setTimeoutMock,clearTimeout:t=>{t.abgebrochen=true;},
    setInterval:(fn,ms)=>{s.intervalle.push({fn,ms});},
    fetch:async url=>{
      if(url==='dingdong.mp3')return {ok:true,arrayBuffer:async()=>new ArrayBuffer(4)};
      if(url.startsWith('data/termine.json?')){
        s.abrufe++;
        if(s.warteDaten)await s.warteDaten;
        if(s.netzFehler)throw Error('offline');
        return {ok:true,json:async()=>s.daten};
      }
      throw Error('unerwarteter Abruf: '+url);
    }
  });
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  if(preloaded){
    for(const f of ['feiertage.js','betriebsstatus.js'])vm.runInContext(code[f],context,{filename:f});
  }
  vm.runInContext(code['gong.js'],context,{filename:'gong.js'});
  s.gong=context.window.studjoGong;
  s.emit=async (key,event={})=>{
    if(key==='DOMContentLoaded')doc.readyState='complete';
    for(const fn of [...(s.fenster[key]||[]),...(s.dokument[key]||[])])fn(event);
    await flush();
  };
  s.tick=async ()=>{s.intervalle.find(x=>x.ms===1000).fn();await flush();};
  s.finish=async ()=>{
    const ende=s.end.shift();ende?.();
    for(const t of s.timer.filter(x=>x.ms===300&&!x.abgebrochen)){t.abgebrochen=true;t.fn();}
    await flush();
  };
  s.flush=flush;
  return s;
}

module.exports=async function testGong(){
  // Berlin 08:00, unabhängig von der Host-Zeitzone.
  const p=seite({zeit:'2026-12-23T07:00:00Z'});
  let signaleGemeldet=0;p.gong.aufSignal(()=>{signaleGemeldet++;});
  p.gong.aufSignal(()=>{throw Error('Vorlese-Callback');});
  await p.tick();assert.equal(p.schlaege,0,'vor Regelmodulen stumm');
  await p.emit('DOMContentLoaded');
  assert.deepEqual(p.geladen,['feiertage.js','betriebsstatus.js'],'Unterseite lädt fehlende Module in Reihenfolge');
  assert.equal(p.abrufe,1);
  await p.tick();assert.equal(p.schlaege,0,'Winterferien, kein falscher Gong');
  p.zeit='2027-01-05T07:00:00Z';await p.emit('pageshow');await p.tick();
  assert.equal(p.schlaege,0,'letzter Schließungstag');
  p.zeit='2027-01-06T07:00:00Z';await p.emit('pageshow');await p.tick();await p.tick();
  assert.equal(p.schlaege,1,'erster Arbeitstag 08:00, exakt ein Signal');
  assert(p.speicher.get(SIGNAL).includes('arbeitsbeginn'));
  assert.equal(signaleGemeldet,1);assert(p.gong.spieltGerade());
  await p.finish();assert(!p.gong.spieltGerade());
  const reload=seite({zeit:p.zeit,speicher:p.speicher,preloaded:true});
  await reload.emit('DOMContentLoaded');await reload.tick();
  assert.equal(reload.geladen.length,0,'bereits vorhandene Module nicht erneut laden');
  assert.equal(reload.schlaege,0,'Navigation/Reload innerhalb der Signalminute stumm');

  p.zeit='2027-01-06T09:20:00Z';await p.tick();
  assert.equal(p.schlaege,2,'Pausenende erster Schlag');
  assert(p.gong.spieltGerade());assert.equal(signaleGemeldet,2);
  await p.finish();assert(p.gong.spieltGerade(),'Doppelschlag weiterhin belegt');
  await p.finish();assert(!p.gong.spieltGerade());assert.equal(signaleGemeldet,2);
  assert.equal(p.schlaege,3,'Pausenende zweiter Schlag');
  await p.tick();assert.equal(p.schlaege,3,'keine Wiederholung');
  p.zeit='2027-01-06T12:00:00Z';await p.tick();
  assert.equal(p.schlaege,4,'Mittagspausenende erster Schlag');
  p.gong.umschalten();await p.finish();await p.finish();
  assert.equal(p.schlaege,4,'nach Ausschalten kein zweiter Schlag');
  assert(!p.gong.spieltGerade());
  assert.equal(p.speicher.get(AKTIV),'false');
  await p.emit('storage',{key:AKTIV,newValue:'true'});assert(p.gong.istAktiv());
  p.zeit='2027-01-06T14:15:00Z';await p.tick();await p.finish();await p.finish();
  assert.equal(p.schlaege,6,'regulärer Feierabend doppelt');
  p.zeit='2027-01-08T13:45:00Z';await p.tick();await p.finish();await p.finish();
  assert.equal(p.schlaege,8,'Freitag 14:45 doppelt');
  p.zeit='2027-01-08T14:15:00Z';await p.tick();assert.equal(p.schlaege,8,'Freitag 15:15 stumm');

  const fehler=seite({netzFehler:true});await fehler.emit('DOMContentLoaded');await fehler.tick();
  assert.equal(fehler.schlaege,0,'kein Datenbestand, stumm');
  const ungueltig=seite({daten:{termine:[{kategorie:'schliessungstage',von:'2027-02-31'}]}});
  await ungueltig.emit('DOMContentLoaded');await ungueltig.tick();assert.equal(ungueltig.schlaege,0,'ungültige Daten, stumm');

  const cache=seite({daten:frei,zeit:'2027-01-06T06:59:00Z'});
  await cache.emit('DOMContentLoaded');cache.netzFehler=true;cache.offline=true;
  cache.zeit='2027-01-06T07:00:00Z';await cache.emit('pageshow');await cache.tick();
  assert.equal(cache.schlaege,1,'gültiger letzter Offline-Bestand');
  cache.zeit='2027-01-06T09:00:00Z';cache.netzFehler=false;cache.offline=false;
  await cache.emit('online');await cache.tick();assert.equal(cache.schlaege,2,'Rückkehr online');

  const warten=seite({daten:frei});let weiter;
  warten.warteDaten=new Promise(r=>weiter=r);
  await warten.emit('DOMContentLoaded');await warten.tick();assert.equal(warten.schlaege,0,'laufender Abruf, stumm');
  warten.zeit='2027-01-06T07:01:00Z';weiter();await warten.flush();await warten.tick();
  assert.equal(warten.schlaege,0,'kein verspätetes Nachholen');

  const ton=seite({gesperrt:true,daten:frei});await ton.emit('DOMContentLoaded');await ton.tick();
  assert.equal(ton.schlaege,0,'Autoplay gesperrt');
  ton.gesperrt=false;ton.gong.umschalten();await ton.flush();await ton.tick();
  assert.equal(ton.schlaege,1,'erster Glockenklick schaltet Audio frei, nicht aus');

  const storageFail=seite({speicherFehler:true,daten:frei});
  await storageFail.emit('DOMContentLoaded');await storageFail.tick();await storageFail.tick();
  assert.equal(storageFail.schlaege,1,'Speicherfehler verhindern nicht die In-Memory-Deduplizierung');

  const db=new Map();let belegt=false;
  const locks={async request(_name,_opts,fn){
    if(belegt)return fn(null);
    belegt=true;try{await Promise.resolve();return await fn({});}finally{belegt=false;}
  }};
  const tab1=seite({daten:frei,speicher:db,locks}),tab2=seite({daten:frei,speicher:db,locks});
  await Promise.all([tab1.emit('DOMContentLoaded'),tab2.emit('DOMContentLoaded')]);
  await Promise.all([tab1.tick(),tab2.tick()]);await Promise.all([tab1.tick(),tab2.tick()]);
  assert.equal(tab1.schlaege+tab2.schlaege,1,'parallele Tabs, ein Signal');
  console.log('PASS: A19 – Gong auf Unterseiten, Berlin-Zeit, Schließung, Signalrhythmus, fehlende/Offline-Daten, Autoplay, Reload/Tabs und Speicherfehler');
};
if(require.main===module)module.exports().catch(e=>{console.error(e);process.exitCode=1;});
