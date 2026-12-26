# AGENTS.md – Studjo Terminal

Stand: 21.12.2026

## Projekt
Öffentliche, installierbare GitHub-Pages-PWA „Terminal“ für Studjo | Arbeit und Qualifizierung. Zielgruppe: Werkstattbeschäftigte (MAmWV).
Repository: https://github.com/Studjo-AuQ/terminal
Produktiv: https://studjo-auq.github.io/terminal/

## Arbeitsregeln und Freigabe
- Vor jeder Änderung AGENTS.md und die aktuellen betroffenen Repository-Dateien lesen. Historische Anhänge nicht ungeprüft verwenden.
- Bestehende Dateinamen, Funktionen und Layouts erhalten, sofern die Aufgabe nichts anderes verlangt.
- Keine unnötigen Ordner, Umstrukturierungen, Frameworks, Refactorings oder sachfremden Design- und Funktionsänderungen.
- Bilder/Icons nach `/img`, JSON nach `/data`, JavaScript nach `/js`, CSS nach `/css`.
- Umfang, Risiken und Abhängigkeiten klären; nach Freigabe auf separatem Branch arbeiten, testen und Pull Request vorlegen.
- Keine Änderungen an main, kein Merge und keine Veröffentlichung ohne ausdrückliche Freigabe.
- GitHub-Verbindung bevorzugen; bei komplexen Aufgaben ggf. Codex. Keine Desktop-Installation voraussetzen. Bei fehlendem Schreibzugriff vollständige Austauschdateien als ZIP mit Upload-Anleitung liefern.

## Gestaltung und Bedienung
- Studjo-Design mit roten Elementen, einheitlichen Kopfzeilen, Zurück-Pillenbutton, Info-Popups und Emoji-Stil erhalten.
- Startseite: Pfeil und Info-Button in fest reservierten, mindestens 44 px großen Rasterplätzen links und rechts der vollständigen, flexibel umbrochenen Überschrift. Keine absolute Überlagerung oder separate Buttonzeile im normalen Mobilformat. Bei extrem wenig Platz bzw. großer Schrift ist die zweizeilige Rasteranordnung mit voller Titelbreite zulässig. Der Testumgebungs-Hinweis darf keine Inhalte überdecken.
- Du-Ansprache, kurze verständliche Texte, klare Symbole, große Touchflächen; Zustände nicht ausschließlich durch Farbe vermitteln.
- Vorlesen und gelbe abschnittsweise Hervorhebung erhalten, soweit vorhanden.
- Android/Chrome (Pixel), Windows Edge/Firefox, Tastaturbedienung und Screenreader berücksichtigen.

## Service Worker / Offline
- Bei PWA-Änderungen Manifest, Service Worker, Offline-Verhalten und Browser-Cache prüfen.
- Stabilen lokalen App-Kern vorladen; neue lokale Abhängigkeiten in die Offline-Liste aufnehmen.
- Rollierende Speiseplan-PDFs niemals manuell nach Kalenderwochen in `OFFLINE_DATEIEN` eintragen.
- Speiseplan-PDFs dynamisch aus `data/speiseplan-kurz.json` synchronisieren. Altbestände bei Cache-Wechsel erst nach vollständiger PDF-Synchronisierung verwerfen; fehlende Cache-Einträge auch bei gleichem JSON-Stand nachladen.
- Änderungen an `sw.js` erfordern eine neue `CACHE_VERSION`.
- Network-first für häufig aktualisierte Inhalte; Cache bleibt Offline-Fallback. Veraltete Wetter- und Nachrichtendaten nicht als frisch ausgeben.
- Externe Dienste wie ConSense und LearningApps benötigen Internet. Große Lernspiele bewusst nicht vorladen. Offline- und Update-Verhalten auf Android berücksichtigen.

