"""Labeldruck – Versandlabels zuschneiden, drehen und auf einem Zebra-Drucker drucken."""
from __future__ import annotations

import logging
import os
import re
import base64
import binascii
import hashlib
import io
import json
import shlex
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

from flask import Flask, abort, jsonify, render_template, request, send_file
from PIL import Image, ImageOps
from pdf2image import convert_from_path, pdfinfo_from_path

from zpl import image_to_zpl, to_monochrome

try:
    from pillow_heif import register_heif_opener

    register_heif_opener()
    HEIC_SUPPORT = True
except Exception:  # pragma: no cover
    HEIC_SUPPORT = False

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("labeldruck")

# --- Konfiguration --------------------------------------------------------
PRINTER_HOST = os.environ.get("PRINTER_HOST", "192.168.178.XX")
PRINTER_PORT = os.environ.get("PRINTER_PORT", "631")
PRINTER_NAME = os.environ.get("PRINTER_NAME", "Zebra")
PAGE_SIZE = os.environ.get("PAGE_SIZE", "w295h595")
LP_OPTIONS = os.environ.get("LP_OPTIONS", "")
# Kompatibilitätsmodus: altes Verfahren (PDF an CUPS, CUPS rechnet um)
COMPAT_MODE = os.environ.get("COMPAT_MODE", "false").lower() in ("1", "true", "yes", "on")
THRESHOLD = min(254, max(1, int(os.environ.get("THRESHOLD", "128") or 128)))
LISTEN_PORT = int(os.environ.get("LISTEN_PORT", "8099"))

# Zielformat: 104 x 210 mm.
LABEL_W_MM, LABEL_H_MM = 104, 210
# Direktdruck (ZPL): 203 dpi -> 832 x 1680 Punkte
ZPL_W_PX, ZPL_H_PX = 832, 1680
# Kompatibilitätsmodus (PDF): 12 px/mm (= 304,8 dpi) ergibt exakte Seitengröße im PDF.
PX_PER_MM = 12
LABEL_W_PX, LABEL_H_PX = LABEL_W_MM * PX_PER_MM, LABEL_H_MM * PX_PER_MM
LABEL_DPI = PX_PER_MM * 25.4

RENDER_DPI = 300          # Auflösung, mit der PDF-Seiten gerastert werden
PREVIEW_MAX = 1600        # max. Kantenlänge der Vorschau im Browser
MAX_UPLOAD = 40 * 1024 * 1024
MAX_AGE_S = 6 * 3600      # Uploads werden nach 6 h gelöscht

WORK = Path(os.environ.get("WORK_DIR", tempfile.gettempdir())) / "labeldruck"
WORK.mkdir(parents=True, exist_ok=True)

Image.MAX_IMAGE_PIXELS = 120_000_000

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD

_ID_RE = re.compile(r"^[a-f0-9]{32}$")
_lock = threading.Lock()


# --- Hilfsfunktionen ------------------------------------------------------
def job_dir(job_id: str) -> Path:
    if not _ID_RE.match(job_id or ""):
        abort(404, "Upload nicht gefunden – bitte Datei erneut hochladen.")
    d = WORK / job_id
    if not d.is_dir():
        abort(404, "Upload nicht gefunden – bitte Datei erneut hochladen.")
    return d


def cleanup_old() -> None:
    now = time.time()
    for d in WORK.iterdir():
        try:
            if d.is_dir() and now - d.stat().st_mtime > MAX_AGE_S:
                shutil.rmtree(d, ignore_errors=True)
        except OSError:
            pass


def page_image(d: Path, page: int) -> Image.Image:
    """Liefert die Seite in voller Auflösung (gecacht als PNG)."""
    cached = d / f"page-{page}.png"
    if cached.exists():
        return Image.open(cached)
    src = d / "source.pdf"
    if not src.exists():
        abort(404)
    with _lock:
        if not cached.exists():
            imgs = convert_from_path(
                str(src), dpi=RENDER_DPI, first_page=page, last_page=page, fmt="png"
            )
            if not imgs:
                abort(400, "Seite konnte nicht gelesen werden.")
            imgs[0].convert("RGB").save(cached)
    return Image.open(cached)


