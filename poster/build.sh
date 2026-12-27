#!/bin/sh
# Build POSTER_22COMP1035.pdf (A2, light) from index.html + style.css with headless Chrome, and
# POSTER_22COMP1035_dark.pdf from the same page + dark.css + assets/night.png (needs numpy, scipy, pillow).
#   sh poster/build.sh            page only (uses the images in poster/assets)
#   sh poster/build.sh --renders  first re-render the display, the QR code and the 3D device
#                                 (needs openscad, blender and the pnpm packages of apps/web)
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
if [ "$1" = "--renders" ]; then
  TMP="$(mktemp -d)"
  node "$HERE/tools/render_display.mjs"
  for part in front back; do
    openscad --backend=manifold --export-format=binstl -o "$TMP/$part.stl" \
      -D "part=\"$part\"" "$ROOT/hardware/enclosure/pruvision_enclosure.scad"
  done
  blender -b --factory-startup -P "$HERE/tools/render_device.py" -- \
    "$TMP/front.stl" "$TMP/back.stl" "$HERE/assets/display.png" "$HERE/assets/hero.png" 2300 1742 80
  blender -b --factory-startup -P "$HERE/tools/render_device.py" -- \
    "$TMP/front.stl" "$TMP/back.stl" "$HERE/assets/display.png" "$HERE/assets/device.png" 1700 1700 80 cutout
  rm -r "$TMP"
fi
RECTS="$(mktemp)"
node "$HERE/tools/dark.mjs" "$RECTS"
python3 "$HERE/tools/glass.py" "$RECTS" "$HERE/assets/night.png" "$HERE/assets/glass.jpg"
rm "$RECTS"
print() {
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu \
    --no-pdf-header-footer --allow-file-access-from-files --virtual-time-budget=5000 \
    --print-to-pdf="$HERE/$2" "file://$HERE/$1" 2>/dev/null
  echo "Built: $HERE/$2"
}
print index.html POSTER_22COMP1035.pdf
print dark.html POSTER_22COMP1035_dark.pdf
