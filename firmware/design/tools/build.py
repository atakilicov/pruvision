"""Round-display mock-ups for the PRUVISION Physical Master (GC9A01, 240 x 240).

Writes mockups/screens.html (all screens, real fonts and icon glyphs), checks every
text slot with headless Chrome (width and round safe area, EN and TR), renders
png/1x and png/2x and writes the gallery index.html.

Usage: python tools/build.py            (needs segno; Chrome in /Applications)
       python tools/build.py --no-png   (HTML and text check only)
"""
import html
import json
import pathlib
import subprocess
import sys

import segno

from icons import ICONS

ROOT = pathlib.Path(__file__).resolve().parent.parent
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

# ------------------------------------------------------------------ geometry (px)
SIZE, C = 240, 120
RING_W, RING_R = 12, 114          # stroke width, centre-line radius (outer edge = 120)
SAFE_R = 104                      # every text box corner must stay inside this radius
DISC_Y, DISC_D = 96, 72          # template A hero disc
HERO_WEIGHT = "bold"              # Phosphor weight of hero glyphs (spec 5)

# Fixed text slots: centre y, max width, font token. Same table as spec section 6.
SLOTS = {
    # template A (symbol)
    "a.crown": (44, 100, "crown"),
    "a.title": (146, 186, "title"),
    "a.sub": (169, 160, "body"),
    "a.caption": (191, 116, "caption"),
    # template B (number)
    "b.label": (72, 156, "label"),
    "b.number": (112, 176, "number"),
    "b.title": (158, 170, "title"),
    "b.caption": (182, 136, "body"),
    # template C (pairing code)
    "c.label": (60, 140, "label"),
    "c.code1": (102, 176, "code"),
    "c.code2": (150, 160, "code"),
    "c.caption": (194, 110, "caption"),
    # window (09 / 12a): small symbol on top, the course code largest, the live counter
    "w.count": (76, 120, "title"),
    "w.code": (120, 182, "course"),
    "w.title": (152, 180, "crown"),      # one line; long titles: title2()
    "w.instr": (172, 150, "caption"),
    "w.instr2": (189, 128, "caption"),   # under a two-line title
    # template D (QR)
    "d.caption": (199, 92, "crown"),
    # boot
    "boot.word": (126, 176, "word"),
    "boot.caption": (152, 140, "caption"),
    # identify
    "i.serial": (166, 170, "title"),
}
FONTS = {  # family, weight, px, extra CSS
    "crown": ("Inter", 600, 15, ""),
    "label": ("Inter", 600, 15, ""),
    "title": ("Inter", 600, 18, ""),
    "body": ("Inter", 500, 15, ""),
    "caption": ("Inter", 500, 14, "font-feature-settings:'zero';"),
    
    "number": ("InterDisplay", 700, 56, "font-feature-settings:'tnum';letter-spacing:-0.01em;"),
    "code": ("InterDisplay", 600, 44, "font-feature-settings:'tnum','zero';letter-spacing:0.06em;"),
    "word": ("InterDisplay", 600, 22, "letter-spacing:0.14em;"),
    "course": ("InterDisplay", 600, 32, "font-feature-settings:'tnum','zero';"),
}

# ------------------------------------------------------------------ colour tokens
TOKENS = {
    "bg": "#000000",
    "text": "#FFFFFF",
    "muted": "#8E8E93",
    "faint": "#3A3A3C",
    "busy": "#2C2C2E",
    "blue": "#0A84FF",
    "green": "#30D158",
    "orange": "#FF9F0A",
    "red": "#FF453A",
    "indigo": "#5E5CE6",
}


def rgb565(hex_):
    """What the panel shows for lv_color_hex(hex_) in RGB565 (truncation, then bit expansion)."""
    v = int(hex_[1:], 16)
    r, g, b = v >> 16, (v >> 8) & 0xFF, v & 0xFF
    r5, g6, b5 = r >> 3, g >> 2, b >> 3
    word = (r5 << 11) | (g6 << 5) | b5
    shown = ((r5 << 3) | (r5 >> 2), (g6 << 2) | (g6 >> 4), (b5 << 3) | (b5 >> 2))
    return word, "#%02X%02X%02X" % shown


def tint(hex_, alpha):
    """Colour blended over black, as LVGL draws an arc with arc_opa = alpha."""
    v = int(hex_[1:], 16)
    parts = [(v >> s) & 0xFF for s in (16, 8, 0)]
    return "#%02X%02X%02X" % tuple(round(p * alpha) for p in parts)


