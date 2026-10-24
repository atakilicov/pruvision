#!/bin/sh
# Perfboard layout guide: HTML from perfboard_layout.py, printed by headless Chrome.
set -e
cd "$(dirname "$0")/.."
python3 tools/perfboard_layout.py >/dev/null
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
URL="file://$PWD/layout/perfboard_layout.html"
"$CHROME" --headless=new --disable-gpu --no-pdf-header-footer --print-to-pdf="$PWD/layout/perfboard_layout.pdf" "$URL" 2>/dev/null
"$CHROME" --headless=new --disable-gpu --hide-scrollbars --window-size=794,1123 --force-device-scale-factor=2 --screenshot="$PWD/layout/perfboard_layout.png" "$URL" 2>/dev/null
echo "layout/perfboard_layout.pdf"
