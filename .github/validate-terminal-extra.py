"""Ergänzende statische Prüfung. Keine Netzwerkzugriffe, kein Ausführen von App-Code."""
from collections import Counter
from datetime import date
from html.parser import HTMLParser
import json
from pathlib import Path
import posixpath
import re
import subprocess
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
errors = []
warnings = []
stats = Counter()

# Nicht statisch ableitbare, unverzichtbare Offline-Abhängigkeiten.
CORE = {
    './', 'index.html', 'offline.html', 'manifest.webmanifest',
    'pflegezentrale.html', 'bildungsangebote.html', 'speiseplan.html',
    'speiseplan-ansicht.html', 'bistropdf.html', 'bistroplan.pdf',
    'js/offline.js', 'js/gong.js', 'js/a11y.js', 'js/ui-a11y.js',
    'js/kacheln.js', 'js/kalender.js', 'js/feiertage.js', 'js/betriebsstatus.js',
    'js/pdf-ansicht.js', 'js/speiseplan-ansicht.js', 'js/speiseplan-heute.js',
    'css/pdf-ansicht.css', 'css/speiseplan-ansicht.css',
    'pdfjs/pdf.min.mjs', 'pdfjs/pdf.worker.min.mjs',
    'data/aba.json', 'data/tagesinfo.json', 'data/termine.json',
    'data/losungen.json', 'data/wochenmottos.json', 'data/wetter.json',
    'data/speiseplan-kurz.json', 'data/neuigkeiten.json', 'data/ticker.json',
    'data/nachrichten.json', 'data/tagesschau.json', 'data/kobinet.json',
    'img/header.jpg',
    'fonts/nunito-sans-v19-latin-regular.woff2',
    'fonts/nunito-sans-v19-latin-700.woff2',
}
# Lokale JS-Dateien mit ES-Modul-Imports/Exports, einschließlich indirekter Imports.
MODULES = {'js/pdf-ansicht.js', 'js/speiseplan-ansicht.js'}
JS_TYPES = {'', 'module', 'text/javascript', 'application/javascript',
            'text/ecmascript', 'application/ecmascript'}

def report(path, message, warning=False):
    (warnings if warning else errors).append((path, message))
    safe = str(message).replace('\n', ' ').replace('\r', ' ')
    print(f"::{'warning' if warning else 'error'} file={path}::{safe}")

def load_json(path):
    return json.loads((ROOT / path).read_text(encoding='utf-8'))

def valid_text(value):
    return isinstance(value, str) and bool(value.strip())

def valid_web(value):
    if not valid_text(value) or re.search(r'[\s\\\x00-\x1f]', value):
        return False
    try:
        p = urlsplit(value)
        return p.scheme in ('http', 'https') and bool(p.hostname) and p.username is None and p.password is None
    except ValueError:
        return False

def local_target(owner, value):
    """Statische relative Links und /terminal/-Links normalisieren, Query/Anker ignorieren.
    Externe URLs, reine Anker sowie Browser-Aktionen sind keine lokalen Dateien.
    """
    s = value.strip()
    if not s or s.startswith('#'):
        return None
    # Auch absolute URLs zur eigenen produktiven PWA prüfen.
    p = urlsplit(s)
    if p.scheme or p.netloc:
        if p.hostname != 'studjo-auq.github.io' or not p.path.startswith('/terminal/'):
            return None
        raw = p.path[len('/terminal/'):]
        base = ''
    elif p.path.startswith('/terminal/'):
        raw, base = p.path[len('/terminal/'):], ''
    elif p.path.startswith('/'):
        # GitHub-Pages-Projekt hat /terminal/ als Basis, nicht den Domain-Root.
        raise ValueError(f'Absoluter Pfad ohne /terminal/: {s!r}')
    else:
        raw, base = p.path, posixpath.dirname(owner)
    raw = unquote(raw)
    if not raw:
        return None
    if '\\' in raw or any(ord(char) < 32 for char in raw):
        raise ValueError(f'Ungültiger Pfad: {s!r}')
    result = posixpath.normpath(posixpath.join(base, raw))
    if result == '..' or result.startswith('../'):
        raise ValueError(f'Pfad verlässt Repository: {s!r}')
    if result == '.' or raw.endswith('/'):
        result = posixpath.join(result, 'index.html').removeprefix('./')
    return result