def flatten(img: Image.Image) -> Image.Image:
    """Transparenz auf Weiß legen, nach RGB wandeln."""
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        img = img.convert("RGBA")
        bg = Image.new("RGB", img.size, (255, 255, 255))
        bg.paste(img, mask=img.split()[-1])
        return bg
    return img.convert("RGB")


def rotate(img: Image.Image, rotation: int) -> Image.Image:
    """Dreht im Uhrzeigersinn um 0/90/180/270 Grad."""
    rotation %= 360
    if rotation == 90:
        return img.transpose(Image.Transpose.ROTATE_270)
    if rotation == 180:
        return img.transpose(Image.Transpose.ROTATE_180)
    if rotation == 270:
        return img.transpose(Image.Transpose.ROTATE_90)
    return img


def parse_params(data: dict):
    try:
        page = int(data.get("page", 1))
        rotation = int(data.get("rotation", 0)) % 360
        crop = data.get("crop") or {"x": 0, "y": 0, "w": 1, "h": 1}
        x, y, w, h = (float(crop[k]) for k in ("x", "y", "w", "h"))
    except (TypeError, ValueError, KeyError):
        abort(400, "Ungültige Parameter.")
    if rotation not in (0, 90, 180, 270):
        abort(400, "Ungültige Drehung.")
    # Der Rahmen darf über die Seite hinausragen (dort wird weiß gedruckt)
    if not all(map(lambda v: v == v and abs(v) < 10, (x, y, w, h))):
        abort(400, "Ungültiger Zuschnitt.")
    if w < 0.01 or h < 0.01:
        abort(400, "Zuschnitt ist zu klein.")
    if x + w <= 0 or y + h <= 0 or x >= 1 or y >= 1:
        abort(400, "Der Rahmen liegt komplett außerhalb der Seite.")
    return page, rotation, (x, y, w, h)


def source_image(d: Path, page: int) -> Image.Image:
    if (d / "source.pdf").exists():
        return page_image(d, page)
    return Image.open(d / "source.png")


def build_label(d: Path, page: int, rotation: int, crop,
                size: tuple[int, int] = (LABEL_W_PX, LABEL_H_PX)) -> Image.Image:
    tw, th = size  # Zielgröße in Pixeln
    img = rotate(flatten(source_image(d, page)), rotation)
    W, H = img.size
    x, y, w, h = crop
    # Zuschnitt in Pixeln (darf über die Seite hinausragen)
    cx0, cy0, cw, ch = x * W, y * H, w * W, h * H

    # Seitenverhältnis erhalten, auf 104 x 210 mm einpassen, zentrieren, weiß auffüllen
    scale = min(tw / cw, th / ch)
    off_x = (tw - cw * scale) / 2
    off_y = (th - ch * scale) / 2
    canvas = Image.new("L", (tw, th), 255)

    # Nur der Teil des Rahmens, der auf der Seite liegt, enthält Bildinhalt – Rest bleibt weiß
    ix0, iy0 = max(0, round(cx0)), max(0, round(cy0))
    ix1, iy1 = min(W, round(cx0 + cw)), min(H, round(cy0 + ch))
    if ix1 > ix0 and iy1 > iy0:
        part = img.crop((ix0, iy0, ix1, iy1)).convert("L")
        dx0 = round(off_x + (ix0 - cx0) * scale)
        dy0 = round(off_y + (iy0 - cy0) * scale)
        dx1 = round(off_x + (ix1 - cx0) * scale)
        dy1 = round(off_y + (iy1 - cy0) * scale)
        nw, nh = max(1, dx1 - dx0), max(1, dy1 - dy0)
        part = part.resize((nw, nh), Image.Resampling.LANCZOS)
        canvas.paste(part, (dx0, dy0))
    return canvas


