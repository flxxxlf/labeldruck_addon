"""Umwandlung eines Bildes in eine ZPL-Grafik (^GFA) für Zebra-Drucker."""
from __future__ import annotations

from PIL import Image

# Lauflängen-Zeichen der ZPL-ASCII-Kompression:
# G..Y = 1..19, g..z = 20, 40, ..., 400
_SMALL = {n: chr(ord("G") + n - 1) for n in range(1, 20)}
_LARGE = {n * 20: chr(ord("g") + n - 1) for n in range(1, 21)}

# Bits umkehren: In Pillow ist 1 = weiß, in ZPL ist 1 = schwarzer Punkt
_INVERT = bytes(255 - i for i in range(256))


def to_monochrome(img: Image.Image, threshold: int = 128) -> Image.Image:
    """Reines Schwarzweiß mit festem Schwellwert, ohne Dithering (Barcodes bleiben scharf)."""
    gray = img.convert("L")
    return gray.point(lambda v: 255 if v >= threshold else 0).convert("1", dither=Image.Dither.NONE)


def _count_prefix(n: int) -> str:
    out = ""
    while n >= 20:
        k = min(n // 20, 20)
        out += _LARGE[k * 20]
        n -= k * 20
    if n:
        out += _SMALL[n]
    return out


def _compress_row(row: str) -> str:
    core = row.rstrip("0")
    if not core:
        return ","                      # ganze Zeile weiß
    out = []
    i = 0
    while i < len(core):
        c = core[i]
        j = i
        while j < len(core) and core[j] == c:
            j += 1
        n = j - i
        out.append(c if n == 1 else _count_prefix(n) + c)
        i = j
    if len(core) < len(row):
        out.append(",")                 # Rest der Zeile weiß
    return "".join(out)


def gfa_data(mono: Image.Image) -> tuple[int, int, str]:
    """Liefert (Gesamtbytes, Bytes pro Zeile, komprimierte ASCII-Daten)."""
    if mono.mode != "1":
        raise ValueError("Bild muss im Modus '1' sein")
    w, h = mono.size
    row_bytes = (w + 7) // 8
    raw = mono.tobytes().translate(_INVERT)   # Pillow füllt Zeilen auf volle Bytes auf
    if w % 8:
        # Füllbits am Zeilenende müssen weiß (0) sein
        mask = (0xFF << (8 - w % 8)) & 0xFF
        buf = bytearray(raw)
        for r in range(h):
            buf[r * row_bytes + row_bytes - 1] &= mask
        raw = bytes(buf)
    hexdata = raw.hex().upper()
    rows = []
    prev = None
    step = row_bytes * 2
    for r in range(h):
        row = hexdata[r * step:(r + 1) * step]
        rows.append(":" if row == prev else _compress_row(row))
        prev = row
    return row_bytes * h, row_bytes, "".join(rows)


def image_to_zpl(mono: Image.Image) -> str:
    total, per_row, data = gfa_data(mono)
    w, h = mono.size
    return (
        f"^XA^PW{w}^LL{h}^LH0,0"
        f"^FO0,0^GFA,{total},{total},{per_row},{data}^FS"
        "^XZ\n"
    )
