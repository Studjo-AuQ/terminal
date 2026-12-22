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
  console,
  fetch: async url => ({
    ok: true, json: async () => {
      if (url.startsWith('data/termine.json?')) return termine;
      if (url.startsWith('data/speiseplan-kurz.json?')) return meals;
      throw new Error('Unerwarteter Abruf: ' + url);
    }
  })
});
const read = path => fs.readFileSync(path, 'utf8');
for (const path of ['js/feiertage.js','js/betriebsstatus.js','js/kalender.js']) {
  vm.runInContext(read(path), context, {filename:path});
}
// Ausschließlich im Test die privaten Regeln des zweiten IIFE erreichbar machen.
// A15: tatsächliche Pflegezentrale-Regeln und Sammelaktion isoliert prüfen.
const pflegeHtml=read('pflegezentrale.html');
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

const code = read('js/kacheln.js');
const end = code.lastIndexOf('})();');
assert(end > 0);
vm.runInContext(code.slice(0,end) +
  'window.testRegeln = {essensZieldatum,kandidatTerminUndBesonderes,kandidatEssen,wetterHeutigePrognose,wetterPrognoseDatum,wetterStandDatum};\n' +
  code.slice(end), context, {filename:'js/kacheln.js'});
const F = context.window.StudjoFeiertage;
const C = context.window.StudjoKalender;
const B = context.window.StudjoBetriebsstatus;
const R = context.window.testRegeln;
const day = (s, h=12, m=0) => {
  const [y,mo,d] = s.split('-').map(Number);
  return new Date(y,mo-1,d,h,m);
};
const iso = d => F.datumSchluessel(d);
(async () => {
  await C.datenBereit(true);
  const betriebsferien={termine:[{kategorie:'schliessungstage',von:'2026-12-23',bis:'2027-01-05',ort:'Betriebsferien'}],schulferien:[]};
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
    const info=await R.kandidatTerminUndBesonderes(now,now);
    assert.equal(Boolean(await R.kandidatEssen(now,info)),wanted,d+' '+h+':'+m);
  }
  assert.equal((await R.kandidatTerminUndBesonderes(day('2027-01-04'),day('2027-01-04'))).besonderes,null);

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
  console.log('PASS: Feiertage, Brückentage, Schließungen, Schulferien, Essenszeiten und Wetter-Jahreswechsel');
})().catch(err=>{console.error(err);process.exitCode=1;});