- PDF-Ansichten scharf auf HiDPI-Geräten rendern (getrennte Anzeige-/Rendergröße, begrenzte Canvas-Größe); Zoom, Seitenwechsel, Tagesrahmen und Offline-Betrieb erhalten.

## Tageskarte „Heute bei Studjo …“
- Maximal drei Inhalte; automatische Auswahl ohne tägliche Admin-Pflege. Zeitsteuerungen der Pflegezentrale beachten.
- Schulferien ignorieren. Schließungen, Feiertage und Brückentage sind geschützt und nicht verdrängbar.
- Termine, AbA, Wochenmotto (insbesondere Montag), Losung, Wetter (Lüdenscheid/Bochum), Mittagessen und manuell hervorgehobene Nachrichten berücksichtigen.
- Mittagessen: bis 13:14 aktueller Tag; ab 13:15 Montag–Donnerstag Folgetag; Freitag ab 13:15 kein Essen-Tipp. Bestehende Wochenendregeln erhalten.
- AbA nur bei tatsächlichem Stattfinden anzeigen; direkt auf das Standortprogramm in `bildungsangebote.html?aba=<Standort-ID>&tag=heute` verlinken. Alte `aba*.html`-Seiten nicht wieder anlegen.
- Manuell hervorgehobene Nachrichten intern auf `nachrichten-allgemein.html` öffnen.
- Nachrichten-Deep-Links primär über stabile RSS-ID; Titel nur als Fallback.
- Tageskarte bei relevanten Zeitgrenzen und bei Rückkehr in die App neu berechnen. Funktionierende Logik nicht ohne konkreten Anlass umbauen.