def save_label_pdf(label: Image.Image, path: Path) -> None:
    label.save(path, "PDF", resolution=LABEL_DPI, title="Versandlabel")


def lp_command(path: Path, raw: bool) -> list[str]:
    cmd = ["lp", "-h", f"{PRINTER_HOST}:{PRINTER_PORT}", "-d", PRINTER_NAME, "-t", "Labeldruck"]
    if raw:
        cmd += ["-o", "raw"]          # ZPL unverändert an den Drucker, CUPS rechnet nichts um
    else:
        cmd += ["-o", f"PageSize={PAGE_SIZE}"]
    for opt in shlex.split(LP_OPTIONS or ""):
        cmd += ["-o", opt]
    cmd.append(str(path))
    return cmd


def render_output(d: Path, page: int, rotation: int, crop) -> dict:
    """Erzeugt Druckdatei + Vorschaubild (mit Cache, damit Vorschau und Druck nicht doppelt rechnen)."""
    mode = "pdf" if COMPAT_MODE else "zpl"
    key = hashlib.sha1(json.dumps(
        [mode, THRESHOLD, page, rotation, [round(v, 6) for v in crop]]).encode()).hexdigest()[:16]
    out = {"mode": mode, "preview": d / f"out-{key}.png",
           "file": d / f"out-{key}.{'pdf' if COMPAT_MODE else 'zpl'}"}
    if out["file"].exists() and out["preview"].exists():
        return out
    t0 = time.monotonic()
    if COMPAT_MODE:
        label = build_label(d, page, rotation, crop)
        save_label_pdf(label, out["file"])
        label.resize((ZPL_W_PX, ZPL_H_PX), Image.Resampling.LANCZOS).save(out["preview"], optimize=True)
    else:
        mono = to_monochrome(build_label(d, page, rotation, crop, (ZPL_W_PX, ZPL_H_PX)), THRESHOLD)
        out["file"].write_text(image_to_zpl(mono), encoding="ascii")
        mono.save(out["preview"], optimize=True)
    log.info("Label erzeugt (%s) in %.2f s", mode, time.monotonic() - t0)
    return out


# --- Routen ---------------------------------------------------------------
@app.get("/")
def index():
    return render_template(
        "index.html",
        printer=f"{PRINTER_NAME} @ {PRINTER_HOST}:{PRINTER_PORT}",
        label_w=LABEL_W_MM,
        label_h=LABEL_H_MM,
        heic=HEIC_SUPPORT,
        v=ASSET_VERSION,
    )


# Cache-Busting für Safari/PWA: neue Version des Add-ons lädt sicher neues CSS/JS
ASSET_VERSION = str(int(max(
    os.path.getmtime(os.path.join(os.path.dirname(__file__), "static", f)) for f in ("app.js", "style.css")
)))


@app.get("/manifest.webmanifest")
def manifest():
    resp = send_file(Path(app.static_folder) / "manifest.webmanifest")
    resp.mimetype = "application/manifest+json"
    return resp


def process_upload(d: Path, raw: Path) -> tuple[int, str]:
    """Erkennt PDF bzw. Bild am Inhalt (nicht an Endung/MIME-Typ) und bereitet es auf."""
    with open(raw, "rb") as fh:
        head = fh.read(1024)
    if b"%PDF" in head:
        raw.rename(d / "source.pdf")
        try:
            pages = int(pdfinfo_from_path(str(d / "source.pdf"))["Pages"])
        except Exception as exc:
            raise ValueError("PDF konnte nicht gelesen werden.") from exc
        if pages < 1:
            raise ValueError("Das PDF enthält keine Seiten.")
        return pages, "pdf"
    try:
        img = Image.open(raw)
        img = ImageOps.exif_transpose(img)
        img = flatten(img)
    except Exception as exc:
        raise ValueError(
            "Dateiformat wird nicht unterstützt. Erlaubt sind PDF, PNG, JPG und HEIC."
        ) from exc
    img.save(d / "source.png")
    raw.unlink()
    return 1, "image"


