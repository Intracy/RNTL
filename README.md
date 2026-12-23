<a id="oben"></a>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/bilder/header-dunkel.svg">
    <img src="docs/bilder/header-hell.svg" alt="RNTL. Rental Management für Medientechnik. Vier Geräte wechseln nacheinander von STANDBY auf LIVE." width="100%">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/Intracy/standby/actions/workflows/pruefung.yml"><img src="https://github.com/Intracy/standby/actions/workflows/pruefung.yml/badge.svg" alt="Stand der automatischen Prüfung"></a>
  <img src="https://img.shields.io/badge/Next.js-16-0e0e10?logo=nextdotjs&logoColor=white" alt="Next.js 16">
  <img src="https://img.shields.io/badge/TypeScript-7-3178c6?logo=typescript&logoColor=white" alt="TypeScript 7">
  <img src="https://img.shields.io/badge/PostgreSQL-17-4169e1?logo=postgresql&logoColor=white" alt="PostgreSQL 17">
  <img src="https://img.shields.io/badge/Docker-Compose-2496ed?logo=docker&logoColor=white" alt="Docker Compose">
  <img src="https://img.shields.io/badge/PWA-auch%20ohne%20Netz-30d158" alt="Als App installierbar, scannt auch ohne Netz">
</p>

<p align="center">
  <b><a href="#schnellstart">Schnellstart</a></b> &nbsp;·&nbsp;
  <a href="#rundgang">Rundgang</a> &nbsp;·&nbsp;
  <a href="#benutzer-und-rollen">Rollen</a> &nbsp;·&nbsp;
  <a href="#etiketten">Etiketten</a> &nbsp;·&nbsp;
  <a href="docs/betrieb.md">Betrieb</a> &nbsp;·&nbsp;
  <a href="docs/schnittstelle.md">Schnittstelle</a>
</p>

RNTL weiß, wo deine Technik ist, was sie gerade macht und was sie wert ist. Du planst Produktionen, packst mit dem Handy, verleihst an Freelancer und Agenturen und behältst Wartung, Firmware und Abschreibung im Blick. Alles läuft auf deinem eigenen Server.

<p align="center"><img src="docs/bilder/control.webp" alt="Control: Belegung aller Geräte über drei Wochen, daneben eine Liste mit offenen Aufgaben" width="100%"></p>

## From Standby to Live

Jedes Teil steht auf **STANDBY**, bis es gescannt ist. Erst mit dem letzten Teil geht die Produktion **LIVE**.

<p align="center"><img src="docs/bilder/go-live.gif" alt="Beim Scannen wechselt ein Gerät nach dem anderen von Rot auf Grün. Nach dem letzten folgt ein Countdown und die Anzeige springt auf LIVE." width="92%"></p>

Die Statuslichter bedeuten überall dasselbe, in der App, auf dem Handy und auf der Anzeige im Lager:

| | Status | Bedeutung |
| :-: | --- | --- |
| 🔴 | **STANDBY** | Im Lager und frei |
| 🔵 | **ON CUE** | Fest für eine Produktion reserviert |
| 🟡 | **READY** | Gepackt und abholbereit |
| 🟢 | **LIVE** | Draußen im Einsatz |
| 🟣 | **WRAP** | Zurück, Prüfung noch offen |
| 🟠 | **SERVICE** | Defekt oder in Wartung, nicht buchbar |
| ⚪ | **OFFLINE** | Verkauft, verloren oder ausgemustert |

## Schnellstart

