"""PRUVISION brand assets from the three renders in brand/source.

The mark is rebuilt as geometry: its curves were fitted to the edges of
pruvision-icon-render.png (max error 0.4 % of the tile). The two wordmarks are traced
from their renders. Writes, in brand/:

    pruvision-mark.svg            band + fold, the floor at 35 %, fill currentColor
    pruvision-mark-mono.svg       band + fold only, one colour
    pruvision-wordmark.svg        letters of the lockup render (clean geometric)
    pruvision-wordmark-ribbon.svg letters of the wordmark render (with the folds)
    pruvision-lockup.svg          mark + wordmark, as in the lockup render
    pruvision_brand.scad          the same shapes for the enclosure engravings
    ../firmware/main/pv_brand.c   mark + wordmark for the round display (LVGL, alpha only)
    ../apps/web/public/brand/     copies of the mark and lockup for the web panel
    ../apps/web/src/app/icon.svg  browser tab icon: the mark, dark or light with the theme
    ../apps/mobile/assets/        app icons (iOS light/dark/tinted, Android adaptive), splash marks
    ../apps/mobile/src/components/ui/brand-paths.ts   mark + wordmark paths for react-native-svg
    ../apps/mobile/modules/attendance-background/.../ic_stat_pruvision.xml   notification icon

Needs numpy, scipy, scikit-image and Pillow.

    python3 brand/tools/build_brand.py
"""

import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from skimage import measure

BRAND = Path(__file__).resolve().parent.parent
SOURCE = BRAND / "source"
FIRMWARE_IMAGES = BRAND.parent / "firmware" / "main" / "pv_brand.c"
WEB = BRAND.parent / "apps" / "web"
MOBILE = BRAND.parent / "apps" / "mobile"
DISPLAY_MARK = 64       # px, boot screen of the 240 px round display
DISPLAY_CAP = 16        # px, wordmark letter height there
INK = {"light": "#1d1d1f", "dark": "#f5f5f7"}   # the flat mark on a light / dark background
RENDER_TILE = (610, 220, 452)   # the tile in pruvision-icon-render.png: left, top, side (px)
IOS_TILE = 0.80         # tile width / icon width, as in apps/web/src/app/apple-icon.png
ANDROID_TILE = 0.48     # of the 108 dp adaptive layer: the corners stay inside the 66 dp circle

# ---------------------------------------------------------------- the mark
# Unit tile, x right, y down. The recess starts TOP down; its edge (OUTER) runs along the
# top, turns in a superellipse and goes straight down to the bottom edge. The fold's lower
# edge (INNER) does the same further in, then bends back out in a circle (TAIL) to meet
# OUTER at the bottom: the fold is the crescent between them.
TILE_R = 0.19
TOP = 0.25
OUTER = dict(x0=0.282, x1=0.80, y1=0.706, n=2.42)
INNER = dict(x0=0.210, x1=0.643, y1=0.693, n=2.14)
TAIL_Y, TAIL_R = 0.773, 0.233
GAP = 0.022            # between band and fold in the flat versions
FLOOR_OPACITY = 0.35


def superellipse(x0, x1, y1, n, steps=64):
    """Quarter from (x0, TOP), tangent to the top line, to (x1, y1), tangent to x = x1."""
    rx, ry = x1 - x0, y1 - TOP
    return [(x0 + rx * math.cos(t) ** (2 / n), y1 - ry * math.sin(t) ** (2 / n))
            for t in (math.radians(90 * (steps - i) / steps) for i in range(steps + 1))]


def arc(cx, cy, r, a0, a1, steps):
    return [(cx + r * math.cos(math.radians(a)), cy + r * math.sin(math.radians(a)))
            for a in np.linspace(a0, a1, steps + 1)]


def corner(cx, cy, a0, steps=24):
    return arc(cx, cy, TILE_R, a0, a0 + 90, steps)


def tile():
    r = TILE_R
    return (corner(r, r, 180) + corner(1 - r, r, 270) + corner(1 - r, 1 - r, 0) + corner(r, 1 - r, 90))


def tail():
    """Circle tangent to x = INNER x1, bending out until it meets x = OUTER x1."""
    cx = INNER["x1"] + TAIL_R
    end = math.degrees(math.acos((OUTER["x1"] - cx) / TAIL_R))
    return arc(cx, TAIL_Y, TAIL_R, 180, end, 32)


