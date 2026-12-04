# Changelog

## 1.5.1

- Behoben: Bei manchen PDFs (z. B. DHL-Rücksendeetiketten) fehlte der Text, etwa die Adresse.
  Diese PDFs enthalten die Schrift (Helvetica/Arial) nicht selbst, und im Add-on war keine
  Ersatzschrift installiert. Jetzt sind maßgleiche Ersatzschriften (Liberation, DejaVu) dabei.

## 1.5.0

- Neue Bedienung beim Zuschneiden: ein Finger verschiebt den Rahmen oder zieht ihn an den Ecken
  größer/kleiner; außerhalb des Rahmens wird kein neuer Rahmen mehr aufgezogen.
- Zwei Finger zoomen und verschieben das Dokument unter dem Rahmen. Kleiner als der Rahmen
  ergibt einen weißen Rand. Anfangs gibt es keinen Rand.
- Der Bereich außerhalb der Seite wird schlicht weiß statt gestreift angezeigt.
- Rahmen wird nach der Geste wieder groß eingepasst; Mausrad zoomt am Computer.
- CSS/JS mit Versionsparameter, damit Safari/PWA nach Updates sicher die neue Oberfläche lädt.

## 1.4.3

- Kurzbefehl: Hat iOS das geteilte PDF in HTML („Rich Text“) umgewandelt, werden eingebettete
  Dateien oder Links daraus genutzt; sonst erklärt die Meldung die nötige Einstellung im Kurzbefehl.

## 1.4.2

- Upload per Kurzbefehl versteht jetzt alle üblichen Varianten: Formularfeld „Datei“, Datei als
  Anfrageinhalt, Base64 (Textfeld, JSON oder Rohtext) und Links. PDFs werden am Inhalt erkannt.
- Klare Fehlermeldung, was tatsächlich angekommen ist (z. B. „Textfeld file … – muss Typ Datei sein“).

## 1.4.1

- Teilen-Kurzbefehl robuster: Upload-Antwort enthält immer einen gültigen `open_url`, bei Fehlern
  (z. B. Methode GET, keine Datei) öffnet sich die App mit einer verständlichen Meldung.
- Datei kann auch direkt als Anfrageinhalt gesendet werden.
- Anleitung ergänzt (Optionen aufklappen, Eingabetypen, „Nach Dateien fragen“).

## 1.4.0

- **Schnellerer Druck (Direktdruck):** Das Add-on rechnet das Label selbst auf 832 × 1680 Punkte
  (104 × 210 mm bei 203 dpi) um, wandelt es mit festem Schwellwert ohne Dithering in reines
  Schwarzweiß und sendet es als komprimierte ZPL-Grafik per `lp -o raw` – CUPS rechnet nichts mehr um.
- Neue Optionen **Kompatibilitätsmodus** (alter PDF-Weg, Standard: aus) und **Schwellwert**.
- **Vollbild-Druckvorschau** nach Tipp auf „Drucken“ mit genau dem Bild, das gedruckt wird
  (antippen zum Vergrößern). Die kleinen Vorschauen beim Zuschneiden sind entfallen.
- Zuschneiden: Rahmen auch im Labelformat an den Kanten und mit zwei Fingern größer/kleiner ziehen,
  auch über den Seitenrand hinaus. Größerer Zuschneidebereich und größere Griffe auf dem Handy.

## 1.3.0

- Einfügen robuster: Dateien werden am Inhalt erkannt (PDF auch ohne Dateityp), kopierte Links
  zu PDFs/Bildern werden geladen.
- Knopf „Aus Zwischenablage einfügen“ fügt in sicherem Kontext (HTTPS) direkt ein.
- Neu: iOS-Kurzbefehl „Teilen → Labeldruck“ – PDFs aus Mail/Dateien mit einem Tipp öffnen
  (Anleitung im Startbildschirm, Links mit `?job=`).

## 1.2.0

- Der Zuschneide-Rahmen darf über den Seitenrand hinausgehen. Der Bereich außerhalb der Seite
  wird weiß gestreift angezeigt und weiß gedruckt – so wird ein Label, das nicht ganz auf die
  Seite passt, nicht mehr abgeschnitten.
- „Ganze Seite“ im Labelformat umschließt jetzt die komplette Seite.

## 1.1.0

- Neues Design im Stil von iOS 26 (Glas-Optik, schwebende Druckleiste, Dunkelmodus).
- Zuschnitt „Labelformat 104×210“: Rahmen hat fest das Druckformat, was darin liegt, wird gedruckt.
  Alternativ „Frei“.
- Live-Druckvorschau beim Zuschneiden (iPhone: kleines Vorschaubild in der Ecke).
- Einfügen aus der Zwischenablage (Bild oder PDF).
- Seitenauswahl mit Miniaturen; Zuschnitt und Drehung bleiben je Seite erhalten.
- Statusanzeige „Labeldrucker bereit“, Erfolgsmeldung ohne Auftragsnummer.
- Neues, minimalistisches Symbol.

## 1.0.0

- Erste Version: Upload von PDF/PNG/JPG/HEIC, Seitenauswahl, Zuschneiden, Drehen,
  automatisches Zuschneiden, Ausgabe als PDF 104 × 210 mm, Druck per IPP (`lp`).
- Ingress mit Seitenleisten-Eintrag und zusätzlicher Port 8099 für das Heimnetz.
- PWA-Unterstützung („Zum Home-Bildschirm“).
