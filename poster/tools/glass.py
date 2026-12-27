"""Bakes the Liquid Glass cards of the dark poster into its background photo.

python3 glass.py <rects.json> <photo> <out.jpg>     (needs numpy, scipy, pillow)
PDF has no backdrop blur, so the glass is computed here: the photo bends at the rim of a card
like in a lens, gets soft and lighter inside, and the rim catches light from the top left.
"""
import json
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

rects = json.load(open(sys.argv[1]))
W, H = 3508, 4961                    # A2 at 212 dpi
MM = W / 420
TOP = 0.10                           # part of the photo left out above the poster

photo = Image.open(sys.argv[2]).convert("RGB")
h = round(photo.width * H / W)
y = round(photo.height * TOP)
photo = photo.crop((0, y, photo.width, y + h)).resize((W, H), Image.LANCZOS)
base = np.asarray(photo, np.float32) / 255
base = base ** 0.86                  # print loses the darkest tones
soft = np.stack([gaussian_filter(base[..., c], 3.2 * MM, mode="nearest") for c in range(3)], -1)
page = base.copy()


def inside(x, y, w, h, r, pad=0):
    """Signed distance to the rounded edge (positive inside) and its outward normal, with the pixel window."""
    x0, y0 = max(0, int(x - pad)), max(0, int(y - pad))
    x1, y1 = min(W, int(x + w + pad) + 1), min(H, int(y + h + pad) + 1)
    py, px = np.mgrid[y0:y1, x0:x1].astype(np.float32) + 0.5
    qx, qy = px - (x + w / 2), py - (y + h / 2)
    ax, ay = np.abs(qx) - (w / 2 - r), np.abs(qy) - (h / 2 - r)
    mx, my = np.maximum(ax, 0), np.maximum(ay, 0)
    corner = np.hypot(mx, my)
    d = r - corner - np.minimum(np.maximum(ax, ay), 0)
    flat = corner < 1e-3
    nx = np.where(flat, (ax >= ay), mx / np.maximum(corner, 1e-3)) * np.sign(qx)
    ny = np.where(flat, (ax < ay), my / np.maximum(corner, 1e-3)) * np.sign(qy)
    return d, nx, ny, px, py, (slice(y0, y1), slice(x0, x1))


for t in rects["tiles"]:             # shadows first, so that they never fall on a neighbour's glass
    x, y, w, h = (t[k] * MM for k in "xywh")
    d, *_, win = inside(x, y + 1.6 * MM, w, h, t["r"] * MM, 9 * MM)
    page[win] *= (1 - 0.26 * np.clip(1 + d / (8 * MM), 0, 1) ** 2)[..., None]

for t in rects["tiles"]:
    x, y, w, h = (t[k] * MM for k in "xywh")
    d, nx, ny, px, py, win = inside(x, y, w, h, t["r"] * MM, 2)
    bezel = 8.0 * MM
    k = np.clip(1 - d / bezel, 0, 1)                      # 1 at the rim, 0 inside
    bend = 17 * MM * (1 - np.sqrt(np.clip(1 - k ** 2, 0, 1)))   # circular bezel
    at = [py - ny * bend - 0.5, px - nx * bend - 0.5]
    sharp = np.stack([map_coordinates(base[..., c], at, order=1, mode="nearest") for c in range(3)], -1)
    blur = np.stack([map_coordinates(soft[..., c], at, order=1, mode="nearest") for c in range(3)], -1)
    mix = (0.55 * k ** 1.5)[..., None]
    glass = blur * (1 - mix) + sharp * mix
    grey = glass.mean(-1, keepdims=True)
    glass = grey + (glass - grey) * 1.45                  # vibrancy
    glass = glass * 0.86 + 0.075                          # a thin, dark-mode white veil
    light = (-nx - 1.15 * ny) / 1.52                      # light from the top left, its echo bottom right
    lit = np.clip(light, 0, 1) ** 1.5 + 0.55 * np.clip(-light, 0, 1) ** 1.8
    line = np.exp(-((d - 0.22 * MM) / (0.2 * MM)) ** 2)
    glow = np.exp(-np.clip(d, 0, None) / (1.7 * MM))
    glass += (line * (0.13 + 0.62 * lit) + glow * (0.02 + 0.10 * lit))[..., None]
    a = np.clip(d + 0.5, 0, 1)[..., None]
    page[win] = page[win] * (1 - a) + glass * a

for t in rects["shadows"]:           # the device, on its card
    x, y, w, h = (t[k] * MM for k in "xywh")
    for dy, size, dark in ((2, 5, 0.45), (9, 17, 0.55)):
        d, *_, win = inside(x, y + dy * MM, w, h, t["r"] * MM, size * MM)
        page[win] *= (1 - dark * np.clip(1 + d / (size * MM), 0, 1) ** 2.2)[..., None]

noise = np.random.default_rng(1).normal(0, 0.006, page.shape[:2])[..., None]   # no banding in the sky
Image.fromarray((np.clip(page + noise, 0, 1) * 255 + 0.5).astype(np.uint8)).save(
    sys.argv[3], quality=93, subsampling=0, dpi=(212, 212))
