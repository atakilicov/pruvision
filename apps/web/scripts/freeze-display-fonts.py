"""Fonts of the Physical Master display for the web panel (public/models/fonts).

Canvas 2D cannot switch OpenType features on, so the features the firmware freezes
before lv_font_conv (round-ui-spec.md section 9.3) are frozen here as well: their
single substitutions are written into the cmap, like pyftfeatfreeze does.

Source: the Inter 4.1 (OFL-1.1) and Phosphor 2.1.2 (MIT) subsets in
firmware/design/assets/fonts. Needs fontTools and brotli (WOFF2):
    pip install fonttools brotli
    python3 apps/web/scripts/freeze-display-fonts.py
"""
import pathlib
import shutil

from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parents[3]
SRC = ROOT / "firmware" / "design" / "assets" / "fonts"
OUT = ROOT / "apps" / "web" / "public" / "models" / "fonts"

# Output name -> (source subset, features to freeze), as in firmware/design/tools/convert_fonts.sh.
FONTS = {
    "inter-medium.woff2": ("Inter-Medium.woff2", ["zero"]),  # body and caption
    "inter-semibold.woff2": ("Inter-SemiBold.woff2", []),  # crown, label, title
    "inter-display-bold.woff2": ("InterDisplay-Bold.woff2", ["tnum"]),  # hero number
    "inter-display-semibold.woff2": ("InterDisplay-SemiBold.woff2", ["tnum", "zero"]),  # code, course
    "phosphor-bold.woff2": ("Phosphor-Bold.woff2", []),
    "phosphor-fill.woff2": ("Phosphor-Fill.woff2", []),
}


def freeze(font, features):
    """Applies the features' single substitutions to the cmap, lookup by lookup in order."""
    if not features:
        return
    gsub = font["GSUB"].table
    indices = sorted(
        {i for record in gsub.FeatureList.FeatureRecord if record.FeatureTag in features
         for i in record.Feature.LookupListIndex}
    )
    for index in indices:
        lookup = gsub.LookupList.Lookup[index]
        for sub in lookup.SubTable:
            if lookup.LookupType == 7:
                sub = sub.ExtSubTable
            if sub.LookupType != 1:
                continue
            for table in font["cmap"].tables:
                for code, glyph in list(table.cmap.items()):
                    if glyph in sub.mapping:
                        table.cmap[code] = sub.mapping[glyph]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, (source, features) in FONTS.items():
        font = TTFont(SRC / source)
        freeze(font, features)
        font.flavor = "woff2"
        font.save(OUT / name)
        print(f"{name}: {(OUT / name).stat().st_size} B{' (' + ','.join(features) + ')' if features else ''}")
    for licence in ["Inter-OFL.txt", "Phosphor-MIT.txt"]:
        shutil.copy(SRC / licence, OUT / licence)


if __name__ == "__main__":
    main()