Du brauchst nur [Docker](https://docs.docker.com/get-docker/) mit Compose.

```bash
git clone https://github.com/Intracy/standby.git rntl && cd rntl
./setup.sh                      # fragt nach der Domain und würfelt sichere Schlüssel
docker compose up -d --build
docker compose logs rntl        # zeigt den Einrichtungscode
```

Öffne die angezeigte Adresse, gib den Code ein und lege den ersten Admin an. Fertig.

> [!TIP]
> **Erst mal ausprobieren?** Mit `docker compose exec rntl node dist/demo.mjs` füllst du die Installation **statt der Einrichtung** mit Beispielgeräten, Produktionen und Konten für jede Rolle. Das Passwort steht danach im Terminal.

> [!IMPORTANT]
> Lege deine endgültige Domain fest, bevor du Etiketten druckst. Sie steht in jedem QR-Code.

Alles zu NAS, Sicherung, Aktualisierung und Notfällen steht unter **[Betrieb](docs/betrieb.md)**. Du hattest die Software schon unter dem Namen Standby installiert? Dann folge dem **[Umzug](docs/betrieb.md#umzug-von-standby)**.

## Rundgang

### Inventar

<img src="docs/bilder/inventar.webp" alt="Inventar mit Gerätekacheln und geöffnetem Datensatz einer Kamera" width="100%">

Jedes Gerät hat Nummer, Bild, Lagerort, Zubehör, Seriennummer, Firmware und Herstellerlink. Ein Klick öffnet den Datensatz, ohne dass du die Übersicht verlässt.

<table>
  <tr>
    <td width="50%"><img src="docs/bilder/wert.webp" alt="Restwert und Abschreibung einer Kamera"></td>
    <td width="50%"><img src="docs/bilder/case.webp" alt="Inhalt eines Kameracases als Schaumstoffeinlage"></td>
  </tr>
  <tr>
    <td valign="top"><b>Wert und Abschreibung</b><br>Kaufbeleg, Restwert und geschätzter Marktwert. Geräte bis 800 € schreibt RNTL sofort ab, teurere linear, degressiv oder als Sammelposten.</td>
    <td valign="top"><b>Cases</b><br>Ein Scan bucht das Case samt Inhalt. Fehlt etwas, siehst du es sofort.</td>
  </tr>
</table>

### Projekte und Packlisten

<img src="docs/bilder/packliste.webp" alt="Packliste mit Gerätekacheln links und fertiger Liste rechts" width="100%">

RNTL zeigt nur, was im Zeitraum frei ist. Doppelbuchungen verhindert die Datenbank selbst, auch wenn zwei Leute gleichzeitig planen. Hinweise warnen, wenn Akkus, Ton oder ein passender Mount fehlen.

<table>
  <tr>
    <td width="50%"><img src="docs/bilder/angebot.webp" alt="Angebot mit Technik, Leistungen und Marge"></td>
    <td width="50%"><img src="docs/bilder/angebot-kunde.webp" alt="Angebot aus Sicht des Kunden mit Feld für die Unterschrift"></td>
  </tr>
  <tr>
    <td valign="top"><b>Angebot schreiben</b><br>Staffelpreise, Nachlass, Leistungen und Marge auf einen Blick.</td>
    <td valign="top"><b>Kunde unterschreibt online</b><br>Mit der Annahme ist die Technik fest reserviert. sevdesk bekommt auf Wunsch den Rechnungsentwurf.</td>
  </tr>
  <tr>
    <td><img src="docs/bilder/team.webp" alt="Crew, Zumietung und Fahrzeuge einer Produktion"></td>
    <td><img src="docs/bilder/live.webp" alt="Große Anzeige: LIVE auf grünem Grund, daneben die nächsten Produktionen"></td>
  </tr>
  <tr>
    <td valign="top"><b>Crew, Zumietung, Fahrzeuge</b><br>Die Crew sagt per Link zu oder ab, ganz ohne Konto.</td>
    <td valign="top"><b>Anzeige fürs Lager</b><br>Für einen Monitor an der Wand: Was ist draußen, was kommt als Nächstes?</td>
  </tr>
</table>

### Mit dem Handy

<img src="docs/bilder/handy.webp" alt="Vier Handys: Gerät nach dem QR-Scan, Packliste, Inventar und Care" width="100%">

QR-Code scannen, Gerät öffnen, buchen. Kein Netz im Keller? RNTL merkt sich die Scans und gleicht sie ab, sobald du wieder Empfang hast.

### Verleih

<table>
  <tr>
    <td width="50%"><img src="docs/bilder/shop.webp" alt="Rental-Shop mit freien Geräten und Tagespreisen"></td>
    <td width="50%"><img src="docs/bilder/connect.webp" alt="Kundenliste mit offener Mietanfrage und Leihgaben"></td>
  </tr>
  <tr>
    <td valign="top"><b>Rental-Shop</b><br>Freelancer, Firmen und Agenturen fragen direkt an. Die Geräte sind für 48 Stunden vorgemerkt, Stammkunden sehen eigene Preise.</td>
    <td valign="top"><b>Connect</b><br>Anfragen mit einem Klick zusagen, Kaution und Zuverlässigkeit im Blick, Leihgaben an Freunde mit Erinnerung.</td>
  </tr>
</table>

### Pflege und Zahlen

<table>
  <tr>
    <td width="50%"><img src="docs/bilder/care.webp" alt="Care mit offenen Prüfungen, Reparaturen, Akkus und Firmware"></td>
    <td width="50%"><img src="docs/bilder/insights.webp" alt="Insights: welche Geräte sich bezahlt gemacht haben"></td>
  </tr>
  <tr>
    <td valign="top"><b>Care</b><br>Rückgaben prüfen, Schäden mit Foto melden, Elektroprüfungen und Akkus verfolgen. Neue Firmware von Sony, Blackmagic Design und DJI meldet sich von selbst.</td>
    <td valign="top"><b>Insights</b><br>Was hat sich bezahlt gemacht, was steht nur herum, wie gut war die Marge?</td>
  </tr>
</table>

<details>
<summary><b>Weitere Bildschirme und die helle Ansicht</b></summary>
<br>
<table>
  <tr>
    <td width="50%"><img src="docs/bilder/control-hell.webp" alt="Control in heller Ansicht"></td>
    <td width="50%"><img src="docs/bilder/inventar-hell.webp" alt="Inventar in heller Ansicht"></td>
  </tr>
  <tr>
    <td><img src="docs/bilder/crew.webp" alt="Crew-Kalender und Zeiterfassung"></td>
    <td><img src="docs/bilder/lizenzen.webp" alt="Lizenzen und Abos mit Ablaufdatum"></td>
  </tr>
  <tr>
    <td><img src="docs/bilder/anmelden.webp" alt="Anmeldung"></td>
    <td><img src="docs/bilder/benutzer.webp" alt="Benutzer und Rollen"></td>
  </tr>
</table>
</details>

<details>
<summary><b>Alle Funktionen als Liste</b></summary>

| Bereich | Enthalten |
| --- | --- |
| **Inventar** | Einzelgeräte, Mengenartikel, Sets, Cases, automatisches Zubehör, Lager und Lagerorte, Inventur, Import und Export als CSV |
| **Belege** | E-Rechnungen (XRechnung, ZUGFeRD) direkt auslesen, PDF und Fotos per KI oder von Hand, Belege aus sevdesk |
| **Lizenzen** | Software, Plugins und Abos mit Kosten, Ablauf und Kündigungsmerker |
| **Projekte** | Unterprojekte, Vorlagen, Packliste aus einer Kundenmail, Aufgaben, Dateien, Gastlink für die Crew |
| **Dokumente** | Angebot, Packzettel, Übergabeprotokoll mit Unterschrift, Wertliste, Zollliste, Diebstahlmappe |
| **Verleih** | Shop, Staffelpreise, Kundenrabatt, Kaution, Vormerkung, Leihgaben, Online-Zahlung mit Stripe |
| **Care** | Reparaturen, Prüftermine, Betriebsstunden, Akkuverlauf, Firmware-Tracker, Mindestbestand |
| **Crew** | Verfügbarkeit, Einteilung, Tagessätze, Fahrzeuge, Zeiterfassung |
| **Finder** | Wer ein verlorenes Gerät scannt, kann dir eine Nachricht schicken, ohne deine Daten zu sehen |
| **Verbindungen** | REST-Schnittstelle, Webhooks, Kalender-Abo, E-Mail, sevdesk, Stripe |

</details>

## Benutzer und Rollen

Beim ersten Start entsteht der Admin. Er legt alle weiteren Benutzer an und wählt ihre Rolle. Einzelne Rechte, zum Beispiel Kaufpreise sehen, lassen sich pro Person ergänzen.

| Recht | Admin | Disposition | Lager und Werkstatt | Crew | Mietkunde |
| --- | :-: | :-: | :-: | :-: | :-: |
| Inventar ansehen und pflegen | ✅ | ✅ | ✅ | – | – |
| Scannen, packen, ausgeben | ✅ | ✅ | ✅ | ✅ | – |
| Projekte ansehen | ✅ | ✅ | ✅ | eigene | – |
| Projekte planen, Angebote schreiben | ✅ | ✅ | – | – | – |
| Wartung und Schäden | ✅ | ✅ | ✅ | – | – |
| Kunden, Anfragen, Crew planen | ✅ | ✅ | – | – | – |
| Kaufpreise, Restwerte, Auswertungen | ✅ | auf Wunsch | auf Wunsch | auf Wunsch | – |
| Einstellungen | ✅ | auf Wunsch | auf Wunsch | auf Wunsch | – |
| Benutzer verwalten | ✅ | – | – | – | – |
| Im Shop zu eigenen Preisen mieten | – | – | – | – | ✅ |

- Neue Benutzer bekommen ein Startpasswort und setzen beim ersten Anmelden ihr eigenes.
- Zwei-Faktor-Anmeldung geht für jedes Konto und lässt sich für das ganze Team vorschreiben.
- Sperren wirkt sofort auf allen Geräten. Der letzte Admin kann sich nicht aussperren.
- Das Protokoll zeigt, wer wann was geändert hat.

## Etiketten

<img src="docs/bilder/etiketten.webp" alt="Etikettendruck mit Vorschau eines schwarzen Etiketts" width="100%">

Die Formate passen zu Thermotransferdruckern mit 300 dpi wie dem NIIMBOT M2:

| Größe | Wofür | Code |
| --- | --- | --- |
| **40 × 20 mm**, schwarz | Geräte und Cases | QR |
| **42 × 30 mm**, zum Umwickeln | Kabel bis etwa 8 mm | Strichcode längs oder QR |
| **24 × 20 mm**, zum Umwickeln | dünne Kabel | Strichcode längs oder QR |
| **50 × 30 mm**, weiß | große Cases | QR |

Du bekommst ein PDF in Originalgröße oder ein Bild für die App des Druckers. Auf den Etiketten für Geräte und Cases steht wahlweise das Logo von RNTL oder das von LNDNR.

> [!NOTE]
> Schwarze Etiketten brauchen ein **weißes** Farbband. Auf dünnen Kabeln liest sich der Strichcode zuverlässiger als ein QR-Code, weil er längs liegt und sich nicht mitkrümmt.

## Technik

```mermaid
flowchart LR
  H["Handy und Rechner"] -->|HTTPS| C[Caddy]
  C --> A["rntl<br/>Next.js"]
  A --> D[("PostgreSQL")]
  A --> F[/"Dateien"/]
  W["worker<br/>Mails, Firmware, Erinnerungen"] --> D
  B["backup<br/>jede Nacht, verschlüsselt"] --> D
  B --> F
  N["dein NAS"] -.->|holt Kopie ab| B
  A -.-> S["sevdesk, Stripe, KI<br/>freiwillig"]
```

<details>
<summary><b>So wechselt ein Gerät seinen Status</b></summary>

```mermaid
stateDiagram-v2
  direction LR
  [*] --> STANDBY
  STANDBY --> ONCUE: reserviert
  ONCUE --> READY: gepackt
  READY --> LIVE: ausgegeben
  LIVE --> WRAP: zurück
  WRAP --> STANDBY: Prüfung bestanden
  WRAP --> SERVICE: Schaden
  STANDBY --> SERVICE: Defekt
  SERVICE --> STANDBY: repariert
  STANDBY --> OFFLINE: ausgemustert
  ONCUE: ON CUE
```

</details>

<details>
<summary><b>Datenmodell im Überblick</b></summary>

```mermaid
erDiagram
  MODELL ||--o{ GERAET : "gibt es als"
  GERAET ||--o{ RESERVIERUNG : "ist gebucht in"
  PROJEKT ||--o{ PACKLISTE : "besteht aus"
  PACKLISTE ||--o{ RESERVIERUNG : "wird gedeckt durch"
  MODELL ||--o{ PACKLISTE : "steht auf"
  KONTAKT ||--o{ PROJEKT : "bucht"
  PROJEKT ||--o{ ANGEBOT : "bekommt"
  PROJEKT ||--o{ CREW : "braucht"
  GERAET ||--o{ REPARATUR : "hat"
  GERAET ||--o{ PRUEFUNG : "braucht"
  BELEG ||--o{ GERAET : "belegt den Kauf"
  GERAET |o--o{ GERAET : "liegt im Case"
```

</details>

<details>
<summary><b>Einstellungen in der <code>.env</code></b></summary>

| Name | Pflicht | Zweck |
| --- | :-: | --- |
| `PUBLIC_URL` | ✅ | Adresse der App, steht auch in den QR-Codes |
| `DOMAIN`, `COMPOSE_PROFILES` | | Domain und `https`, damit Caddy das Zertifikat holt |
| `AUTH_SECRET` | ✅ | Schlüssel für Anmeldungen, mindestens 32 Zeichen |
| `POSTGRES_PASSWORD` | ✅ | Passwort der Datenbank |
| `BACKUP_PASSWORD` | ✅ | Verschlüsselt die Sicherungen |
| `BACKUP_HOUR`, `BACKUP_KEEP` | | Uhrzeit und Aufbewahrung in Tagen |
| `TRUSTED_ORIGINS` | | Weitere erlaubte Adressen, mit Komma getrennt |
| `SMTP_URL`, `MAIL_FROM` | | E-Mail-Versand |
| `SEVDESK_TOKEN` | | Belege holen, Rechnungsentwürfe schicken |
| `ANTHROPIC_API_KEY`, `AI_MODEL` | | Rechnungen auslesen, Packlisten aus Briefings |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | | Online-Zahlung |

Ohne die freiwilligen Dienste läuft RNTL vollständig. Nachrichten sammeln sich dann im Postausgang, Belege trägst du von Hand ein.

</details>

### Entwickeln

```bash
npm install
docker run -d --name rntl-db -p 5432:5432 -e POSTGRES_USER=rntl -e POSTGRES_PASSWORD=rntl -e POSTGRES_DB=rntl postgres:17-alpine
export DATABASE_URL=postgres://rntl:rntl@localhost:5432/rntl
npm run db:migrate && npm run db:demo
npm run dev
```

| Befehl | Zweck |
| --- | --- |
| `npm test` | Regeln und Datenbank, zum Beispiel Verfügbarkeit, Preise und Abschreibung |
| `npm run test:e2e` | Kompletter Durchlauf im Browser, braucht vorher `npm run build` |
| `npm run typecheck` | Prüft die Typen |
| `npm run worker` | Startet den Hintergrunddienst |
| `npm run screenshots` | Erstellt die Bilder dieser Seite neu |

Die Tests löschen ihre Datenbank vor jedem Lauf. Sie nutzen `rntl_test`. Einmal anlegen mit `docker exec rntl-db createdb -U rntl rntl_test`. Eine andere wählst du mit `TEST_DATABASE_URL`.

<details>
<summary><b>Wo liegt was?</b></summary>

```text
src/app          Seiten, öffentliche Links und Schnittstelle
src/actions      Alles, was Daten ändert, jeweils mit Rechteprüfung
src/lib          Regeln: Verfügbarkeit, Preise, Abschreibung, Etiketten, Firmware
src/db           Datenmodell
src/components   Bausteine der Oberfläche
scripts          Migration, Hintergrunddienst, Beispieldaten, Notfallhilfe
docker           Caddy, Sicherung und Wiederherstellung
tests            Regeln, Datenbank und Abläufe im Browser
```

</details>

## Gut zu wissen

- Abschreibung und Marktwert sind Orientierungswerte. Maßgeblich ist dein Anlagenverzeichnis.
- Mietbedingungen, Impressum und Datenschutz sind Platzhalter. Lass sie prüfen, bevor du den Shop öffnest.
- Produktnamen in den Beispieldaten gehören ihren Herstellern. RNTL ist mit ihnen nicht verbunden.
- Lücke gefunden? Bitte so melden, wie es in [SECURITY.md](SECURITY.md) steht.

<p align="center">
  <br>
  <b>That’s a wrap.</b><br>
  <a href="#oben">Nach oben</a>
</p>
