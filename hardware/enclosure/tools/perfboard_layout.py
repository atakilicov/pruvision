"""Perfboard layout guide for the enclosure, drawn 1:1 from the .scad parameters.

Writes layout/perfboard_layout.html; build_layout.sh prints it to PDF and PNG with
headless Chrome. Print the PDF at 100 % (no "fit to page") and lay the board on it.

    python3 tools/perfboard_layout.py
"""

import math
from pathlib import Path

from scad_params import SCAD, scad_params

HERE = Path(__file__).resolve().parent.parent
OUT = HERE / "layout" / "perfboard_layout.html"

PITCH = 2.54
# GPIO for the WS2812B data line behind the light gap (firmware support still to add).
LED_GPIO = 5
# Free zone past the ESP's antenna end.
ANTENNA_KEEPOUT = 4


p = scad_params(SCAD)
W, H = p["width"], p["height"]
PW, PH, PR = p["pcb_w"], p["pcb_h"], p["pcb_corner_r"]
pcb_top = p["depth"] - p["front_t"] - p["display_stack"]
lower_room = p["depth"] - p["step_depth"] - p["front_t"] - pcb_top
raised_room = p["display_stack"]
back_room = pcb_top - p["pcb_t"] - p["back_t"]
esp_y0 = -H / 2 + p["usb_wall"] + p["esp_gap"]


def mm(v):
    return f"{v:.1f}".replace(".", ",")


def gap_curve(n=60):
    cx, cy = -W / 2, -H / 2
    pts = []
    for i in range(n + 1):
        t = math.radians(90 * i / n)
        pts.append((cx + p["gap_rx"] * math.cos(t) ** (2 / p["gap_n"]), cy + p["gap_ry"] * math.sin(t) ** (2 / p["gap_n"])))
    return pts


