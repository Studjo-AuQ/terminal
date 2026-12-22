import * as pdfjsLib from '../pdfjs/pdf.min.mjs';
import { erstellePdfRenderer, pdfInnenBreite, pdfZoomSteuerung } from './pdf-ansicht.js';
pdfjsLib.GlobalWorkerOptions.workerSrc = './pdfjs/pdf.worker.min.mjs';

const ORDNER = 'speiseplaene/';
const TITEL  = ['Aktuelle Woche', 'Nächste Woche', 'In 2 Wochen'];
const WOCHENTAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'];

function getISOWocheJahr(datum) {
    const d = new Date(Date.UTC(datum.getFullYear(), datum.getMonth(), datum.getDate()));
    const wochentag = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - wochentag + 3);
    const isoJahr = d.getUTCFullYear();
    const jahresStart = new Date(Date.UTC(isoJahr, 0, 4));
    const startWochentag = (jahresStart.getUTCDay() + 6) % 7;
    jahresStart.setUTCDate(jahresStart.getUTCDate() - startWochentag + 3);
    const wocheMs = 7 * 24 * 60 * 60 * 1000;
    const woche = 1 + Math.round((d - jahresStart) / wocheMs);
    return { jahr: isoJahr, woche: woche };
}

function kandidatenFuerDatum(datum) {
    const { jahr, woche } = getISOWocheJahr(datum);
    const woche2 = String(woche).padStart(2, '0');
    return [
        ORDNER + 'speiseplan_' + jahr + '-KW' + woche2 + '.pdf',
        ORDNER + 'Speiseplan_' + jahr + '-KW' + woche2 + '.pdf',
        ORDNER + 'speiseplan_' + jahr + '-KW' + woche + '.pdf',
        ORDNER + 'Speiseplan_' + jahr + '-KW' + woche + '.pdf',
    ];
}

const B = window.StudjoBetriebsstatus;
let betriebsdaten=null;
function wochenBasisDatum() {
    const jetzt = B?.jetzt() || new Date();
    if (jetzt.getDay() === 1 && jetzt.getHours() < 7) {
        const zurueck = new Date(jetzt);
        zurueck.setDate(zurueck.getDate() - 3);
        return zurueck;
    }
    return jetzt;
}

function effektiverTag() {
    const tag=B?.essen(B.jetzt(),betriebsdaten,{montagVor7:true});
    return tag?.status==='geoeffnet' ? tag : null;
}

function basisDatumFuerOffset(offsetWochen) {
    const datum = new Date(wochenBasisDatum());
    datum.setDate(datum.getDate() + offsetWochen * 7);
    return datum;
}

async function findeDatei(kandidaten) {
    for (const pfad of kandidaten) {
        try {
            const antwort = await fetch(pfad, { method: 'HEAD' });
            if (antwort.ok) return pfad;
        } catch (e) {}
    }
    return null;
}

function findeHorizontaleLinien(canvas, schwelle = 0.5, dunkelWert = 130) {
    const ctx = canvas.getContext('2d');
    const { width, height } = canvas;
    const bild = ctx.getImageData(0, 0, width, height).data;

    const kandidaten = [];
    for (let y = 0; y < height; y++) {
        let dunkleAnzahl = 0;
        for (let x = 0; x < width; x += 2) {
            const idx = (y * width + x) * 4;
            const grau = (bild[idx] + bild[idx + 1] + bild[idx + 2]) / 3;
            if (grau < dunkelWert) dunkleAnzahl++;
        }
        if (dunkleAnzahl > (width / 2) * schwelle) kandidaten.push(y);
    }

    const gruppen = [];
    kandidaten.forEach(pos => {
        const letzte = gruppen[gruppen.length - 1];
        if (letzte && pos - letzte[letzte.length - 1] <= 10) letzte.push(pos);
        else gruppen.push([pos]);
    });
    return gruppen.map(g => Math.round(g.reduce((a, b) => a + b, 0) / g.length));
}

const params = new URLSearchParams(window.location.search);
let offset = parseInt(params.get('woche'), 10);
if (isNaN(offset) || offset < 0 || offset > 2) offset = 0;

document.getElementById('sp-titel').textContent =
    '📄 Speiseplan – ' + (TITEL[offset] || 'Aktuelle Woche');

const ladeEl       = document.getElementById('sp-lade');
const fehlerEl     = document.getElementById('sp-fehler');
const canvasWrap   = document.getElementById('sp-canvas-wrap');
const canvas       = document.getElementById('sp-canvas');
const srHinweisEl  = document.getElementById('sp-sr-hinweis');
const navEl        = document.getElementById('sp-seiten-nav');
const btnPrev      = document.getElementById('sp-btn-prev');
const btnNext      = document.getElementById('sp-btn-next');
const seitenInfo   = document.getElementById('sp-seiten-info');
const bildLink     = document.getElementById('sp-bild-link');