def new_job() -> tuple[str, Path]:
    cleanup_old()
    job_id = uuid.uuid4().hex
    d = WORK / job_id
    d.mkdir(parents=True)
    return job_id, d


def app_url(**params) -> str:
    """Absolute Adresse der App (für den iOS-Kurzbefehl), optional mit Parametern."""
    query = urllib.parse.urlencode(params)
    return f"{request.host_url}{'?' + query if query else ''}"


def upload_error(msg: str):
    """Fehler beim Upload. Für den Kurzbefehl immer mit gültigem open_url (zeigt den Fehler in der App)
    und Status 200, damit „Inhalte von URL abrufen“ die Antwort sicher weitergibt."""
    log.warning("Upload abgelehnt: %s", msg)
    return jsonify(ok=False, error=msg, open_url=app_url(error=msg))


def finish_upload(job_id: str, d: Path, raw: Path, name: str):
    try:
        pages, kind = process_upload(d, raw)
    except ValueError as exc:
        shutil.rmtree(d, ignore_errors=True)
        if request.path == "/api/upload":
            return upload_error(str(exc))
        return jsonify(ok=False, error=str(exc)), 400
    (d / "name.txt").write_text(name, encoding="utf-8")
    log.info("Upload %s: %s (%s, %d Seite(n))", job_id, name, kind, pages)
    # open_url: für den iOS-Kurzbefehl „Teilen → Labeldruck“
    return jsonify(ok=True, id=job_id, pages=pages, kind=kind, name=name,
                   open_url=app_url(job=job_id))


def _is_label_data(data: bytes) -> bool:
    """PDF oder lesbares Bild?"""
    if b"%PDF" in data[:1024]:
        return True
    try:
        with Image.open(io.BytesIO(data)) as im:
            im.verify()
        return True
    except Exception:
        return False


_B64_RE = re.compile(rb"^[A-Za-z0-9+/=_\-\s]+$")


def _from_base64(text: bytes) -> bytes | None:
    """Kurzbefehle kodieren Dateien in JSON/Text als Base64 – hier zurückwandeln."""
    t = text.strip()
    if t[:5].lower() == b"data:" and b"," in t:
        t = t.split(b",", 1)[1]
    t = t.strip(b'"')
    if len(t) < 64 or not _B64_RE.match(t):
        return None
    try:
        data = base64.b64decode(re.sub(rb"\s+", b"", t) + b"==", altchars=b"-_" if b"-" in t or b"_" in t else None)
    except (binascii.Error, ValueError):
        return None
    return data if _is_label_data(data) else None