## Gemeinsamer Betriebsstatus
- `js/betriebsstatus.js` nutzt `js/feiertage.js` und `data/termine.json` als zentrale Schließungslogik für Kalender, Tageskarte, AbA, Speiseplan und Pflegevorschau. Schließungstage gelten wie bisher für alle Studjo-Betriebsstätten, nicht automatisch für Bistro95. Schulferien sind keine Schließungen.
- Zeitkachel: Datum/Uhrzeit und Bedienelemente oben; Phasen platzabhängig untereinander oder nebeneinander (Mindestbreite je Phase in rem). Keine Worttrennung, Ellipsen, abgeschnittenen Texte oder Schriftverkleinerung bei schmalen Kacheln. Bei extrem langen untrennbaren Kalendertexten muss die Karte lesbar scrollbar bleiben. Gleichwertiger Kontrast beider Phasen; Kalender/Gong bedienbar halten.
- Arbeitszeit-Anzeige der Startseite nutzt `arbeitsphase` und `naechsterArbeitsbeginn` aus der gemeinsamen Betriebslogik. Nächsten Arbeitsbeginn über alle Schließungen hinweg suchen, Datum und 8:00 Uhr ausgeben; bei unbekanntem Status keinen Arbeitstag behaupten. Phasen bis zum nächsten Wechsel zählen, regulären Zeitplan (Freitag/erster Dienstag verkürzt), Glockenbedienung und Kalender erhalten.
- Zeitkachel A20: während tatsächlicher Arbeits- und Pausenphasen sechs Restzeitsegmente aus `arbeitsphase`; volle Segmente zeigen verbleibende Zeitanteile (aufgerundet), genaue Minutenangabe bleibt sichtbar. Fünf Minuten vor Wechsel ruhiger Text-/Symbolhinweis zur nächsten Phase, kein Blinken oder zusätzlicher Ton. Vor Arbeitsbeginn, nach Feierabend, bei Schließung oder unbekanntem Status Balken und Hinweis ausblenden; keinerlei zusätzliche Datenpflege. A18.1-Layout und zugängliche Textangaben erhalten.
- Zeitkachel A21: beschrifteter runder Tagesablauf-Schalter (📋, zugänglicher Name, aria-expanded, zwischen Kalender und Gong), Tagesstruktur inline ein-/ausklappen, kein Popup. Gruppe für vier Rundbuttons, 44px Touchflächen, Uhr bei schmaler Kachel moderat verkleinern; bei extrem wenig Platz oder großer Schrift Umbruch statt Quetschen. Arbeitszeit einheitlich 🛠️. Gemeinsame `arbeitsfolge` für Phase und Tagesablauf, aktuelle/nächste Karten beim Ausklappen chronologisch in dieselbe Liste integrieren (inkl. Restzeit, keine Duplikate); vergangene Phasen mit „Vorbei“, kontrastreicher grauer Schrift und leicht verblasstem Symbol kennzeichnen. Geschlossene oder unbekannte Tage ohne fiktiven Ablauf, Schließung/Arbeitsbeginn nur einmal anzeigen. Keine zusätzliche Pflege oder Abfrage.
- Zeitkachel A22: vierter Rundbutton rechts (img/zuhoeren.jpg, 44px, zugänglicher Start/Stopp), gezielte deutsche Zeitansage ohne Popup, kein automatisches Vorlesen. Aus `zeitAnsage` im zentralen Betriebsstatus: aktuelle Phase, genaue Restzeit in Stunden/Minuten, absolute Einordnung 1–5 / 6–15 / 16–30 / 31–60 / über 60 Minuten, nächste Phase kurz benennen. Freizeit/Schließtage mit tatsächlichem nächsten Arbeitsbeginn, unbekannte Termine nicht erfinden, gespeicherten Stand kennzeichnen; vor Arbeitsbeginn Restzeit ohne Balken. Gelbe abschnittsweise Markierung derselben Karten, Abbruch/Fehler/Phasenwechsel sauber zurücksetzen; lokale deutsche Stimme bevorzugen, Offline-Sprachausgabe geräteabhängig. Keine parallele Zeit-/Seiten-/Info-Ansage; Gong auf derselben Seite hat Vorrang, auch zwischen Doppelschlägen. Bestehende Sprachausgabe und Gong-Zeitsteuerung erhalten.
- Zeitkachel A22.1: Aussprachewörterbuch nur für die gezielte Zeitansage unmittelbar vor der Sprachsynthese, ganzes Wort „Studjo“ als „Studio“ aussprechen; Schreibweise, Schließungsdaten und andere Vorlesefunktionen unverändert. Datum des nächsten Arbeitsbeginns mit ausgeschriebenen Dativ-Ordnungszahlen für alle 31 Tage und ausgeschriebener voller Uhrstunde; keine Durchsage numerischer Datumsabkürzungen oder zusätzliche Online-Abhängigkeit.
- Gong: Signalzeit und Arbeitstagsprüfung ausschließlich über `gongSignal` aus `js/betriebsstatus.js` (gemeinsamer Zeitplan und Zeitzone Europe/Berlin). Bei geschlossenen oder nicht zuverlässig ermittelbaren Tagen kein Signal; gültiger Offline-Bestand darf genutzt werden. Auf bisherigen Gong-Seiten gemeinsame Module bei Bedarf nachladen. Signale nur in der vorgesehenen Minute, nicht nachholen; Ein-/Ausschalter, Audiofreigabe und einfacher/doppelter Gong bleiben erhalten. Wiederholungen durch Navigation/Reload nach Möglichkeit verhindern, parallele Tabs bei unterstützter Browser-Sperre koordinieren.
- An geschlossenen Tagen keine AbA-Tagesangebote, keine Essensauslesung und kein grüner PDF-Tagesrahmen. Original-PDFs und OCR-Rohdaten unverändert lassen. Fehlende Termindaten als unbekannt behandeln; gespeicherte Stände nicht als garantiert aktuell ausgeben. Die Wochenansicht zeigt die Schließungstage der dargestellten Woche.

