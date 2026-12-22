#!/bin/sh
# Sichert Datenbank und Dateien in eine verschlüsselte Datei. Mit „taeglich“ läuft es jede Nacht zur Stunde BACKUP_HOUR.
set -eu
OUT="${BACKUP_DIR:-/backup}"; FILES="${FILES_DIR:-/data}"
run() {
  tmp=$(mktemp -d); name="standby-$(date +%Y-%m-%d-%H%M).tar.gz.gpg"
  pg_dump -Fc -f "$tmp/datenbank.dump" && mkdir -p "$tmp/dateien" && { [ ! -d "$FILES/files" ] || cp -a "$FILES/files/." "$tmp/dateien/"; } \
    && tar -C "$tmp" -czf "$tmp/alles.tar.gz" datenbank.dump dateien \
    && printf %s "$BACKUP_PASSWORD" | gpg --homedir "$tmp" --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 0 --symmetric --cipher-algo AES256 -o "$OUT/.$name" "$tmp/alles.tar.gz" \
    && mv "$OUT/.$name" "$OUT/$name" && ok=1 || ok=0
  rm -rf "$tmp"
  if [ "$ok" = 1 ]; then echo "$(date '+%F %T') Sicherung fertig: $name ($(du -h "$OUT/$name" | cut -f1))"; else rm -f "$OUT/.$name"; echo "$(date '+%F %T') Sicherung FEHLGESCHLAGEN" >&2; return 1; fi
  # Aufgeräumt wird nur nach einer gelungenen Sicherung.
  find "$OUT" -name 'standby-*.tar.gz.gpg' -mtime "+${BACKUP_KEEP:-30}" -delete
}
[ "${1:-}" = taeglich ] || { run; exit; }
trap 'exit 0' TERM INT
last=""
while :; do
  h=$(date +%H); today=$(date +%F)
  if [ "${h#0}" -ge "${BACKUP_HOUR:-4}" ] && [ "$last" != "$today" ] && [ -z "$(find "$OUT" -name "standby-$today-*" | head -1)" ]; then run && last="$today" || true; fi
  sleep 600 & wait $!
done