COL = {k: rgb565(v)[1] for k, v in TOKENS.items()}
TRACK = {k: rgb565(tint(TOKENS[k], 0.25))[1] for k in ("blue", "green", "orange", "red", "indigo")}
TRACK["neutral"] = rgb565("#1C1C1E")[1]

# ------------------------------------------------------------------ data used on screens
SERIAL = "PM-S3-4B1FC4"
QR_PAYLOAD = "pvq1.AZOl8BEReqqLuwAAAAAAAQ.2.VFgZhhWHf3O5lSSL"

T = {  # string table: key -> (EN, TR). Same keys as the spec, section 7.
    "wifi.connecting": ("Connecting to Wi-Fi", "Wi-Fi'ye bağlanıyor"),
    "wifi.none": ("No Wi-Fi", "Wi-Fi yok"),
    "retrying": ("Retrying…", "Yeniden deneniyor…"),
    "time.sync": ("Syncing time", "Saat eşitleniyor"),
    "pair.label": ("Pairing code", "Eşleştirme kodu"),
    "server.down": ("Server unreachable", "Sunucu erişilemez"),
    "registered": ("Already registered", "Cihaz zaten kayıtlı"),
    "registered.hint": ("Remove it in the panel", "Panelden kaldırın"),
    "connecting": ("Connecting to server", "Sunucuya bağlanıyor"),
    "schedule.sync": ("Loading schedule", "Program alınıyor"),
    "ready.none": ("No classes left today", "Bugün ders kalmadı"),
    "ready.next": ("Next class", "Sıradaki ders"),
    "until": ("until {t}", "bitiş {t}"),
    "next.check": ("Next check", "Sonraki yoklama"),
    "safe.title": ("Attendance on hold", "Yoklama alınamıyor"),
    "safe.hint": ("Tell the instructor", "Eğitmene bildirin"),
    "selftest": ("Self-test failed", "Öz test başarısız"),
    "error.code": ("Error {c}", "Hata {c}"),
    "ota": ("Updating", "Güncelleniyor"),
    "ota.keep": ("Keep it plugged in", "Fişi çekmeyin"),
    "restarting": ("Restarting", "Yeniden başlatılıyor"),
}
LANGS = ("en", "tr")


def tr(key, lang, **kw):
    return T[key][LANGS.index(lang)].format(**kw)


# ------------------------------------------------------------------ primitives (return HTML)
def ring(kind, color=None, value=1.0, track="neutral"):
    """kind: full | countdown | spinner | none. value 0..1 (share of the ring drawn)."""
    if kind == "none":
        return ""
    circ = 2 * 3.14159265 * RING_R
    track_c = TRACK[track]
    parts = [f'<circle cx="{C}" cy="{C}" r="{RING_R}" fill="none" stroke="{track_c}" stroke-width="{RING_W}"/>']
    if kind == "spinner":
        seg = circ * 0.22
        parts.append(f'<circle cx="{C}" cy="{C}" r="{RING_R}" fill="none" stroke="{COL[color]}" '
                     f'stroke-width="{RING_W}" stroke-linecap="round" stroke-dasharray="{seg:.1f} {circ:.1f}" '
                     f'transform="rotate(-30 {C} {C})"/>')
    elif value > 0:
        cap = "butt" if value >= 0.999 else "round"
        parts.append(f'<circle cx="{C}" cy="{C}" r="{RING_R}" fill="none" stroke="{COL[color]}" '
                     f'stroke-width="{RING_W}" stroke-linecap="{cap}" '
                     f'stroke-dasharray="{circ * value:.1f} {circ:.1f}" transform="rotate(-90 {C} {C})"/>')
    return f'<svg class="layer" width="{SIZE}" height="{SIZE}">{"".join(parts)}</svg>'


def glyph(name, px, color, weight="fill", x=C, y=C):
    ch = "&#x%X;" % ICONS[name]
    fam = "PhFill" if weight == "fill" else "PhBold"
    return (f'<div class="ic" style="left:{x - px / 2}px;top:{y - px / 2}px;width:{px}px;height:{px}px;'
            f'font:{px}px/{px}px {fam};color:{COL[color]}" data-icon="{name}">{ch}</div>')