def outer_curve():
    return superellipse(**OUTER)


def inner_curve():
    return superellipse(**INNER) + tail()


TIP = tail()[-1]


def bottom_left():
    """From the bottom edge at x = OUTER x1 round the lower-left corner up to (0, TOP)."""
    r = TILE_R
    return [(OUTER["x1"], 1.0)] + corner(r, 1 - r, 90) + [(0, TOP)]


def band():
    r = TILE_R
    path = corner(r, r, 180) + corner(1 - r, r, 270) + corner(1 - r, 1 - r, 0)
    path += [(OUTER["x1"], 1.0)] + outer_curve()[::-1] + [(0, TOP)]
    return path


def floor():
    return [(0, TOP)] + inner_curve() + [(OUTER["x1"], 1.0)] + bottom_left()[1:-1]


def crescent():
    return [(INNER["x0"], TOP)] + outer_curve() + [TIP] + inner_curve()[::-1][1:-1]


def offset_polyline(pts, d):
    """Move each point d along the normal on the recess side (left of travel, y down)."""
    out = []
    for i, (x, y) in enumerate(pts):
        a, b = pts[max(i - 1, 0)], pts[min(i + 1, len(pts) - 1)]
        tx, ty = b[0] - a[0], b[1] - a[1]
        k = math.hypot(tx, ty)
        out.append((x - ty / k * d, y + tx / k * d))
    return out


def intersections(a, b):
    """All crossings of polylines a and b as (index in a, t in a, index in b, t in b, point)."""
    hits = []
    for i in range(len(a) - 1):
        p, r = np.array(a[i]), np.array(a[i + 1]) - np.array(a[i])
        for j in range(len(b) - 1):
            q, s = np.array(b[j]), np.array(b[j + 1]) - np.array(b[j])
            den = r[0] * s[1] - r[1] * s[0]
            if abs(den) < 1e-12:
                continue
            t = ((q - p)[0] * s[1] - (q - p)[1] * s[0]) / den
            u = ((q - p)[0] * r[1] - (q - p)[1] * r[0]) / den
            if 0 <= t <= 1 and 0 <= u <= 1:
                hits.append((i, t, j, u, tuple(p + t * r)))
    return hits


def crescent_with_gap():
    edge = [(0, TOP)] + outer_curve() + [(OUTER["x1"], 1.0)]
    moved = offset_polyline(edge, GAP)
    inner = [(0, TOP)] + inner_curve()
    hits = sorted(intersections(moved, inner), key=lambda h: (h[0], h[1]))
    (i0, _, j0, _, p0), (i1, _, j1, _, p1) = hits[0], hits[-1]
    return [p0] + moved[i0 + 1:i1 + 1] + [p1] + inner[j0 + 1:j1 + 1][::-1]


# ---------------------------------------------------------------- the wordmarks

def keep_large(mask, min_size):
    labels, n = ndimage.label(mask)
    if n == 0:
        return mask
    sizes = ndimage.sum(mask, labels, range(1, n + 1))
    return np.isin(labels, 1 + np.flatnonzero(sizes >= min_size))


def trace(png, x_min=0, threshold=70, speck=120):
    """Letter outlines of a light-on-black render, in pixels (x right, y down)."""
    img = np.asarray(Image.open(png).convert("L")).astype(float)
    img[:, :x_min] = 0
    mask = keep_large(ndimage.gaussian_filter(img, 1.0) > threshold, speck)
    # Fill the pinholes the render's highlights leave inside the letters; keep the counters.
    holes = ndimage.binary_fill_holes(mask) & ~mask
    mask |= holes & ~keep_large(holes, speck)
    field = ndimage.gaussian_filter(mask.astype(float), 0.8)
    polys = []
    for c in measure.find_contours(field, 0.5):
        c = measure.approximate_polygon(c, tolerance=0.3)
        polys.append([(x, y) for y, x in c[:-1]])
    return polys


def normalise(polys, height=1.0):
    """Scale so the letters' height is `height`, left edge at 0, top at 0."""
    xs = [x for p in polys for x, _ in p]
    ys = [y for p in polys for _, y in p]
    k = height / (max(ys) - min(ys))
    return [[((x - min(xs)) * k, (y - min(ys)) * k) for x, y in p] for p in polys], (max(xs) - min(xs)) * k


