/* Gemeinsame, lokal verfügbare PDF-Darstellung für Speiseplan und Bistro. */
const MAX_CANVAS_PIXELS = 6_000_000;
const MAX_CANVAS_SEITE = 4096;
const ZOOM_STUFEN = [1, 1.5, 2, 2.5];

export function pdfRenderGroesse(basis, breite, hoehe = Infinity, zoom = 1, dpr = 1) {
    // CSS-Größe und physische Pixel getrennt halten: HiDPI ohne Layoutsprung.
    const fit = Math.min(Math.max(1, breite) / basis.width, Math.max(1, hoehe) / basis.height);
    const scale = fit * zoom;
    const cssBreite = basis.width * scale, cssHoehe = basis.height * scale;
    const pixelFaktor = Math.min(Math.max(1, Number(dpr) || 1), 3,
        MAX_CANVAS_SEITE / cssBreite, MAX_CANVAS_SEITE / cssHoehe,
        Math.sqrt(MAX_CANVAS_PIXELS / (cssBreite * cssHoehe)));
    return {
        scale, cssBreite, cssHoehe,
        pixelBreite: Math.max(1, Math.floor(cssBreite * pixelFaktor)),
        pixelHoehe: Math.max(1, Math.floor(cssHoehe * pixelFaktor))
    };
}

export function pdfInnenBreite(element) {
    const css = getComputedStyle(element);
    return Math.max(1, element.clientWidth - (parseFloat(css.paddingLeft) || 0) - (parseFloat(css.paddingRight) || 0));
}

export function pdfInnenHoehe(element) {
    const css = getComputedStyle(element);
    return Math.max(1, element.clientHeight - (parseFloat(css.paddingTop) || 0) - (parseFloat(css.paddingBottom) || 0));
}

// Nur der jüngste Auftrag darf die angezeigte Seite verändern. Ein schnelles
// Tippen, Drehen oder Blättern kann sonst parallele PDF.js-Renders auslösen.
export function erstellePdfRenderer(canvas) {
    let auftrag = 0, renderTask = null;
    function abbrechen() {
        auftrag++;
        if (renderTask) renderTask.cancel();
        renderTask = null;
    }
    async function render(dokument, nummer, { breite, hoehe = Infinity, zoom = 1, zusatz } = {}) {
        abbrechen();
        const id = auftrag;
        let temp = null, task = null;
        try {
            const seite = await dokument.getPage(nummer);
            if (id !== auftrag) return null;
            const groesse = pdfRenderGroesse(seite.getViewport({ scale: 1 }), breite, hoehe, zoom, window.devicePixelRatio);
            const viewport = seite.getViewport({ scale: groesse.scale });
            temp = document.createElement('canvas');
            temp.width = groesse.pixelBreite;
            temp.height = groesse.pixelHoehe;
            task = seite.render({
                canvasContext: temp.getContext('2d'),
                viewport,
                transform: [temp.width / viewport.width, 0, 0, temp.height / viewport.height, 0, 0]
            });
            renderTask = task;
            await task.promise;
            if (renderTask === task) renderTask = null;
            if (id !== auftrag) return null;
            const hinweis = zusatz ? await zusatz(seite, temp, groesse) : '';
            if (id !== auftrag) return null;
            canvas.width = temp.width;
            canvas.height = temp.height;
            canvas.style.width = groesse.cssBreite + 'px';
            canvas.style.height = groesse.cssHoehe + 'px';
            canvas.getContext('2d').drawImage(temp, 0, 0);
            return { hinweis, groesse };
        } catch (e) {
            if (id !== auftrag || e?.name === 'RenderingCancelledException') return null;
            throw e;
        } finally {
            if (renderTask === task) renderTask = null;
            if (temp) { temp.width = 0; temp.height = 0; }
        }
    }
    return { render, abbrechen };
}

export function pdfZoomSteuerung(beiAenderung) {
    const minus = document.getElementById('pdf-zoom-minus');
    const reset = document.getElementById('pdf-zoom-reset');
    const plus = document.getElementById('pdf-zoom-plus');
    let index = 0, bereit = false;
    function anzeigen() {
        if (!minus || !reset || !plus) return;
        minus.disabled = !bereit || index === 0;
        plus.disabled = !bereit || index === ZOOM_STUFEN.length - 1;
        reset.disabled = !bereit || index === 0;
        reset.textContent = Math.round(ZOOM_STUFEN[index] * 100) + ' %';
        reset.setAttribute('aria-label', 'Ansicht ' + reset.textContent + ' – auf 100 Prozent zurücksetzen');
    }
    function wechseln(neu) {
        if (!bereit) return;
        const ziel = Math.max(0, Math.min(ZOOM_STUFEN.length - 1, neu));
        if (ziel === index) return;
        index = ziel; anzeigen(); beiAenderung();
    }
    minus?.addEventListener('click', () => wechseln(index - 1));
    plus?.addEventListener('click', () => wechseln(index + 1));
    reset?.addEventListener('click', () => wechseln(0));
    anzeigen();
    return { faktor: () => ZOOM_STUFEN[index], bereit(wert) { bereit = Boolean(wert); anzeigen(); } };
}