## Pflegezentrale
- Maßgeblich ist die aktuelle `pflegezentrale.html` im Repository. Keine ältere lokale Version ungeprüft verwenden.
- Admin-Symbol im Footer mit Hinweis-Popup erhalten. Die öffentlich erreichbare Seite ist keine Zugriffskontrolle.
- Bearbeitung lokal im Browser; Veröffentlichung ausschließlich über berechtigten GitHub-Zugang.
- Neuigkeiten/Laufband, Tageskarte, Termine, Wochenmottos, Jahreslosungen, AbA, Webseiteneditor und Sicherungen erhalten.
- Importvalidierung, lokale Entwürfe, Speicherfehlerschutz, Konfliktprüfung gegen Repo-Stand, Bildverkleinerung/Dateinamen, Datenschutz-Hinweis und ZIP-Export bewahren.
- Eintagestermine als Standard.
- Unter Sicherung getrennt lokale Pflegedaten als JSON (mit Wiederherstellung) und aktuellen main-Dateibestand als GitHub-ZIP-Direktdownload anbieten. ZIP nicht im Browser neu erzeugen; Git-Historie, Repo-Einstellungen und lokale Entwürfe sind nicht darin enthalten.
- Gezielter Repo-Abgleich für Neuigkeiten/Laufband, Termine/Schulferien und Tageskarte nur nach erfolgreichem vollständigem Datenabruf, Strukturprüfung und Bestätigung. Neuigkeiten und daraus erzeugte ticker.json auf Konsistenz prüfen. Repo-Vergleichshashes aus exakt den übernommenen Antworttexten bilden; andere Rubriken und bei Abruf-/Prüffehlern sämtliche lokalen Entwürfe erhalten.
- Termine und Schulferien standardmäßig auf heute und Zukunft filtern (laufende Zeiträume eingeschlossen). Altbestände separat und nur nach ausdrücklicher Bestätigung lokal entfernen; ungültige Datumsangaben schützen. Repo-Laden, Vorschau, Konfliktschutz und Export nicht automatisch bereinigen.

## Lernen und begleitende Angebote
- Startkachel führt zu `bildungsangebote.html`.
- Bereiche: Übergreifendes Lernen (BE), Lernen im Berufsfeld (QE), Sicher arbeiten (AS), Arbeitsbegleitende Angebote (AbA).
- Nur freigegebene veröffentlichte Einheiten aus dem separaten Bildungs-/Zertifikatsworkflow (ConSense-Export) übernehmen. Eingebetteten Veröffentlichungskatalog nicht durch unbestätigte oder alte Daten ersetzen.
- AbA separat aus `data/aba.json` beziehen. Bildpfade im JSON unter `img/` exportieren; auch derzeit nicht zugewiesene AbA-Katalogbilder erhalten. Abweichungen zur eingebetteten AbA-Offline-Sicherung werden im Validator gemeldet; Sicherung beim nächsten freigegebenen Export aktualisieren, Veröffentlichungskatalog unverändert lassen.
- Suche mit Synonymen und relevanten Treffern, Berufsfeldfilter, Summen, aufklappbare Lernziele, Berufsfeld- und Sicherheitszeichen, Vorlesen sowie AbA-Tagesnavigation und Markierungen erhalten.
- Gesamtzahl der drei Lernbereiche ohne AbA nicht durch Mehrfachzuordnungen erhöhen.
- Lernziele nur kontrolliert sprachlich vereinfachen, ohne fachliche Verfälschung.
- Autorentools, Zertifikatsgenerator und Kompressor bleiben eigenständige Projekte; nur freigegebene Ausgaben integrieren.