let pdfDokument   = null;
let aktuelleSeite = 1;
let gewuenschteSeite = 1;
let ladeGeneration = 0;
const renderer = erstellePdfRenderer(canvas);
const analyseCache = new WeakMap();
const zoom = pdfZoomSteuerung(() => { if (pdfDokument) renderSeite(gewuenschteSeite).catch(zeigeRenderFehler); });
function zeigeRenderFehler(fehler) {
    console.error('PDF-Darstellungsfehler:', fehler);
    const status = document.getElementById('pdf-render-status');
    if (status) status.textContent = 'Ansicht nicht aktualisiert. Bitte erneut versuchen.';
    if (!canvas.width || canvasWrap.hidden) {
        fehlerEl.querySelector('p').textContent = 'Der Speiseplan konnte nicht angezeigt werden.';
        fehlerEl.hidden = false;
    }
}

function aktualisiereBildLink() {
    if (!bildLink || !pdfDokument || pdfDokument.numPages < 2) {
        if (bildLink) bildLink.hidden = true;
        return;
    }

    bildLink.hidden = false;
    const istBildseite = aktuelleSeite === 2;
    bildLink.classList.toggle('aktiv', istBildseite);
    bildLink.setAttribute('aria-pressed', istBildseite ? 'true' : 'false');
    bildLink.setAttribute(
        'aria-label',
        istBildseite
            ? 'Bebilderte Darstellung auf Seite 2 ist geöffnet'
            : 'Zur bebilderten Darstellung auf Seite 2 wechseln'
    );
}

async function renderSeite(nummer) {
    if (!pdfDokument) return;
    gewuenschteSeite = nummer;
    const ergebnis = await renderer.render(pdfDokument, nummer, {
        breite: Math.min(pdfInnenBreite(canvasWrap), 1400),
        zoom: zoom.faktor(),
        zusatz: nummer === 1 && offset === 0 ? async (seite, ziel, groesse) => {
            try { return await zeichneTagesRahmen(seite, ziel, groesse); }
            catch (fehler) {
                console.warn('Tages-Rahmen konnte nicht gezeichnet werden:', fehler);
                return '';
            }
        } : null
    });
    if (!ergebnis) return;
    const status = document.getElementById('pdf-render-status');
    if (status) status.textContent = '';
    srHinweisEl.textContent = ergebnis.hinweis || '';
    aktuelleSeite = nummer;
    seitenInfo.textContent = 'Seite ' + nummer + ' von ' + pdfDokument.numPages;
    btnPrev.disabled = nummer <= 1;
    btnNext.disabled = nummer >= pdfDokument.numPages;
    aktualisiereBildLink();
}

async function analysiereTagesLinien(seite) {
    if (!analyseCache.has(seite)) {
        const job = (async () => {
            const basis = seite.getViewport({ scale: 1 });
            const view = seite.getViewport({ scale: 1754 / basis.width });
            const analyse = document.createElement('canvas');
            analyse.width = view.width;
            analyse.height = view.height;
            try {
                await seite.render({ canvasContext: analyse.getContext('2d'), viewport: view }).promise;
                return { linien: findeHorizontaleLinien(analyse), hoehe: analyse.height };
            } finally { analyse.width = 0; analyse.height = 0; }
        })();
        analyseCache.set(seite, job);
        job.catch(() => analyseCache.delete(seite));
    }
    return analyseCache.get(seite);
}

async function zeichneTagesRahmen(seite, ziel, groesse) {
    const tag = effektiverTag();
    if (tag === null) return '';
    const { wochentagIndex } = tag;
    const { linien, hoehe } = await analysiereTagesLinien(seite);
    if (effektiverTag()?.ziel.toDateString() !== tag.ziel.toDateString()) return '';
    if (linien.length < 7) return '';
    const startY = linien[1 + wochentagIndex], endeY = linien[2 + wochentagIndex];
    if (startY === undefined || endeY === undefined) return '';
    const skala = ziel.height / hoehe;
    const rand = Math.max(2, 6 * ziel.width / groesse.cssBreite);
    const ctx = ziel.getContext('2d');
    ctx.save(); ctx.strokeStyle = '#2e7d32'; ctx.lineWidth = rand;
    const h = (endeY - startY) * skala - rand;
    if (h > 0) ctx.strokeRect(rand, startY * skala + rand / 2, ziel.width - rand * 2, h);
    ctx.restore();
    return tag.label + ': ' + WOCHENTAGE[wochentagIndex] + '. Die entsprechende Zeile ist auf dem Speiseplan grün umrandet.';
}

function wechselSeite(richtung) {
    const ziel = gewuenschteSeite + richtung;
    if (pdfDokument && ziel >= 1 && ziel <= pdfDokument.numPages) renderSeite(ziel).catch(zeigeRenderFehler);
}

