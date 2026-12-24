# Änderungen

## 1.2.1 – 24. Dezember 2026

- Behoben: Der erste Start konnte mit „image already exists“ abbrechen, weil App und Hintergrunddienst dasselbe Abbild gleichzeitig bauten

## 1.2.0 – 23. Dezember 2026

- Etiketten: Für Geräte und Cases wählst du jetzt zwischen dem Logo von RNTL und dem von LNDNR. Die Auswahl merkt sich der Browser.

## 1.1.1 – 23. Dezember 2026

- App-Zeichen ist jetzt das Symbol von LNDNR: das L mit dem Punkt, rot auf STANDBY und grün auf LIVE
- Eigenes Zeichen für Android, damit das L dort nicht angeschnitten wird

## 1.1.0 – 23. Dezember 2026

Aus Standby wird **RNTL**. STANDBY bleibt als Status.

- Neue Gestaltung nach dem Design-Konzept von LNDNR: Space Grotesk, Schwarz und Papier, Rot nur als Signal, kantige Flächen
- Neue Wortmarke mit Statuslicht, neues App-Zeichen, neue Etiketten und Dokumente
- **Achtung:** Dienste, Datenspeicher und Sicherungen heißen jetzt `rntl`. Bestehende Installationen folgen dem [Umzug](docs/betrieb.md#umzug-von-standby).
- **Achtung:** Webhooks nutzen `X-RNTL-Event` und `X-RNTL-Signature`
- Neue Schlüssel beginnen mit `rntl_`, alte mit `stb_` gelten weiter

## 1.0.0 – 22. Dezember 2026

Erste Fassung mit Inventar, QR- und Kabeletiketten, Projekten und Packlisten, Go-Live, Angeboten, Rental-Shop, Care, Crew, Insights, Benutzerverwaltung und Schnittstelle.
