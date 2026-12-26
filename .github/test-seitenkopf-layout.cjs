/* A25.2: Original-Kopfzeilen, Stylesheets und echte Titelanpassung.
   Ohne externe Dienste und sonstige Anwendungs-JS. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {pathToFileURL}=require('node:url');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studjo-seitenkopf-'));
const files=fs.readdirSync('.').filter(f=>f.endsWith('.html')&&!['index.html','termine.html'].includes(f)).concat(fs.readdirSync('spiele').filter(f=>f.endsWith('.html')&&!f.endsWith('-spiel.html')).map(f=>'spiele/'+f));
function fixture(file,i){
 const s=fs.readFileSync(file,'utf8'),head=s.slice(0,s.indexOf('</head>')),body=s.slice(s.indexOf('<body'));
 const styles=[...head.matchAll(/<style\b[^>]*>[\s\S]*?<\/style>|<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi)].map(m=>m[0]).filter(v=>!/^<link[^>]*href=["']https?:/i.test(v)).join('\n');
 const main=body.match(/<main\b[^>]*>/i)?.[0]||'<main>';
 const standard=body.match(/<div class="studjo-heading-shell"><div[^>]*>[\s\S]*?<\/div><\/div>/)?.[0];
 let fragment;
 if(standard)fragment=main+standard+'</main>';
 else if(file==='speiseplan-ansicht.html')fragment=body.match(/<div class="sp-header">[\s\S]*?(?=<div class="pdf-zoom-bar")/)[0].replace(/\s+hidden(?=\s*>)/g,'').replace('📄 Speiseplan</h1>','📄 Speiseplan – Übernächste Woche</h1>');
 else if(file==='offline.html')fragment=main+(body.match(/<h1[^>]*>[^<]*<\/h1>/)?.[0]||'')+'</main>';
 else {fragment=body.match(/<header\b[^>]*>[\s\S]*?<\/header>/)?.[0]; if(file.startsWith('learningapp-'))fragment+=main+body.match(/<h1[^>]*id="learningapp-titel"[^>]*>[\s\S]*?<\/h1>/)[0]+'</main>';}
 assert(fragment,file+' ohne Test-Kopfzeile');
 const base=pathToFileURL(path.resolve(path.dirname(file))+'/').href;
 const layoutScript=standard?'<script defer src="js/seitenkopf.js"></script>':'';
 if(standard)assert(s.includes('src="js/seitenkopf.js"'),file+' Anpassung fehlt');
 fs.writeFileSync(path.join(dir,i+'.html'),'<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><base href="'+base+'">'+styles+layoutScript+'</head>'+body.match(/<body[^>]*>/i)[0]+fragment+'</body></html>');
}
async function pruefe(files){
 const fehler=[];let anzahl=0;const mobil=[];
 const over=(a,b)=>a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1;
 const frame=document.querySelector('iframe');
 for(let i=0;i<files.length;i++){
  const file=files[i];await new Promise(r=>{frame.onload=r;frame.src=i+'.html';});
  const d=frame.contentDocument,w=frame.contentWindow;
  if(d.fonts)await d.fonts.ready;
  const row=d.querySelector('.studjo-page-heading,.studjo-compact-heading,.sp-header')||d.querySelector('header')||d.querySelector('main');
  if(!row){fehler.push(file+': keine Kopfzeile');continue;}
  const children=[...row.children].filter(e=>e.matches('h1,a,button,img,.sp-seiten-nav'));
  const titles=[...d.querySelectorAll('h1')];
  for(const width of [320,340,360,378,393,412,600,768,1024,1440]){
   frame.style.width=width+'px';frame.style.height=(width>=768?430:860)+'px';
   for(const font of [14,16,18,20,24,32]){
    d.documentElement.style.fontSize=font+'px';
    // Echte Anpassung auch bei Wechsel von Breite und Nutzer-Schriftgröße.
    w.dispatchEvent(new w.Event('resize'));anzahl++;
    const ctx=file+' '+width+'/'+font+': ',fail=(ok,msg)=>{if(!ok)fehler.push(ctx+msg);};
    const rect=e=>e.getBoundingClientRect();
    for(const e of new Set([row,...children,...titles])){
     const r=rect(e);if(!r.width||!r.height)continue;
     fail(r.left>=-1&&r.right<=w.innerWidth+1,e.className+' außerhalb '+r.left+'/'+r.right);
     fail(e.scrollWidth<=e.clientWidth+3,e.className+' horizontaler Überlauf '+e.scrollWidth+'/'+e.clientWidth);
    }
    for(let a=0;a<children.length;a++)for(let b=a+1;b<children.length;b++)fail(!over(rect(children[a]),rect(children[b])),children[a].className+' überlagert '+children[b].className);
    for(const el of row.querySelectorAll('.studjo-heading-back,.studjo-heading-info,.sp-header button,.sp-header a'))fail(rect(el).height>=43.5&&rect(el).width>=43.5,'Touchfläche zu klein '+el.textContent.trim());
    if(row.classList.contains('studjo-page-heading')){
     const inline=row.classList.contains('studjo-page-heading--inline');
     const title=titles[0],txt=title.querySelector('.studjo-heading-text'),icon=title.querySelector('.studjo-heading-icon');
     const back=row.querySelector('.studjo-heading-back'),info=row.querySelector('.studjo-heading-info');
     const compactLong=width<=680&&row.classList.contains('studjo-page-heading--long-title');
     fail(!!txt&&!!icon,'Symbol/Text-Spalten fehlen');
     if(txt&&icon){
      fail(rect(txt).left>=rect(icon).right-1,'Text überlagert Symbol');
      if(inline){
       const lh=parseFloat(w.getComputedStyle(txt).lineHeight),fs=parseFloat(w.getComputedStyle(title).fontSize);
       fail(rect(txt).height<=lh*(compactLong?3:2)+1,'Zu viele Textzeilen im oberen Raster');
       fail(fs>=font*(compactLong?.94:1.08)-0.1,'Titel zu stark verkleinert '+fs);
       fail(w.getComputedStyle(txt).hyphens==='none','Automatische Silbentrennung aktiv');
       const walker=d.createTreeWalker(txt,w.NodeFilter.SHOW_TEXT);
       for(let node=walker.nextNode();node;node=walker.nextNode())for(const word of node.textContent.matchAll(/[^\s]+/g)){
        const range=d.createRange();range.setStart(node,word.index);range.setEnd(node,word.index+word[0].length);
        fail(range.getClientRects().length===1,'Wort getrennt: '+word[0]);
       }
       fail(rect(txt).right<=rect(title).right+1&&txt.scrollWidth<=txt.clientWidth+1,'Text passt nicht vollständig in Titel');
      }else{
       fail(rect(title).top>=Math.max(rect(back).bottom,info?rect(info).bottom:0)-1&&rect(title).width>=rect(row).width-22,'Titel nicht unter den Buttons oder nicht volle Breite');
      }
      if(font===16&&width===393)mobil.push(file+': '+(inline?'oben':'unten')+' / '+w.getComputedStyle(title).fontSize);
      if(font===16&&[360,378,393,412].includes(width)&&['faq.html','wochenmotto.html','bildungsangebote.html'].includes(file)){
       fail(inline,'Beispielseite muss in die obere Mitte passen');
       if(file==='wochenmotto.html')fail(rect(txt).height<=parseFloat(w.getComputedStyle(txt).lineHeight)+1,'Wochenmotto nicht einzeilig');
      }
      // Explizite Nutzerabnahme: nicht nur allgemeine Überlaufprüfung.
      if(compactLong&&((font===16&&width>=320&&width<=412)||(font===18&&width>=360&&width<=412)))
       fail(inline,'Langer Titel muss bei üblicher Mobilbreite zwischen die Buttons passen');
      if(file==='bildungsangebote.html'&&width<=680&&font<=20){
       const lines=[...txt.querySelectorAll('.studjo-heading-line')];
       fail(lines.length===2,'Zwei definierte Schriftzeilen fehlen');
       if(lines.length===2){
        const boxes=lines.map(line=>{const r=d.createRange();r.selectNodeContents(line);return r.getBoundingClientRect();});
        fail(w.getComputedStyle(txt).textAlign==='right'&&Math.abs(rect(lines[0]).right-rect(lines[1]).right)<=.1&&Math.abs(boxes[0].right-boxes[1].right)<=2,'Textzeilen nicht rechtsbündig: '+JSON.stringify(boxes.map(r=>r.toJSON())));
        fail(boxes[0].left>=boxes[1].left+1,'Lernen nicht nach rechts eingerückt');
        fail(boxes[0].bottom<=boxes[1].top+1,'Textzeilen überlagern sich');
        fail(boxes[0].left>=rect(icon).right-1&&boxes[1].left>=rect(icon).right-1,'Text beginnt unter dem Emoji');
       }
      }
      if(compactLong&&font===16&&[320,340,360,378,412].includes(width))mobil.push(file+' '+width+': '+(inline?'oben':'unten')+' / '+w.getComputedStyle(title).fontSize);
      if(file==='wrfb.html'&&width===320&&font===32)fail(!inline,'Langer Titel bei stark vergrößerter Schrift muss volle Breite nutzen');
     }
    }
   }
  }
 }
 return {anzahl,fehler,mobil};
}
try{
 files.forEach(fixture);
 const fixturePath=path.join(dir,'layout.html');
 fs.writeFileSync(fixturePath,'<!doctype html><meta charset="utf-8"><iframe style="width:393px;height:860px;border:0"></iframe><script>('+pruefe.toString()+')('+JSON.stringify(files)+').then(r=>document.body.dataset.result=encodeURIComponent(JSON.stringify(r))).catch(e=>document.body.dataset.result=encodeURIComponent(JSON.stringify({fehler:[String(e.stack)]})));</script>');
 const chrome=[process.env.CHROME_BIN,'google-chrome','google-chrome-stable','chromium','chromium-browser'].filter(Boolean).find(c=>spawnSync(c,['--version'],{encoding:'utf8'}).status===0);
 assert(chrome,'Chromium/Chrome fehlt (CHROME_BIN kann gesetzt werden)');
 const proc=spawnSync(chrome,['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--allow-file-access-from-files','--window-size=1600,1000','--user-data-dir='+path.join(dir,'profile'),'--virtual-time-budget=30000','--dump-dom',pathToFileURL(fixturePath).href],{encoding:'utf8',timeout:90000,maxBuffer:8*1024*1024});
 assert.equal(proc.status,0,proc.error?.message||proc.stderr?.slice(-1500));
 const result=proc.stdout.match(/data-result="([^"]+)"/)?.[1];assert(result,'Browser hat kein Layoutergebnis geliefert');
 const r=JSON.parse(decodeURIComponent(result));console.log('Mobil 16px: '+(r.mobil||[]).join(' | '));assert.equal(r.fehler.length,0,r.fehler.slice(0,70).join('\n'));
 console.log('PASS: A25.2 – '+files.length+' Seiten, '+r.anzahl+' Layoutkombinationen (320–1440 px, 14–32 px Schrift)');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
