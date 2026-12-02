# Changelog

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
