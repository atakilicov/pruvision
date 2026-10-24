"""Subset the mock-up fonts into firmware/design/assets/fonts (one-time step).

Usage: python subset_fonts.py <Inter-4.1 unzip dir> <@phosphor-icons/web 2.1.2 package dir>

Inter 4.1 (OFL-1.1): https://github.com/rsms/inter/releases/tag/v4.1
Phosphor web 2.1.2 (MIT): https://github.com/phosphor-icons/web (npm @phosphor-icons/web)
The same glyph ranges go into lv_font_conv (see round-ui-spec.md section 9).
"""
import pathlib
import re
import shutil
import sys

from fontTools import subset

from icons import ICONS

OUT = pathlib.Path(__file__).resolve().parent.parent / "assets" / "fonts"
TEXT = "".join(chr(c) for c in range(0x20, 0x7F)) + "ÇçĞğİıÖöŞşÜü–—·…→’•"


def run(src, dst, text=None, unicodes=None):
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]  # keep tnum, zero, case for the mock-ups
    opts.name_IDs = ["*"]
    font = subset.load_font(str(src), opts)
    sub = subset.Subsetter(opts)
    sub.populate(text=text or "", unicodes=unicodes or [])
    sub.subset(font)
    subset.save_font(font, str(dst), opts)
    print(f"{dst.name}: {dst.stat().st_size} B")


def main(inter_dir, phosphor_dir):
    inter = pathlib.Path(inter_dir) / "extras" / "ttf"
    for name in ["Inter-Medium", "Inter-SemiBold", "InterDisplay-SemiBold", "InterDisplay-Bold"]:
        run(inter / f"{name}.ttf", OUT / f"{name}.woff2", text=TEXT)
    shutil.copy(pathlib.Path(inter_dir) / "LICENSE.txt", OUT / "Inter-OFL.txt")

    src = pathlib.Path(phosphor_dir) / "src"
    css = (src / "bold" / "style.css").read_text()
    points = []
    for name in ICONS:
        m = re.search(r"\.ph-bold\.ph-" + re.escape(name) + r':before\s*\{\s*content:\s*"\\([0-9a-f]+)"', css)
        if not m:
            sys.exit(f"unknown Phosphor icon {name}")
        if int(m.group(1), 16) != ICONS[name]:
            sys.exit(f"codepoint changed for {name}: {m.group(1)}")
        points.append(ICONS[name])
    for weight in ["Bold", "Fill"]:
        run(src / weight.lower() / f"Phosphor-{weight}.ttf", OUT / f"Phosphor-{weight}.woff2", unicodes=points)
    shutil.copy(pathlib.Path(phosphor_dir) / "LICENSE", OUT / "Phosphor-MIT.txt")


if __name__ == "__main__":
    main(*sys.argv[1:3])
