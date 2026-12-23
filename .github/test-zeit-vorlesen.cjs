/* A22 – echte Steuerung mit simulierten Browser-Speech-/Gong-APIs.
   Keine Stimmen, Netzabrufe oder Audio-Hardware im automatisierten Test. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function harness({unterstuetzt=true}={}){
  const element=()=>{
    const attribute=new Map(),listener={},klassen=new Set();
    return {textContent:'',title:'',style:{},attribute,listener,
      setAttribute:(a,v)=>attribute.set(a,String(v)),
      toggleAttribute:(a,v)=>v?attribute.set(a,''):attribute.delete(a),
      getAttribute:a=>attribute.get(a),hasAttribute:a=>attribute.has(a),
      addEventListener:(s,fn)=>listener[s]=fn,
      classList:{add:x=>klassen.add(x),remove:x=>klassen.delete(x),contains:x=>klassen.has(x)},
      click(){listener.click?.();}};
  };
  const dom=Object.fromEntries(['zk-vorlesen-btn','zk-vorlesen-meldung','zk-arbeit','zk-pause','btn-vorlesen'].map(x=>[x,element()]));
  const lesen=element();lesen.innerText='Vorhandene Seite';lesen.offsetParent={};lesen.closest=()=>null;
  const timer=[],history=[],docEvents={},winEvents=[];
  let signalfn,spielt=false,ansage={schluessel:'arbeit',abschnitte:[{phase:'jetzt',text:'Jetzt ist Arbeitszeit.'},{phase:'danach',text:'Danach ist Pause.'}]};
  const stimmen=[{lang:'de-DE',default:true,localService:false},{lang:'de-DE',localService:true},{lang:'en-US',localService:true}];
  const speech={
    current:null,speaking:false,paused:false,
    getVoices:()=>stimmen,
    speak(aussage){history.push(aussage);this.current=aussage;this.speaking=true;},
    cancel(){const a=this.current;this.current=null;this.speaking=false;a?.onerror?.();},
    resume(){this.paused=false;}
  };
  const doc={hidden:false,getElementById:id=>dom[id],querySelector:()=>({querySelectorAll:()=>[lesen]}),
    querySelectorAll:()=>[lesen],addEventListener:(key,fn)=>docEvents[key]=fn};
  const gong={spieltGerade:()=>spielt,aufSignal:fn=>signalfn=fn};
  class Aussage{constructor(text){this.text=text;}}
  const window={speechSynthesis: speech,SpeechSynthesisUtterance:Aussage,studjoGong:gong,
    addEventListener:(key,fn)=>winEvents[key]=fn};
  const setTimeoutMock=(fn,ms)=>{const t={fn,ms};timer.push(t);return t;};
  const ctx=vm.createContext({window,document:doc,navigator:{onLine:false},SpeechSynthesisUtterance:Aussage,
    setTimeout:setTimeoutMock,clearTimeout:t=>{if(t)t.abgebrochen=true;},console});
  vm.runInContext(fs.readFileSync('js/zeit-vorlesen.js','utf8'),ctx);
  // Dieselbe vorhandene Seitenlesesequenz und ihr tatsächlicher Abbruch-Hook.
  const a11y=fs.readFileSync('js/a11y.js','utf8');
  const start=a11y.indexOf('  let isSpeaking'),ende=a11y.indexOf('     7. TOAST',start);
  assert(start>=0&&ende>start);
  vm.runInContext(a11y.slice(start,a11y.lastIndexOf('  /*',ende)),ctx);
  const ctl=window.StudjoZeitVorlesen.einrichten(()=>ansage,{
    vorStart:()=>window.a11yVorlesenStoppen(),sprache:unterstuetzt?speech:null,Aussage:unterstuetzt?Aussage:null,gong});
  window.studjoZeitVorlesen=ctl;
  return {dom,speech,history,stimmen,timer,ctl,window,doc,docEvents,winEvents,
    setAnsage:a=>ansage=a,gongStart:()=>{spielt=true;signalfn();},gongEnde:()=>spielt=false,
    start(){speech.current?.onstart?.();},
    ende(){const a=speech.current;speech.current=null;speech.speaking=false;a?.onend?.();}};
}

module.exports=async function testZeitVorlesen(){
  const h=harness(),btn=h.dom['zk-vorlesen-btn'],a=h.dom['zk-arbeit'],b=h.dom['zk-pause'],info=h.dom['zk-vorlesen-meldung'];
  const steht=()=>assert.equal(btn.getAttribute('aria-pressed'),'false');
  btn.click();assert.equal(btn.getAttribute('aria-pressed'),'true');
  assert.equal(h.history.length,1);assert.equal(h.speech.current.voice,h.stimmen[1],'lokale deutsche Stimme bevorzugt');
  assert.equal(h.speech.current.lang,'de-DE');assert.equal(h.speech.current.rate,.88);
  h.start();assert(a.hasAttribute('data-zk-vorlesen'));assert(!b.hasAttribute('data-zk-vorlesen'));
  h.ende();h.start();assert(!a.hasAttribute('data-zk-vorlesen'));assert(b.hasAttribute('data-zk-vorlesen'));
  assert.equal(h.speech.current.text,'Danach ist Pause.');
  h.ende();steht();assert(!b.hasAttribute('data-zk-vorlesen'));assert.equal(h.history.length,2);

  btn.click();h.start();const alt=h.speech.current;
  btn.click();steht();assert(!a.hasAttribute('data-zk-vorlesen'));assert.equal(h.speech.current,null);
  btn.click();const neu=h.speech.current;alt.onend();alt.onerror();assert.equal(h.speech.current,neu,'alte Ereignisse stören neuen Lauf nicht');
  h.setAnsage({schluessel:'pause',abschnitte:[{phase:'jetzt',text:'Pause'},{phase:'danach',text:'Arbeitszeit'}]});
  h.ctl.pruefePhase();steht();assert.equal(h.speech.current,null);
  btn.click();h.start();assert.equal(h.speech.current.text,'Pause','frische Daten beim Klick');
  h.gongStart();steht();assert(info.textContent.includes('Gong'));assert.equal(h.speech.current,null);
  btn.click();steht();assert.equal(h.speech.current,null,'während Gong keine Ansage');
  h.gongEnde();btn.click();h.start();assert.equal(info.textContent,'');
  h.speech.current.onerror();steht();assert(info.textContent.includes('nicht möglich'));
  btn.click();const waechter=h.timer.filter(x=>x.ms===8000&&!x.abgebrochen).pop();assert(waechter);waechter.fn();steht();
  btn.click();h.doc.hidden=true;h.docEvents.visibilitychange();steht();h.doc.hidden=false;
  btn.click();h.winEvents.pagehide();steht();

  // H-Sequenz mitten in der 300-ms-Pause unterbrechen: kein verspätetes
  // Weitersprechen und keine Markierungsreste aus dem alten Leselauf.
  h.window.a11yVorlesen();h.start();h.ende();
  const verzoegert=h.timer.filter(x=>x.ms===300&&!x.abgebrochen).pop();assert(verzoegert);
  btn.click();const fokussiert=h.speech.current;verzoegert.fn();
  assert.equal(h.speech.current,fokussiert);assert.equal(h.dom['btn-vorlesen'].classList.contains('aktiv'),false);
  h.window.a11yVorlesen();steht();assert.equal(h.speech.current,null,'H stoppt Zeit-Ansage');
  h.window.a11yVorlesen();assert.equal(h.speech.current.text,'Vorhandene Seite');
  h.window.a11yVorlesenStoppen();
  // Nur der tatsächlich gesprochene Text wird korrigiert, nicht die
  // Quelldaten, die übrige Sprachausgabe oder Bestandteile anderer Wörter.
  const original='Studjo ist heute geschlossen. (STUDJO), studjo – Studjo-Terminal. Studjothek, Nichtstudjo, Studio.';
  const daten={schluessel:'geschlossen',abschnitte:[{phase:'jetzt',text:original},
    {phase:'danach',text:'Die Arbeit beginnt wieder am Mittwoch, dem sechsten Januar 2027, um acht Uhr.'}]};
  h.setAnsage(daten);btn.click();
  assert.equal(h.speech.current.text,'Studio ist heute geschlossen. (Studio), Studio – Studio-Terminal. Studjothek, Nichtstudjo, Studio.');
  assert.equal(daten.abschnitte[0].text,original,'Originaltext bleibt unverändert');
  assert.equal(h.speech.current.rate,.88);assert.equal(h.speech.current.voice,h.stimmen[1]);
  h.start();h.ende();h.start();
  assert.equal(h.speech.current.text,daten.abschnitte[1].text);
  h.ende();steht();
  console.log('PASS: A22.1 – Studjo nur als ganzes Wort in der gezielten Sprachausgabe ersetzt');
  const n=harness({unterstuetzt:false});n.dom['zk-vorlesen-btn'].click();
  assert(n.dom['zk-vorlesen-meldung'].textContent.includes('kann nicht vorlesen'));
  console.log('PASS: A22 – Sprachsteuerung, lokale Stimme, Stop/Fehler/Timeout, H-Koordination, Gong-Vorrang');
};
if(require.main===module)module.exports().catch(e=>{console.error(e);process.exitCode=1;});