# ---------------------------------------------------------------- output

def svg_path(polys, scale=100.0, dx=0.0, dy=0.0):
    return " ".join("M" + " L".join(f"{x * scale + dx:.2f},{y * scale + dy:.2f}" for x, y in p) + "Z"
                    for p in polys)


def svg(width, height, body, title):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width:.2f} {height:.2f}" '
            f'fill="currentColor" role="img" aria-label="{title}">\n<title>{title}</title>\n{body}\n</svg>\n')


def mark_body(scale=100.0, dx=0.0, dy=0.0, mono=False):
    parts = [f'<path d="{svg_path([band(), crescent_with_gap()], scale, dx, dy)}"/>']
    if not mono:
        parts.append(f'<path opacity="{FLOOR_OPACITY}" d="{svg_path([floor()], scale, dx, dy)}"/>')
    return "\n".join(parts)


def rasterise(layers, w, h, ss=8):
    """layers: [(alpha, [polygons in px])], even-odd within a layer, box-filtered from ss x ss."""
    out = np.zeros((h * ss, w * ss))
    for alpha, polys in layers:
        mask = np.zeros((h * ss, w * ss), dtype=bool)
        for p in polys:
            img = Image.new("1", (w * ss, h * ss), 0)
            ImageDraw.Draw(img).polygon([(x * ss, y * ss) for x, y in p], fill=1)
            mask ^= np.asarray(img, dtype=bool)
        out = np.maximum(out, mask * alpha)
    return out.reshape(h, ss, w, ss).mean(axis=(1, 3)).round().astype(np.uint8)


def lvgl_a8(name, a):
    h, w = a.shape
    values = [f"0x{v:02x}" for v in a.flatten()]
    rows = ",\n".join("    " + ", ".join(values[i:i + 16]) for i in range(0, len(values), 16))
    return f"""static const uint8_t {name}_map[] = {{
{rows}
}};

const lv_image_dsc_t {name} = {{
    .header = {{.magic = LV_IMAGE_HEADER_MAGIC, .cf = LV_COLOR_FORMAT_A8, .w = {w}, .h = {h}, .stride = {w}}},
    .data_size = sizeof({name}_map),
    .data = {name}_map,
}};
"""


def mark_alpha(s, mono=False):
    """The mark as an s x s alpha image: band + fold opaque, the floor at FLOOR_OPACITY."""
    px = lambda polys: [[(x * s, y * s) for x, y in p] for p in polys]
    layers = [(255, px([band(), crescent_with_gap()]))]
    if not mono:
        layers.append((round(255 * FLOOR_OPACITY), px([floor()])))
    return rasterise(layers, s, s)


def display_images(word, word_w):
    s = DISPLAY_MARK
    mark = mark_alpha(s)
    cap, pad = DISPLAY_CAP, 1
    w = math.ceil(word_w * cap) + 2 * pad
    letters = rasterise([(255, [[(x * cap + pad, y * cap + pad) for x, y in p] for p in word])], w, cap + 2 * pad)
    return f"""// Generated by brand/tools/build_brand.py from brand/source: do not edit.
// The PRUVISION mark and wordmark for the round display. Alpha only (LV_COLOR_FORMAT_A8):
// LVGL draws them in the image's recolour colour.

#include "lvgl.h"

{lvgl_a8(f"pv_mark_{s}", mark)}
{lvgl_a8(f"pv_wordmark_{cap}", letters)}"""


def render_crop(side, scale):
    """Square crop of the icon render, the tile `scale` of its width, resized to side px (RGB)."""
    x, y, s = RENDER_TILE
    cx, cy, half = x + s / 2, y + s / 2, s / scale / 2
    render = Image.open(SOURCE / "pruvision-icon-render.png").convert("RGB")
    return render.resize((side, side), Image.LANCZOS, box=(cx - half, cy - half, cx + half, cy + half))


def metal_tile(side):
    """The render's tile, side px, cut out along the geometric tile (RGBA)."""
    img = render_crop(side, 1.0).convert("RGBA")
    img.putalpha(Image.fromarray(rasterise([(255, [[(x * side, y * side) for x, y in tile()]])], side, side, ss=4)))
    return img


