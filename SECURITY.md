# Sicherheit

**Lücke gefunden?** Bitte nicht als öffentliches Issue melden, sondern den Betreiber direkt über sein [GitHub-Profil](https://github.com/Intracy) ansprechen.

## Was Standby mitbringt

- Konten legt nur ein Admin an, eine offene Registrierung gibt es nicht. Der erste Admin braucht den Einrichtungscode aus dem Container-Protokoll.
- Startpasswörter müssen beim ersten Anmelden geändert werden. Zwei-Faktor-Anmeldung lässt sich für das ganze Team vorschreiben.
- Der Server prüft Rechte bei jeder Aktion, nicht nur in der Oberfläche. Der letzte Admin lässt sich weder sperren noch herabstufen.
- Gesperrte Konten verlieren sofort alle Sitzungen. Anmeldeversuche sind begrenzt.
- Schlüssel für die Schnittstelle speichert Standby nur als Prüfsumme. Zugangsdaten für Dienste stehen nur in der `.env`.
- Abrufe fremder Adressen (Firmware, Webhooks) erreichen keine Ziele im eigenen Netz.
- Sicherungen sind mit AES-256 verschlüsselt.

## Was du selbst tust

- Standby nur über HTTPS erreichbar machen
- Die `.env` nie weitergeben und `BACKUP_PASSWORD` zusätzlich im Passwortmanager ablegen
- Regelmäßig aktualisieren und einmal im Jahr eine Sicherung zur Probe zurückspielen
