#!/usr/bin/env bash
# Speichert nur die eigenen generierten Dateien; keine erzwungenen Pushes.
set -euo pipefail

mode=${1:?Aktualisierungsart fehlt}
message=${2:?Commit-Nachricht fehlt}
target=${GITHUB_REF:?Zielbranch fehlt}
if [[ "$target" != refs/heads/* ]] || ! git check-ref-format "$target"; then
  echo "::error::Automatische Datenupdates benötigen einen Branch."
  exit 1
fi

case "$mode" in
  rss)
    outputs=(data/nachrichten.json data/tagesschau.json data/kobinet.json)
    inputs=()
    workflow=.github/workflows/rss-feed-update.yml
    ;;
  wetter)
    outputs=(data/wetter.json)
    inputs=()
    workflow=.github/workflows/wetter-update.yml
    ;;
  speiseplan)
    outputs=(data/speiseplan-kurz.json)
    # Gelöschte oder neu hochgeladene PDFs ebenso berücksichtigen.
    inputs=(speiseplaene/)
    workflow=.github/workflows/speiseplan-kurz-update.yml
    ;;
  *)
    echo "::error::Unbekannte Aktualisierungsart: $mode"
    exit 1
    ;;
esac
guarded=("${outputs[@]}" "${inputs[@]}" "$workflow" .github/publish-generated-data.sh)

# Nur nach erfolgreichem Push oder nach bestätigtem unverändertem Remote-Stand.
# GitHub Actions übergibt diese SHA an den nachgelagerten Nur-Lese-Validator.
record_published() {
  local sha=$1
  if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
    printf 'commit_sha=%s\n' "$sha" >> "$GITHUB_OUTPUT"
  fi
}

base=$(git rev-parse HEAD)
git config user.name "github-actions[bot]"
git config user.email "github-actions[bot]@users.noreply.github.com"
if ! git diff --cached --quiet; then
  echo "::error::Unerwartete bereits vorgemerkte Änderungen; Update gestoppt."
  exit 1
fi
git add -- "${outputs[@]}"
generated=
if ! git diff --cached --quiet; then
  git commit -m "$message"
  generated=$(git rev-parse HEAD)
fi

# Ausschließlich Fast-Forward-Pushes. Ein gleichzeitig erfolgter Upload
# anderer Dateien bleibt erhalten. Bei Änderungen an eigenen Daten oder
# Eingaben nicht automatisch zusammenführen, sondern mit Fehler abbrechen.
max_attempts=3
for ((attempt=1; attempt<=max_attempts; attempt++)); do
  if git fetch --no-tags --depth=1 origin "$target"; then
    tip=$(git rev-parse FETCH_HEAD)

    # Falls die vorige Übertragung trotz Verbindungsfehler erfolgreich war.
    if [[ -n "$generated" && "$tip" == "$(git rev-parse HEAD)" ]]; then
      echo "Datencommit ist bereits veröffentlicht: $tip"
      record_published "$tip"
      exit 0
    fi

    if ! git diff --quiet "$base" "$tip" -- "${guarded[@]}"; then
      echo "::error::Eigene Daten, Eingabedateien oder Update-Code wurden parallel geändert. Nichts wird überschrieben. Bitte Update mit aktuellem Stand neu starten."
      exit 1
    fi

    if [[ -z "$generated" ]]; then
      echo "Keine Datenänderungen erforderlich: $tip"
      record_published "$tip"
      exit 0
    fi

    if [[ "$tip" == "$base" ]]; then
      git checkout --detach "$generated"
    else
      git checkout --detach "$tip"
      if ! git cherry-pick "$generated"; then
        git cherry-pick --abort || true
        echo "::error::Datencommit konnte nicht konfliktfrei auf den aktuellen Stand übernommen werden."
        exit 1
      fi
    fi
    if git push origin "HEAD:$target"; then
      published=$(git rev-parse HEAD)
      echo "Datencommit veröffentlicht: $published"
      record_published "$published"
      exit 0
    fi
  fi

  if (( attempt < max_attempts )); then
    echo "::warning::Übertragung fehlgeschlagen (Versuch $attempt/$max_attempts). Aktuellen Stand erneut prüfen."
    sleep "$((attempt * 3))"
  fi
done

echo "::error::Datenupdate konnte nach $max_attempts Versuchen nicht veröffentlicht werden."
exit 1