def disc(color, icon, icon_color="text", ripple=False, badge=None, y=DISC_Y, d=DISC_D, icon_px=40, weight=None):
    out = []
    if ripple:  # one frame of the pulse animation (spec 8.2)
        out.append(f'<div class="circ" style="left:{C - 43}px;top:{y - 43}px;width:86px;height:86px;'
                   f'border:3px solid {COL[color]};opacity:.35"></div>')
    out.append(f'<div class="circ" style="left:{C - d / 2}px;top:{y - d / 2}px;width:{d}px;height:{d}px;'
               f'background:{COL[color]}"></div>')
    out.append(glyph(icon, icon_px, icon_color, weight or HERO_WEIGHT, C, y))
    if badge:  # connectivity modifier: small orange disc with a black cut-out ring
        bx, by = C + 26, y - 26
        out.append(f'<div class="circ" style="left:{bx - 19}px;top:{by - 19}px;width:38px;height:38px;'
                   f'background:{COL["bg"]}"></div>')
        out.append(f'<div class="circ" style="left:{bx - 16}px;top:{by - 16}px;width:32px;height:32px;'
                   f'background:{COL[badge]}"></div>')
        out.append(glyph("cloud-slash", 20, "bg", "bold", bx, by))
    return "".join(out)


def text(slot, value, color="text", key=None):
    y, maxw, font = SLOTS[slot]
    fam, weight, px, extra = FONTS[font]
    h = round(px * 1.25)
    k = f' data-key="{key}"' if key else ""
    return (f'<div class="slot" data-slot="{slot}" data-max="{maxw}"{k} style="left:{C - maxw / 2}px;'
            f'top:{y - h / 2}px;width:{maxw}px;height:{h}px;line-height:{h}px">'
            f'<span style="font-family:{fam};font-weight:{weight};font-size:{px}px;color:{COL[color]};{extra}">'
            f'{html.escape(value)}</span></div>')


def icon_text(y, icon, icon_color, value, color="text", icon_weight="fill"):
    """Crown row: 20 px icon + 15 px label, centred as one group (slot a.crown / b.crown)."""
    fam, weight, px, _ = FONTS["crown"]
    return (f'<div class="row" data-slot="crown-row" data-max="104" style="top:{y - 11}px">'
            f'<span class="ri" style="font-family:{"PhFill" if icon_weight == "fill" else "PhBold"};color:{COL[icon_color]}">'
            f'&#x{ICONS[icon]:X};</span><span style="font-family:{fam};font-weight:{weight};font-size:{px}px;'
            f'color:{COL[color]}">{html.escape(value)}</span></div>')


def pips(y, count, current, color, done_upto=None):
    """Window progress: done = muted dot, current = 22 px pill in the state colour, future = faint dot."""
    done_upto = current - 1 if done_upto is None else done_upto
    items = []
    for i in range(1, count + 1):
        if i == current:
            items.append(f'<i style="width:22px;background:{COL[color]}"></i>')
        elif i <= done_upto:
            items.append(f'<i style="background:{COL["muted"]}"></i>')
        else:
            items.append(f'<i style="background:{COL["faint"]}"></i>')
    return f'<div class="pips" data-slot="pips" data-max="100" style="top:{y - 4}px">{"".join(items)}</div>'


def arc_dots(count, current, color, done_upto=None, outlined=False, radius=98, step=13.0):
    """Window dots along the bottom of the ring, window 1 on the left (firmware add_arc_dots)."""
    import math
    done_upto = current - 1 if done_upto is None else done_upto
    out = []
    for i in range(1, count + 1):
        deg = 90 + ((count + 1) / 2 - i) * step
        x = C + radius * math.cos(math.radians(deg))
        y = C + radius * math.sin(math.radians(deg))
        if i == current:
            d = 12
            style = (f"border:2px solid {COL[color]};box-sizing:border-box" if outlined
                     else f"background:{COL[color]}")
        else:
            d = 8
            style = f'background:{COL["muted"] if i <= done_upto else COL["faint"]}'
        out.append(f'<div class="circ" style="left:{x - d / 2:.1f}px;top:{y - d / 2:.1f}px;'
                   f'width:{d}px;height:{d}px;{style}"></div>')
    return "".join(out)


