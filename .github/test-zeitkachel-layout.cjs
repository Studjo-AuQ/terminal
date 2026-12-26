/* A18.1: echter Chromium-Layouttest mit Repository-CSS, Nunito Sans, HTML
   und unveränderter Betriebslogik. Keine npm-Installation oder Netzwerkabrufe.
   Aus dem Repo-Root: TZ=Europe/Berlin node .github/test-zeitkachel-layout.cjs */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');

const html = fs.readFileSync('index.html', 'utf8');
const style = html.match(/<style>([\s\S]*?)<\/style>/)?.[1];
const widget = html.slice(html.indexOf('<!-- ══ ZEITKACHEL'), html.indexOf('<script src="js/gong.js"'));
const setter = html.slice(html.indexOf('    function setPhase('), html.indexOf('    function update(){'));
assert(style && widget.includes('zk-phasen') && setter.includes('phase.info'), 'Test benötigt die echte Zeitkachel');
const url = p => pathToFileURL(path.resolve(p)).href;

async function pruefeLayout() {
  const fehler = [], scrollFaelle = [];
  let anzahl = 0, einspaltig = 0, zweispaltig = 0;
  const q = s => document.querySelector(s);
  const rect = s => q(s).getBoundingClientRect();
  const B = window.StudjoBetriebsstatus;
  let testAblauf;
  initTagesablauf(()=>setTagesablauf(testAblauf));
  const frei = {termine: [], schulferien: []};
  const winter = {termine: [{kategorie:'schliessungstage',von:'2026-12-23',bis:'2027-01-05',ort:'Winterferien'}],schulferien:[]};
  const schliessung = ort => ({termine:[{kategorie:'schliessungstage',von:'2027-01-06',bis:'2027-01-06',ort}],schulferien:[]});
  // Erwartete Segmente und Hinweis explizit vorgeben, nicht aus Modell ableiten.
  const faelle = [
    ['Vor der Arbeit','2027-01-06T07:59:00',frei,0],
    ['Arbeitszeit morgens','2027-01-06T08:00:00',frei,6],
    ['Hälfte Arbeitszeit','2027-01-06T09:00:00',frei,3],
    ['Restzeit 25 Minuten','2027-01-06T09:35:00',frei,2],
    ['6 Minuten vor Pause','2027-01-06T09:54:00',frei,1],
    ['5 Minuten vor Pause','2027-01-06T09:55:00',frei,1,'☕ Gleich ist Pause.'],
    ['Pause','2027-01-06T10:00:00',frei,6],
    ['5 Minuten vor Pausenende','2027-01-06T10:15:00',frei,2,'🛠️ Gleich geht die Arbeit weiter.'],
    ['Vor Mittagspause','2027-01-06T11:00:00',frei,4],
    ['5 Minuten vor Mittagspause','2027-01-06T11:55:00',frei,1,'🍽️ Gleich ist Mittagspause.'],
    ['Mittagspause','2027-01-06T12:00:00',frei,6],
    ['5 Minuten vor Mittagspausenende','2027-01-06T12:55:00',frei,1,'🛠️ Gleich geht die Arbeit weiter.'],
    ['Arbeitszeit nachmittags','2027-01-06T13:00:00',frei,6],
    ['5 Minuten vor Feierabend','2027-01-06T15:10:00',frei,1,'🏠 Gleich ist Feierabend.'],
    ['Feierabend','2027-01-06T15:15:00',frei,0],
    ['5 Minuten vor kurzem Feierabend','2027-01-08T14:40:00',frei,1,'🏠 Gleich ist Feierabend.'],
    ['Freizeit vor Betriebsferien','2026-12-22T20:50:00',winter,0],
    ['Winterferien','2026-12-23T09:00:00',winter,0],
    ['Feiertag','2027-05-06T09:00:00',frei,0],
    ['Wochenende','2027-01-09T09:00:00',frei,0],
    ['Daten fehlen','2027-01-06T09:00:00',null,0],
    ['Betriebsversammlung','2027-01-06T09:00:00',schliessung('Betriebsversammlung'),0],
    ['Extremwort','2027-01-06T09:00:00',schliessung('Betriebsstättenschließungsankündigung'),0]
  ];
  await Promise.all([document.fonts.load('800 16px "Nunito Sans"'),document.fonts.load('700 16px "Nunito Sans"')]);
  await document.fonts.ready;
  for (const weight of ['700','800']) {
    if (![...document.fonts].some(f=>f.family.replace(/["']/g,'')==='Nunito Sans' && f.weight===weight && f.status==='loaded')) {
      throw Error('Originalschrift nicht geladen: '+weight);
    }
  }
  for(const breite of [320,360,393,412,600,768,844,1024,1440]) {
    q('#test-viewport').style.width=breite+'px';
    for(const schrift of [16,20,24,32]) {
      document.documentElement.style.fontSize=schrift+'px';
      for(const [name,zeit,daten,segmente,hinweis=''] of faelle) {
        const d=new Date(zeit), p=B.arbeitsphase(d,daten);
        q('#zk-datum').textContent=d.toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
        q('#zk-uhr').textContent=d.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})+' Uhr';
        setPhase('zk-a','zk-arbeit',p.jetzt);
        setPhase('zk-p','zk-pause',p.danach);
        const a=rect('#zk-arbeit'),b=rect('#zk-pause'),w=rect('.zk-widget');
        const kontext=breite+'px / '+schrift+'px / '+name+': ';
        const fail=msg=>fehler.push(kontext+msg);
        anzahl++;
        if(Math.abs(a.top-b.top)<1) {
          zweispaltig++;
          if(a.width+1<19*schrift||b.width+1<19*schrift)fail('Zu schmale Spalten');
          if(a.right>b.left+1)fail('Karten überlappen');
        } else {
          einspaltig++;
          if(a.bottom>b.top+1)fail('Karten überlappen');
        }
        if(a.left<w.left-1||b.left<w.left-1||a.right>w.right+1||b.right>w.right+1)fail('Karte außerhalb der Zeitkachel');

        // A20: Sichtbarkeit, exakte Segmentzahl, Füllung, Geometrie und Reset.
        const balken=q('#zk-a-restzeit'), info=q('#zk-a-hinweis');
        if(balken.children.length!==6)fail('Nicht genau sechs Segmente');
        if(balken.hidden!==(segmente===0) || (getComputedStyle(balken).display==='none')!==(segmente===0))fail('Sichtbarkeit Restzeitbalken');
        if(balken.querySelectorAll('.zk-segment-voll').length!==segmente)fail('Falsche Restzeitfüllung');
        if(info.hidden!==!hinweis || (getComputedStyle(info).display==='none')!==!hinweis || info.textContent!==hinweis)fail('Falscher/alter Wechselhinweis');
        if(balken.getAttribute('aria-hidden')!=='true')fail('Visueller Balken stört Textansage');
        if(segmente){
          const bar=balken.getBoundingClientRect();
          if(bar.left<a.left-1||bar.right>a.right+1||bar.top<a.top-1||bar.bottom>a.bottom+1)fail('Balken außerhalb');
          [...balken.children].forEach((el,i)=>{
            const r=el.getBoundingClientRect(),c=getComputedStyle(el);
            if(r.width<=2||r.height<10||r.left<bar.left-1||r.right>bar.right+1)fail('Segment ohne Platz');
            if((c.backgroundColor===c.color)!==(i<segmente))fail('Füllung nicht sichtbar');
          });
        }
        if(hinweis){
          const r=info.getBoundingClientRect();
          if(r.left<a.left-1||r.right>a.right+1||r.top<a.top-1||r.bottom>a.bottom+1)fail('Hinweis außerhalb');
        }

        for(const selector of ['.zk-datum-klein','.zk-uhr-klein','.zk-mini-heading','.zk-mini-countdown','.zk-mini-hinweis']) {
          for(const el of document.querySelectorAll(selector)) {
            const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
            let n;
            while((n=walker.nextNode())) {
              for(const m of n.textContent.matchAll(/\S+/g)) {
                const range=document.createRange();
                range.setStart(n,m.index); range.setEnd(n,m.index+m[0].length);
                const boxes=[...range.getClientRects()].filter(r=>r.width>0);
                if(boxes.length>1)fail('Wort getrennt: '+m[0]);
                for(const box of boxes) {
                  const card=el.closest('.zk-mini');
                  const bound=(card||q('.zk-kopf')).getBoundingClientRect();
                  if(box.left<bound.left-1)fail('Text links außerhalb: '+m[0]);
                  if(box.right>bound.right+1) {
                    // Mathematisch unvermeidbare Ausnahme: einzelner, frei gepflegter
                    // Begriff länger als die gesamte Karte. Horizontal scrollbar, nie getrennt.
                    const custom=selector==='.zk-mini-countdown' &&
                      (name==='Extremwort'||(name==='Betriebsversammlung'&&schrift>16));
                    if(custom && card && card.scrollWidth>card.clientWidth &&
                      getComputedStyle(card).overflowX==='auto' &&
                      box.right<=bound.left+card.scrollWidth+1) {
                      scrollFaelle.push(kontext+m[0]);
                    } else fail('Text außerhalb: '+m[0]);
                  }
                }
              }
            }
          }
        }
        for(const id of ['#zk-kalender-btn','#zk-tagesablauf-btn','#zk-gong-btn','#zk-vorlesen-btn']) {
          const r=rect(id);
          if(r.width<43||r.height<43||r.left<w.left-1||r.right>w.right+1)fail('Touchfläche: '+id);
        }
        // A21: echte Schaltfläche und echte DOM-Renderfunktion, kein Popup.
        const panel=q('#zk-tagesablauf'),schalter=q('#zk-tagesablauf-btn'),gruppe=q('.zk-bedienelemente');
        if(!panel.hidden||getComputedStyle(panel).display!=='none'||schalter.getAttribute('aria-expanded')!=='false')fail('Tagesablauf nicht eingeklappt');
        if([...gruppe.children].map(x=>x.id).join(',')!=='zk-kalender-btn,zk-tagesablauf-btn,zk-gong-btn,zk-vorlesen-btn')fail('Reihenfolge der Rundbuttons');
        testAblauf=B.tagesablauf(d,daten,p);
        schalter.focus();schalter.click();
        if(panel.hidden||getComputedStyle(panel).display==='none'||schalter.getAttribute('aria-expanded')!=='true')fail('Tagesablauf öffnet nicht');
        if(document.activeElement!==schalter)fail('Fokus verloren');
        const panelRect=panel.getBoundingClientRect(),widgetRect=rect('.zk-widget');
        if(panelRect.top<rect('.zk-kopf').bottom-1||panelRect.right>widgetRect.right+1)fail('Tagesablauf außerhalb/überlappend');
        const zeilen=[...q('#zk-ablauf-liste').children];
        const erwartung=[...testAblauf.zeilen];
        if(!erwartung.some(z=>z.zustand==='jetzt'))erwartung.unshift({zustand:'jetzt',ausserhalb:true});
        if(!erwartung.some(z=>z.zustand==='danach'))erwartung.push({zustand:'danach',ausserhalb:true});
        if(zeilen.length!==erwartung.length)fail('Falsche Anzahl Tagesphasen');
        if(!q('.zk-phasen').hidden||getComputedStyle(q('.zk-phasen')).display!=='none')fail('Kompaktansicht nicht ausgeblendet');
        if(zeilen.filter(z=>z.getAttribute('aria-current')==='step').length!==1)fail('Aktuelle Phase nicht eindeutig markiert');
        if(panel.querySelectorAll('#zk-arbeit').length!==1||panel.querySelectorAll('#zk-pause').length!==1)fail('Jetzt/Danach nicht integriert');
        if(q('#zk-a-restzeit').hidden!==(segmente===0)||q('#zk-a-restzeit .zk-segment-voll')===null&&segmente>0)fail('Restzeit beim Öffnen verloren');
        zeilen.forEach((z,i)=>{
          const r=z.getBoundingClientRect(),e=erwartung[i];
          if(!e){fail('Zusätzliche Zeile');return;}
          if(r.left<panelRect.left-1||r.right>panelRect.right+1||r.bottom>panelRect.bottom+1)fail('Tageszeile außerhalb');
          if(e.zustand==='jetzt'||e.zustand==='danach'){
            const aktuell=e.zustand==='jetzt',prefix=aktuell?'zk-a':'zk-p';
            const karte=z.querySelector(aktuell?'#zk-arbeit':'#zk-pause');
            if(!karte||q('#'+prefix+'-status').textContent!==(aktuell?p.jetzt.status:p.danach.status))fail('Falsche integrierte Karte');
            const zeitraum=q('#'+prefix+'-zeit'),sollZeitraum=!e.ausserhalb&&!(aktuell&&e.status==='Feierabend');
            if(zeitraum.hidden===sollZeitraum||sollZeitraum&&zeitraum.textContent!==e.zeit)fail('Zeitraum fehlt/falsch');
            if(q('#'+prefix+'-countdown').hidden!==(!aktuell&&sollZeitraum))fail('Countdown doppelt/fehlt');
          }else{
            if(z.querySelector('.zk-ablauf-name')?.textContent!==e.status)fail('Falsche Tagesphase');
            if(z.querySelector('.zk-ablauf-symbol')?.textContent!==e.icon)fail('Falsches Symbol');
            const c=getComputedStyle(z);
            if(e.zustand==='vorbei'){
              if(z.querySelector('.zk-ablauf-marker')?.textContent!=='Vorbei'||c.opacity!=='1'||Number(getComputedStyle(z.querySelector('.zk-ablauf-symbol')).opacity)>=1)fail('Vergangene Phase nicht dezent, lesbar und textlich markiert');
              function luminanz(rgb){
                const a=rgb.match(/\d+/g).slice(0,3).map(n=>Number(n)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
                return a[0]*.2126+a[1]*.7152+a[2]*.0722;
              }
              const l=[luminanz(c.color),luminanz(c.backgroundColor)].sort((a,b)=>a-b);
              if((l[1]+.05)/(l[0]+.05)<4.5)fail('Vergangene Phase zu kontrastarm');
            }else if(Number(getComputedStyle(z.querySelector('.zk-ablauf-symbol')).opacity)!==1)fail('Zukünftiges Symbol verblasst');
          }
        });
        // Auch im aufgeklappten Teil kein Wortumbruch innerhalb normaler Worte.
        for(const el of panel.querySelectorAll('.zk-ablauf-titel,.zk-ablauf-zeit,.zk-ablauf-name,.zk-ablauf-marker,.zk-mini-heading,.zk-mini-countdown,.zk-mini-zeit,.zk-mini-hinweis')){
          if(el.closest('[hidden]'))continue;
          const bound=(el.closest('.zk-ablauf-zeile,.zk-mini')||panel).getBoundingClientRect();
          const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let n;
          while((n=walker.nextNode()))for(const m of n.textContent.matchAll(/\S+/g)){
            const range=document.createRange();range.setStart(n,m.index);range.setEnd(n,m.index+m[0].length);
            const boxes=[...range.getClientRects()].filter(r=>r.width>0);
            if(boxes.length>1)fail('Wort im Tagesablauf getrennt: '+m[0]);
            for(const r of boxes){
              const scroll=el.closest('.zk-mini');
              const custom=name==='Extremwort'||(name==='Betriebsversammlung'&&schrift>16);
              if(r.left<bound.left-1||r.right>bound.right+1&&!(custom&&scroll&&scroll.scrollWidth>scroll.clientWidth&&r.right<=bound.left+scroll.scrollWidth+1))fail('Tagesablauf Text außerhalb: '+m[0]);
            }
          }
        }
        // Unveränderter Ablauf bleibt im DOM; Änderung im offenen Zustand
        // muss sich ohne erneutes Öffnen durchsetzen.
        const erste=zeilen[0];
        setTagesablauf(testAblauf);
        if(erste&&q('#zk-ablauf-liste').firstElementChild!==erste)fail('Unnötiger Neuaufbau Tagesablauf');
        const wechselDatum=new Date('2027-01-06T10:00:00'),wechselPhase=B.arbeitsphase(wechselDatum,frei);
        setPhase('zk-a','zk-arbeit',wechselPhase.jetzt);setPhase('zk-p','zk-pause',wechselPhase.danach);
        setTagesablauf(B.tagesablauf(wechselDatum,frei,wechselPhase));
        if(q('#zk-ablauf-liste [aria-current="step"] #zk-a-status')?.textContent!=='Pause')fail('Offener Tagesablauf aktualisiert nicht');
        schalter.click();
        if(!panel.hidden||getComputedStyle(panel).display!=='none'||schalter.getAttribute('aria-expanded')!=='false')fail('Tagesablauf schließt nicht');
        if(q('.zk-phasen').hidden||q('.zk-phasen #zk-arbeit')===null||q('.zk-phasen #zk-pause')===null||!q('#zk-a-zeit').hidden||!q('#zk-p-zeit').hidden||q('#zk-p-countdown').hidden)fail('Kompaktansicht nicht vollständig wiederhergestellt');
        // Der echte vierte Ohr-Button bleibt neben Uhr/Kalender/Plan/Gong
        // in einer Zeile bei normaler Schrift, auch ab 320 Pixeln.
        if(name==='Arbeitszeit morgens'){
          const wr=rect('.zk-widget'),u=rect('#zk-uhr');
          for(const btn of gruppe.children){
            const r=btn.getBoundingClientRect();
            if(r.width<43||r.height<43||r.left<wr.left-1||r.right>wr.right+1)fail('Vierter Rundbutton: Touchfläche/Überlauf');
            if(schrift===16&&Math.abs((r.top+r.bottom)/2-(u.top+u.bottom)/2)>2)fail('Vierter Rundbutton passt nicht neben die Uhr ('+rect('.zk-uhr-zeile').width+'px Zeile, '+u.width+'px Uhr, '+rect('.zk-bedienelemente').width+'px Gruppe, '+getComputedStyle(q('#zk-uhr')).fontSize+')');
          }
          if(schrift===16&&breite>=600&&getComputedStyle(q('#zk-uhr')).fontSize!=='22.4px')fail('Uhr auf großem Bildschirm verkleinert');
        }
      }
    }
  }
  // A22: reales Click-Verhalten und gelbe Markierung an Originalkarten,
  // auch beim Ausklappen während der Ansage. Nur Audio wird simuliert.
  q('#test-viewport').style.width='393px';
  document.documentElement.style.fontSize='16px';
  const d=new Date('2027-01-06T11:35:00'),p=B.arbeitsphase(d,frei);
  let aktuell=null,ansageDatum=d,ansageDaten=frei;
  const sprache={getVoices:()=>[],speak(a){aktuell=a;a.onstart();},cancel(){aktuell=null;}};
  const ctl=window.StudjoZeitVorlesen.einrichten(()=>B.zeitAnsage(ansageDatum,ansageDaten),{sprache,Aussage:class{constructor(t){this.text=t;}},gong:null});
  const ohr=q('#zk-vorlesen-btn'),schalter=q('#zk-tagesablauf-btn');
  await ohr.querySelector('img').decode();
  if(!ohr.querySelector('img').naturalWidth)fehler.push('Ohrbild nicht geladen');
  setPhase('zk-a','zk-arbeit',p.jetzt);setPhase('zk-p','zk-pause',p.danach);
  testAblauf=B.tagesablauf(d,frei,p);
  ohr.focus();ohr.click();
  if(ohr.getAttribute('aria-pressed')!=='true'||document.activeElement!==ohr||getComputedStyle(q('#zk-arbeit')).backgroundColor!=='rgb(255, 243, 160)')fehler.push('Aktuelle Phase nicht gelb/Start nicht fokussiert');
  if(aktuell?.text!=='Jetzt ist Arbeitszeit. Noch 25 Minuten. Das dauert noch eine Weile.')fehler.push('Falscher Ansagetext');
  schalter.click();
  if(!q('#zk-tagesablauf #zk-arbeit')?.hasAttribute('data-zk-vorlesen'))fehler.push('Markierung beim Ausklappen verloren');
  aktuell.onend();
  if(aktuell?.text!=='Danach ist Mittagspause.'||!q('#zk-pause').hasAttribute('data-zk-vorlesen')||q('#zk-arbeit').hasAttribute('data-zk-vorlesen'))fehler.push('Nächste Phase nicht korrekt hervorgehoben');
  schalter.click();
  if(!q('.zk-phasen #zk-pause')?.hasAttribute('data-zk-vorlesen'))fehler.push('Markierung beim Einklappen verloren');
  ohr.click();
  if(ohr.getAttribute('aria-pressed')!=='false'||q('[data-zk-vorlesen]')||aktuell)fehler.push('Abbruch beseitigt Markierung nicht');
  // A22.1: der tatsächliche geschlossene Tag aus der Zeitlogik;
  // Browser erhält die Aussprache, die Originalkarte behält die Marke.
  ansageDatum=new Date('2026-12-23T09:00:00');ansageDaten=winter;
  const geschlossen=B.arbeitsphase(ansageDatum,ansageDaten);
  setPhase('zk-a','zk-arbeit',geschlossen.jetzt);setPhase('zk-p','zk-pause',geschlossen.danach);
  ohr.click();
  if(aktuell?.text!=='Studio ist heute geschlossen. Es sind Winterferien.'||q('#zk-a-status').textContent!=='Studjo geschlossen')fehler.push('Aussprachekorrektur nicht auf Sprachtext beschränkt');
  aktuell.onend();
  if(aktuell?.text!=='Die Arbeit beginnt wieder am Mittwoch, dem sechsten Januar 2027, um acht Uhr.')fehler.push('Datumsansage falsch');
  aktuell.onend();
  if(ohr.getAttribute('aria-pressed')!=='false'||q('[data-zk-vorlesen]'))fehler.push('Ansageende setzt Zustand nicht zurück');
  ctl.stoppen();
  if(!einspaltig||!zweispaltig)fehler.push('Beide Layoutmodi müssen geprüft werden');
  return {anzahl,einspaltig,zweispaltig,scrollFaelle:scrollFaelle.length,fehler};
}

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studjo-zeitkachel-'));
try {
  const fixture=path.join(dir,'layout.html');
  fs.writeFileSync(fixture, '<!doctype html><html lang="de"><head><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<link rel="stylesheet" href="'+url('css/style-index.css')+'"><style>'+style+'</style></head>'+
    '<body><div id="test-viewport"><main>'+widget.replace('src="img/zuhoeren.jpg"','src="'+url('img/zuhoeren.jpg')+'"')+'</main></div>'+
    '<script src="'+url('js/feiertage.js')+'"></script><script src="'+url('js/betriebsstatus.js')+'"></script><script src="'+url('js/zeit-vorlesen.js')+'"></script>'+
    '<script>'+setter+';('+pruefeLayout.toString()+')().then(r=>document.body.dataset.result=encodeURIComponent(JSON.stringify(r)))'+
    '.catch(e=>document.body.dataset.result=encodeURIComponent(JSON.stringify({fehler:[String(e)]})));</script></body></html>');
  const kandidaten=[process.env.CHROME_BIN,'google-chrome','google-chrome-stable','chromium','chromium-browser'].filter(Boolean);
  const chrome=kandidaten.find(c=>spawnSync(c,['--version'],{encoding:'utf8'}).status===0);
  assert(chrome,'Chromium/Chrome fehlt (CHROME_BIN kann gesetzt werden)');
  const proc=spawnSync(chrome,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage',
    '--disable-background-networking','--allow-file-access-from-files','--window-size=1600,900',
    '--user-data-dir='+path.join(dir,'profile'),'--virtual-time-budget=12000','--dump-dom',pathToFileURL(fixture).href],
    {encoding:'utf8',timeout:45000,maxBuffer:4*1024*1024});
  assert.equal(proc.status,0,proc.error?.message||proc.stderr?.slice(-1500));
  const result=proc.stdout.match(/data-result="([^"]+)"/)?.[1];
  assert(result,'Browser hat kein Layoutergebnis geliefert');
  const r=JSON.parse(decodeURIComponent(result));
  assert.equal(r.fehler.length,0,r.fehler.slice(0,30).join('\n'));
  console.log('PASS: A18.1/A20/A21.1/A22/A22.1 – '+r.anzahl+' Layoutfälle ('+r.einspaltig+' einspaltig, '+r.zweispaltig+
    ' zweispaltig); keine Worttrennung; '+r.scrollFaelle+' scrollbar dargestellte Extrembegriffe.');
} finally {
  fs.rmSync(dir,{recursive:true,force:true});
}

// A24: zweite echte Browserprüfung im bestehenden PR-Layouttest.
require('./test-termine-layout.cjs');

// A25: gemeinsame Seitenkopf-Regeln und Sonderansichten.
require("./test-seitenkopf-layout.cjs");
