"""Cuts the product page's night photo (2048 x 4096) into four layers for parallax:
sky, far ridges, near mountain, dune. What a layer uncovers when it moves is filled in behind it.

python3 cut_landscape.py <photo.png> <out dir>      (numpy, scipy, Pillow)
"""
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as nd

src, out = sys.argv[1:3]
im = np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
H, W, _ = im.shape
rows = np.arange(H)[:, None]


def slope(blur):
    return np.gradient(nd.gaussian_filter(im.mean(2), blur), axis=0)


def seam(cost, y0, y1, step):
    """Cheapest left to right line through cost[y0:y1], at most `step` rows per column."""
    c = cost[y0:y1]
    n = len(c)
    total, back = c[:, 0].copy(), np.zeros((n, W), np.int16)
    for x in range(1, W):
        best, arg = total.copy(), np.zeros(n, np.int16)
        for s in range(-step, step + 1):
            moved = np.full(n, 1e12, np.float32)
            if s >= 0:
                moved[s:] = total[: n - s]
            else:
                moved[:s] = total[-s:]
            moved += 0.02 * abs(s)
            m = moved < best
            best[m], arg[m] = moved[m], s
        back[:, x] = arg
        total = best + c[:, x]
    y, line = int(total.argmin()), np.zeros(W, int)
    for x in range(W - 1, -1, -1):
        line[x] = y
        y -= back[y, x]
    return line + y0


darker = np.exp(np.clip(slope((2, 1)), -12, 0) / 2.5)
ridge = seam(darker, 1290, 1620, 6)
dune = seam(np.exp(-np.clip(slope((4, 2)), 0, 8) / 1.5), 2440, 3440, 4)
# The near mountain has little contrast: stay close to a hand-drawn guide.
gx = np.array([0, 60, 150, 250, 310, 400, 470, 530, 600, 660, 700, 750, 820, 900, 1000]) * 2.048
gy = np.array([322, 305, 293, 262, 258, 285, 305, 352, 340, 360, 395, 398, 425, 455, 512]) * 2.048 + 1200
guide = np.interp(np.arange(W), gx, gy)
near_cost = np.exp(np.clip(slope((3, 2)), -4, 0) / 0.8) + np.clip((np.abs(rows - guide) - 26) / 10, 0, 50)
near = seam(near_cost, 1600, 2400, 5)


def below(line, soft=1.1):
    return np.clip((rows - line) / soft + 0.5, 0, 1)


def fill_down(line, inset, reach):
    """The picture above `line`; under it, the colours just above it, blurred more and more."""
    x = np.arange(W)
    edge = np.stack([im[np.clip(line - inset - k, 0, H - 1), x] for k in range(0, 40, 4)]).mean(0)
    edge = nd.gaussian_filter1d(edge, 60, axis=0, mode="nearest")
    a = below(line - inset, 14)[..., None]
    return im * (1 - a) + edge[None] * a


def save(name, rgb, alpha, y0, y1, quality):
    rgb = np.clip(rgb[y0:y1] + np.random.default_rng(1).normal(0, 0.6, (y1 - y0, W, 1)), 0, 255).astype("uint8")
    if alpha is None:
        picture = Image.fromarray(rgb)
    else:
        picture = Image.fromarray(np.dstack([rgb, (alpha[y0:y1] * 255).astype("uint8")]))
    picture.save(f"{out}/{name}.webp", quality=quality, method=6, alpha_quality=95)
    print(name, picture.size, "top", y0 / W, "height", (y1 - y0) / W)


def fade_out(y0, y1):
    return 1 - np.clip((rows - y0) / (y1 - y0), 0, 1)


sky = fill_down(ridge, 6, 0)
top = np.clip(rows / 460, 0, 1)[..., None]                     # the page goes on above it in --night
sky += (np.array([10, 30, 45]) - nd.gaussian_filter(im[:, :, :], (24, 200, 0))) * (1 - top * top * (3 - 2 * top))
save("sky", sky, None, 0, 1900, 94)
save("ridges", fill_down(near, 8, 0), below(ridge) * np.ones((H, W)), 1280, 2700, 80)
save("mountain", fill_down(dune, 8, 0), below(near) * np.ones((H, W)), 1660, 3500, 80)
save("dune", im, below(dune) * np.ones((H, W)), 2400, 4096, 80)
check = im.copy()
for line in (ridge, near, dune):
    for d in range(-2, 3):
        check[np.clip(line + d, 0, H - 1), np.arange(W)] = (0, 255, 0)
Image.fromarray(check[1200:3500].astype("uint8")).resize((1000, 1123)).save(sys.argv[3]) if len(sys.argv) > 3 else None