def title2(value, top=142, width=166, px=14, line=18):
    """A course title too long for one line: two lines at 14 px, cut with an ellipsis (firmware add_course_title)."""
    return (f'<div class="slot" style="left:{C - width / 2}px;top:{top}px;width:{width}px;height:{2 * line}px;'
            f'line-height:{line}px;white-space:normal;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;'
            f'-webkit-box-orient:vertical;text-overflow:ellipsis;font-family:Inter;font-weight:500;'
            f'font-size:{px}px;color:{COL["text"]}">{html.escape(value)}</div>')


TITLES = {"en": "Graduation Project I", "tr": "Bitirme Projesi I"}
LONG_TITLES = {"en": "Requirements Analysis and Design in Software Engineering",
               "tr": "Yazılım Mühendisliğinde Gereksinim Analizi ve Tasarım"}


def window_face(lang, icon="broadcast", icon_color="blue", long_title=False):
    """Screen 09: symbol and counter on top, the code in the centre, title and instructor below."""
    body = (glyph(icon, 20, icon_color, "bold", C, 44) + text("w.count", "18/24") + text("w.code", "COMP4902"))
    if long_title:
        body += title2(LONG_TITLES[lang]) + text("w.instr2", "Dr. Mehmet Kaya", "muted")
    else:
        body += text("w.title", TITLES[lang]) + text("w.instr", "Dr. Mehmet Kaya", "muted")
    return body


def qr(payload, y=118, module=4, quiet=2):
    q = segno.make_qr(payload, error="l", boost_error=False)
    assert q.version == 3, q.version
    n = q.symbol_size(border=0)[0]
    plate = n * module + 2 * quiet * module
    rects = []
    for r, row in enumerate(q.matrix):
        for c_, v in enumerate(row):
            if v:
                rects.append(f'<rect x="{c_ * module}" y="{r * module}" width="{module}" height="{module}"/>')
    return (f'<div class="plate" style="left:{C - plate / 2}px;top:{y - plate / 2}px;width:{plate}px;'
            f'height:{plate}px;padding:{quiet * module}px"><svg width="{n * module}" height="{n * module}" '
            f'shape-rendering="crispEdges" fill="#000">{"".join(rects)}</svg></div>')


# ------------------------------------------------------------------ screens
SCREENS = []  # (id, title, state, group, langs, builder(lang) -> html, note)


def screen(sid, title, state, group, note, langs=True):
    def deco(fn):
        SCREENS.append(dict(id=sid, title=title, state=state, group=group, note=note,
                            langs=LANGS if langs else ("xx",), build=fn))
        return fn
    return deco


@screen("01-boot", "Starting", "boot", "System", "Wordmark and version; white spinner while the self-test runs.", langs=False)
def _(lang):
    return (ring("spinner", "text") + glyph("broadcast", 40, "blue", "bold", C, 86)
            + text("boot.word", "PRUVISION") + text("boot.caption", "v1.0.0", "muted"))


@screen("02a-wifi-connecting", "Connecting to Wi-Fi", "boot / net", "System", "Grey disc = the device is busy; SSID as caption.")
def _(lang):
    return (ring("spinner", "text") + disc("busy", "wifi-high")
            + text("a.title", tr("wifi.connecting", lang), key="wifi.connecting") + text("a.caption", "eduroam", "muted"))


@screen("02b-wifi-none", "No Wi-Fi", "boot / net", "System", "Orange = degraded; spinner keeps turning while it retries.")
def _(lang):
    return (ring("spinner", "orange", track="orange") + disc("orange", "wifi-slash")
            + text("a.title", tr("wifi.none", lang), key="wifi.none")
            + text("a.sub", tr("retrying", lang), "muted", key="retrying") + text("a.caption", "eduroam", "muted"))


@screen("03-time-sync", "Syncing time", "boot / SNTP", "System", "No broadcasting before time is reliable.")
def _(lang):
    return (ring("spinner", "text") + disc("busy", "clock-clockwise")
            + text("a.title", tr("time.sync", lang), key="time.sync"))


@screen("04-pairing", "Pairing code", "PROVISIONING", "Provisioning",
        "Code in two groups of four; the indigo ring drains over the 15-minute code lifetime.")
def _(lang):
    return (ring("countdown", "indigo", 0.72, track="indigo")
            + text("c.label", tr("pair.label", lang), "indigo", key="pair.label")
            + text("c.code1", "K7Q2") + text("c.code2", "M9XD") + text("c.caption", SERIAL, "muted"))


@screen("05a-server-unreachable", "Server unreachable", "PROVISIONING", "Provisioning",
        "Enrolment request fails; retries with back-off.")