def view(mirror):
    """SVG group for one side of the board, origin at the board centre, y up."""
    sx = -1 if mirror else 1
    X = lambda x: sx * x
    Y = lambda y: -y
    out = []
    a = out.append

    # Board outline and hole grid.
    a(f'<rect x="{-PW/2}" y="{-PH/2}" width="{PW}" height="{PH}" rx="{PR}" class="board"/>')
    n = int(PW / 2 / PITCH)
    for i in range(-n, n + 1):
        for j in range(-n, n + 1):
            x, y = i * PITCH, j * PITCH
            if abs(x) < PW / 2 - 1 and abs(y) < PH / 2 - 1:
                a(f'<circle cx="{X(x):.2f}" cy="{Y(y):.2f}" r="0.45" class="hole"/>')
    # Enclosure inside wall, for orientation.
    a(f'<rect x="{-W/2+p["wall"]}" y="{-H/2+p["wall"]}" width="{W-2*p["wall"]}" height="{H-2*p["wall"]}" '
      f'rx="{p["corner_r"]-p["wall"]}" class="wall"/>')
    # Screw holes.
    for bx, by in p["boss_points"]:
        a(f'<circle cx="{X(bx)}" cy="{Y(by)}" r="{(p["screw_d"]+0.4)/2}" class="screw"/>')
        a(f'<circle cx="{X(bx)}" cy="{Y(by)}" r="{p["boss_d"]/2}" class="keepout"/>')

    if not mirror:
        # Low area under the recessed part of the face.
        pts = gap_curve()
        d = f"M {X(-W/2)} {Y(-H/2)} " + " ".join(f"L {X(x):.2f} {Y(y):.2f}" for x, y in reversed(pts)) + " Z"
        a(f'<path d="{d}" class="low"/>')
        a('<path d="' + "M " + " L ".join(f"{X(x):.2f} {Y(y):.2f}" for x, y in pts) + '" class="gap"/>')

        # Display: round PCB, pin tab and pin row.
        dx, dy, r = p["display_x"], p["display_y"], p["display_pcb_d"] / 2
        tw, th = p["display_tab_w"], p["display_tab_h"]
        a(f'<circle cx="{X(dx)}" cy="{Y(dy)}" r="{r}" class="part"/>')
        a(f'<rect x="{X(dx)-tw/2}" y="{Y(dy-r)}" width="{tw}" height="{th}" class="part"/>')
        a(f'<text x="{X(dx)}" y="{Y(dy)-1}" class="label">EKRAN</text>')
        a(f'<text x="{X(dx)}" y="{Y(dy)+3.5}" class="note">camı pencereye dayalı</text>')
        pin_y = dy - r - th / 2
        for k in range(8):
            px = dx + (k - 3.5) * PITCH
            a(f'<circle cx="{X(px):.2f}" cy="{Y(pin_y):.2f}" r="0.8" class="pin"/>')
        a(f'<text x="{X(dx)}" y="{Y(pin_y)+4.2}" class="note">8 pin: sıra modülün üstünde yazar</text>')

        # LEDs, numbered in chain order.
        for k, (lx, ly) in enumerate(p["led_points"], 1):
            a(f'<rect x="{X(lx)-2.5}" y="{Y(ly)-2.5}" width="5" height="5" class="led"/>')
            a(f'<text x="{X(lx)}" y="{Y(ly)+1}" class="ledtxt">{k}</text>')
        # Button at the bottom edge.
        bx = p["button_x"]
        a(f'<rect x="{X(bx)-3}" y="{Y(-PH/2+6)}" width="6" height="6" class="part"/>')
        a(f'<text x="{X(bx)}" y="{Y(-PH/2+6)-1}" class="note">TUŞ (yana bakan)</text>')
        a(f'<text x="{X(bx)}" y="{Y(-H/2)+3.5}" class="note">↓ alt duvardaki Ø{p["button_hole_d"]:g} delik</text>')

    # ESP32-S3-Zero: solid on the side it sits on, dashed on the other.
    ex, ew, eh = p["esp_x"], p["esp_w"], p["esp_h"]
    here = mirror == (p["esp_side"] == "back")
    cls = "esp" if here else "ghost"
    if here:
        # Antenna end: no wires, solder or LEDs here.
        a(f'<rect x="{X(ex)-ew/2-1}" y="{Y(esp_y0+eh+ANTENNA_KEEPOUT)}" width="{ew+2}" height="{ANTENNA_KEEPOUT}" class="antenna"/>')
        a(f'<text x="{X(ex)}" y="{Y(esp_y0+eh+ANTENNA_KEEPOUT/2)+0.7}" class="note">boş: tel / lehim yok</text>')
    a(f'<rect x="{X(ex)-ew/2}" y="{Y(esp_y0+eh)}" width="{ew}" height="{eh}" rx="1" class="{cls}"/>')
    a(f'<rect x="{X(ex)-4.8}" y="{Y(esp_y0+7.2)}" width="9.6" height="7.2" rx="1.6" class="{cls}"/>')
    if here:
        face = "öne, sınıfa" if p["esp_side"] == "front" else "arka kapağa"
        a(f'<text x="{X(ex)}" y="{Y(esp_y0+eh/2)+1}" class="label">ESP32-S3</text>')
        a(f'<text x="{X(ex)}" y="{Y(esp_y0+eh/2)+3.8}" class="note">anten {face}</text>')
        a(f'<text x="{X(ex)}" y="{Y(esp_y0+eh)+2.5}" class="note">anten ucu ↑</text>')
        a(f'<text x="{X(ex)}" y="{Y(-H/2)+3.5}" class="note">↓ USB-C alt duvara 0,2 mm</text>')
    else:
        a(f'<text x="{X(ex)}" y="{Y(esp_y0+eh/2)}" class="note">ESP pinleri</text>')
        a(f'<text x="{X(ex)}" y="{Y(esp_y0+eh/2)+2.6}" class="note">burada lehimlenir</text>')
    if mirror:
        a(f'<text x="0" y="{Y(H/2)-1.5}" class="note">arka kapak tarafı: en çok {mm(back_room)} mm yükseklik</text>')
    else:
        a(f'<text x="0" y="{Y(H/2)-1.5}" class="note">ekran tarafı: en çok {mm(raised_room)} mm yükseklik</text>')
    return "\n".join(out)


def board_svg(mirror, title):
    m = 8
    vw, vh = W + 2 * m, H + 2 * m + 6
    return (f'<figure><figcaption>{title}</figcaption>'
            f'<svg width="{vw}mm" height="{vh}mm" viewBox="{-vw/2} {-H/2-m-6} {vw} {vh}">'
            '<defs><pattern id="hatch" width="1.2" height="1.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
            '<path d="M0 0 V1.2" stroke="#af52de" stroke-width="0.35"/></pattern></defs>'
            f'<rect x="{-W/2}" y="{-H/2}" width="{W}" height="{H}" rx="{p["corner_r"]}" class="box"/>'
            f'{view(mirror)}</svg></figure>')


