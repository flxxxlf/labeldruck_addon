# Labeldruck – Home-Assistant-Add-on

![Labeldruck](labeldruck/logo.png)

Versandlabels (PDF oder Bild) im Browser hochladen, zuschneiden, drehen und direkt auf dem
Zebra-Labeldrucker drucken – optimiert für iPhone und iPad.

## Funktionen

- **Upload** von PDF, PNG, JPG und HEIC (iPhone-Fotos) – per Datei, Drag & Drop oder
  **aus der Zwischenablage einfügen**. Bei mehrseitigen PDFs wird die Seite über Miniaturen gewählt;
  Zuschnitt und Drehung bleiben je Seite erhalten.
- **Zuschneide-Rahmen** in der Vorschau: mit dem Finger verschieben, an den Ecken ziehen
  oder außerhalb einen neuen Rahmen aufziehen.
- **Labelformat oder Frei**: Im Modus „Labelformat 104×210“ hat der Rahmen fest das Druckformat –
  genau was im Rahmen liegt, wird gedruckt. Im Modus „Frei“ wird mit weißem Rand eingepasst.
- **Über den Rand hinaus**: Der Rahmen darf über die Seite hinausragen. Der Bereich außerhalb
  (weiß gestreift) wird weiß gedruckt – nichts wird abgeschnitten.
- **Live-Druckvorschau** während des Zuschneidens (iPhone: kleines Bild in der Ecke, antippen zum Vergrößern).
- **Drehen** in 90-Grad-Schritten (der Rahmen dreht mit).
- **„Automatisch zuschneiden“** entfernt den weißen Rand – nur auf Knopfdruck, nie automatisch.
- **Ergebnis-Vorschau**: Das Label wird auf genau **104 × 210 mm (Hochformat)** eingepasst,
  das Seitenverhältnis bleibt erhalten. Es entsteht ein PDF genau in dieser Seitengröße.
- **Drucken per IPP** an den CUPS-Server (`lp -h host:port -d Zebra -o PageSize=w295h595`).
- Deutliche **Erfolgs-/Fehlermeldung**, Knopf **„Nochmal drucken“**, PDF zum Ansehen/Speichern.
- Zugriff über die **Seitenleiste** (Ingress, Symbol `mdi:printer`) und zusätzlich über
  **Port 8099** ohne Home-Assistant-Login im Heimnetz.
- **PWA**: Am iPhone/iPad über „Zum Home-Bildschirm“ wie eine App starten.

## Installation

1. In Home Assistant **Einstellungen → Add-ons → Add-on-Store** öffnen.
2. Oben rechts auf **⋮ → Repositories** tippen.
3. Diese URL eintragen und **Hinzufügen** wählen:

   ```text
   https://github.com/flxxxlf/labeldruck_addon
   ```

4. Den Add-on-Store neu laden (⋮ → **Nach Updates suchen**), dann **Labeldruck** auswählen
   und **Installieren**. Das Image wird lokal gebaut, das dauert beim ersten Mal einige Minuten.
5. Im Reiter **Konfiguration** die Druckerdaten eintragen (siehe unten) und speichern.
6. Im Reiter **Info** das Add-on **Starten** und **In Seitenleiste anzeigen** aktivieren.

## Konfiguration

| Option         | Standard           | Bedeutung                                                      |
| -------------- | ------------------ | -------------------------------------------------------------- |
| `printer_host` | `192.168.178.XX`   | IP-Adresse bzw. Hostname des CUPS-Servers                      |
| `printer_port` | `631`              | IPP-Port des CUPS-Servers                                      |
| `printer_name` | `Zebra`            | Name der Druckwarteschlange in CUPS                            |
| `page_size`    | `w295h595`         | CUPS-Seitengröße (104 × 210 mm in Punkt)                       |
| `lp_options`   | *(leer)*           | Optionale weitere `-o`-Optionen, z. B. `Darkness=20 media=…`  |

Beispiel:

```yaml
printer_host: "192.168.178.50"
printer_port: 631
printer_name: "Zebra"
page_size: "w295h595"
lp_options: ""
```

Daraus entsteht beim Drucken dieser Befehl:

```text
lp -h 192.168.178.50:631 -d Zebra -o PageSize=w295h595 -t Labeldruck label.pdf
```

Der CUPS-Server muss Druckaufträge aus dem Netz annehmen (in CUPS „Drucker freigeben“ bzw.
`cupsctl --share-printers`). Oben rechts in der Oberfläche zeigt ein Punkt an, ob der Drucker
erreichbar ist (grün) oder nicht (rot); Antippen prüft erneut.

## Zugriff

