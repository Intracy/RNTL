# Betrieb

[← Zurück zur Übersicht](../README.md)

## Cloud-Server mit eigener Domain

Du brauchst einen Server mit Docker und eine Domain, deren DNS-Eintrag auf ihn zeigt. Die Ports 80 und 443 müssen frei sein.

```bash
git clone https://github.com/Intracy/standby.git rntl && cd rntl
./setup.sh rntl.example         # deine Domain
docker compose up -d --build
docker compose logs rntl        # zeigt den Einrichtungscode
```

Caddy holt das Zertifikat selbst und erneuert es.

> [!IMPORTANT]
> Die Adresse steht in jedem QR-Code. Lege sie fest, **bevor** du das erste Etikett druckst. Kurz ist gut: Mit höchstens 11 Zeichen samt Endung bleibt der Code auf kleinen Etiketten gut lesbar.

## Auf dem NAS

1. In der `.env` `COMPOSE_PROFILES=` leer lassen, dann startet Caddy nicht.
2. `BIND=0.0.0.0` setzen und `PUBLIC_URL` auf die Adresse stellen, die dein NAS-Proxy ausliefert.
3. Im Reverse-Proxy des NAS eine HTTPS-Adresse anlegen, die auf Port 3000 zeigt.

> [!WARNING]
> Handys geben die Kamera nur auf HTTPS-Seiten frei. Ohne Zertifikat funktioniert das Scannen mit der Kamera nicht, die Eingabe von Hand schon.

## Sicherung

Der Dienst `backup` schreibt jede Nacht eine verschlüsselte Datei mit Datenbank und Dateien nach `./backup` und behält sie 30 Tage. Uhrzeit und Dauer stellst du mit `BACKUP_HOUR` und `BACKUP_KEEP` ein.

```bash
docker compose exec backup sichern.sh     # sofort sichern
```

**Kopie aufs NAS.** Eine Sicherung auf demselben Server hilft bei einem Ausfall nicht. Lass das NAS sie täglich abholen, auf einer Synology zum Beispiel über den Aufgabenplaner:

```bash
rsync -a rntl@dein-server:/opt/rntl/backup/ /volume1/backup/rntl/
```

Das NAS holt ab, statt dass der Server schreibt. So kommt niemand vom Server aus an die Kopien.

**Zurückspielen.** Ersetzt alle aktuellen Daten:

```bash
docker compose stop rntl worker
docker compose exec backup wiederherstellen.sh rntl-2026-12-22-0400.tar.gz.gpg
docker compose start rntl worker
```

> [!CAUTION]
> Ohne `BACKUP_PASSWORD` lässt sich keine Sicherung öffnen. Leg es in deinen Passwortmanager.

## Aktualisieren

```bash
docker compose exec backup sichern.sh
git pull
docker compose up -d --build
```

Die Datenbank bringt RNTL beim Start selbst auf den neuen Stand.

## Umzug von Standby

Bis Version 1.0 hieß die Software Standby. Mit dem Namen haben sich auch die Dienste und die Datenspeicher geändert, deshalb ziehen die Daten über eine Sicherung um. Alles läuft im bisherigen Ordner, die `.env` bleibt, wie sie ist.

```bash
docker compose exec backup sichern.sh     # letzte Sicherung, Dateinamen merken
docker compose down                       # vor git pull, sonst bleibt die alte App stehen
git pull
docker compose up -d --build
docker compose stop rntl worker
docker compose exec backup wiederherstellen.sh standby-2026-12-22-0400.tar.gz.gpg
docker compose start rntl worker
```

- Gedruckte Etiketten gelten weiter, solange die Adresse gleich bleibt.
- Alle melden sich einmal neu an. Passwörter bleiben.
- Schlüssel für die Schnittstelle mit `stb_` funktionieren weiter.
- Webhooks tragen jetzt die Kopfzeilen `X-RNTL-Event` und `X-RNTL-Signature`. Passe deine Empfänger an.

> [!CAUTION]
> Die alten Datenspeicher bleiben als Rückfallebene liegen. Lösche sie erst, wenn in RNTL alles da ist. `docker volume ls` zeigt sie mit `standby_` am Anfang.

## Admin ausgesperrt?

```bash
docker compose exec rntl node dist/admin.mjs passwort name@firma.example
```

Setzt ein neues Startpasswort, schaltet Zwei-Faktor aus und gibt das Konto frei.

## Hintergrunddienst

Der Dienst `worker` läuft neben der App und übernimmt:

| Aufgabe | Wann |
| --- | --- |
| E-Mails und Webhooks verschicken | laufend, bei Fehlern mit Wiederholung |
| Abgelaufene Vormerkungen freigeben | laufend |
| Firmware-Seiten der Hersteller prüfen | nachts ab 3 Uhr |
| An Garantien, Prüfungen, Lizenzen und Rückgaben erinnern | morgens ab 7 Uhr |