def inked(alpha, colour):
    img = Image.new("RGBA", (alpha.shape[1], alpha.shape[0]), colour)
    img.putalpha(Image.fromarray(alpha))
    return img


def centred(img, size):
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(img, ((size - img.width) // 2, (size - img.height) // 2))
    return canvas


def mobile_assets(word, word_w, lock_word, lock_w):
    assets = MOBILE / "assets"
    # iOS: the render's tile on its black, as on the web. Dark: the tile alone, iOS draws the
    # background. Tinted: grey levels, iOS colours them.
    icon = render_crop(1024, IOS_TILE)
    icon.save(assets / "icon.png")
    centred(metal_tile(round(1024 * IOS_TILE)), 1024).save(assets / "icon-dark.png")
    icon.convert("L").convert("RGB").save(assets / "icon-tinted.png")
    # Android adaptive icon: the tile over app.json's black backgroundColor; themed icons use
    # the one-colour mark.
    android = round(1024 * ANDROID_TILE)
    centred(metal_tile(android), 1024).save(assets / "android-icon-foreground.png")
    centred(inked(mark_alpha(android, mono=True), "#ffffff"), 1024).save(assets / "android-icon-monochrome.png")
    # Splash: the flat mark, as on the sign-in screen; app.json's imageWidth sets its size.
    for theme, name in (("light", "splash-icon.png"), ("dark", "splash-icon-dark.png")):
        inked(mark_alpha(512), INK[theme]).save(assets / name)

    (MOBILE / "src" / "components" / "ui" / "brand-paths.ts").write_text(f"""\
// Generated by brand/tools/build_brand.py from brand/source: do not edit.
// The PRUVISION mark (viewBox 0 0 100 100), wordmark (cap height 100) and lockup (mark
// height 100: the mark paths plus LOCKUP_WORDMARK) as SVG paths.

export const MARK = '{svg_path([band(), crescent_with_gap()])}';
export const MARK_FLOOR = '{svg_path([floor()])}';
export const MARK_FLOOR_OPACITY = {FLOOR_OPACITY};
export const WORDMARK = '{svg_path(word)}';
export const WORDMARK_WIDTH = {word_w * 100:.2f};
export const LOCKUP_WORDMARK = '{lock_word}';
export const LOCKUP_WIDTH = {lock_w * 100:.2f};
""")

    # Status bar icons are white on transparent with 2 dp of padding: the mark in 20 of 24 dp.
    drawable = MOBILE / "modules" / "attendance-background" / "android" / "src" / "main" / "res" / "drawable"
    drawable.mkdir(parents=True, exist_ok=True)
    (drawable / "ic_stat_pruvision.xml").write_text(f"""\
<?xml version="1.0" encoding="utf-8"?>
<!-- Generated by brand/tools/build_brand.py from brand/source: do not edit. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="120"
    android:viewportHeight="120">
    <group android:translateX="10" android:translateY="10">
        <path android:fillColor="#FFFFFFFF" android:pathData="{svg_path([band(), crescent_with_gap()])}"/>
    </group>
</vector>
""")


def scad_points(p, flip=True):
    """Unit tile, y down -> centred, y up."""
    return "[" + ", ".join(f"[{x - 0.5:.4f}, {0.5 - y:.4f}]" if flip else f"[{x:.4f}, {y:.4f}]"
                           for x, y in p) + "]"


def main():
    (BRAND / "pruvision-mark.svg").write_text(svg(100, 100, mark_body(), "PRUVISION"))
    (BRAND / "pruvision-mark-mono.svg").write_text(svg(100, 100, mark_body(mono=True), "PRUVISION"))

    word, word_w = normalise(trace(SOURCE / "pruvision-lockup-render.png", x_min=500))
    ribbon, ribbon_w = normalise(trace(SOURCE / "pruvision-wordmark-render.png"))
    (BRAND / "pruvision-wordmark.svg").write_text(
        svg(word_w * 100, 100, f'<path fill-rule="evenodd" d="{svg_path(word)}"/>', "PRUVISION"))
    (BRAND / "pruvision-wordmark-ribbon.svg").write_text(
        svg(ribbon_w * 100, 100, f'<path fill-rule="evenodd" d="{svg_path(ribbon)}"/>', "PRUVISION"))

    # Lockup render: mark 230 px tall, letters 100 px tall and centred on it, 46 px apart.
    cap, gap = 100 / 230, 46 / 230
    lock_w = 1 + gap + word_w * cap
    lock_word = svg_path(word, 100 * cap, 100 * (1 + gap), 100 * (1 - cap) / 2)
    body = mark_body() + "\n" + f'<path fill-rule="evenodd" d="{lock_word}"/>'
    (BRAND / "pruvision-lockup.svg").write_text(svg(lock_w * 100, 100, body, "PRUVISION"))

    # OpenSCAD: the mark centred in a unit square, y up; the wordmark with cap height 1,
    # left edge at 0 and baseline at 0. polygon() fills paths even-odd, so counters stay open.
    pts, paths = [], []
    for p in word:
        paths.append(list(range(len(pts), len(pts) + len(p))))
        pts += p
    scad = f"""// Generated by brand/tools/build_brand.py from brand/source: do not edit.
// PRUVISION mark and wordmark as 2D shapes, for the enclosure engravings.

PV_MARK_TILE = {scad_points(tile())};
PV_MARK_BAND = {scad_points(band())};
PV_MARK_FOLD = {scad_points(crescent())};
PV_MARK_FLOOR = {scad_points(floor())};
PV_WORDMARK_POINTS = [{", ".join(f"[{x:.4f}, {1 - y:.4f}]" for x, y in pts)}];
PV_WORDMARK_PATHS = {paths};
PV_WORDMARK_WIDTH = {word_w:.4f};   // per unit of cap height
PV_LOCKUP_CAP = {cap:.4f};          // letter height per unit of mark height
PV_LOCKUP_GAP = {gap:.4f};

// The mark, `size` wide, centred. part: "tile", "band", "fold" (crescent), "floor".
// A gap > 0 (mm) separates the fold from the band, for one-depth engravings.
module pv_mark(part, size, gap = 0) {{
    scale(size) {{
        if (part == "tile") polygon(PV_MARK_TILE);
        if (part == "band") polygon(PV_MARK_BAND);
        if (part == "floor") polygon(PV_MARK_FLOOR);
        if (part == "fold") difference() {{
            polygon(PV_MARK_FOLD);
            if (gap > 0) offset(delta = gap / size) polygon(PV_MARK_BAND);
        }}
    }}
}}

// The wordmark with cap height h, centred.
module pv_wordmark(h) {{
    scale(h) translate([-PV_WORDMARK_WIDTH / 2, -0.5]) polygon(PV_WORDMARK_POINTS, PV_WORDMARK_PATHS);
}}

function pv_lockup_width(h) = h * (1 + PV_LOCKUP_GAP + PV_LOCKUP_CAP * PV_WORDMARK_WIDTH);

// Mark (band + fold) and wordmark side by side, mark height h, centred: one-depth engraving.
module pv_lockup(h, gap = 0.5) {{
    w = pv_lockup_width(h);
    translate([-w / 2 + h / 2, 0]) {{
        pv_mark("band", h);
        pv_mark("fold", h, gap);
    }}
    translate([-w / 2 + h * (1 + PV_LOCKUP_GAP) + h * PV_LOCKUP_CAP * PV_WORDMARK_WIDTH / 2, 0])
        pv_wordmark(h * PV_LOCKUP_CAP);
}}
"""
    (BRAND / "pruvision_brand.scad").write_text(scad)
    FIRMWARE_IMAGES.write_text(display_images(word, word_w))
    for name in ("pruvision-mark.svg", "pruvision-lockup.svg"):
        (WEB / "public" / "brand" / name).write_text((BRAND / name).read_text())
    # currentColor does not reach a tab icon: explicit fills, switched by the system theme.
    (WEB / "src" / "app" / "icon.svg").write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">\n<style>\npath{{fill:{INK["light"]}}}\n'
        f'@media (prefers-color-scheme:dark){{path{{fill:{INK["dark"]}}}}}\n</style>\n' + mark_body() + '\n</svg>\n')
    mobile_assets(word, word_w, lock_word, lock_w)
    print(f"wordmark {word_w:.3f} x 1, ribbon wordmark {ribbon_w:.3f} x 1, lockup {lock_w:.3f} x 1")


if __name__ == "__main__":
    main()