## Daten, Datenschutz und Actions
- Keine Tokens, Zugangsdaten, personenbezogenen Daten, vertraulichen Inhalte oder personenbezogenen Lernstände im öffentlichen Repository.
- Unvertrauenswürdige Inhalte sicher als Text ausgeben.
- `data/speiseplan-kurz.json` wird durch `.github/workflows/speiseplan-kurz-update.yml` erzeugt. OCR-Ergebnisse anhand des Original-PDF plausibilisieren.
- RSS-Fehler dürfen brauchbare Nachrichtenbestände nicht durch leere Listen ersetzen. Ein grüner Abruf-Workflow soll frische Daten oder einen nachweislich brauchbaren letzten Stand bedeuten.
- `.github/workflows/validate-terminal-data.yml` erhalten und bei Schemaänderungen anpassen.
- JSON-Schemata, Pfade, IDs, Datumslogik, JavaScript-Syntax und betroffene Actions prüfen. Bei zusammengehörigen Änderungen alle relevanten Dateien und Abhängigkeiten berücksichtigen.
- Grüne Actions sind kein Beweis inhaltlicher Korrektheit. Keine vollständige Barrierefreiheit oder erfolgreiche Gerätetests behaupten, wenn nicht geprüft.

## Abschlussbericht
Kurz und konkret nennen:
1. Geänderte Dateien und Funktionen, ggf. Branch und Pull Request.
2. Durchgeführte Tests, nicht geprüfte Bereiche und verbleibende Risiken.
3. Ggf. Upload-Reihenfolge und Service-Worker-/Cache-Version.
4. Freigabe- bzw. Veröffentlichungsstatus.

## Tageskartenpflege A23
- Tageskarte und Pflegevorschau verwenden gemeinsam `js/tageskarte.js` (Berechnung ohne DOM/Netzwerk). Sieben JSON-Quellen für den Repo-Vorschaustand vollständig abrufen; lokale Entwürfe anderer Rubriken nicht überschreiben. Repo- und Entwurfsmodus klar unterscheiden; Entwurf nutzt standardmäßig die aktuellen Repo-Inhalte mit lokalen Zeitsteuerungen/Grüßen, andere lokale Pflege-Entwürfe nur optional; Fehler/Stand und Berliner Datum/Uhrzeit anzeigen.
- `data/tagesinfo.json` enthält neben Zeitsteuerungen unabhängige Grüße mit `art: "gruss"`, `hinweis` (öffentlich, max. 160 Zeichen) und optional `jaehrlich: true`. Grüße erscheinen unter der Zeitkachel, gewöhnliche Hinweise unter der Tageskarte. Keine fest verdrahteten saisonalen Grüße in index.html. Jährliche Wiederholung frühestens ab dem eingetragenen Jahr; einmalige Grüße enden minutengenau. Pro Art gewinnt der spätere Beginn, bei Gleichstand der erste gespeicherte Eintrag.
- Abgelaufene einmalige Einträge standardmäßig getrennt; Sammellöschung nur nach Bestätigung. Jährlich wiederkehrende, geplante, laufende und ungültige Einträge schützen. Geschützte Schließungen behalten Vorrang; ausdrücklich gewählte Inhalte nach Möglichkeit für ihren Platz reservieren. Keine ungefragte Veröffentlichung.

## Terminseite und Kalender A24
- Responsive Seitenüberschrift: Zurück-Pille, vollständiger mittiger Titel, Info (mindestens 44px); auf engem Raum bzw. großer Schrift Buttons oben und Titel darunter. Kalenderpfeile und Kalenderüberschrift in gemeinsamer erster Zeile, darunter Nächster Termin / Monat mit aktueller Berliner ISO-KW / Heute; bei Platzmangel sauberer Umbruch. Im Startseiten-Popup keine zusätzliche Nächster-Termin-Funktion.
- Kalender, Legende, Karten und Termin-Popups: Werkstattfest gelb 🎉, Schließung rot 🔒, weitere Termine blau 📌, Andacht/Gespräch grün ⛪, Schulferien grau 🏖️. Feiertage ⭐ und Brückentage 🌉 rot; Schließungen vor anderen Ereignissen, reguläre Termine vor Schulferien. Mehrere Ereignisse bleiben über Symbole und +Anzahl sowie vollständige Tagesdetails sichtbar. Mehrtägige Betriebsschließung mit rotem Band, Heute und Auswahl mit unterscheidbaren Rändern; Schulferien schließen nicht automatisch den Betrieb.
- Tagesdetails: Datum und ISO-KW, Betriebsstatus ausschließlich aus gemeinsamer Logik, sämtliche Ereignisse, Vorlesen mit gelber abschnittsweiser Markierung sowie Start/Stopp und Gong-Vorrang. Unbekannte bzw. gespeicherte Terminbestände kennzeichnen. Nächster Termin: nächster heute oder zukünftig neu beginnender, manuell eingetragener Termin; laufende frühere Termine nicht als nächsten anzeigen; gleichzeitige neue Termine zusammen, Schulferien ausschließen. Direkter Kalendersprung ohne wiederholte Monats-Klicks.
- Auf schmalen Geräten H-Bedienbereich ohne Überlagerung des scrollbaren Seiteninhalts, reduzierte Bewegung beachten; Datenformat und Pflegezentrale unverändert. Gemeinsames Kalendermodul und beide Ansichten testen.

