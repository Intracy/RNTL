#!/bin/sh
# Legt die .env mit zufälligen Schlüsseln an. Eine vorhandene .env bleibt unangetastet.
set -eu
cd "$(dirname "$0")"
[ ! -f .env ] || { echo "Es gibt schon eine .env. Nichts geändert."; exit 0; }
rnd() { head -c "$1" /dev/urandom | od -An -tx1 | tr -d ' \n'; }
d="${1:-}"; [ -n "$d" ] || { printf 'Domain (leer = nur auf diesem Rechner): '; read -r d; }
case "$d" in ""|lokal) url=http://localhost:3000; prof=""; d=localhost ;; *) url="https://$d"; prof=https ;; esac
umask 077; mkdir -p backup
sed -e "s|^DOMAIN=.*|DOMAIN=$d|" -e "s|^PUBLIC_URL=.*|PUBLIC_URL=$url|" -e "s|^COMPOSE_PROFILES=.*|COMPOSE_PROFILES=$prof|" -e "s|^AUTH_SECRET=.*|AUTH_SECRET=$(rnd 32)|" -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(rnd 24)|" -e "s|^BACKUP_PASSWORD=.*|BACKUP_PASSWORD=$(rnd 16)|" .env.example > .env
echo "Fertig. Als Nächstes:  docker compose up -d --build"
echo "Den Einrichtungscode zeigt danach:  docker compose logs standby"
