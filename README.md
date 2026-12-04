# Labeldruck – Home-Assistant-Add-on

![Labeldruck](labeldruck/logo.png)

Versandlabels (PDF oder Bild) im Browser hochladen, zuschneiden, drehen und direkt auf dem
Zebra-Labeldrucker drucken – optimiert für iPhone und iPad.

## Funktionen

- **Upload** von PDF, PNG, JPG und HEIC (iPhone-Fotos) – per Datei, Drag & Drop oder
  **aus der Zwischenablage einfügen**. Bei mehrseitigen PDFs wird die Seite über Miniaturen gewählt;
  Zuschnitt und Drehung bleiben je Seite erhalten.
- **Zuschneiden wie in iOS Fotos**: Der Rahmen liegt anfangs genau auf der Seite (kein Rand).
  **Ein Finger** im Rahmen verschiebt ihn, an den **Ecken** wird er größer/kleiner. Außerhalb des
  Rahmens passiert nichts – es wird kein neuer Rahmen aufgezogen.
- **Zwei Finger** (solange beide auf dem Bildschirm sind): Dokument heranzoomen, verkleinern und
  verschieben. Wird das Dokument kleiner als der Rahmen, entsteht ein **weißer Rand** – genau so
  wird gedruckt. Am Computer/iPad mit Trackpad zoomt das Mausrad.
- **Labelformat oder Frei**: Im Modus „Labelformat 104×210“ hat der Rahmen fest das Druckformat –
  genau was im Rahmen liegt, wird gedruckt. Im Modus „Frei“ wird mit weißem Rand eingepasst.
- **Vollbild-Druckvorschau** nach Tipp auf „Drucken“ – genau das Bild, das gedruckt wird
  (antippen zum Vergrößern, um Barcodes zu prüfen), dann **Jetzt drucken**.
- **Drehen** in 90-Grad-Schritten (der Rahmen dreht mit).
- **„Automatisch zuschneiden“** entfernt den weißen Rand – nur auf Knopfdruck, nie automatisch.
- **Ergebnis-Vorschau**: Das Label wird auf genau **104 × 210 mm (Hochformat)** eingepasst,
  das Seitenverhältnis bleibt erhalten. Es entsteht ein PDF genau in dieser Seitengröße.
- **Schneller Direktdruck**: Das Add-on erzeugt selbst eine ZPL-Grafik (832 × 1680 Punkte, 203 dpi,
  reines Schwarzweiß ohne Dithering) und sendet sie per `lp -h host:port -d Zebra -o raw` an CUPS.
  Optional gibt es den Kompatibilitätsmodus mit dem alten PDF-Weg.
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
| `compat_mode`  | `false`            | Kompatibilitätsmodus: PDF an CUPS statt ZPL-Direktdruck        |
| `threshold`    | `128`              | Schwellwert Schwarzweiß (1–254, höher = kräftiger/dunkler)     |
| `page_size`    | `w295h595`         | CUPS-Seitengröße, nur im Kompatibilitätsmodus                  |
| `lp_options`   | *(leer)*           | Optionale weitere `-o`-Optionen, z. B. `Darkness=20 media=…`  |

Beispiel:

```yaml
printer_host: "192.168.178.50"
printer_port: 631
printer_name: "Zebra"
compat_mode: false
threshold: 128
page_size: "w295h595"
lp_options: ""
```

Daraus entsteht beim Drucken dieser Befehl (Direktdruck, Standard):

```text
lp -h 192.168.178.50:631 -d Zebra -t Labeldruck -o raw label.zpl
```

Die ZPL-Datei enthält eine komprimierte Grafik `^XA^PW832^LL1680^FO0,0^GFA,…^FS^XZ` und ist meist
nur wenige Kilobyte groß – deshalb druckt der Zebra praktisch sofort.

Im **Kompatibilitätsmodus** (`compat_mode: true`) wird wie früher ein PDF geschickt:

```text
lp -h 192.168.178.50:631 -d Zebra -t Labeldruck -o PageSize=w295h595 label.pdf
```