WIRES = [
    ("Ekran VCC", "3V3", "kırmızı"),
    ("Ekran GND", "GND", "siyah"),
    ("Ekran SCL / CLK", "GP12", ""),
    ("Ekran SDA / DIN", "GP11", ""),
    ("Ekran CS", "GP10", ""),
    ("Ekran DC", "GP9", ""),
    ("Ekran RST", "GP8", ""),
    ("Ekran BL / BLK (varsa)", "GP7", "yoksa boş kalır"),
    ("Tuş, bir bacak", "GP4", ""),
    ("Tuş, karşı bacak", "GND", "çapraz bacakları kullan"),
    ("LED 1–4 5V / VDD", "5V", "hepsi paralel"),
    ("LED 1–4 GND / VSS", "GND", "hepsi paralel"),
    ("LED 1 DIN", f"GP{LED_GPIO}", "araya 330 Ω direnç"),
    ("LED 1 DOUT → LED 2 DIN → … → LED 4", "", "zincir, numara sırasıyla"),
]

rows = "\n".join(f"<tr><td>{a}</td><td><b>{b}</b></td><td>{c}</td></tr>" for a, b, c in WIRES)

STEPS = [
    "Bu sayfayı <b>%100 ölçekle</b> yazdır (“sayfaya sığdır” kapalı). Aşağıdaki 50 mm çizgisini cetvelle kontrol et.",
    f"Pertinaksı <b>{PW:g} × {PH:g} mm</b> kes, köşeleri R{PR:g} yuvarlat, dört vida deliğini Ø2,8 del. Kartı çizimin üstüne koyup deliklerden işaretle.",
    "<b>Ön yüz:</b> ESP32, ekran, 4 LED ve tuş; hepsi arkadan lehimlenir, kablolar arka yüzde yürür. ESP pin başlığının siyah plastiğini pense ile çıkar: kart pertinaksa düz otursun, yoksa USB-C soketi ön kapağa çarpar.",
    "Antenin ucundaki taralı alana tel, lehim ya da LED koyma; kabloları ESP'nin USB tarafından çıkar.",
    "Kesik çizgili alanlar (vida çevresi) boş kalsın: arka kapağın vida ayakları oraya basar.",
    "Önce ESP32 ve ekranı lehimle, kartı USB'den çalıştırıp ekranı dene. Sonra LED'leri ve tuşu ekle.",
]
steps = "\n".join(f"<li>{s}</li>" for s in STEPS)

