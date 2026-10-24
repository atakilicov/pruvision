"""Render puml/*.puml to preview/ (SVG + PNG) and a combined preview PDF.

Usage: python3 uml/tools/render.py /path/to/plantuml.jar
Graphviz is not required: non-sequence diagrams use the Smetana layout.
"""

import glob
import os
import shutil
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw, ImageFont

import model as M

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUML_DIR = os.path.join(ROOT, "puml")
OUT_DIR = os.path.join(ROOT, "preview")
PDF_PATH = os.path.join(ROOT, "RAD_22COMP1035_UML_Preview.pdf")

TITLES = {d["file"]: d["title"] for d in
          M.USE_CASE_DIAGRAMS + M.CLASS_DIAGRAMS + M.SEQUENCES + M.STATE_MACHINES}


def render(jar):
    os.makedirs(OUT_DIR, exist_ok=True)
    tmp = tempfile.mkdtemp()
    for src in sorted(glob.glob(os.path.join(PUML_DIR, "*.puml"))):
        name = os.path.basename(src)
        text = open(src, encoding="utf-8").read()
        extra = "skinparam dpi 200\n"
        if "_Seq_" not in name:
            extra += "!pragma layout smetana\n"
        head, rest = text.split("\n", 1)
        open(os.path.join(tmp, name), "w", encoding="utf-8").write(f"{head}\n{extra}{rest}")
        # SVG straight from the clean source (no dpi override)
        shutil.copy(src, os.path.join(tmp, "svg_" + name))
        if "_Seq_" not in name:
            svg_src = f"{head}\n!pragma layout smetana\n{rest}"
            open(os.path.join(tmp, "svg_" + name), "w", encoding="utf-8").write(svg_src)
    files = sorted(glob.glob(os.path.join(tmp, "*.puml")))
    pngs = [f for f in files if not os.path.basename(f).startswith("svg_")]
    svgs = [f for f in files if os.path.basename(f).startswith("svg_")]
    subprocess.run(["java", "-Djava.awt.headless=true", "-jar", jar, "-tpng", "-o", OUT_DIR, *pngs], check=True)
    # output files are named after the @startuml diagram name
    subprocess.run(["java", "-Djava.awt.headless=true", "-jar", jar, "-tsvg", "-o", OUT_DIR, *svgs], check=True)


def font(size):
    for path in ("/System/Library/Fonts/Helvetica.ttc", "/System/Library/Fonts/SFNS.ttf"):
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def build_pdf():
    pages = []
    page_w, page_h, margin = 2480, 3508, 140  # A4 portrait at 300 dpi
    for png in sorted(glob.glob(os.path.join(OUT_DIR, "*.png"))):
        key = os.path.splitext(os.path.basename(png))[0]
        img = Image.open(png).convert("RGB")
        landscape = img.width > img.height
        w, h = (page_h, page_w) if landscape else (page_w, page_h)
        page = Image.new("RGB", (w, h), "white")
        draw = ImageDraw.Draw(page)
        caption = TITLES.get(key, key)
        draw.text((margin, h - margin), caption, fill="black", font=font(44), anchor="ls")
        draw.text((w - margin, margin - 30), "PRUVISION · RAD_22COMP1035 · UML preview",
                  fill="#666666", font=font(30), anchor="rs")
        box_w, box_h = w - 2 * margin, h - 3 * margin
        scale = min(box_w / img.width, box_h / img.height, 1.6)
        img = img.resize((int(img.width * scale), int(img.height * scale)), Image.LANCZOS)
        page.paste(img, ((w - img.width) // 2, margin + (box_h - img.height) // 2))
        pages.append(page)
    pages[0].save(PDF_PATH, save_all=True, append_images=pages[1:], resolution=300)
    print(f"{len(pages)} pages -> {PDF_PATH}")


if __name__ == "__main__":
    render(sys.argv[1])
    build_pdf()
