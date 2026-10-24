#!/bin/sh
# Print pack for the shop: named STLs, orientation pictures, instructions PDF, one zip.
set -e
cd "$(dirname "$0")/.."
OPENSCAD=${OPENSCAD:-openscad}
OUT=print
rm -rf "$OUT" && mkdir -p "$OUT"
cp stl/front_print.stl "$OUT/PRUVISION_on_kapak.stl"
cp stl/back_print.stl "$OUT/PRUVISION_arka_kapak.stl"
cp stl/fit_test.stl "$OUT/PRUVISION_ekran_deneme.stl"
cp stl/stand.stl "$OUT/PRUVISION_masa_ayagi.stl"
for p in front_print back_print fit_test stand; do
  "$OPENSCAD" --render --backend=manifold -o "$OUT/$p.png" -D "part=\"$p\"" --imgsize=900,700 \
    --camera=70,-110,90,0,0,4 --viewall --autocenter --colorscheme=Tomorrow pruvision_enclosure.scad >/dev/null 2>&1
done
python3 tools/print_sheet.py
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
"$CHROME" --headless=new --disable-gpu --no-pdf-header-footer --print-to-pdf="$PWD/$OUT/BASKI_TALIMATI.pdf" "file://$PWD/$OUT/sheet.html" 2>/dev/null
rm "$OUT/sheet.html"
(cd "$OUT" && rm -f ../PRUVISION_kasa_baski.zip && zip -q ../PRUVISION_kasa_baski.zip PRUVISION_*.stl BASKI_TALIMATI.pdf && mv ../PRUVISION_kasa_baski.zip .)
echo "$OUT/PRUVISION_kasa_baski.zip"