def verify_path(owner, value, label):
    try:
        target = local_target(owner, value)
        if target and not (ROOT / target).is_file():
            report(owner, f'{label}: lokale Datei fehlt: {target}')
        return target
    except ValueError as exc:
        report(owner, f'{label}: {exc}')
        return None

class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.scripts = []
        self.active = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        for key in ('href', 'src', 'poster'):
            if a.get(key) and tag in ('a', 'link', 'script', 'img', 'iframe', 'source', 'audio', 'video'):
                self.links.append((tag, key, a[key], self.getpos()[0], a))
        if tag == 'script':
            self.active = (a, self.getpos()[0], [])

    def handle_data(self, data):
        if self.active is not None:
            self.active[2].append(data)

    def handle_endtag(self, tag):
        if tag == 'script' and self.active is not None:
            a, line, chunks = self.active
            self.scripts.append((a, line, ''.join(chunks)))
            self.active = None

def check_js(owner, source, module, label):
    # Syntax prüfen, nicht ausführen. Classic Script und ES-Modul getrennt parsen.
    cmd = ['node', '--check', '--input-type=module'] if module else [
        'node', '-e', "new (require('node:vm').Script)(require('node:fs').readFileSync(0,'utf8'))"]
    try:
        result = subprocess.run(cmd, input=source, text=True, capture_output=True, timeout=30)
        if result.returncode:
            detail = next((line for line in result.stderr.splitlines() if 'SyntaxError:' in line), 'Syntaxprüfung fehlgeschlagen')
            report(owner, f'{label}: {detail}')
        stats['JS-Syntaxprüfungen'] += 1
    except (OSError, subprocess.TimeoutExpired) as exc:
        report(owner, f'{label}: Syntaxprüfung fehlgeschlagen: {exc}')

def check_catalog(page):
    path = 'bildungsangebote.html'
    try:
        matches = [source for a, _, source in page.scripts if a.get('id') == 'catalog-data']
        if len(matches) != 1:
            raise ValueError('Genau ein catalog-data-Block erforderlich')
        data = json.loads(matches[0])
        if not isinstance(data, dict) or data.get('schemaVersion') != 3 or data.get('mode') != 'publication':
            raise ValueError('Schema 3 und publication-Modus erforderlich')
        if not valid_text(data.get('stand')):
            raise ValueError('Stand fehlt')
        date.fromisoformat(data['stand'])
        offers = data.get('angebote')
        if not isinstance(offers, list) or not offers:
            raise ValueError('Angebotsliste fehlt oder ist leer')
        groups = Counter()
        ids = set()
        for item in offers:
            if not isinstance(item, dict):
                report(path, 'Katalogeintrag ist kein Objekt')
                continue
            ident = item.get('id')
            if not valid_text(ident) or ident != ident.strip() or ident in ids:
                report(path, f'Ungültige oder doppelte Katalog-ID: {ident!r}')
                continue
            ids.add(ident)
            group = item.get('group')
            if group not in ('general', 'jobs', 'safe'):
                report(path, f'{ident}: unbekannter Lernbereich')
            else:
                groups[group] += 1
            if not valid_text(item.get('title')):
                report(path, f'{ident}: Titel fehlt')
            for key in ('fields', 'bullets'):
                values = item.get(key)
                if not isinstance(values, list) or not all(valid_text(x) for x in values):
                    report(path, f'{ident}: {key} muss eine Liste nichtleerer Texte sein')
                elif key == 'bullets' and not values:
                    report(path, f'{ident}: Lernziele fehlen')
                elif key == 'fields' and group == 'jobs' and not values:
                    report(path, f'{ident}: Berufsfeld fehlt')
        print(f'Katalog: {len(ids)} eindeutige Angebote; BE {groups["general"]}, QE {groups["jobs"]}, AS {groups["safe"]}')
        stats['eindeutige Bildungsangebote'] = len(ids)
    except (ValueError, KeyError, TypeError) as exc:
        report(path, f'Katalog ungültig: {exc}')

