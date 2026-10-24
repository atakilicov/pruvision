#!/bin/sh
# Build PRUVISION_UI_22COMP1035.pdf: HTML from build.py, printed by headless Chrome.
# Usage: sh ui/build_pdf.sh [python-with-qrcode]
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
PY="${1:-python3}"
"$PY" "$HERE/build.py"
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu \
  --no-pdf-header-footer --print-to-pdf="$HERE/PRUVISION_UI_22COMP1035.pdf" \
  "file://$HERE/PRUVISION_UI_22COMP1035.html" 2>/dev/null
echo "Built: $HERE/PRUVISION_UI_22COMP1035.pdf"
