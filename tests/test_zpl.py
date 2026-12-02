"""Prüft die ZPL-Kodierung, indem die komprimierten ^GFA-Daten wieder dekodiert werden.

Aufruf: python3 -m pytest tests  (oder: python3 tests/test_zpl.py)
"""
import random
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "labeldruck" / "app"))
from zpl import gfa_data, image_to_zpl, to_monochrome  # noqa: E402


def decode(data: str, per_row: int, rows: int) -> bytes:
    """Referenz-Dekoder für die ZPL-ASCII-Kompression."""
    out, row, prev, count = [], "", "", 0
    width = per_row * 2

    def end_row():
        nonlocal row, prev
        assert len(row) == width, (len(row), width)
        out.append(row)
        prev, row = row, ""

    for ch in data:
        if "G" <= ch <= "Y":
            count += ord(ch) - ord("G") + 1
        elif "g" <= ch <= "z":
            count += (ord(ch) - ord("g") + 1) * 20
        elif ch == ",":
            row += "0" * (width - len(row)); count = 0; end_row()
        elif ch == "!":
            row += "F" * (width - len(row)); count = 0; end_row()
        elif ch == ":":
            assert row == "" and count == 0
            row = prev; end_row()
        else:
            row += ch * (count or 1); count = 0
            if len(row) == width:
                end_row()
    assert row == "" and len(out) == rows, (len(out), rows)
    return bytes.fromhex("".join(out))


def expected_bytes(mono: Image.Image) -> bytes:
    w, h = mono.size
    per_row = (w + 7) // 8
    px = mono.load()
    buf = bytearray(per_row * h)
    for y in range(h):
        for x in range(w):
            if px[x, y] == 0:  # schwarz -> Bit 1
                buf[y * per_row + x // 8] |= 0x80 >> (x % 8)
    return bytes(buf)


def check(img: Image.Image):
    mono = to_monochrome(img)
    total, per_row, data = gfa_data(mono)
    assert total == per_row * mono.height
    assert decode(data, per_row, mono.height) == expected_bytes(mono)


def test_label_like():
    img = Image.new("L", (832, 1680), 255)
    d = ImageDraw.Draw(img)
    d.rectangle([40, 40, 790, 600], outline=0, width=6)
    for x in range(80, 760, 14):
        d.rectangle([x, 700, x + 6, 1100], fill=0)
    d.rectangle([0, 1600, 831, 1679], fill=0)          # Zeilen komplett schwarz
    check(img)


def test_random_and_odd_width():
    rnd = random.Random(1)
    for w in (8, 13, 100, 831):
        img = Image.new("L", (w, 40), 255)
        px = img.load()
        for y in range(40):
            for x in range(w):
                px[x, y] = 0 if rnd.random() < (0.5 if y % 3 else 0.02) else 255
        check(img)


def test_threshold_no_dither():
    img = Image.new("L", (16, 1), 0)
    for x in range(16):
        img.putpixel((x, 0), x * 16)
    mono = to_monochrome(img, 128)
    assert [mono.getpixel((x, 0)) for x in range(16)] == [0] * 8 + [255] * 8


def test_header():
    zpl = image_to_zpl(to_monochrome(Image.new("L", (832, 1680), 255)))
    assert re.match(r"^\^XA\^PW832\^LL1680\^LH0,0\^FO0,0\^GFA,174720,174720,104,", zpl)
    assert zpl.rstrip().endswith("^FS^XZ")


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn(); print("ok", name)