Tipp: Ist der Druck zu hell oder zu fett, `threshold` anpassen (z. B. 150 für kräftiger, 110 für
feiner). Druckt der Zebra im Direktdruck gar nichts, kurz den Kompatibilitätsmodus testen und prüfen,
ob die CUPS-Warteschlange Rohdaten annimmt.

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
2. **ⓘ** → **Im Share-Sheet anzeigen**. In der ersten Aktion („… von Share-Sheet erhalten“) nur
   **Bilder**, **PDFs** und **Dateien** auswählen und alles andere abwählen (sonst wandelt iOS das
   PDF z. B. in „Rich Text“/HTML um); bei „Wenn es keine Eingabe gibt“
   **Nach Dateien fragen** wählen.
3. Aktion **Inhalte von URL abrufen**: URL `http://<HA-IP>:8099/api/upload`. Dann auf den Pfeil
   **›** tippen und einstellen: Methode **POST**, Hauptteil anfordern **Formular**, neues Feld
   **Datei** mit Schlüssel `file` und Wert **Kurzbefehleingabe**.
4. Aktion **Wörterbuchwert abrufen**: Wert für `open_url` in **Inhalte der URL**.
5. Aktion **URLs öffnen** mit dem Wörterbuchwert.

Danach in Mail/Dateien: **Teilen → Labeldruck** – das Label öffnet sich direkt zum Zuschneiden.
Geht etwas schief (z. B. Methode nicht POST oder keine Datei übergeben), öffnet sich die App mit
einer Fehlermeldung, die sagt, was im Kurzbefehl zu ändern ist.

## Ablauf

1. **Datei auswählen** oder **Aus Zwischenablage einfügen** antippen (PDF/Bild vorher kopieren).
   Über `http://<HA-IP>:8099` erlaubt iOS keinen direkten Zugriff auf die Zwischenablage – dann
   erscheint ein Feld: gedrückt halten → **Einfügen**.
2. Bei mehrseitigen PDFs die Seite oben über die Miniaturen wählen.
3. Bei Bedarf drehen, den Rahmen anpassen (ein Finger) bzw. das Dokument zoomen (zwei Finger)
   oder **Automatisch zuschneiden** antippen. **Ganze Seite** zeigt die komplette Seite im Labelformat.
4. **Drucken** antippen: Die Vollbild-Vorschau zeigt genau das Schwarzweiß-Bild, das gedruckt wird.
   Antippen vergrößert es (Barcodes prüfen). Mit **Jetzt drucken** bestätigen.
5. Grüne Meldung bei Erfolg, rote Meldung mit Fehlertext bei Problemen.
   Mit **Nochmal drucken** wird dasselbe Label erneut gedruckt.

## Technik

- Basis: Home-Assistant-Base-Image (Alpine), Python 3 mit Flask/Waitress, Pillow,
  pillow-heif, pdf2image (Poppler) und cups-client.
- PDF-Seiten werden mit 300 dpi gerastert. Direktdruck: Das Label wird auf 832 × 1680 Punkte
  (203 dpi) eingepasst, weiß aufgefüllt, mit festem Schwellwert in Schwarzweiß gewandelt und als
  ZPL `^GFA` mit ZPL-ASCII-Kompression kodiert. Kompatibilitätsmodus: Graustufen-PDF mit exakt
  294,8 × 595,3 pt (104 × 210 mm).
- Hochgeladene Dateien liegen nur temporär im Container und werden nach 6 Stunden gelöscht.
- Getestet für amd64 (z. B. Celeron J4105); aarch64 wird ebenfalls gebaut.

## Fehlerbehebung

| Meldung                                    | Ursache / Lösung                                                         |
| ------------------------------------------ | ------------------------------------------------------------------------ |
| „Zeitüberschreitung … antwortet nicht“     | `printer_host`/`printer_port` prüfen, CUPS-Server erreichbar?            |
| `lp: The printer or class does not exist.` | `printer_name` muss exakt dem Warteschlangennamen in CUPS entsprechen.   |
| `lp: Forbidden` / `Unauthorized`           | In CUPS Drucker freigeben bzw. Zugriff aus dem Netz erlauben.            |
| Label zu klein gedruckt                    | Ausschnitt ist quer → einmal drehen, oder enger zuschneiden.             |
| Text/Adresse fehlt im Label               | Add-on auf Version 1.5.1 oder neuer aktualisieren (Ersatzschriften).     |

Details stehen im Reiter **Protokoll** des Add-ons.

## Icons neu erzeugen

```bash
python3 tools/make_icons.py
```
