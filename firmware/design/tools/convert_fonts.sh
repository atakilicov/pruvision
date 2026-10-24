#!/bin/bash
# Converts the round-UI fonts (round-ui-spec.md §9.3) into LVGL C files:
#   convert_fonts.sh <output dir>, run from a folder holding
#   - Inter-4.1.zip extras/ttf: Inter-SemiBold.ttf, InterDisplay-SemiBold.ttf, and the
#     feature-frozen copies Inter-Medium-pv.ttf (zero), InterDisplay-Bold-pv.ttf (tnum),
#     InterDisplay-SemiBold-pv.ttf (tnum,zero) made with pyftfeatfreeze (opentype-feature-freezer)
#   - @phosphor-icons/web@2.1.2 src/{bold,fill}: Phosphor-Bold.ttf, Phosphor-Fill.ttf
# The output goes to firmware/main/fonts/ (licences: Inter-OFL.txt, Phosphor-MIT.txt).
set -euo pipefail
O="$1"
mkdir -p "$O"
conv() { npx -y lv_font_conv@1.5.3 --no-compress --no-prefilter --bpp 4 --format lvgl --lv-include lvgl.h "$@"; }
TR="ÇçĞğİıÖöŞşÜü–·…"
conv --size 14 --font Inter-Medium-pv.ttf -r 0x20-0x7E --symbols "$TR" --lv-font-name pv_m14 -o "$O/pv_m14.c"
conv --size 15 --font Inter-Medium-pv.ttf -r 0x20-0x7E --symbols "$TR" --lv-font-name pv_m15 -o "$O/pv_m15.c"
conv --size 15 --font Inter-SemiBold.ttf -r 0x20-0x7E --symbols "$TR" --lv-font-name pv_sb15 -o "$O/pv_sb15.c"
conv --size 18 --font Inter-SemiBold.ttf -r 0x20-0x7E --symbols "$TR" --lv-font-name pv_sb18 -o "$O/pv_sb18.c"
conv --size 56 --font InterDisplay-Bold-pv.ttf --symbols "0123456789:%" --lv-font-name pv_num56 -o "$O/pv_num56.c"
conv --size 44 --font InterDisplay-SemiBold-pv.ttf --symbols "0123456789ABCDEFGHJKMNPQRSTVWXYZ-" --lv-font-name pv_code44 -o "$O/pv_code44.c"
# Window screen (09): course code (capitals; 26 px for long codes).
CODE=" -./0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZÇĞİÖŞÜ"
conv --size 32 --font InterDisplay-SemiBold-pv.ttf --symbols "$CODE" --lv-font-name pv_course32 -o "$O/pv_course32.c"
conv --size 26 --font InterDisplay-SemiBold-pv.ttf --symbols "$CODE" --lv-font-name pv_course26 -o "$O/pv_course26.c"
conv --size 40 --font Phosphor-Bold.ttf -r 0xE0F2,0xE4EA,0xE4F2,0xE19E,0xE1AA,0xE1B6,0xE7B4,0xE712,0xE2E4,0xE4F8,0xE036,0xE3DA,0xE038,0xE3DE \
     --font Phosphor-Fill.ttf -r 0xE4E4 --lv-font-name pv_icon40 -o "$O/pv_icon40.c"
# 20 px: crown icons, and the boot steps pulsing under the logo (wifi, clock, cloud, calendar).
conv --size 20 --font Phosphor-Fill.ttf -r 0xE184,0xE20C --font Phosphor-Bold.ttf -r 0xE1B6,0xE0F2,0xE4EA,0xE19E,0xE1AA,0xE7B4 \
     --lv-font-name pv_icon20 -o "$O/pv_icon20.c"
conv --size 64 --font Phosphor-Bold.ttf -r 0xE580 --lv-font-name pv_icon64 -o "$O/pv_icon64.c"
# Keep the generated headers free of local paths.
sed -i '' -E 's#--font [^ ]*/([^ /]+\.ttf)#--font \1#g; s# -o [^ ]*/([^ /]+\.c)# -o \1#' "$O"/*.c