def _(lang):
    return (ring("spinner", "orange", track="orange") + disc("orange", "cloud-slash")
            + text("a.title", tr("server.down", lang), key="server.down")
            + text("a.sub", tr("retrying", lang), "muted", key="retrying") + text("a.caption", SERIAL, "muted"))


@screen("05b-already-registered", "Already registered", "PROVISIONING", "Provisioning",
        "409 DEVICE_ALREADY_REGISTERED: an admin must decommission the device first.")
def _(lang):
    return (ring("full", "red", track="red") + disc("red", "link-break")
            + text("a.title", tr("registered", lang), key="registered")
            + text("a.sub", tr("registered.hint", lang), "muted", key="registered.hint")
            + text("a.caption", SERIAL, "muted"))


@screen("06a-connecting", "Connecting to server", "CONNECTING", "System", "MQTT/TLS connection to the broker.")
def _(lang):
    return (ring("spinner", "text") + disc("busy", "cloud")
            + text("a.title", tr("connecting", lang), key="connecting"))


@screen("06b-config-sync", "Loading schedule", "CONFIG_SYNC", "System", "Waiting for the retained schedule.")
def _(lang):
    return (ring("spinner", "text") + disc("busy", "calendar-dots")
            + text("a.title", tr("schedule.sync", lang), key="schedule.sync"))


@screen("07-ready-done", "Ready, no more classes", "READY", "Ready",
        "Green full ring, calendar-check; the caption shows the device clock as a trust signal.")
def _(lang):
    return (ring("full", "green", track="green") + text("a.crown", "B-204")
            + disc("green", "calendar-check")
            + text("a.title", tr("ready.none", lang), key="ready.none") + text("a.caption", "17:42", "muted"))


@screen("08-ready-next", "Ready, next class", "READY", "Ready",
        "Start time is the hero number; check icon + room on top.")
def _(lang):
    return (ring("full", "green", track="green") + icon_text(46, "check-circle", "green", "B-204")
            + text("b.label", tr("ready.next", lang), "green", key="ready.next")
            + text("b.number", "09:00") + text("b.title", "COMP4902")
            + text("b.caption", tr("until", lang, t="09:50"), "muted", key="until"))


@screen("09-broadcasting", "Broadcasting", "BROADCASTING", "Attendance",
        "Window 2 of 4. Small symbol and live counter (students with evidence in this window / enrolled) on top, "
        "the course code in the centre, title and instructor below. Blue ring = time left; dots on the ring = windows.")
def _(lang):
    return ring("countdown", "blue", 0.62, track="blue") + window_face(lang) + arc_dots(4, 2, "blue")


@screen("09b-broadcasting-long-title", "Broadcasting, long course title", "BROADCASTING", "Attendance",
        "A title too long for one line at 15 px, or at 14 px, takes two lines at 14 px and is cut with an ellipsis.")
def _(lang):
    return (ring("countdown", "blue", 0.62, track="blue") + window_face(lang, long_title=True)
            + arc_dots(4, 2, "blue"))


@screen("10-broadcasting-qr", "Broadcasting with QR", "BROADCASTING (qrEnabled)", "Attendance",
        "QR version 3-L, 4 px modules, 2-module quiet zone; course code below, window dots on the ring.", langs=False)
def _(lang):
    return (ring("countdown", "blue", 0.62, track="blue") + qr(QR_PAYLOAD)
            + text("d.caption", "COMP4902") + arc_dots(4, 2, "blue"))


@screen("11-between-windows", "Between windows", "BROADCASTING (no window open)", "Attendance",
        "Session running, no token on air. Dim blue ring; the hero number is the start of the next window.")
def _(lang):
    return (ring("full", "blue", track="blue").replace(f'stroke="{COL["blue"]}"', f'stroke="{TRACK["blue"]}"')
            + text("b.label", tr("next.check", lang), "blue", key="next.check")
            + text("b.number", "09:24") + text("b.title", "COMP4902") + text("b.caption", "B-204", "muted")
            + arc_dots(4, 3, "blue", done_upto=2, outlined=True))


@screen("12a-offline-broadcasting", "Offline, broadcasting", "OFFLINE_OPERATION", "Attendance",
        "Same as Broadcasting: students act the same. The top symbol becomes the orange cloud-slash; "
        "the counter shows the last count received.")
