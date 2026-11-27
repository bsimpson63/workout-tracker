"""Generate the PNG app icons (a barbell on an orange tile). Run: python3 icons/make_icons.py"""
import struct
import zlib
from pathlib import Path

BG = (232, 89, 12)
FG = (22, 24, 29)


def rect_hit(x, y, rects):
    return any(x0 <= x <= x1 and y0 <= y <= y1 for x0, y0, x1, y1 in rects)


# Barbell in a 0..1 unit square, kept inside the maskable safe zone (center 80%).
SHAPES = [
    (0.20, 0.47, 0.80, 0.53),  # bar
    (0.27, 0.30, 0.33, 0.70),  # left big plate
    (0.67, 0.30, 0.73, 0.70),  # right big plate
    (0.34, 0.37, 0.38, 0.63),  # left small plate
    (0.62, 0.37, 0.66, 0.63),  # right small plate
]


def render(size, path, ss=4):
    rows = []
    for py in range(size):
        row = bytearray([0])
        for px in range(size):
            hits = 0
            for sy in range(ss):
                for sx in range(ss):
                    x = (px + (sx + 0.5) / ss) / size
                    y = (py + (sy + 0.5) / ss) / size
                    hits += rect_hit(x, y, SHAPES)
            a = hits / (ss * ss)
            row += bytes(round(BG[i] * (1 - a) + FG[i] * a) for i in range(3))
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag, data):
        c = tag + data
        return struct.pack(">I", len(data)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    Path(path).write_bytes(png)


if __name__ == "__main__":
    here = Path(__file__).parent
    for s in (192, 512):
        render(s, here / f"icon-{s}.png")
