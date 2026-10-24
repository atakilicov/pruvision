"""Crop selected screens from the UI PDF into figures for RAD Section 3.4.4.
Usage: python3 ui/crop_figures.py   (needs pypdfium2 + Pillow)"""
import os, re
import pypdfium2 as pdfium
from PIL import Image, ImageChops

HERE = os.path.dirname(os.path.abspath(__file__))
FIG = os.path.join(os.path.dirname(HERE), "rad", "figures")
BG = (245, 245, 247)
pdf = pdfium.PdfDocument(os.path.join(HERE, "PRUVISION_UI_22COMP1035.pdf"))
ids = re.findall(r'<section class="page[^"]*" id="([A-Za-z0-9]+)"',
                 open(os.path.join(HERE, "PRUVISION_UI_22COMP1035.html"), encoding="utf-8").read())


def stage(pid, scale=3):
    im = pdf[ids.index(pid)].render(scale=scale).to_pil().convert("RGB")
    k = scale * 0.75  # CSS px -> PDF pt -> pixels
    w, h = im.size
    crop = im.crop((0, int(40 * k), int(w - 354 * k), int(h - 26 * k)))
    diff = ImageChops.difference(crop, Image.new("RGB", crop.size, BG)).convert("L").point(lambda v: 255 if v > 6 else 0)
    x0, y0, x1, y1 = diff.getbbox()
    pad = int(14 * k)
    return crop.crop((max(0, x0 - pad), max(0, y0 - pad), min(crop.width, x1 + pad), min(crop.height, y1 + pad)))


def row(pids, name, gap=40):
    ims = [stage(p) for p in pids]
    H = max(i.height for i in ims)
    W = sum(i.width for i in ims) + gap * (len(ims) - 1)
    sheet = Image.new("RGB", (W, H), BG)
    x = 0
    for im in ims:
        sheet.paste(im, (x, (H - im.height) // 2))
        x += im.width + gap
    sheet.save(os.path.join(FIG, name))
    print(name, sheet.size)


row(["S01", "S03", "I03", "I06"], "ui_mobile_selection.png")
row(["W02", "W07"], "ui_web_selection.png")
row(["D01"], "ui_device_states.png")
