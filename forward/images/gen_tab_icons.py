# -*- coding: utf-8 -*-
"""Generate 81x81 tab bar icons (< 40KB) using only stdlib (no Pillow)."""
import os
import zlib
import struct

def png_chunk(chunk_type, data):
    chunk = chunk_type + data
    return struct.pack(">I", len(data)) + chunk + struct.pack(">I", zlib.crc32(chunk) & 0xffffffff)

def make_png(w, h, r, g, b):
    # PNG signature
    signature = b"\x89PNG\r\n\x1a\n"
    # IHDR: width(4), height(4), bit_depth(1)=8, color_type(1)=2 (RGB), compression(1)=0, filter(1)=0, interlace(1)=0
    ihdr_data = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    ihdr = png_chunk(b"IHDR", ihdr_data)
    # Raw scanlines: filter byte 0 then row of RGB
    raw = b""
    for _ in range(h):
        raw += b"\x00" + (struct.pack(">B", r) + struct.pack(">B", g) + struct.pack(">B", b)) * w
    idat = png_chunk(b"IDAT", zlib.compress(raw, 9))
    iend = png_chunk(b"IEND", b"")
    return signature + ihdr + idat + iend

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
SIZE = 81
GRAY = (153, 153, 153)
GREEN = (7, 193, 96)

icons = [
    ("tab-home.png", GRAY),
    ("tab-home-active.png", GREEN),
    ("tab-store.png", GRAY),
    ("tab-store-active.png", GREEN),
    ("tab-task.png", GRAY),
    ("tab-task-active.png", GREEN),
    ("tab-stats.png", GRAY),
    ("tab-stats-active.png", GREEN),
]
for name, color in icons:
    path = os.path.join(SCRIPT_DIR, name)
    with open(path, "wb") as f:
        f.write(make_png(SIZE, SIZE, *color))
    print(name, "%.2f KB" % (os.path.getsize(path) / 1024))