def _json_strings(obj):
    if isinstance(obj, str):
        yield obj
    elif isinstance(obj, dict):
        for v in obj.values():
            yield from _json_strings(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from _json_strings(v)


def _describe(data: bytes) -> str:
    size = f"{len(data) / 1024:.0f} KB" if len(data) >= 1024 else f"{len(data)} Bytes"
    head = data[:24].decode("latin-1").replace("\n", " ").replace("\r", " ")
    return f"{size}, beginnt mit „{head}…“"


def extract_upload() -> tuple[bytes | None, str, str | None, list[str]]:
    """Sucht in der Anfrage nach PDF/Bild – egal ob als Datei, Rohdaten, Base64 oder Link.

    Rückgabe: (Daten, Name, Link, Beschreibung dessen, was angekommen ist)."""
    seen: list[str] = []
    candidates: list[tuple[bytes, str]] = []
    texts: list[str] = []

    if request.mimetype in ("multipart/form-data", "application/x-www-form-urlencoded"):
        for key, f in request.files.items(multi=True):
            data = f.read()
            seen.append(f"Datei „{key}“ ({f.filename or 'ohne Name'}, {_describe(data)})")
            candidates.append((data, f.filename or "Label"))
        for key, value in request.form.items(multi=True):
            seen.append(f"Textfeld „{key}“ ({len(value)} Zeichen)")
            texts.append(value)
    else:
        body = request.get_data()
        if body:
            seen.append(f"Anfrageinhalt {request.mimetype or 'ohne Typ'} ({_describe(body)})")
            candidates.append((body, "Label"))
            if request.mimetype == "application/json" or body[:1] in (b"{", b"["):
                try:
                    texts.extend(_json_strings(json.loads(body)))
                except ValueError:
                    pass
            else:
                texts.append(body.decode("utf-8", "ignore"))

    for data, name in candidates:
        if _is_label_data(data):
            return data, name, None, seen
    # iOS wandelt geteilte Dateien manchmal in HTML („Rich Text“) um:
    # eingebettete Daten oder Links daraus verwenden
    for data, _ in candidates:
        if b"<html" not in data[:512].lower():
            continue
        for m in re.finditer(rb"data:[\w/+.-]+;base64,([A-Za-z0-9+/=\s]+)", data):
            dec = _from_base64(m.group(1))
            if dec:
                return dec, "Label", None, seen
        for m in re.finditer(rb"(?:href|src)\s*=\s*[\"'](https?://[^\"'<>\s]+)", data):
            return None, "Label", m.group(1).decode("utf-8", "ignore"), seen
    for data, name in candidates:
        dec = _from_base64(data)
        if dec:
            return dec, name, None, seen
    for t in texts:
        dec = _from_base64(t.encode("utf-8", "ignore"))
        if dec:
            return dec, "Label", None, seen
    for t in texts:
        m = re.match(r"^\s*(https?://\S+)\s*$", t)
        if m:
            return None, "Label", m.group(1), seen
    return None, "Label", None, seen


def download_url(url: str, raw: Path) -> None:
    req = urllib.request.Request(url, headers={"User-Agent": "Labeldruck/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp, open(raw, "wb") as out:
            total = 0
            while chunk := resp.read(65536):
                total += len(chunk)
                if total > MAX_UPLOAD:
                    raise ValueError("Die Datei hinter dem Link ist zu groß.")
                out.write(chunk)
    except ValueError:
        raise
    except Exception as exc:
        log.warning("Download fehlgeschlagen: %s (%s)", url, exc)
        raise ValueError("Der Link konnte nicht geladen werden.") from exc


@app.route("/api/upload", methods=["GET", "POST"])
def upload():
    if request.method == "GET":
        return upload_error("Kurzbefehl: Bei „Inhalte von URL abrufen“ muss die Methode POST sein.")
    data, name, url, seen = extract_upload()
    log.info("Upload empfangen (%s): %s", request.content_type, "; ".join(seen) or "nichts")
    job_id, d = new_job()
    raw = d / "upload"
    if data is not None:
        raw.write_bytes(data)
        return finish_upload(job_id, d, raw, name)
    if url:
        try:
            download_url(url, raw)
        except ValueError as exc:
            shutil.rmtree(d, ignore_errors=True)
            return upload_error(str(exc))
        return finish_upload(job_id, d, raw, Path(urllib.parse.urlparse(url).path).name or "Label")
    shutil.rmtree(d, ignore_errors=True)
    if not seen:
        return upload_error(
            "Keine Datei empfangen. Den Kurzbefehl über „Teilen → Labeldruck“ starten "
            "und im Feld „file“ die Kurzbefehleingabe eintragen.")
    hint = ""
    if any(".html" in x or "„<html" in x for x in seen):
        hint = (" iOS hat das PDF in Text umgewandelt: Im Kurzbefehl bei „… von Share-Sheet erhalten“ "
                "nur „PDFs“, „Bilder“ und „Dateien“ auswählen (alles andere abwählen).")
    elif any(x.startswith("Textfeld") for x in seen) and not any(x.startswith("Datei") for x in seen):
        hint = " Im Kurzbefehl muss das Formularfeld vom Typ „Datei“ sein, nicht „Text“."
    return upload_error("Kein PDF oder Bild erkannt. Empfangen: " + "; ".join(seen) + "." + hint)


@app.post("/api/upload_url")
def upload_url():
    """Lädt ein PDF/Bild von einem kopierten Link (z. B. Versandlabel-Link aus einer Mail)."""
    data = request.get_json(silent=True) or {}
    url = str(data.get("url", "")).strip()
    if not re.match(r"^https?://", url, re.I):
        abort(400, "Kein gültiger Link (http/https).")
    job_id, d = new_job()
    raw = d / "upload"
    try:
        download_url(url, raw)
    except ValueError as exc:
        shutil.rmtree(d, ignore_errors=True)
        return jsonify(ok=False, error=str(exc)), 400
    name = Path(urllib.parse.urlparse(url).path).name or "Label"
    return finish_upload(job_id, d, raw, name)


@app.get("/api/job/<job_id>")
def job_info(job_id: str):
    """Infos zu einem bereits hochgeladenen Label (für Links mit ?job=…)."""
    d = job_dir(job_id)
    if (d / "source.pdf").exists():
        pages, kind = int(pdfinfo_from_path(str(d / "source.pdf"))["Pages"]), "pdf"
    else:
        pages, kind = 1, "image"
    name_file = d / "name.txt"
    name = name_file.read_text(encoding="utf-8") if name_file.exists() else "Label"
    return jsonify(ok=True, id=job_id, pages=pages, kind=kind, name=name)


@app.get("/api/preview/<job_id>/<int:page>")
def preview(job_id: str, page: int):
    d = job_dir(job_id)
    cached = d / f"preview-{page}.jpg"
    if not cached.exists():
        img = flatten(source_image(d, page))
        img.thumbnail((PREVIEW_MAX, PREVIEW_MAX), Image.Resampling.LANCZOS)
        img.save(cached, "JPEG", quality=88)
    resp = send_file(cached, mimetype="image/jpeg")
    resp.headers["Cache-Control"] = "private, max-age=3600"
    return resp


@app.get("/api/thumb/<job_id>/<int:page>")
def thumb(job_id: str, page: int):
    """Kleine Seitenvorschau für die Seitenauswahl (schnell, ohne Vollrender)."""
    d = job_dir(job_id)
    cached = d / f"thumb-{page}.jpg"
    if not cached.exists():
        src = d / "source.pdf"
        if src.exists():
            imgs = convert_from_path(str(src), dpi=36, first_page=page, last_page=page)
            if not imgs:
                abort(404)
            img = imgs[0]
        else:
            img = Image.open(d / "source.png")
        img = flatten(img)
        img.thumbnail((240, 240), Image.Resampling.LANCZOS)
        img.save(cached, "JPEG", quality=80)
    resp = send_file(cached, mimetype="image/jpeg")
    resp.headers["Cache-Control"] = "private, max-age=3600"
    return resp


@app.post("/api/autocrop")
def autocrop():
    data = request.get_json(silent=True) or {}
    d = job_dir(str(data.get("id", "")))
    page, rotation, _ = parse_params(data)
    img = rotate(flatten(source_image(d, page)), rotation)
    gray = img.convert("L")
    # Alles, was deutlich dunkler als Weiß ist, gilt als Inhalt
    mask = gray.point(lambda v: 255 if v < 235 else 0)
    bbox = mask.getbbox()
    if not bbox:
        return jsonify(ok=False, error="Kein Inhalt gefunden – die Seite scheint leer zu sein.")
    W, H = img.size
    pad = round(max(W, H) * 0.008)
    x0, y0 = max(0, bbox[0] - pad), max(0, bbox[1] - pad)
    x1, y1 = min(W, bbox[2] + pad), min(H, bbox[3] + pad)
    return jsonify(ok=True, crop={"x": x0 / W, "y": y0 / H, "w": (x1 - x0) / W, "h": (y1 - y0) / H})


@app.post("/api/pdf")
def make_pdf():
    data = request.get_json(silent=True) or {}
    d = job_dir(str(data.get("id", "")))
    page, rotation, crop = parse_params(data)
    pdf = d / "label.pdf"
    save_label_pdf(build_label(d, page, rotation, crop), pdf)
    return send_file(pdf, mimetype="application/pdf", as_attachment=True,
                     download_name="label-104x210.pdf")


@app.post("/api/render")
def render_preview():
    """Vollbild-Vorschau vor dem Druck: genau das Bild, das gedruckt wird."""
    data = request.get_json(silent=True) or {}
    d = job_dir(str(data.get("id", "")))
    out = render_output(d, *parse_params(data))
    resp = send_file(out["preview"], mimetype="image/png")
    resp.headers["Cache-Control"] = "no-store"
    resp.headers["X-Label-Mode"] = out["mode"]
    return resp


@app.post("/api/print")
def print_label():
    data = request.get_json(silent=True) or {}
    d = job_dir(str(data.get("id", "")))
    out = render_output(d, *parse_params(data))
    cmd = lp_command(out["file"], raw=out["mode"] == "zpl")
    log.info("Drucke: %s", " ".join(shlex.quote(c) for c in cmd))
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=45)
    except FileNotFoundError:
        return jsonify(ok=False, error="Der Befehl 'lp' ist nicht installiert (cups-client)."), 500
    except subprocess.TimeoutExpired:
        return jsonify(ok=False, error=(
            f"Zeitüberschreitung: Der Druckserver {PRINTER_HOST}:{PRINTER_PORT} antwortet nicht."
        )), 504

    stdout = (res.stdout or "").strip()
    err = (res.stderr or "").strip()
    if res.returncode != 0:
        log.error("lp fehlgeschlagen (%s): %s %s", res.returncode, stdout, err)
        return jsonify(ok=False, error=err or stdout or f"lp beendet mit Code {res.returncode}"), 502

    m = re.search(r"request id is (\S+)", stdout)
    job = m.group(1) if m else ""
    log.info("Druckauftrag gesendet: %s", job or stdout)
    return jsonify(ok=True, job=job, mode=out["mode"])


@app.get("/api/status")
def status():
    info = {"printer": PRINTER_NAME, "host": PRINTER_HOST, "port": PRINTER_PORT,
            "mode": "pdf" if COMPAT_MODE else "zpl"}
    try:
        res = subprocess.run(
            ["lpstat", "-h", f"{PRINTER_HOST}:{PRINTER_PORT}", "-p", PRINTER_NAME],
            capture_output=True, text=True, timeout=6,
        )
        text = (res.stdout or res.stderr or "").strip()
        info.update(reachable=res.returncode == 0, detail=text)
    except FileNotFoundError:
        info.update(reachable=None, detail="lpstat nicht verfügbar")
    except subprocess.TimeoutExpired:
        info.update(reachable=False, detail="Druckserver antwortet nicht")
    return jsonify(info)


@app.errorhandler(400)
@app.errorhandler(404)
@app.errorhandler(413)
@app.errorhandler(500)
def handle_error(err):
    code = getattr(err, "code", 500) or 500
    msg = getattr(err, "description", None) or "Unbekannter Fehler"
    if code == 413:
        msg = f"Datei ist zu groß (max. {MAX_UPLOAD // (1024 * 1024)} MB)."
    if request.path == "/api/upload":
        return upload_error(msg)
    if request.path.startswith("/api/"):
        return jsonify(ok=False, error=msg), code
    return msg, code


if __name__ == "__main__":
    from waitress import serve

    log.info("Höre auf Port %d", LISTEN_PORT)
    serve(app, host="0.0.0.0", port=LISTEN_PORT, threads=4)
