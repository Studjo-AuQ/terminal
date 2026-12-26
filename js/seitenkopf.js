/* A25.1 – Den Titel nach seiner tatsächlichen Breite einpassen, nicht nach
   einer pauschalen Geräteliste. Ohne JS bleibt die sichere Zweizeilen-Anordnung. */
(() => {
  'use strict';
  const zeilen = [...document.querySelectorAll('.studjo-page-heading')];
  if (!zeilen.length) return;

  function einpassen(zeile) {
    const titel = zeile.querySelector('.studjo-heading-title');
    const text = titel?.querySelector('.studjo-heading-text');
    if (!text || !zeile.getBoundingClientRect().width) return;
    zeile.classList.remove('studjo-page-heading--inline');
    titel.style.removeProperty('--studjo-title-fit-size');
    // Der normale Titel wächst weiterhin mit der vom Nutzer gewählten Schrift.
    const normal = parseFloat(getComputedStyle(titel).fontSize);
    const root = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const lang = zeile.classList.contains('studjo-page-heading--long-title');
    const kompakt = lang && window.matchMedia('(max-width:680px)').matches;
    // Nur für Werkstattrat/Frauenbeauftragte und Werkstattordnung: etwas
    // mehr Spielraum, bevorzugt zwei Zeilen. Schrift skaliert weiterhin
    // mit A+/A−; nie kleiner als 0.94rem (ca. 15px bei 16px Basis).
    const minimum = Math.min(normal, Math.max(normal * (kompakt ? .70 : .80), root * (kompakt ? .94 : 1.08)));
    zeile.classList.add('studjo-page-heading--inline');
    // Falls zwei Zeilen nicht möglich sind, dürfen die beiden langen
    // Titel drei vollständige Textzeilen im selben Raster nutzen.
    for (const maxZeilen of kompakt ? [2, 3] : [2]) {
      for (let groesse = normal; ; groesse = Math.max(minimum, groesse - .5)) {
        titel.style.setProperty('--studjo-title-fit-size', `${groesse}px`);
        const zeilenhoehe = parseFloat(getComputedStyle(text).lineHeight);
        const textbreite = text.getBoundingClientRect().width;
        if (textbreite > 0 && text.scrollWidth <= text.clientWidth + 1 &&
            text.getBoundingClientRect().height <= zeilenhoehe * maxZeilen + 1 &&
            titel.scrollWidth <= titel.clientWidth + 1 &&
            zeile.scrollWidth <= zeile.clientWidth + 1) return;
        if (groesse <= minimum) break;
      }
    }
    zeile.classList.remove('studjo-page-heading--inline');
    titel.style.removeProperty('--studjo-title-fit-size');
  }
  const aktualisieren = () => zeilen.forEach(einpassen);
  // Initiale Messung, resize/orientation, Schriftwechsel und nachgeladene lokale Fonts.
  aktualisieren();
  window.addEventListener('resize', aktualisieren, {passive:true});
  if (typeof ResizeObserver === 'function') {
    const breiten = new WeakMap();
    const observer = new ResizeObserver(eintraege => {
      let geaendert = false;
      for (const eintrag of eintraege) {
        const breite = eintrag.contentRect.width;
        if (breiten.get(eintrag.target) !== breite) {
          breiten.set(eintrag.target, breite);
          geaendert = true;
        }
      }
      if (geaendert) aktualisieren();
    });
    zeilen.forEach(zeile => observer.observe(zeile.parentElement));
  }
  // A+/A− setzt die Schriftgröße direkt am html-Element.
  if (typeof MutationObserver === 'function') {
    new MutationObserver(aktualisieren).observe(document.documentElement,
      {attributes:true, attributeFilter:['style','class']});
  }
  if (document.fonts) {
    document.fonts.ready.then(aktualisieren);
    document.fonts.addEventListener?.('loadingdone', aktualisieren);
  }
})();
