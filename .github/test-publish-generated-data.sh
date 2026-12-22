#!/usr/bin/env bash
# Lokales, isoliertes Git-Repository als Test-Remote; keine GitHub-Schreibrechte.
set -euo pipefail
script="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/publish-generated-data.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
remote="$tmp/remote.git"
git init -q --bare --initial-branch=main "$remote"
git clone -q "file://$remote" "$tmp/admin"
cd "$tmp/admin"
git config user.name "Test"
git config user.email "test@example.invalid"
mkdir -p data .github/workflows speiseplaene
cp "$script" .github/publish-generated-data.sh
for file in wetter nachrichten tagesschau kobinet speiseplan-kurz; do echo '{}' > "data/$file.json"; done
for file in wetter-update rss-feed-update speiseplan-kurz-update; do echo '# Test' > ".github/workflows/$file.yml"; done
echo initial > README.md
git add .
git commit -qm initial
git push -q origin main
export GITHUB_REF=refs/heads/main
export GITHUB_OUTPUT="$tmp/output"

checkout_writer() {
  cd "$tmp"
  rm -rf writer
  git clone -q --depth=1 --branch main "file://$remote" writer
  cd writer
  git checkout -q --detach
  : > "$GITHUB_OUTPUT"
}
actual_sha() { git --git-dir="$remote" rev-parse refs/heads/main; }
assert_output() {
  test "$(cat "$GITHUB_OUTPUT")" = "commit_sha=$(actual_sha)"
}
publish() { bash .github/publish-generated-data.sh "${1:-wetter}" "Testdaten"; }

# Normaler Push und Prüfung exakt dieser SHA.
checkout_writer
echo '{"version":1}' > data/wetter.json
publish
assert_output
first="$(actual_sha)"

# Keine Änderung: kein neuer Commit, aber vorhandenen Stand prüfen.
checkout_writer
publish
assert_output
test "$(actual_sha)" = "$first"
checkout_writer
publish rss
assert_output
checkout_writer
publish speiseplan
assert_output

# Manuelle Dateipflege / Merge nach Checkout: fremde Änderung erhalten.
checkout_writer
echo '{"version":2}' > data/wetter.json
(
  cd "$tmp/admin"
  git pull -q --ff-only
  echo 'manuell geändert' > README.md
  git commit -qam 'Manuelle Pflege'
  git push -q origin main
)
publish
assert_output
test "$(git --git-dir="$remote" show main:README.md)" = 'manuell geändert'
test "$(git --git-dir="$remote" show main:data/wetter.json)" = '{"version":2}'

# Unveränderte Daten bei gleichzeitigem fremdem Commit: neue Remote-SHA melden.
checkout_writer
(
  cd "$tmp/admin"
  git pull -q --ff-only
  echo 'weiterer Merge' > README.md
  git commit -qam 'Weiterer Merge'
  git push -q origin main
)
publish
assert_output

# Konkurrenz an eigener Datendatei muss abbrechen, ohne Ausgabe-SHA.
checkout_writer
echo '{"version":3}' > data/wetter.json
(
  cd "$tmp/admin"
  git pull -q --ff-only
  echo '{"version":4}' > data/wetter.json
  git commit -qam 'Manuelle Wetterkorrektur'
  git push -q origin main
)
if publish > "$tmp/expected-conflict.log" 2>&1; then echo 'Konflikt wurde nicht erkannt'; exit 1; fi
grep -q 'Eigene Daten, Eingabedateien oder Update-Code wurden parallel geändert' "$tmp/expected-conflict.log"
test ! -s "$GITHUB_OUTPUT"
test "$(git --git-dir="$remote" show main:data/wetter.json)" = '{"version":4}'

# Fehlgeschlagener Push: keine falsche Erfolgsmeldung.
checkout_writer
before="$(actual_sha)"
echo '{"version":5}' > data/wetter.json
printf '#!/bin/sh\nexit 1\n' > "$remote/hooks/pre-receive"
chmod +x "$remote/hooks/pre-receive"
if publish > "$tmp/expected-push-error.log" 2>&1; then echo 'Abgewiesener Push wurde als Erfolg gemeldet'; exit 1; fi
grep -q 'Datenupdate konnte nach 3 Versuchen nicht veröffentlicht werden' "$tmp/expected-push-error.log"
test ! -s "$GITHUB_OUTPUT"
test "$(actual_sha)" = "$before"
echo 'PASS: Commit-SHA bei Push, unverändertem Stand und Konkurrenz; keine SHA bei Konflikt oder Push-Fehler.'