btnPrev.addEventListener('click', () => wechselSeite(-1));
btnNext.addEventListener('click', () => wechselSeite(1));

bildLink.addEventListener('click', () => {
    if (!pdfDokument || pdfDokument.numPages < 2) return;
    if (gewuenschteSeite !== 2) renderSeite(2).catch(zeigeRenderFehler);
});

let resizeTimer;
window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (pdfDokument) renderSeite(gewuenschteSeite).catch(zeigeRenderFehler); }, 300);
});

async function start() {
    const generation = ++ladeGeneration;
    renderer.abbrechen();
    zoom.bereit(false);
    const vorherigesDokument = pdfDokument;
    pdfDokument = null;
    if (vorherigesDokument) vorherigesDokument.destroy().catch(() => {});
    let stufe = 'Datei suchen';
    try {
        const pfad = await findeDatei(kandidatenFuerDatum(basisDatumFuerOffset(offset)));

        if (generation !== ladeGeneration) return;
        if (!pfad) {
            ladeEl.hidden = true;
            canvasWrap.hidden = true;
            navEl.hidden = true;
            bildLink.hidden = true;
            fehlerEl.querySelector('p').innerHTML =
                'Dieser Speiseplan ist noch nicht veröffentlicht.<br>' +
                '<small>Erwartete Datei: ' + kandidatenFuerDatum(basisDatumFuerOffset(offset))[0] + '</small>';
            fehlerEl.hidden = false;
            return;
        }

        stufe = 'PDF laden';
        const dokument = await pdfjsLib.getDocument({ url: pfad, disableRange: true }).promise;
        if (generation !== ladeGeneration) { await dokument.destroy(); return; }
        pdfDokument = dokument;

        ladeEl.hidden = true;
        fehlerEl.hidden = true;
        canvasWrap.hidden = false;
        navEl.hidden = (pdfDokument.numPages <= 1);
        aktualisiereBildLink();

        stufe = 'Seite anzeigen';
        await renderSeite(1);
        if (generation === ladeGeneration) zoom.bereit(true);

    } catch (fehler) {
        if (generation !== ladeGeneration) return;
        console.error('Fehler beim Anzeigen des Speiseplans (Schritt: ' + stufe + '):', fehler);
        ladeEl.hidden = true;
        canvasWrap.hidden = true;
        bildLink.hidden = true;
        fehlerEl.querySelector('p').textContent =
            'Der Speiseplan konnte nicht angezeigt werden. ' +
            '(Technischer Fehler bei „' + stufe + '“: ' + (fehler && fehler.message ? fehler.message : fehler) + ')';
        fehlerEl.hidden = false;
    }
}

ladeEl.hidden = false;
let letzteWoche='', letzterZustand='';
async function refresh(force=false) {
    betriebsdaten=B ? await B.laden(force) : null;
    const basis=basisDatumFuerOffset(offset);
    const {jahr,woche}=getISOWocheJahr(basis);
    const key=jahr+'-'+woche;
    const montag=new Date(basis);
    montag.setDate(montag.getDate()-(montag.getDay()+6)%7);
    const geschlossen=[];
    let unklar=false;
    for(let i=0;i<5;i++){
        const d=new Date(montag); d.setDate(d.getDate()+i);
        const status=B?.bewerte(d,betriebsdaten);
        if(status?.status==='geschlossen') geschlossen.push(WOCHENTAGE[i].slice(0,2)+' '+d.getDate()+'.'+(d.getMonth()+1)+'.');
        else if(status?.status!=='geoeffnet') unklar=true;
    }
    const hinweis=document.getElementById('sp-schliessungen');
    const teile=[];
    if(geschlossen.length) teile.push('🔒 Studjo geschlossen: '+geschlossen.join(', ')+'. Kein Mittagessen.');
    if(unklar) teile.push('Schließungstage nicht vollständig prüfbar.');
    if(B?.gespeicherterStand()) teile.push('Gespeicherte Termindaten.');
    hinweis.textContent=teile.join(' ');
    hinweis.hidden=!teile.length;
    const tag=effektiverTag();
    const zustand=tag ? tag.ziel.toDateString()+'|'+tag.label : '';
    if(key!==letzteWoche) {
        letzteWoche=key; letzterZustand=zustand; start();
    } else if (zustand!==letzterZustand) {
        letzterZustand=zustand;
        if(pdfDokument) renderSeite(gewuenschteSeite).catch(zeigeRenderFehler);
    }
}
refresh();
setInterval(()=>refresh(),30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh(true);});
window.addEventListener('pageshow',()=>refresh(true));
window.addEventListener('online',()=>refresh(true));
window.addEventListener('offline',()=>refresh(true));