HTML = f"""<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><title>PRUVISION pertinaks yerleşimi</title>
<style>
@page {{ size: A4; margin: 0; }}
* {{ box-sizing: border-box; }}
body {{ margin: 0; font: 9pt/1.35 -apple-system, "Helvetica Neue", Arial, sans-serif; color: #1d1d1f; background: #fff; }}
.page {{ width: 210mm; height: 297mm; padding: 12mm 12mm 10mm; overflow: hidden; }}
h1 {{ font-size: 15pt; margin: 0 0 1mm; }}
.sub {{ color: #6e6e73; margin: 0 0 4mm; }}
.views {{ display: flex; justify-content: space-between; }}
figure {{ margin: 0; text-align: center; }}
figcaption {{ font-weight: 600; margin-bottom: 1mm; }}
.box {{ fill: #f5f5f7; stroke: #c7c7cc; stroke-width: 0.3; }}
.wall {{ fill: none; stroke: #c7c7cc; stroke-width: 0.25; stroke-dasharray: 1 1; }}
.board {{ fill: #f3e2c3; stroke: #8a6d3b; stroke-width: 0.35; }}
.hole {{ fill: #c9ad7d; }}
.screw {{ fill: #fff; stroke: #1d1d1f; stroke-width: 0.3; }}
.keepout {{ fill: none; stroke: #ff3b30; stroke-width: 0.25; stroke-dasharray: 0.8 0.6; }}
.low {{ fill: rgba(255, 149, 0, 0.12); }}
.gap {{ fill: none; stroke: #ff9500; stroke-width: 0.5; }}
.part {{ fill: rgba(0, 122, 255, 0.10); stroke: #007aff; stroke-width: 0.35; }}
.pin {{ fill: #fff; stroke: #007aff; stroke-width: 0.3; }}
.led {{ fill: #fff3d6; stroke: #ff9500; stroke-width: 0.35; }}
.esp {{ fill: rgba(52, 199, 89, 0.15); stroke: #248a3d; stroke-width: 0.35; }}
.antenna {{ fill: url(#hatch); stroke: #af52de; stroke-width: 0.3; }}
.ghost {{ fill: none; stroke: #248a3d; stroke-width: 0.3; stroke-dasharray: 1 0.8; }}
text {{ font-family: -apple-system, "Helvetica Neue", Arial, sans-serif; text-anchor: middle; }}
.label {{ font-size: 2.6px; font-weight: 700; fill: #1d1d1f; }}
.note {{ font-size: 1.9px; fill: #3a3a3c; }}
.ledtxt {{ font-size: 2.6px; font-weight: 700; fill: #c93400; }}
.cols {{ display: flex; gap: 6mm; margin-top: 4mm; }}
.cols > div {{ flex: 1; }}
h2 {{ font-size: 10.5pt; margin: 0 0 1.5mm; }}
table {{ border-collapse: collapse; width: 100%; }}
td, th {{ border-bottom: 0.2mm solid #e5e5ea; padding: 0.9mm 1mm; text-align: left; vertical-align: top; }}
th {{ color: #6e6e73; font-weight: 600; }}
ol {{ margin: 0; padding-left: 4.5mm; }}
li {{ margin-bottom: 1.2mm; }}
.legend span {{ display: inline-block; margin-right: 3mm; }}
.sw {{ display: inline-block; width: 3mm; height: 2.2mm; vertical-align: -0.3mm; margin-right: 1mm; border: 0.3mm solid; }}
.scale {{ margin-top: 3mm; }}
.warn {{ background: #fff4e5; border-left: 1mm solid #ff9500; padding: 1.5mm 2.5mm; margin-top: 3mm; }}
</style></head><body><div class="page">
<h1>PRUVISION Physical Master: pertinaks yerleşimi</h1>
<p class="sub">Ölçek 1:1. Gri çerçeve kasanın dışı ({W:g} × {H:g} mm), ten rengi alan {PW:g} × {PH:g} mm pertinaks. Ölçüler <code>pruvision_enclosure.scad</code>'den okunur.</p>
<div class="views">
{board_svg(False, "Ön yüz (parça tarafı, önden bakış)")}
{board_svg(True, "Arka yüz (lehim tarafı, arkadan bakış, aynalı)")}
</div>
<div class="legend">
<span><i class="sw" style="background:rgba(0,122,255,.1);border-color:#007aff"></i>ekran / tuş</span>
<span><i class="sw" style="background:#fff3d6;border-color:#ff9500"></i>WS2812B LED</span>
<span><i class="sw" style="background:rgba(52,199,89,.15);border-color:#248a3d"></i>ESP32-S3-Zero</span>
<span><i class="sw" style="background:rgba(255,149,0,.12);border-color:#ff9500"></i>ışık yarığının altı: en çok {mm(lower_room)} mm</span>
<span><i class="sw" style="border-color:#af52de;background:repeating-linear-gradient(45deg,#af52de 0 0.3mm,transparent 0.3mm 1mm)"></i>anten önü, boş</span>
<span><i class="sw" style="border-color:#ff3b30;border-style:dashed"></i>vida ayağı, boş bırak</span>
</div>
<svg class="scale" width="60mm" height="5mm" viewBox="0 0 60 5"><path d="M0 1 V4 M50 1 V4 M0 2.5 H50" stroke="#1d1d1f" stroke-width="0.3"/><text x="55" y="3.3" style="font-size:2.4px">50 mm</text></svg>
<div class="cols">
<div><h2>Kablo bağlantıları</h2>
<table><tr><th>Nereden</th><th>ESP32 pini</th><th>Not</th></tr>
{rows}
</table>
<p class="sub" style="margin-top:1.5mm">ESP pin adları kartın üstünde yazılı (GP4, GP12 …). Ekran bağlantıları şu an jumperla çalışan düzenin aynısı (<code>firmware/main/board.h</code>).</p>
</div>
<div><h2>Sıra</h2><ol>{steps}</ol>
<div class="warn"><b>Pertinaks:</b> elindeki 5 × 10 cm tek yüzlü kart {PW:g} mm genişliğe yetmez. <b>7 × 9 cm</b> pertinaks al ve kes. Bütün parçalar ön yüzde olduğu için tek yüzlü de olur (bakırlı yüz arkaya); çift yüzlü (metalize delikli) lehimde daha rahattır.</div>
<div class="warn"><b>LED'ler:</b> kartın üstündeki LED kapalı (<code>CONFIG_PV_STATUS_LED</code>); GP{LED_GPIO}'teki dış LED zinciri için firmware eklenecek.</div>
</div></div>
</div></body></html>
"""

OUT.parent.mkdir(exist_ok=True)
OUT.write_text(HTML)
print(OUT)