def _(lang):
    return (ring("countdown", "blue", 0.62, track="blue") + window_face(lang, "cloud-slash", "orange")
            + arc_dots(4, 2, "blue"))


@screen("12b-offline-ready", "Offline, idle", "OFFLINE_OPERATION", "Ready",
        "Ready layout; the crown icon becomes the orange cloud-slash.")
def _(lang):
    return (ring("full", "green", track="green") + icon_text(46, "cloud-slash", "orange", "B-204", icon_weight="bold")
            + text("b.label", tr("ready.next", lang), "green", key="ready.next")
            + text("b.number", "09:00") + text("b.title", "COMP4902")
            + text("b.caption", tr("until", lang, t="09:50"), "muted", key="until"))


@screen("13-safe-hold", "Safe Hold", "SAFE_HOLD", "Problems",
        "Red ring; octagon = stop. Disc breathes slowly. Room on top, serial for the report.")
def _(lang):
    return (ring("full", "red", track="red") + text("a.crown", "B-204")
            + disc("red", "warning-octagon", weight="fill")
            + text("a.title", tr("safe.title", lang), key="safe.title")
            + text("a.sub", tr("safe.hint", lang), "muted", key="safe.hint") + text("a.caption", SERIAL, "muted"))


@screen("14-self-test-failed", "Self-test failed", "fatal", "Problems",
        "Token test vectors or hardware check failed; error code for support. Same template for any fatal error.")
def _(lang):
    return (ring("full", "red", track="red") + disc("red", "x-circle")
            + text("a.title", tr("selftest", lang), key="selftest")
            + text("a.sub", tr("error.code", lang, c="E21"), "muted", key="error.code")
            + text("a.caption", SERIAL, "muted"))


@screen("15a-ota", "Updating firmware", "OTA (future)", "Maintenance",
        "Indigo = maintenance. Ring and number show download progress.")
def _(lang):
    return (ring("countdown", "indigo", 0.62, track="indigo") + glyph("download-simple", 20, "indigo", "fill", C, 46)
            + text("b.label", tr("ota", lang), "indigo", key="ota")
            + text("b.number", "62%") + text("b.title", "v1.2.0")
            + text("b.caption", tr("ota.keep", lang), "muted", key="ota.keep"))


@screen("15b-rebooting", "Restarting", "REBOOT", "Maintenance", "After a REBOOT command or an update.")
def _(lang):
    return (ring("spinner", "text") + disc("busy", "arrow-clockwise")
            + text("a.title", tr("restarting", lang), key="restarting"))


@screen("15c-identify", "Identify", "IDENTIFY (future)", "Maintenance",
        "Whole face alternates white / black at 1 Hz with the RGB LED, so the admin can find the device.", langs=False)
def _(lang):
    return (f'<div class="circ" style="left:0;top:0;width:{SIZE}px;height:{SIZE}px;background:#FFFFFF"></div>'
            + glyph("hand-waving", 64, "bg", "bold", C, 100) + text("i.serial", SERIAL, "bg"))


# ------------------------------------------------------------------ page
def fontfaces(prefix):
    faces = [("Inter", 500, "Inter-Medium"), ("Inter", 600, "Inter-SemiBold"),
             ("InterDisplay", 600, "InterDisplay-SemiBold"), ("InterDisplay", 700, "InterDisplay-Bold"),
             ("PhBold", 400, "Phosphor-Bold"), ("PhFill", 400, "Phosphor-Fill")]
    return "\n".join(f"@font-face{{font-family:{f};font-weight:{w};src:url({prefix}{n}.woff2) format('woff2');}}"
                     for f, w, n in faces)


CSS = """
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:transparent}
body{font-family:Inter;-webkit-font-smoothing:antialiased}
.screen{position:relative;width:240px;height:240px;border-radius:50%;overflow:hidden;background:#000;
  display:inline-block;margin:6px}
.layer{position:absolute;left:0;top:0}
.circ{position:absolute;border-radius:50%}
.ic{position:absolute;text-align:center;font-style:normal}
.slot{position:absolute;text-align:center;white-space:nowrap;display:flex;justify-content:center}
.slot span{display:inline-block;line-height:inherit}
.row{position:absolute;left:0;width:240px;height:22px;display:flex;justify-content:center;align-items:center;gap:6px;white-space:nowrap}
.row .ri{font-size:20px;line-height:20px}
.pips{position:absolute;left:0;width:240px;height:8px;display:flex;justify-content:center;gap:6px}
.pips i{display:block;width:8px;height:8px;border-radius:4px}
.plate{position:absolute;background:#fff;border-radius:10px}
.plate svg{display:block}
body.one{margin:0}
body.one .screen{margin:0;display:none}
body.one .screen.on{display:block}
"""