- **Seitenleiste** in Home Assistant (Ingress). Der Eintrag ist auch für Nicht-Admins sichtbar.
- **Direkt im Heimnetz** ohne Home-Assistant-Login:

  ```text
  http://<HA-IP>:8099
  ```

  Den Port kannst du im Reiter **Netzwerk** des Add-ons ändern oder (Feld leeren) abschalten.
  Achtung: Jeder im Heimnetz kann über diesen Port drucken. Den Port nicht ins Internet freigeben.

## Als App auf dem iPhone/iPad (PWA)

1. In **Safari** `http://<HA-IP>:8099` öffnen (nicht über die Home-Assistant-App, da diese
   Ingress im eigenen Fenster öffnet).
2. Auf **Teilen** (Quadrat mit Pfeil) tippen → **Zum Home-Bildschirm**.
3. Der Name „Labeldruck“ und das Labeldrucker-Symbol sind bereits vorbelegt → **Hinzufügen**.

Die App startet dann im Vollbild ohne Browserleiste.

## PDFs mit einem Tipp senden (iOS-Kurzbefehl)

Safari lässt Webseiten nicht direkt auf die Zwischenablage zugreifen (über `http://` gar nicht,
und PDFs gibt Safari auch über HTTPS nicht heraus). Der zuverlässigste Weg für PDFs aus Mail oder
Dateien ist deshalb ein Kurzbefehl im Teilen-Menü – die Anleitung steht auch im Startbildschirm
unter „PDF aus Mail oder Dateien mit einem Tipp senden“:

1. App **Kurzbefehle** → **+** → Name **Labeldruck**.
2. **ⓘ** → **Im Share-Sheet anzeigen**, „Empfängt“: **PDFs**, **Bilder**, **Dateien**.
3. Aktion **Inhalte von URL abrufen**: URL `http://<HA-IP>:8099/api/upload`, Methode **POST**,
   Hauptteil **Formular**, Feld **Datei** mit Schlüssel `file` und Wert **Kurzbefehleingabe**.
4. Aktion **Wörterbuchwert abrufen**: Wert für `open_url` in **Inhalte der URL**.
5. Aktion **URLs öffnen** mit dem Wörterbuchwert.

Danach in Mail/Dateien: **Teilen → Labeldruck** – das Label öffnet sich direkt zum Zuschneiden.

## Ablauf

1. **Datei auswählen** oder **Aus Zwischenablage einfügen** antippen (PDF/Bild vorher kopieren).
   Über `http://<HA-IP>:8099` erlaubt iOS keinen direkten Zugriff auf die Zwischenablage – dann
   erscheint ein Feld: gedrückt halten → **Einfügen**.
2. Bei mehrseitigen PDFs die Seite oben über die Miniaturen wählen.
3. Bei Bedarf drehen und den Rahmen anpassen oder **Automatisch zuschneiden** antippen.
4. Die **Druckvorschau** zeigt live, wie das Label auf 104 × 210 mm aussieht.
5. **Drucken** – grüne Meldung bei Erfolg, rote Meldung mit Fehlertext bei Problemen.
   Mit **Nochmal drucken** wird dasselbe Label erneut gedruckt.

## Technik

- Basis: Home-Assistant-Base-Image (Alpine), Python 3 mit Flask/Waitress, Pillow,
  pillow-heif, pdf2image (Poppler) und cups-client.
- PDF-Seiten werden mit 300 dpi gerastert. Das Label wird mit 12 px/mm (304,8 dpi)
  in Graustufen erzeugt; die PDF-Seite ist exakt 294,8 × 595,3 pt (104 × 210 mm).
- Hochgeladene Dateien liegen nur temporär im Container und werden nach 6 Stunden gelöscht.
- Getestet für amd64 (z. B. Celeron J4105); aarch64 wird ebenfalls gebaut.

## Fehlerbehebung

| Meldung                                    | Ursache / Lösung                                                         |
| ------------------------------------------ | ------------------------------------------------------------------------ |
| „Zeitüberschreitung … antwortet nicht“     | `printer_host`/`printer_port` prüfen, CUPS-Server erreichbar?            |
| `lp: The printer or class does not exist.` | `printer_name` muss exakt dem Warteschlangennamen in CUPS entsprechen.   |
| `lp: Forbidden` / `Unauthorized`           | In CUPS Drucker freigeben bzw. Zugriff aus dem Netz erlauben.            |
| Label zu klein gedruckt                    | Ausschnitt ist quer → einmal drehen, oder enger zuschneiden.             |

Details stehen im Reiter **Protokoll** des Add-ons.

## Icons neu erzeugen

```bash
python3 tools/make_icons.py
```
