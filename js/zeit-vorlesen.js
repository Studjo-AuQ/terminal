/* A22 – kurze, bewusst ausgelöste Zeit-Orientierung. Nur Startseite.
   Text und Phasen kommen aus dem zentralen Betriebsstatus. */
(function(){
  'use strict';
  // A22.1: kleines Aussprachewörterbuch ausschließlich vor der Übergabe
  // an die Sprachausgabe. Ganze Wörter (auch neben Bindestrich/Zeichen),
  // inkl. Groß-/Kleinschreibung, niemals Teilwörter oder sichtbare Texte.
  const AUSSPRACHE=new Map([['studjo','Studio']]);
  function gesprochen(text){
    return text.replace(/[\p{L}\p{M}\p{N}_]+/gu,wort=>AUSSPRACHE.get(wort.toLowerCase())??wort);
  }
  function einrichten(leseDaten,{vorStart=()=>{},sprache=window.speechSynthesis,
      Aussage=window.SpeechSynthesisUtterance,gong=window.studjoGong}={}){
    const btn=document.getElementById('zk-vorlesen-btn');
    const meldung=document.getElementById('zk-vorlesen-meldung');
    const karten={jetzt:document.getElementById('zk-arbeit'),danach:document.getElementById('zk-pause')};
    let lauf=null,timer=null;
    const hinweis=text=>{meldung.textContent=text;};
    function markieren(phase){
      for(const [name,karte] of Object.entries(karten))
        karte.toggleAttribute('data-zk-vorlesen',name===phase);
    }
    function aktiv(an){
      btn.setAttribute('aria-pressed',String(an));
      btn.setAttribute('aria-label',an?'Zeit-Ansage stoppen':'Aktuelle Zeit und nächste Phase vorlesen');
      btn.title=an?'Zeit-Ansage stoppen':'Zeit vorlesen';
    }
    function beenden(abbrechen=false,text=''){
      if(!lauf)return false;
      lauf=null;
      clearTimeout(timer);
      markieren(null);aktiv(false);hinweis(text);
      if(abbrechen){try{sprache.cancel();}catch{}}
      return true;
    }
    function pruefePhase(){
      if(lauf&&leseDaten()?.schluessel!==lauf.schluessel)beenden(true);
      return Boolean(lauf);
    }
    function deutscheStimme(){
      const deutsch=(sprache.getVoices?.()||[]).filter(v=>/^de(?:[-_]|$)/i.test(v.lang));
      const lokal=deutsch.filter(v=>v.localService===true);
      return lokal.find(v=>v.default)||lokal.find(v=>/^de[-_]de$/i.test(v.lang))||lokal[0]||
        (navigator.onLine!==false?(deutsch.find(v=>v.default)||deutsch.find(v=>/^de[-_]de$/i.test(v.lang))||deutsch[0]):undefined);
    }
    function lesen(session,index){
      if(lauf!==session||!pruefePhase())return;
      if(index>=session.abschnitte.length){beenden();return;}
      if(gong?.spieltGerade?.()){beenden(true,'Der Gong ertönt. Tippe danach noch einmal auf das Ohr.');return;}
      const abschnitt=session.abschnitte[index];
      try{
        const sprachtext=gesprochen(abschnitt.text);
        const aussage=new Aussage(sprachtext);
        session.aussage=aussage;
        aussage.lang='de-DE';aussage.rate=.88;
        if(session.stimme)aussage.voice=session.stimme;
        const fehler=()=>{if(lauf===session&&session.aussage===aussage)beenden(true,'Vorlesen gerade nicht möglich. Die Angaben stehen auch auf der Zeitkachel.');};
        // Auch wenn ein Browser weder start/end noch error meldet, bleibt
        // der Schalter nicht dauerhaft aktiv. Spätere Events alter Läufe ignorieren.
        const waechter=ms=>{clearTimeout(timer);timer=setTimeout(fehler,ms);};
        aussage.onstart=()=>{
          if(lauf!==session||session.aussage!==aussage)return;
          markieren(abschnitt.phase);
          waechter(Math.max(20000,sprachtext.length*180));
        };
        aussage.onend=()=>{
          if(lauf!==session||session.aussage!==aussage)return;
          clearTimeout(timer);markieren(null);lesen(session,index+1);
        };
        aussage.onerror=fehler;
        waechter(8000);
        sprache.speak(aussage);
      }catch{beenden(true,'Vorlesen gerade nicht möglich. Die Angaben stehen auch auf der Zeitkachel.');}
    }
    function starten(){
      if(beenden(true))return;
      hinweis('');
      if(!sprache||typeof Aussage!=='function'){
        hinweis('Dieser Browser kann nicht vorlesen.');return;
      }
      if(gong?.spieltGerade?.()){
        hinweis('Der Gong ertönt. Tippe danach noch einmal auf das Ohr.');return;
      }
      const daten=leseDaten();
      if(!daten?.abschnitte?.length){hinweis('Die Zeit-Ansage ist gerade nicht verfügbar.');return;}
      try{
        const stimme=deutscheStimme();
        // Bei leeren/unvollständigen Stimmlisten (z. B. Android) darf
        // der Browser seine deutsche Standardstimme selbst auswählen.
        vorStart();
        sprache.cancel();
        if(sprache.paused)sprache.resume();
        lauf={...daten,stimme};
        aktiv(true);lesen(lauf,0);
      }catch{if(!beenden(true,'Vorlesen gerade nicht möglich.'))hinweis('Vorlesen gerade nicht möglich.');}
    }
    btn.addEventListener('click',starten);
    gong?.aufSignal?.(()=>beenden(true,'Der Gong ertönt. Tippe danach noch einmal auf das Ohr.'));
    window.addEventListener('pagehide',()=>beenden(true));
    document.addEventListener('visibilitychange',()=>{if(document.hidden)beenden(true);});
    return {stoppen:()=>beenden(true),pruefePhase};
  }
  window.StudjoZeitVorlesen={einrichten};
})();
