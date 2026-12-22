# Schnittstelle

[← Zurück zur Übersicht](../README.md)

Schlüssel erstellst du unter **Setup → Verbindungen**. Ein Schlüssel liest nur, außer du erlaubst ihm ausdrücklich das Scannen.

```bash
curl -H "Authorization: Bearer stb_…" https://stb.example/api/v1/geraete/K-001
```

```json
{ "nummer": "K-001", "hersteller": "Sony", "modell": "FX3", "kategorie": "Kamera", "status": "ON CUE", "info": "ab 8. Januar" }
```

| Methode | Pfad | Liefert |
| --- | --- | --- |
| `GET` | `/api/v1/geraete` | alle Geräte mit Status |
| `GET` | `/api/v1/geraete/{Nummer oder Code}` | ein Gerät |
| `GET` | `/api/v1/projekte` | Produktionen, neueste zuerst |
| `GET` | `/api/v1/projekte/{Nummer}` | eine Produktion mit Packliste |
| `GET` | `/api/v1/verfuegbarkeit?von=2027-01-08&bis=2027-01-10` | freie Stückzahl je Modell |
| `GET` | `/api/v1/kontakte` | Kunden und Lieferanten |
| `POST` | `/api/v1/scan` | bucht ein Gerät, siehe unten |

```bash
curl -X POST https://stb.example/api/v1/scan \
  -H "Authorization: Bearer stb_…" -H "Content-Type: application/json" \
  -d '{"projekt":"P2026-039","code":"K-001","modus":"ausgabe","kennung":"scan-1"}'
```

`modus` ist `packen`, `ausgabe` oder `rueckgabe`. Mit derselben `kennung` zählt ein Scan nur einmal, auch wenn du ihn zweimal schickst.

## Webhooks

Standby meldet Ereignisse sofort an eine Adresse deiner Wahl. Jede Meldung ist signiert:

```js
import { createHmac, timingSafeEqual } from "node:crypto";
const soll = "sha256=" + createHmac("sha256", GEHEIMNIS).update(rohtext).digest("hex");
const echt = timingSafeEqual(Buffer.from(soll), Buffer.from(req.headers["x-standby-signature"]));
```

Ereignisse: `anfrage.neu`, `angebot.angenommen`, `projekt.status`, `geraet.neu`, `schaden.neu` und `fund.neu`.

Schlägt die Zustellung fehl, versucht es Standby bis zu achtmal mit wachsendem Abstand.

## Kalender

Unter **Setup → Verbindungen** gibt es eine Abo-Adresse für Apple Kalender, Google und Outlook.