def check_data_urls():
    # RSS-Bilder optional, externe Nachrichtenlinks hingegen erforderlich.
    for filename in ('nachrichten', 'tagesschau', 'kobinet'):
        path = f'data/{filename}.json'
        for item in load_json(path)['meldungen']:
            for key in ('link', 'bild'):
                if item.get(key) in ('', None):
                    # RSS kann Meldungen ohne Link liefern. Der Text bleibt nutzbar.
                    if key == 'link':
                        report(path, f'{item.get("id")}: RSS-Link fehlt', warning=True)
                    continue
                stats['Daten-URLs'] += 1
                if not valid_web(item.get(key)):
                    report(path, f'{item.get("id")}: {key} muss eine HTTP(S)-URL sein')
    def image(path, value):
        if value in ('', None):
            return
        stats['Daten-URLs'] += 1
        if not isinstance(value, str) or not value.startswith('img/') or any(c in value for c in ('?', '#', ':', '\\')) or '..' in value.split('/'):
            report(path, f'Bildpfad muss lokal unter img/ liegen: {value!r}')
        else:
            verify_path('index.html', value, path + ': Bild')
    def nav(path, value):
        if value in ('', None):
            return
        stats['Daten-URLs'] += 1
        if not isinstance(value, str) or not value.strip() or value != value.strip() or re.search(r'[\x00-\x1f\\]', value):
            report(path, f'Ungültiger Link: {value!r}')
            return
        try:
            p = urlsplit(value)
            if p.scheme or p.netloc:
                if not valid_web(value):
                    report(path, f'Nur HTTP(S) oder lokale Links erlaubt: {value!r}')
                    return
            verify_path('index.html', value, path + ': Link')
        except ValueError as exc:
            report(path, f'Ungültiger Link: {exc}')
    aba = load_json('data/aba.json')
    for item in aba['angebote'] + aba['standorte']:
        image('data/aba.json', item.get('bild'))
    for value in aba.get('bildkatalog', []):
        image('data/aba.json', value)
    for item in load_json('data/termine.json')['termine']:
        image('data/termine.json', item.get('bild'))
    for filename in ('neuigkeiten', 'ticker'):
        path = f'data/{filename}.json'
        data = load_json(path)
        # Beide Formate sind unterschiedlich, die Linkfelder sind gleich.
        for item in data.get('nachrichten', []) + data.get('tickerNur', []) + data.get('eintraege', []):
            nav(path, item.get('link'))
    for rule in load_json('data/tagesinfo.json').get('vorgaben', []):
        for slot in rule.get('plaetze', []):
            if isinstance(slot, dict) and isinstance(slot.get('nachricht'), dict):
                nav('data/tagesinfo.json', slot['nachricht'].get('link'))
    for item in load_json('data/speiseplan-kurz.json')['tage'].values():
        value = item.get('quelle')
        stats['Daten-URLs'] += 1
        if not isinstance(value, str) or not re.fullmatch(r'speiseplaene/[^/\\?#:]+\.pdf', value, re.I):
            report('data/speiseplan-kurz.json', f'PDF-Quelle muss lokal unter speiseplaene/ liegen: {value!r}')

def check_weather():
    from datetime import datetime, timedelta
    from math import isfinite
    path = 'data/wetter.json'
    data = load_json(path)
    for city in data['staedte']:
        name = city.get('stadt')
        try:
            stand = datetime.strptime(city.get('datenstand') or data['aktualisiert'], '%d.%m.%Y, %H:%M Uhr').date()
            days = city['tage']
            if len(days) != 5:
                report(path, f'{name}: erwartet fünf Prognosetage, gefunden {len(days)}', warning=True)
            for i, item in enumerate(days):
                expected = stand + timedelta(days=i)
                if item.get('datum') != expected.strftime('%d.%m.'):
                    report(path, f'{name}: Prognosetag {i + 1} passt nicht zum Datenstand')
                for key in ('min', 'max'):
                    v = item.get(key)
                    if type(v) not in (int, float) or not isfinite(v):
                        report(path, f'{name}: {key} am Prognosetag {i + 1} ungültig')
                if all(type(item.get(k)) in (int, float) for k in ('min', 'max')) and item['min'] > item['max']:
                    report(path, f'{name}: Minimum liegt über Maximum')
                stats['Wetter-Prognosetage'] += 1
        except (ValueError, KeyError, TypeError) as exc:
            report(path, f'{name}: Wetter-Datumsprüfung fehlgeschlagen: {exc}')