CHECK_JS = """
const R = %d, C = 120, out = [];
function fits(el, maxw){
  const s = el.querySelector('span') ? el : el;
  const box = el.getBoundingClientRect();
  let w = 0, l = 1e9, r = -1e9, t = 1e9, b = -1e9;
  for (const sp of el.children){ const q = sp.getBoundingClientRect(); l=Math.min(l,q.left); r=Math.max(r,q.right); t=Math.min(t,q.top); b=Math.max(b,q.bottom); }
  w = r - l;
  const scr = el.closest('.screen').getBoundingClientRect();
  const corners = [[l,t],[r,t],[l,b],[r,b]].map(([x,y]) => Math.hypot(x - scr.left - C, y - scr.top - C));
  return {w: Math.round(w*10)/10, max: maxw, out: Math.round(Math.max(...corners)*10)/10};
}
document.fonts.ready.then(() => {
  for (const el of document.querySelectorAll('[data-slot]')){
    const f = fits(el, +el.dataset.max);
    out.push({screen: el.closest('.screen').id, slot: el.dataset.slot, key: el.dataset.key || null,
              text: el.textContent, ...f, ok: f.w <= f.max && f.out <= R});
  }
  document.getElementById('report').textContent = JSON.stringify(out);
});
""" % SAFE_R

ONE_JS = """
const p = new URLSearchParams(location.search);
if (p.get('id')) { document.body.classList.add('one');
  document.getElementById(p.get('id')).classList.add('on'); }
"""


def write_screens():
    body = []
    for s in SCREENS:
        for lang in s["langs"]:
            sid = s["id"] if lang == "xx" else f'{s["id"]}.{lang}'
            body.append(f'<div class="screen" id="{sid}" title="{html.escape(s["title"])}">{s["build"](lang)}</div>')
    page = (f'<!doctype html><html><head><meta charset="utf-8"><title>Round display screens</title>'
            f'<style>{fontfaces("../assets/fonts/")}{CSS}</style></head><body>{"".join(body)}'
            f'<pre id="report" style="display:none"></pre><script>{ONE_JS}</script>'
            f'<script>{CHECK_JS}</script></body></html>')
    path = ROOT / "mockups" / "screens.html"
    path.write_text(page)
    return path


def ids():
    for s in SCREENS:
        for lang in s["langs"]:
            yield s, lang, (s["id"] if lang == "xx" else f'{s["id"]}.{lang}')


def chrome(*args):
    return subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
                           "--allow-file-access-from-files", *args],
                          capture_output=True, text=True, timeout=60)


def check(path):
    res = chrome("--virtual-time-budget=3000", "--dump-dom", f"file://{path}")
    start = res.stdout.find('<pre id="report"')
    raw = res.stdout[res.stdout.find(">", start) + 1:res.stdout.find("</pre>", start)]
    rows = json.loads(html.unescape(raw))
    (ROOT / "mockups" / "text-check.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1))
    bad = [r for r in rows if not r["ok"]]
    for r in bad:
        print(f'  OVERFLOW {r["screen"]} {r["slot"]} "{r["text"]}" w={r["w"]}/{r["max"]} r={r["out"]}/{SAFE_R}')
    print(f"text check: {len(rows)} slots, {len(bad)} problems")
    return rows, bad


def render(path):
    for scale in (1, 2):
        out_dir = ROOT / "png" / f"{scale}x"
        for _, _, sid in ids():
            target = out_dir / f"{sid}.png"
            chrome("--virtual-time-budget=3000", "--default-background-color=00000000",
                   f"--force-device-scale-factor={scale}", "--window-size=240,240",
                   f"--screenshot={target}", f"file://{path}?id={sid}")
        print(f"rendered {scale}x")


def main():
    path = write_screens()
    _, bad = check(path)
    if "--no-png" not in sys.argv:
        render(path)
    import gallery
    gallery.write(ROOT, SCREENS, ids, COL, TOKENS, rgb565)
    if bad:
        sys.exit(1)


if __name__ == "__main__":
    main()