## Einheitliche Seitenüberschriften A25
- Normale Terminal-Unterseiten nutzen `css/seitenkopf.css` mit reserviertem Zurück-, Titel- und Info-Raster. Vollständigen Titel mittig, keine Überlagerung, keine abgeschnittenen Wörter; bei langen Titeln/enger Breite/großer Schrift Buttons gemeinsam oben und Titel darunter über volle Breite. Info-Symbol 24–28px innerhalb der 44–52px Touchfläche; bestehende Links, IDs, Popup-Funktionen und Texte erhalten. Bei extrem langen Einzelwörtern lesbaren Umbruch zulassen.
- Index und Termine behalten ihre bestätigten eigenen Kopfzeilen. Kompakte PDF-/Bus-/LearningApps-Ansichten behalten Logo, Seiten-/Zoomsteuerung bzw. Einwilligungslogik; keine zusätzlichen Info-Buttons. Pflegezentrale und Offline-Hinweis behalten ihr eigenes Layout. Lernspiel-Rahmen ohne Titel nur bei der Navigation anpassen; eingebettete eigenständige Spiele unverändert. Gemeinsame CSS-Datei im Offline-Paket und Layouttests erhalten.

## Kopfzeilen-Feinabstimmung A25.1
- Normale Unterseiten: feste Symbolspalte im Titel, Textzeilen beginnen rechts vom Emoji. Tatsächlichen Platz mit `js/seitenkopf.js` messen (lokale Schrift, Breite, Schriftvergrößerung); bevorzugt gemeinsames Raster mit höchstens zwei vollständigen Textzeilen, moderater Größenanpassung (maximal 20%, mindestens 1.08rem), keine Silben- oder Worttrennung. Bei wirklich unzureichendem Platz Buttons oben und Titel darunter in normaler Größe; nur extrem überlange Einzelwörter in voller Breite notfalls umbrechen. Auch ohne JS sichere volle Titelbreite, keine externen Abhängigkeiten. Startseite/Termine und Spezialansichten nicht ungefragt umbauen.

## Kopfzeilen-Feinabstimmung A25.2
- Werkstattrat/Frauenbeauftragte und Werkstattordnung erhalten ausschließlich im Mobilformat mehr nutzbare Kopfzeilenbreite und eine etwas kompaktere Titelgröße (mindestens 0.94rem, mit Nutzer-Schriftgröße skalierend). Bevorzugt zwei, ersatzweise drei ungetrennte Textzeilen zwischen beiden mindestens 44px großen Buttons; bei tatsächlicher Platznot weiterhin volle Titelbreite.
- Bildungsüberschrift im Mobilformat rechtsbündig mit eigener Symbolspalte und den zwei Zeilengruppen „Lernen“ / „bei Studjo“; kein Wort direkt unter dem Emoji. Auf breiten Bildschirmen natürlicher Titelumbruch. Andere Seiten unverändert.