def main():
    sw = (ROOT / 'sw.js').read_text(encoding='utf-8')
    match = re.search(r'const\s+OFFLINE_DATEIEN\s*=\s*\[(.*?)\n\];', sw, re.S)
    if not match:
        report('sw.js', 'Offline-Liste fehlt')
        return
    cache = {m[2] for m in re.finditer(r'''(?m)^\s*(["'])(.*?)\1\s*,?\s*$''', match[1])}
    manifest = load_json('manifest.webmanifest')
    for item in manifest['icons']:
        target = verify_path('manifest.webmanifest', item['src'], 'Manifest-Icon')
        if target:
            CORE.add(target)
    for item in manifest.get('screenshots', []):
        verify_path('manifest.webmanifest', item['src'], 'Manifest-Screenshot')
    for item in manifest.get('shortcuts', []):
        verify_path('manifest.webmanifest', item['url'], 'Manifest-Kurzlink')
    verify_path('manifest.webmanifest', manifest['start_url'], 'Manifest-Startseite')
    for asset in sorted(CORE):
        if asset not in cache:
            report('sw.js', f'Pflicht-Offline-Datei fehlt in OFFLINE_DATEIEN: {asset}')
    for asset in sorted(cache):
        if re.match(r'^speiseplaene/.*\.pdf$', asset, re.I):
            report('sw.js', f'Rollierende PDFs nicht statisch vorladen: {asset}')
    stats['explizite Kernassets'] = len(CORE)

    pages = []
    for path in sorted(ROOT.rglob('*.html')):
        rel = path.relative_to(ROOT).as_posix()
        if rel.startswith(('.git/', '.github/')):
            continue
        page = Page()
        page.feed(path.read_text(encoding='utf-8'))
        page.close()
        if page.active is not None:
            report(rel, 'Nicht geschlossener script-Block')
        stats['HTML-Seiten'] += 1
        pages.append((rel, page))
        if rel == 'bildungsangebote.html':
            check_catalog(page)
        for tag, key, value, line, attrs in page.links:
            target = verify_path(rel, value, f'Zeile {line} {tag}.{key}')
            if target:
                stats['lokale HTML-Verweise'] += 1
            if tag == 'script' and attrs.get('type') == 'module' and target:
                MODULES.add(target)
            # Lokale Ressourcen statischer, vorgeladener Seiten sind Pflicht.
            # Externe Dienste werden nicht angefragt; Navigationslinks und bewusst
            # nicht vorgeladene Lernspiele/rollierende PDFs sind hiervon ausgenommen.
            if (rel in cache and target and tag in ('script', 'link', 'img', 'source', 'audio', 'video')
                    and Path(target).suffix.lower() not in ('.pdf', '.html')
                    and target not in cache):
                report(rel, f'Lokale Ressource fehlt im Offline-Paket: {target}')
    for rel, page in pages:
        for attrs, line, source in page.scripts:
            kind = attrs.get('type', '').lower().strip()
            if not attrs.get('src') and kind in JS_TYPES and source.strip():
                check_js(rel, source, kind == 'module', f'Inline-Skript, Zeile {line}')
    for path in sorted(ROOT.rglob('*')):
        rel = path.relative_to(ROOT).as_posix()
        if path.suffix not in ('.js', '.mjs') or not path.is_file() or rel.startswith(('.git/', '.github/')):
            continue
        check_js(rel, path.read_text(encoding='utf-8'), path.suffix == '.mjs' or rel in MODULES, 'Datei')
    check_data_urls()
    check_weather()

if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, TypeError, KeyError, AttributeError) as exc:
        report('.github/validate-terminal-extra.py', f'Zusatzprüfung konnte nicht abgeschlossen werden: {exc}')
    summary = ['## Ergänzende Terminal-Prüfung', '', *[f'- {k}: {v}' for k, v in stats.items()],
               f'- Fehler: {len(errors)}', f'- Warnungen: {len(warnings)}']
    for path, message in errors + warnings:
        summary.append(f'- {path}: {message}')
    print('\n'.join(summary))
    import os
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as f:
            f.write('\n' + '\n'.join(summary) + '\n')
    raise SystemExit(bool(errors))
