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
  const frei = {termine: [], schulferien: []};
  const winter = {termine: [{kategorie:'schliessungstage',von:'2026-12-23',bis:'2027-01-05',ort:'Winterferien'}],schulferien:[]};
  const schliessung = ort => ({termine:[{kategorie:'schliessungstage',von:'2027-01-06',bis:'2027-01-06',ort}],schulferien:[]});
  const faelle = [
    ['Vor der Arbeit','2027-01-06T07:59:00',frei],
    ['Arbeitszeit morgens','2027-01-06T08:00:00',frei],
    ['Pause','2027-01-06T10:00:00',frei],
    ['Vor Mittagspause','2027-01-06T11:00:00',frei],
    ['Mittagspause','2027-01-06T12:00:00',frei],
    ['Arbeitszeit nachmittags','2027-01-06T13:00:00',frei],
    ['Freizeit vor Betriebsferien','2026-12-22T20:50:00',winter],
    ['Winterferien','2026-12-23T09:00:00',winter],
    ['Feiertag','2027-05-06T09:00:00',frei],
    ['Wochenende','2027-01-09T09:00:00',frei],
    ['Daten fehlen','2027-01-06T09:00:00',null],
    ['Betriebsversammlung','2027-01-06T09:00:00',schliessung('Betriebsversammlung')],
    ['Extremwort','2027-01-06T09:00:00',schliessung('Betriebsstättenschließungsankündigung')]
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
      for(const [name,zeit,daten] of faelle) {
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

        for(const selector of ['.zk-datum-klein','.zk-uhr-klein','.zk-mini-heading','.zk-mini-countdown']) {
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
        for(const id of ['#zk-kalender-btn','#zk-gong-btn']) {
          const r=rect(id);
          if(r.width<43||r.height<43||r.left<w.left-1||r.right>w.right+1)fail('Touchfläche: '+id);
        }
      }
    }
  }
  if(!einspaltig||!zweispaltig)fehler.push('Beide Layoutmodi müssen geprüft werden');
  return {anzahl,einspaltig,zweispaltig,scrollFaelle:scrollFaelle.length,fehler};
}

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studjo-zeitkachel-'));
try {
  const fixture=path.join(dir,'layout.html');
  fs.writeFileSync(fixture, '<!doctype html><html lang="de"><head><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<link rel="stylesheet" href="'+url('css/style-index.css')+'"><style>'+style+'</style></head>'+
    '<body><div id="test-viewport"><main>'+widget+'</main></div>'+
    '<script src="'+url('js/feiertage.js')+'"></script><script src="'+url('js/betriebsstatus.js')+'"></script>'+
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
  console.log('PASS: A18.1 – '+r.anzahl+' Layoutfälle ('+r.einspaltig+' einspaltig, '+r.zweispaltig+
    ' zweispaltig); keine Worttrennung; '+r.scrollFaelle+' scrollbar dargestellte Extrembegriffe.');
} finally {
  fs.rmSync(dir,{recursive:true,force:true});
}
