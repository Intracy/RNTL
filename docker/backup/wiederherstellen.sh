#!/bin/sh
# Spielt eine Sicherung zurück und ERSETZT dabei alle aktuellen Daten.  Aufruf: wiederherstellen.sh standby-2026-01-31-0400.tar.gz.gpg
set -eu
FILES="${FILES_DIR:-/data}"; f="${BACKUP_DIR:-/backup}/${1:?Welche Datei? Zum Beispiel standby-2026-01-31-0400.tar.gz.gpg}"
[ -f "$f" ] || { echo "Nicht gefunden: $f" >&2; exit 1; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
printf %s "$BACKUP_PASSWORD" | gpg --homedir "$tmp" --batch --quiet --pinentry-mode loopback --passphrase-fd 0 -d -o "$tmp/alles.tar.gz" "$f"
tar -C "$tmp" -xzf "$tmp/alles.tar.gz"
PGOPTIONS="-c client_min_messages=warning" psql -q -v ON_ERROR_STOP=1 -c "drop schema if exists public cascade; create schema public; drop schema if exists drizzle cascade"
pg_restore --no-owner --exit-on-error -d "${PGDATABASE:-standby}" "$tmp/datenbank.dump"
mkdir -p "$FILES/files" && find "$FILES/files" -mindepth 1 -delete && cp -a "$tmp/dateien/." "$FILES/files/"
echo "Wiederhergestellt aus $1"
