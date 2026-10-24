"""Build the navigable UI mock-up PDF (RAD Section 3.4.4).

Usage: python3 ui/build.py            -> ui/PRUVISION_UI_22COMP1035.html
       sh ui/build_pdf.sh             -> ui/PRUVISION_UI_22COMP1035.pdf

Every screen is one A4-landscape page. Interactive elements inside a mock-up
are <a href="#ID"> links; Chrome keeps them as internal PDF links.
"""

import html
import os

try:
    import qrcode
    import qrcode.image.svg
except ImportError:  # QR art is optional; a placeholder pattern is drawn instead
    qrcode = None

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "PRUVISION_UI_22COMP1035.html")

# ---------------------------------------------------------------- icons
# 24x24 stroke icons in the spirit of SF Symbols
ICONS = {
    "chev_r": "M9 6l6 6-6 6",
    "chev_l": "M15 6l-6 6 6 6",
    "chev_d": "M6 9l6 6 6-6",
    "today": "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h3v3H8z",
    "calendar": "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
    "check": "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.5l2.5 2.5L16 9.5",
    "checkmark": "M5 12.5l4.5 4.5L19 7.5",
    "bell": "M6 16v-5a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0",
    "person": "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
    "qr": "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2",
    "broadcast": "M12 13v8M8.5 9.5a5 5 0 0 1 7 0M5.5 6.5a9 9 0 0 1 13 0M12 13.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
    "gear": "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1",
    "chart": "M4 20h16M7 16v-5M12 16V7M17 16v-8",
    "doc": "M6 3h9l4 4v14H6zM15 3v4h4M9 12h6M9 16h6",
    "export": "M12 15V3M8 7l4-4 4 4M5 13v7h14v-7",
    "wifi_off": "M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.7M19 13a10 10 0 0 0-3.5-2.3M12 20h.01",
    "warning": "M12 3l10 18H2zM12 10v5M12 18h.01",
    "clock": "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
    "search": "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
    "plus": "M12 5v14M5 12h14",
    "building": "M4 21V6l8-3 8 3v15M9 21v-4h6v4M8 9h.01M12 9h.01M16 9h.01M8 13h.01M12 13h.01M16 13h.01",
    "device": "M5 6h14v12H5zM8 21h8M12 18v3M8 10h8M8 13h5",
    "shield": "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
    "list": "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
    "people": "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2 20a7 7 0 0 1 14 0M16 4a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 4 6",
    "upload": "M12 16V4M7 9l5-5 5 5M4 16v4h16v-4",
    "nfc": "M7 8a6 6 0 0 1 0 8M11 6a10 10 0 0 1 0 12M15 4a14 14 0 0 1 0 16",
    "bluetooth": "M7 7l10 10-5 4V3l5 4L7 17",
    "pause": "M8 5h3v14H8zM13 5h3v14h-3z",
    "stop": "M7 7h10v10H7z",
    "xmark": "M6 6l12 12M18 6L6 18",
    "lock": "M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4",
    "book": "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5",
    "sliders": "M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4",
    "archive": "M3 4h18v4H3zM5 8v12h14V8M10 12h4",
    "tray": "M4 13l2.5-8h11l2.5 8v6H4zM4 13h5l1 2h4l1-2h5",
    "server": "M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01",
    "cpu": "M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4",
    "info": "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01",
    "home": "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
    "review": "M4 5h16v11H8l-4 4zM8 9h8M8 12h5",
    "key": "M14 10a4 4 0 1 0-3.5 4L3 21.5V18h3v-3h3l1.5-1.5",
    "arrow_r": "M5 12h14M13 6l6 6-6 6",
}


def icon(name, size=18, cls=""):
    return (f'<svg class="ic {cls}" width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" '
            f'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'
            f'<path d="{ICONS[name]}"/></svg>')


def esc(s):
    return html.escape(s, quote=True)


def qr_svg(data, px):
    if qrcode is None:
        return f'<div class="qr-ph" style="width:{px}px;height:{px}px"></div>'
    q = qrcode.QRCode(border=0, box_size=1, error_correction=qrcode.constants.ERROR_CORRECT_M)
    q.add_data(data)
    q.make(fit=True)
    m = q.get_matrix()
    n = len(m)
    rects = "".join(f'<rect x="{x}" y="{y}" width="1" height="1"/>'
                    for y, row in enumerate(m) for x, v in enumerate(row) if v)
    return (f'<svg width="{px}" height="{px}" viewBox="0 0 {n} {n}" shape-rendering="crispEdges">'
            f'<g fill="#111">{rects}</g></svg>')


# ---------------------------------------------------------------- page registry
PAGES = []          # (id, html) in print order
TITLES = {}         # id -> title
META = {}           # id -> dict


def register(pid, title, group, role, ucs, purpose, links, body, kind="phone", notes=None):
    TITLES[pid] = title
    META[pid] = dict(title=title, group=group, role=role, ucs=ucs, purpose=purpose,
                     links=links, body=body, kind=kind, notes=notes or [])
    PAGES.append(pid)


def L(pid, inner, cls=""):
    """A link to another screen."""
    return f'<a class="lk {cls}" href="#{pid}">{inner}</a>'


# ---------------------------------------------------------------- mobile pieces
def status_bar(dark=False):
    return (f'<div class="sb{" dark" if dark else ""}"><span class="sb-time">9:41</span>'
            f'<span class="island"></span><span class="sb-ic">'
            f'<i class="sig"></i><i class="sig"></i><i class="sig"></i><i class="sig"></i>'
            f'<i class="batt"></i></span></div>')


STUDENT_TABS = [("S01", "today", "Today"), ("S02", "calendar", "Schedule"),
                ("S05", "check", "Attendance"), ("S07", "bell", "Alerts")]
INSTRUCTOR_TABS = [("I01", "list", "Sessions"), ("I05", "review", "Review"),
                   ("I07", "sliders", "Policy"), ("I08", "chart", "Reports")]


def tab_bar(tabs, active):
    items = "".join(
        f'<a class="tab{" on" if pid == active else ""}" href="#{pid}">{icon(ic, 22)}<span>{lab}</span></a>'
        for pid, ic, lab in tabs)
    return f'<nav class="tabbar">{items}</nav>'


def phone(content, tabs=None, active=None, bg="grouped", dark=False):
    tb = tab_bar(tabs, active) if tabs else '<div class="homeind"></div>'
    return (f'<div class="phone"><div class="screen {bg}{" dark" if dark else ""}">{status_bar(dark)}'
            f'<div class="content{" has-tabs" if tabs else ""}">{content}</div>{tb}</div></div>')


def large_title(t, sub=None, right=""):
    s = f'<div class="lt-sub">{sub}</div>' if sub else ""
    return f'<div class="lt-wrap"><div>{s}<h1 class="lt">{t}</h1></div>{right}</div>'


def inline_nav(back_pid, back_label, title, right=""):
    return (f'<div class="inav">{L(back_pid, icon("chev_l", 20) + f"<span>{back_label}</span>", "back")}'
            f'<div class="inav-t">{title}</div><div class="inav-r">{right}</div></div>')


def group(rows, header=None, footer=None):
    h = f'<div class="g-h">{header}</div>' if header else ""
    f = f'<div class="g-f">{footer}</div>' if footer else ""
    return f'{h}<div class="group">{"".join(rows)}</div>{f}'


def row(title, sub=None, right="", lead=None, href=None, chevron=None, cls=""):
    lead_html = f'<div class="r-lead">{lead}</div>' if lead else ""
    sub_html = f'<div class="r-sub">{sub}</div>' if sub else ""
    chev = icon("chev_r", 15, "chev") if (chevron if chevron is not None else href) else ""
    inner = (f'{lead_html}<div class="r-main"><div class="r-t">{title}</div>{sub_html}</div>'
             f'<div class="r-right">{right}{chev}</div>')
    if href:
        return f'<a class="row lk {cls}" href="#{href}">{inner}</a>'
    return f'<div class="row {cls}">{inner}</div>'


def badge(text, color="gray"):
    return f'<span class="badge {color}">{text}</span>'


def tile_icon(name, color):
    return f'<span class="ti {color}">{icon(name, 16)}</span>'


def windows(states, labels=None):
    """states: list of 'ok' | 'live' | 'miss' | 'next'"""
    out = []
    for k, s in enumerate(states):
        lab = labels[k] if labels else f"W{k + 1}"
        out.append(f'<div class="w {s}"><span class="w-dot"></span><span class="w-l">{lab}</span></div>')
    return f'<div class="wins">{"".join(out)}</div>'


def btn(text, href=None, kind="primary", ic=None):
    i = icon(ic, 18) if ic else ""
    if href:
        return f'<a class="btn {kind} lk" href="#{href}">{i}<span>{text}</span></a>'
    return f'<div class="btn {kind}">{i}<span>{text}</span></div>'


def toggle(on=True):
    return f'<span class="tgl{" on" if on else ""}"><i></i></span>'


def stepper(val):
    return f'<span class="stp"><b>{val}</b><span class="stp-c"><i>−</i><i>+</i></span></span>'


def seg(items, active=0):
    return '<div class="seg">' + "".join(
        f'<span class="{"on" if k == active else ""}">{t}</span>' for k, t in enumerate(items)) + "</div>"


# ================================================================ MOBILE: common
register(
    "M01", "Sign in", "Mobile · Common", "All users", ["UC-01"],
    "Users sign in with their institutional e-mail. The same app serves students and instructors; the role "
    "comes from the institutional membership, not from a separate app.",
    [("Sign in", "M02"), ("Forgot password?", "M01")],
    phone(f'''
      <div class="signin">
        <div class="logo"><div class="logo-mark">{icon("broadcast", 30)}</div></div>
        <h1 class="si-t">PRUVISION</h1>
        <p class="si-s">Attendance that verifies itself.</p>
        <div class="field"><label>Institutional e-mail</label><div class="in">elif.yilmaz@isik.edu.tr</div></div>
        <div class="field"><label>Password</label><div class="in dots">••••••••••</div></div>
        {btn("Sign in", "M02")}
        <a class="link-c lk" href="#M01">Forgot password?</a>
        <div class="si-foot">{icon("lock", 13)} Processed under KVKK · <u>Privacy notice</u></div>
      </div>''', bg="white"))

register(
    "M02", "Onboarding: permissions and privacy", "Mobile · Common", "Student (first run)", ["UC-01", "UC-03"],
    "Shown once, before any evidence is collected. Each permission is explained in plain language at the moment "
    "it is needed (NFR-U2), and the privacy notice states exactly what is and is not collected (NFR-L1).",
    [("Continue", "M03"), ("Not now", "M03")],
    phone(f'''
      <div class="onb">
        <div class="onb-hero">{icon("bluetooth", 34)}</div>
        <h1 class="onb-t">Attendance, without roll calls</h1>
        <p class="onb-p">During class, PRUVISION listens for your classroom's Bluetooth signal and records that you are present.</p>
        <div class="perm">
          <div class="perm-r">{tile_icon("bluetooth", "blue")}<div><b>Bluetooth</b><span>Detects the classroom signal during scheduled sessions only.</span></div></div>
          <div class="perm-r">{tile_icon("bell", "red")}<div><b>Notifications</b><span>Tells you when a record is verified or needs review.</span></div></div>
          <div class="perm-r">{tile_icon("shield", "green")}<div><b>What we never collect</b><span>No GPS location, no contacts, no tracking outside class.</span></div></div>
        </div>
        <div class="onb-cta">
          {btn("Continue", "M03")}
          <a class="link-c lk" href="#M03">Not now</a>
        </div>
      </div>''', bg="white"))

register(
    "M03", "Choose account", "Mobile · Common", "All users", ["UC-01"],
    "When a person has more than one institutional membership, they choose which one to use. Selecting a "
    "membership opens the home screen of that role.",
    [("Işık University · Student", "S01"), ("Işık University · Instructor", "I01")],
    phone(f'''
      {large_title("Choose account", "Signed in as elif.yilmaz@isik.edu.tr")}
      {group([
          row("Işık University", "Student · Computer Engineering", lead=tile_icon("person", "blue"), href="S01"),
          row("Işık University", "Instructor · Demo membership", lead=tile_icon("people", "indigo"), href="I01"),
      ], header="Memberships", footer="Your role and the data you can see depend on the membership you choose. You can switch at any time in Settings.")}
    '''))

# ================================================================ MOBILE: student
register(
    "S01", "Student home: today's sessions", "Mobile · Student", "Student", ["UC-02", "UC-03"],
    "The home screen answers one question: am I being recorded right now? The live session shows its window "
    "progress; everything else is secondary.",
    [("Live session card", "S03"), ("Upcoming session", "S03"), ("Schedule tab", "S02"),
     ("Attendance tab", "S05"), ("Alerts tab", "S07")],
    phone(f'''
      {large_title("Today", "Wednesday, 14 October", '<span class="avatar">EY</span>')}
      <a class="card live lk" href="#S03">
        <div class="card-top"><span class="live-pill"><i></i>Live</span><span class="muted">09:00 – 09:50</span></div>
        <div class="card-t">COMP4902 Graduation Project</div>
        <div class="card-s">Room B-204 · Physical Master</div>
        {windows(["ok", "ok", "live", "next"])}
        <div class="card-foot">{icon("checkmark", 15)} 2 of 4 windows recorded · 3 required {icon("chev_r", 14, "chev")}</div>
      </a>
      <div class="hint">{icon("bluetooth", 14)} Bluetooth on · keep the app open in class</div>
      {group([
          row("MATH1101 Calculus I", "11:00 · A-110 · Mobile Master", href="S03"),
          row("PHYS1101 Physics I", "14:00 · C-301 · Physical Master", href="S03"),
      ], header="Later today")}
    ''', STUDENT_TABS, "S01"))

register(
    "S02", "Weekly schedule", "Mobile · Student", "Student, Instructor", ["UC-02"],
    "A compact week view. The attendance mode of each session is visible, so students know whether a classroom "
    "device or the instructor's phone will be used.",
    [("COMP4902 session", "S03"), ("Today tab", "S01")],
    phone(f'''
      {large_title("Schedule", "12 – 16 October")}
      <div class="days"><span>Mon<b>12</b></span><span>Tue<b>13</b></span><span class="on">Wed<b>14</b></span><span>Thu<b>15</b></span><span>Fri<b>16</b></span></div>
      {group([
          row("COMP4902", "Graduation Project · 09:00 · B-204", lead=tile_icon("broadcast", "blue"), right=badge("Live", "green"), href="S03"),
          row("MATH1101", "Calculus I · 11:00 · A-110", lead=tile_icon("person", "indigo"), href="S03"),
          row("PHYS1101", "Physics I · 14:00 · C-301", lead=tile_icon("broadcast", "blue"), href="S03"),
      ], header="Wednesday")}
      {group([
          row("COMP4902", "Graduation Project · 09:00 · B-204", lead=tile_icon("broadcast", "blue"), href="S03"),
      ], header="Thursday")}
      <div class="legend">{tile_icon("broadcast", "blue")} Physical Master &nbsp; {tile_icon("person", "indigo")} Mobile Master</div>
    ''', STUDENT_TABS, "S02"))

register(
    "S03", "Session detail: live window status", "Mobile · Student", "Student", ["UC-03", "UC-04"],
    "Shows each verification window as it happens. The record stays Pending until the session ends; the policy "
    "is shown so students understand what is required. Additional evidence appears only when the instructor allows it.",
    [("Back to Today", "S01"), ("Add evidence", "S04")],
    phone(f'''
      {inline_nav("S01", "Today", "")}
      <div class="det-h"><div class="lt-sub">COMP4902 · Room B-204</div><h1 class="lt sm">Graduation Project</h1>
        <div class="det-meta">{badge("Pending", "orange")}<span class="muted">09:00 – 09:50 · Physical Master</span></div></div>
      {group([
          row("Window 1", "09:02 – 09:12", right=f'<span class="ok-t">{icon("checkmark", 15)} 09:06</span>'),
          row("Window 2", "09:14 – 09:24", right=f'<span class="ok-t">{icon("checkmark", 15)} 09:18</span>'),
          row("Window 3", "09:26 – 09:36", right='<span class="live-pill sm"><i></i>Listening</span>'),
          row("Window 4", "09:38 – 09:48", right='<span class="muted sm">Upcoming</span>'),
      ], header="Verification windows")}
      {group([
          row("Required", right='<span class="muted">3 of 4 windows</span>'),
      ], header="Policy", footer="Missing windows never mark you absent; your instructor reviews them.")}
      {btn("Add evidence", "S04", "tinted", "qr")}
    ''', STUDENT_TABS, "S01"))

register(
    "S04", "Add evidence: QR code or NFC", "Mobile · Student", "Student", ["UC-04"],
    "A fallback for phones that cannot detect BLE. The code on the classroom display is valid only for this room "
    "and the current window, so a photo of it cannot be reused later (NFR-S1).",
    [("Close", "S03"), ("Done (after a successful scan)", "S03")],
    phone(f'''
      <div class="cam">
        <div class="cam-top">{L("S03", icon("xmark", 18), "cam-x")}<span>Add evidence</span><span></span></div>
        <div class="cam-seg">{seg(["QR code", "NFC tag"])}</div>
        <div class="viewfinder"><div class="vf-code">{qr_svg("PRUVISION-B204-COMP4902-W3", 128)}</div>
          <i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i></div>
        <p class="cam-p">Point the camera at the code on the classroom display.</p>
        <div class="toast">{tile_icon("checkmark", "green")}<div><b>Evidence recorded</b><span>Window 3 · Room B-204 · 09:29</span></div>{L("S03", "Done", "toast-a")}</div>
      </div>''', bg="black", dark=True))

register(
    "S05", "My attendance", "Mobile · Student", "Student", ["UC-05"],
    "Per-course attendance ratio against the institution's threshold, with the most recent records. Statuses use "
    "words and colour together so the meaning does not rely on colour alone.",
    [("COMP4902 record (7 Oct)", "S06"), ("Today tab", "S01")],
    phone(f'''
      {large_title("Attendance", "Fall 2026")}
      <div class="rings">
        <div class="ring-c"><div class="ring" style="--p:92"><b>92%</b></div><span>COMP4902</span></div>
        <div class="ring-c"><div class="ring" style="--p:85"><b>85%</b></div><span>MATH1101</span></div>
        <div class="ring-c"><div class="ring warn" style="--p:68"><b>68%</b></div><span>PHYS1101</span></div>
      </div>
      <div class="hint">{icon("info", 14)} Institution threshold: 70%</div>
      {group([
          row("COMP4902 · 7 October", "1 of 4 windows", right=badge("Approved", "blue"), href="S06"),
          row("COMP4902 · 9 October", "4 of 4 windows", right=badge("Verified", "green"), href="S06"),
          row("PHYS1101 · 12 October", "1 of 4 windows", right=badge("In review", "orange"), href="S06"),
      ], header="Recent records")}
    ''', STUDENT_TABS, "S05"))

register(
    "S06", "Record detail: windows and decision", "Mobile · Student", "Student", ["UC-05", "UC-09"],
    "Full transparency about one record: which windows were recorded, from which source, and the instructor's "
    "decision with its reason. No location or raw signal data is shown because none is stored.",
    [("Back to Attendance", "S05")],
    phone(f'''
      {inline_nav("S05", "Attendance", "Record")}
      <div class="det-h"><div class="lt-sub">COMP4902 · 7 October · B-204</div><h1 class="lt sm">Manually approved</h1></div>
      {group([
          row("Window 1", "Physical Master", right=f'<span class="ok-t">{icon("checkmark", 15)} 09:05</span>'),
          row("Window 2", "No evidence", right='<span class="muted sm">—</span>'),
          row("Window 3", "No evidence", right='<span class="muted sm">—</span>'),
          row("Window 4", "No evidence", right='<span class="muted sm">—</span>'),
      ], header="Evidence")}
      <div class="g-h">Instructor decision</div>
      <div class="decision">{tile_icon("person", "blue")}<div><b>Approved by Dr. Kaya</b><span>“Present, phone battery empty — confirmed in class.”</span><em>8 October · 10:12</em></div></div>
      <div class="g-f">Decisions are stored in the audit trail. Contact your instructor if something looks wrong.</div>
    ''', STUDENT_TABS, "S05"))

register(
    "S07", "Notifications", "Mobile · Student", "Student", ["UC-03", "UC-07", "UC-09"],
    "Only meaningful events produce a notification: a verified record, a review decision or a change to a session.",
    [("Attendance verified", "S06"), ("Review decision", "S06"), ("Session moved", "S02")],
    phone(f'''
      {large_title("Alerts")}
      {group([
          row("Attendance verified", "COMP4902 · 9 October", lead=tile_icon("checkmark", "green"), href="S06"),
          row("Review decision", "COMP4902 · approved · 8 October", lead=tile_icon("person", "blue"), href="S06"),
          row("Session moved", "MATH1101 → A-110 · 7 October", lead=tile_icon("calendar", "orange"), href="S02"),
      ], header="This week")}
    ''', STUDENT_TABS, "S07"))

# ================================================================ MOBILE: instructor
register(
    "I01", "Instructor home: my sessions", "Mobile · Instructor", "Instructor", ["UC-07"],
    "Today's sessions with live counts. A session in a room without a Physical Master is marked Mobile Master, "
    "so the instructor knows the phone will broadcast.",
    [("Live COMP4902 card", "I04"), ("MATH1101 (Mobile Master)", "I02"), ("Review tab", "I05"),
     ("Policy tab", "I07"), ("Reports tab", "I08")],
    phone(f'''
      {large_title("Sessions", "Wednesday, 14 October", '<span class="avatar ind">MK</span>')}
      <a class="card live lk" href="#I04">
        <div class="card-top"><span class="live-pill"><i></i>Live</span><span class="muted">09:00 – 09:50</span></div>
        <div class="card-t">COMP4902 Graduation Project</div>
        <div class="card-s">Room B-204 · Physical Master</div>
        <div class="kpis"><div><b>38</b><span>recorded</span></div><div><b>42</b><span>enrolled</span></div><div><b>3/4</b><span>window</span></div></div>
      </a>
      {group([
          row("MATH1101", "Calculus I · 11:00 · A-110", lead=tile_icon("person", "indigo"), right=badge("Mobile", "indigo"), href="I02"),
          row("COMP2102", "Data Structures · 15:00 · B-112", lead=tile_icon("broadcast", "blue"), href="I02"),
      ], header="Later today")}
      {group([row("4 records need review", "COMP4902 · 7 October", lead=tile_icon("review", "orange"), href="I05")])}
    ''', INSTRUCTOR_TABS, "I01"))

register(
    "I02", "Session control", "Mobile · Instructor", "Instructor", ["UC-06", "UC-07"],
    "Everything about one session in one place: start it, change room or mode, allow additional evidence, or "
    "cancel it. Cancelling is the only destructive action and is visually separated.",
    [("Back to Sessions", "I01"), ("Start session", "I03")],
    phone(f'''
      {inline_nav("I01", "Sessions", "")}
      <div class="det-h"><div class="lt-sub">MATH1101 · Room A-110</div><h1 class="lt sm">Calculus I</h1>
        <div class="det-meta">{badge("Scheduled")}<span class="muted">11:00 – 11:50 · 56 enrolled</span></div></div>
      {group([
          row("Attendance mode", right='<span class="muted">Mobile Master</span>', chevron=True),
          row("Room", right='<span class="muted">A-110</span>', chevron=True),
          row("Allow additional evidence", "QR code on your screen", right=toggle(True)),
      ], header="Session")}
      {group([
          row("Windows", right='<span class="muted">4 · 3 required</span>'),
          row("Tolerance", right='<span class="muted">5 min</span>'),
      ], header="Policy snapshot", footer="Fixed when the session starts.")}
      {btn("Start session", "I03", "primary", "broadcast")}
      <div class="destr">Cancel session</div>
    ''', INSTRUCTOR_TABS, "I01"))

register(
    "I03", "Mobile Master: broadcasting", "Mobile · Instructor", "Instructor", ["UC-06"],
    "The phone is the classroom beacon. A calm, glanceable screen shows the current window, time left and how many "
    "students have been recorded. On iOS the app must stay in the foreground, so the screen says so.",
    [("End session", "I04"), ("Pause", "I03")],
    phone(f'''
      <div class="bc">
        <div class="bc-top"><span class="live-pill"><i></i>Broadcasting</span><span class="muted-d">MATH1101 · A-110</span></div>
        <div class="pulse"><span></span><span></span><span></span><div class="pulse-c">{icon("broadcast", 34)}</div></div>
        <div class="bc-w">Window 2 of 4</div>
        <div class="bc-time">06:12 <span>left</span></div>
        <div class="bc-k"><div><b>31</b><span>recorded this window</span></div><div><b>49</b><span>recorded in session</span></div></div>
        <div class="bc-note">{icon("info", 14)} Keep PRUVISION open while broadcasting.</div>
        <div class="bc-btns">{btn("Pause", "I03", "glass", "pause")}{btn("End session", "I04", "red", "stop")}</div>
      </div>''', bg="night", dark=True))

register(
    "I04", "Session summary", "Mobile · Instructor", "Instructor", ["UC-06", "UC-09"],
    "Shown right after the session ends. Records below the required count are listed as In review, never as "
    "absent, with a direct path to the review queue.",
    [("Review 4 records", "I05"), ("Done", "I01")],
    phone(f'''
      {inline_nav("I01", "Sessions", "Summary")}
      <div class="det-h"><div class="lt-sub">COMP4902 · 14 October · B-204</div><h1 class="lt sm">Session ended</h1></div>
      <div class="sumbar"><span class="sb-g" style="flex:38"></span><span class="sb-o" style="flex:4"></span></div>
      <div class="sum-k"><div><b class="g">38</b><span>Verified</span></div><div><b class="o">4</b><span>In review</span></div><div><b>42</b><span>Enrolled</span></div></div>
      {group([
          row("Can Demir", "1 of 4 windows", right=badge("In review", "orange"), href="I06"),
          row("Deniz Arslan", "2 of 4 windows", right=badge("In review", "orange"), href="I06"),
          row("2 more", right="", href="I05"),
      ], header="Needs your review")}
      {btn("Review 4 records", "I05", "primary")}
      {btn("Done", "I01", "plain")}
    ''', INSTRUCTOR_TABS, "I01"))

register(
    "I05", "Review queue", "Mobile · Instructor", "Instructor", ["UC-09"],
    "All Review Required records across the instructor's sessions. Window dots summarise the evidence at a glance; "
    "several records can be decided together with one reason.",
    [("Can Demir", "I06"), ("Sessions tab", "I01")],
    phone(f'''
      {large_title("Review", "4 records", '<span class="nav-btn">Select</span>')}
      {group([
          row("Can Demir", "COMP4902 · 14 Oct", right=windows(["ok", "miss", "miss", "miss"], ["", "", "", ""]), href="I06"),
          row("Deniz Arslan", "COMP4902 · 14 Oct", right=windows(["ok", "ok", "miss", "miss"], ["", "", "", ""]), href="I06"),
          row("Ece Şahin", "COMP4902 · 14 Oct", right=windows(["miss", "ok", "ok", "miss"], ["", "", "", ""]), href="I06"),
          row("Mert Öz", "PHYS1101 · 12 Oct", right=windows(["ok", "miss", "miss", "miss"], ["", "", "", ""]), href="I06"),
      ], header="COMP4902 · PHYS1101", footer="Late evidence received before your decision is evaluated automatically and removes the record from this list.")}
    ''', INSTRUCTOR_TABS, "I05"))

register(
    "I06", "Review decision", "Mobile · Instructor", "Instructor", ["UC-09"],
    "Approve or reject with a mandatory reason. The decision is written to the audit trail and the student is "
    "notified; the buttons stay disabled until a reason is entered.",
    [("Back to Review", "I05"), ("Approve", "I05"), ("Reject", "I05")],
    phone(f'''
      {inline_nav("I05", "Review", "")}
      <div class="det-h"><div class="lt-sub">COMP4902 · 14 October · B-204</div><h1 class="lt sm">Can Demir</h1>
        <div class="det-meta">{badge("In review", "orange")}<span class="muted">1 of 4 windows · 3 required</span></div></div>
      {group([
          row("Window 1", "Physical Master", right=f'<span class="ok-t">{icon("checkmark", 15)} 09:04</span>'),
          row("Windows 2 – 4", "No evidence received", right='<span class="muted sm">—</span>'),
      ], header="Evidence")}
      <div class="g-h">Reason (required)</div>
      <div class="textarea">Present, phone battery empty — confirmed in class.</div>
      <div class="g-f">Recorded in the audit trail with your name and the time.</div>
      <div class="dec-btns">{btn("Reject", "I05", "tinted-red")}{btn("Approve", "I05", "primary")}</div>
    ''', INSTRUCTOR_TABS, "I05"))

register(
    "I07", "Course policy", "Mobile · Instructor", "Instructor", ["UC-08"],
    "Instructors adjust the policy within the limits set by the institution. Changes create a new version that "
    "applies only to sessions that have not started, so past results never change silently.",
    [("Save", "I01"), ("Sessions tab", "I01")],
    phone(f'''
      {large_title("Policy", "COMP4902 Graduation Project")}
      {group([
          row("Verification windows", right=stepper(4)),
          row("Required windows", right=stepper(3)),
          row("Time tolerance", right='<span class="muted">5 min</span>', chevron=True),
      ], header="Evaluation", footer="Institution limits: 2 – 6 windows · tolerance up to 10 min.")}
      {group([
          row("Allow additional evidence", "QR code and NFC tag", right=toggle(True)),
          row("Allow Mobile Master", right=toggle(True)),
      ], header="Evidence sources")}
      <div class="note">{icon("info", 14)} Applies from the next session that has not started. Past sessions keep their policy snapshot.</div>
      {btn("Save", "I01", "primary")}
    ''', INSTRUCTOR_TABS, "I07"))

register(
    "I08", "Reports and export", "Mobile · Instructor", "Instructor", ["UC-10"],
    "Course attendance per student for a chosen period, with students below the threshold highlighted. Exports "
    "contain only data the instructor may see and are logged.",
    [("Export CSV", "I08"), ("Export PDF", "I08"), ("Sessions tab", "I01")],
    phone(f'''
      {large_title("Reports", "COMP4902 · 21 Sep – 14 Oct")}
      <div class="bars">
        <div><b class="bv">92%</b><span style="height:70%"></span><em>W39</em></div><div><b class="bv">88%</b><span style="height:53%"></span><em>W40</em></div>
        <div><b class="bv">95%</b><span style="height:83%"></span><em>W41</em></div><div><b class="bv">90%</b><span style="height:62%"></span><em>W42</em></div>
      </div>
      {group([
          row("Elif Yılmaz", right='<span class="muted">100%</span>'),
          row("Can Demir", right='<span class="muted">92%</span>'),
          row("Ece Şahin", right='<span class="warn-t">64%</span>'),
      ], header="42 students · threshold 70%")}
      <div class="dec-btns">{btn("CSV", "I08", "tinted", "export")}{btn("PDF", "I08", "tinted", "export")}</div>
    ''', INSTRUCTOR_TABS, "I08"))

# ================================================================ WEB
ADMIN_NAV = [("W02", "home", "Dashboard"), ("W03", "people", "Users & roles"), ("W04", "book", "Courses & timetables"),
             ("W05", "upload", "Data import"), ("W07", "device", "Physical Masters"), ("W09", "sliders", "Policies"),
             ("W10", "archive", "Reports & retention")]
PLATFORM_NAV = [("P01", "home", "Overview"), ("P02", "building", "Institutions"), ("P03", "cpu", "Firmware & fleet")]


def window(content, nav, active, who, org, url="admin.pruvision.test"):
    items = "".join(
        f'<a class="sn{" on" if pid == active else ""}" href="#{pid}">{icon(ic, 16)}<span>{lab}</span></a>'
        for pid, ic, lab in nav)
    return f'''
    <div class="win">
      <div class="win-bar"><span class="tl r"></span><span class="tl y"></span><span class="tl g"></span>
        <div class="url">{icon("lock", 11)} {url}</div></div>
      <div class="win-body">
        <aside class="side"><div class="org">{tile_icon("building", "blue")}<div><b>{org}</b><span>{who}</span></div></div>
          <div class="side-nav">{items}</div>
          <div class="side-foot">{icon("person", 14)} Ayşe Kara</div></aside>
        <main class="wmain">{content}</main>
      </div>
    </div>'''


def wtitle(t, sub=None, right=""):
    s = f'<p class="wt-s">{sub}</p>' if sub else ""
    return f'<div class="wt"><div><h2>{t}</h2>{s}</div><div class="wt-r">{right}</div></div>'


def wbtn(text, href=None, kind="primary", ic=None):
    i = icon(ic, 14) if ic else ""
    if href:
        return f'<a class="wbtn {kind} lk" href="#{href}">{i}{text}</a>'
    return f'<span class="wbtn {kind}">{i}{text}</span>'


def table(head, rows, cls=""):
    h = "".join(f"<th>{c}</th>" for c in head)
    body = ""
    for r in rows:
        href = None
        if isinstance(r, tuple):
            r, href = r
        cells = "".join(f"<td>{c}</td>" for c in r)
        if href:
            cells = "".join(f'<td><a class="lk cell" href="#{href}">{c}</a></td>' for c in r)
        body += f"<tr>{cells}</tr>"
    return f'<table class="wtab {cls}"><thead><tr>{h}</tr></thead><tbody>{body}</tbody></table>'


def dot(color):
    return f'<span class="sdot {color}"></span>'


register(
    "W01", "Web sign in", "Web · Institution Admin", "Institution Admin, System Admin, Superadmin", ["UC-01"],
    "Administrators use the web panel. Staff and admin accounts confirm sign-in with a second factor.",
    [("Sign in → Institution dashboard", "W02"), ("Sign in → Platform overview", "P01")],
    f'''<div class="win"><div class="win-bar"><span class="tl r"></span><span class="tl y"></span><span class="tl g"></span>
      <div class="url">{icon("lock", 11)} admin.pruvision.test</div></div>
      <div class="win-body center">
        <div class="wsignin">
          <div class="logo-mark sm">{icon("broadcast", 24)}</div>
          <h2>Sign in to PRUVISION</h2>
          <p class="wt-s">Administration</p>
          <div class="wf"><label>E-mail</label><div class="win-in">ayse.kara@isik.edu.tr</div></div>
          <div class="wf"><label>Password</label><div class="win-in dots">••••••••••••</div></div>
          {wbtn("Sign in", "W02", "primary wide")}
          <div class="wsub">Platform administrators: {L("P01", "continue to platform overview")}</div>
        </div>
      </div></div>''', kind="web")

register(
    "W02", "Institution dashboard", "Web · Institution Admin", "Institution Admin", ["UC-12", "UC-15", "UC-17"],
    "Starts with what needs attention: a device in Safe Hold, records waiting for review and an import with "
    "skipped rows. Each item links to the place where it is solved.",
    [("Device B-112 in Safe Hold", "W08"), ("Import with skipped rows", "W06"), ("Sidebar sections", "W03")],
    window(f'''
      {wtitle("Good morning, Ayşe", "Wednesday, 14 October 2026 · Işık University")}
      <div class="kpi-row">
        <div class="kpi"><span>Sessions today</span><b>48</b><em>12 live now</em></div>
        <div class="kpi"><span>Records verified</span><b>1,276</b><em>today</em></div>
        <div class="kpi"><span>In review</span><b>31</b><em>across 9 courses</em></div>
        <div class="kpi"><span>Physical Masters</span><b>22 / 24</b><em>online</em></div>
      </div>
      <div class="wcard"><div class="wc-h">Needs attention</div>
        {L("W08", f'<div class="att">{tile_icon("warning", "red")}<div><b>B-112 is in Safe Hold</b><span>No reliable time since 08:41 · instructors can switch to Mobile Master</span></div>{icon("chev_r", 14, "chev")}</div>')}
        {L("W06", f'<div class="att">{tile_icon("upload", "orange")}<div><b>Fall 2026 enrolments imported with 12 skipped rows</b><span>Unknown student numbers · download the list to correct them in the SIS</span></div>{icon("chev_r", 14, "chev")}</div>')}
        {L("W10", f'<div class="att">{tile_icon("archive", "blue")}<div><b>Retention run scheduled</b><span>Evidence older than 180 days will be anonymised on 1 November</span></div>{icon("chev_r", 14, "chev")}</div>')}
      </div>''', ADMIN_NAV, "W02", "Institution Admin", "Işık University"), kind="web")

register(
    "W03", "Users and roles", "Web · Institution Admin", "Institution Admin", ["UC-11"],
    "Search, filter and change memberships. Roles are chips on a single user, not separate account types; "
    "the last active Institution Admin cannot be removed.",
    [("Invite user", "W03"), ("Dashboard", "W02")],
    window(f'''
      {wtitle("Users & roles", "3,412 members", wbtn("Invite user", "W03", "primary", "plus"))}
      <div class="toolbar"><div class="wsearch">{icon("search", 13)} Search name or e-mail</div>{seg(["All", "Students", "Instructors", "Admins"])}</div>
      {table(["Name", "E-mail", "Roles", "Status"], [
          ["Elif Yılmaz", "elif.yilmaz@isik.edu.tr", badge("Student", "blue"), f'{dot("green")} Active'],
          ["Dr. Murat Kaya", "murat.kaya@isik.edu.tr", badge("Instructor", "indigo"), f'{dot("green")} Active'],
          ["Ayşe Kara", "ayse.kara@isik.edu.tr", badge("Institution Admin", "gray"), f'{dot("green")} Active'],
          ["Can Demir", "can.demir@isik.edu.tr", badge("Student", "blue"), f'{dot("green")} Active'],
          ["Ozan Tekin", "ozan.tekin@isik.edu.tr", badge("Instructor", "indigo"), f'{dot("gray")} Invited'],
      ])}''', ADMIN_NAV, "W03", "Institution Admin", "Işık University"), kind="web")

register(
    "W04", "Courses, rooms and timetables", "Web · Institution Admin", "Institution Admin", ["UC-12"],
    "A room's weekly timetable with its attendance mode. Conflicts are flagged before saving; sessions for the "
    "term are generated from the timetable and the academic calendar.",
    [("Dashboard", "W02"), ("Physical Masters", "W07")],
    window(f'''
      {wtitle("Courses & timetables", "Room B-204 · Physical Master PM-0007", seg(["Courses", "Rooms", "Timetable"], 2))}
      <div class="tt">
        <div class="tt-h"><span></span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span></div>
        <div class="tt-r"><span class="tt-t">09:00</span><span></span><span class="ev b">COMP2102</span><span class="ev b">COMP4902</span><span class="ev b">COMP4902</span><span></span></div>
        <div class="tt-r"><span class="tt-t">10:00</span><span class="ev i">SOFT3501</span><span></span><span></span><span></span><span class="ev i">SOFT3501</span></div>
        <div class="tt-r"><span class="tt-t">11:00</span><span></span><span class="ev b">MATH1101</span><span class="ev conflict">MATH1101 · conflict</span><span></span><span></span></div>
        <div class="tt-r"><span class="tt-t">13:00</span><span class="ev b">PHYS1101</span><span></span><span></span><span class="ev b">PHYS1101</span><span></span></div>
      </div>
      <div class="wnote">{icon("warning", 13)} MATH1101 on Wednesday overlaps with a booking for room B-204. Resolve the conflict to save.</div>''',
           ADMIN_NAV, "W04", "Institution Admin", "Işık University"), kind="web")

register(
    "W05", "Data import: upload and mapping", "Web · Institution Admin", "Institution Admin, External Information System", ["UC-13"],
    "Step 2 of 4. PRUVISION proposes a mapping from the file's columns to its fields; the admin only corrects what "
    "is wrong (here, the Turkish column ‘Ders Kodu’).",
    [("Continue to validation", "W06"), ("Dashboard", "W02")],
    window(f'''
      {wtitle("Data import", "fall2026_enrolments.xlsx · 1,250 rows")}
      <div class="steps"><span class="done">1 Upload</span><span class="on">2 Map columns</span><span>3 Validate</span><span>4 Commit</span></div>
      {table(["Column in file", "Example", "PRUVISION field"], [
          ["Öğrenci No", "22COMP1035", '<span class="sel">Student number ' + icon("chev_d", 12) + "</span>"],
          ["Ad Soyad", "Elif Yılmaz", '<span class="sel">Full name ' + icon("chev_d", 12) + "</span>"],
          ["E-posta", "elif.yilmaz@isik.edu.tr", '<span class="sel">E-mail ' + icon("chev_d", 12) + "</span>"],
          ["Ders Kodu", "COMP4902", '<span class="sel fixed">Course code ' + icon("chev_d", 12) + "</span>"],
          ["Şube", "01", '<span class="sel">Section ' + icon("chev_d", 12) + "</span>"],
      ])}
      <div class="wactions">{wbtn("Back", None, "secondary")}{wbtn("Continue", "W06", "primary")}</div>''',
           ADMIN_NAV, "W05", "Institution Admin", "Işık University"), kind="web")

register(
    "W06", "Data import: validation preview and commit", "Web · Institution Admin", "Institution Admin", ["UC-13"],
    "Inline validation before anything is written. Valid rows can be committed now; the 12 invalid rows are "
    "listed with their reason and can be downloaded.",
    [("Commit 1,238 rows", "W02"), ("Back to mapping", "W05")],
    window(f'''
      {wtitle("Data import", "fall2026_enrolments.xlsx")}
      <div class="steps"><span class="done">1 Upload</span><span class="done">2 Map columns</span><span class="on">3 Validate</span><span>4 Commit</span></div>
      <div class="kpi-row three">
        <div class="kpi"><span>Valid rows</span><b class="g">1,238</b></div>
        <div class="kpi"><span>Skipped</span><b class="o">12</b></div>
        <div class="kpi"><span>New enrolments</span><b>1,104</b></div>
      </div>
      {table(["Row", "Student number", "Course", "Problem"], [
          ["87", "22COMP9912", "COMP4902", '<span class="warn-t">Unknown student number</span>'],
          ["311", "21SOFT0420", "SOFT3501", '<span class="warn-t">Unknown student number</span>'],
          ["902", "23COMP1188", "MATH1101", '<span class="warn-t">Unknown student number</span>'],
      ], "compact")}
      <div class="wactions">{wbtn("Back", "W05", "secondary")}{wbtn("Download skipped rows", None, "secondary", "export")}{wbtn("Commit 1,238 rows", "W02", "primary")}</div>''',
           ADMIN_NAV, "W05", "Institution Admin", "Işık University"), kind="web")

register(
    "W07", "Physical Masters", "Web · Institution Admin", "Institution Admin", ["UC-14", "UC-15"],
    "The device fleet of the institution. State names match the device state machine (RAD Figure 12) so that "
    "what the admin sees here is what the classroom display shows.",
    [("PM-0012 (B-112, Safe Hold)", "W08"), ("Register device", "W08")],
    window(f'''
      {wtitle("Physical Masters", "24 devices", wbtn("Register device", "W08", "primary", "plus"))}
      {table(["Device", "Room", "State", "Last contact", "Firmware"], [
          (["PM-0007", "B-204", f'{dot("blue")} Broadcasting', "now", "1.2.0"], "W08"),
          (["PM-0012", "B-112", f'{dot("red")} Safe Hold', "08:41", "1.2.0"], "W08"),
          (["PM-0015", "C-301", f'{dot("green")} Ready', "1 min ago", "1.2.0"], "W08"),
          (["PM-0018", "A-205", f'{dot("orange")} Offline Operation', "09:12", "1.1.4"], "W08"),
          (["PM-0021", "D-101", f'{dot("green")} Ready', "2 min ago", "1.2.0"], "W08"),
      ])}''', ADMIN_NAV, "W07", "Institution Admin", "Işık University"), kind="web")

register(
    "W08", "Device detail and registration", "Web · Institution Admin", "Institution Admin", ["UC-14", "UC-15"],
    "Left: the selected device with a live preview of its display and its recent events. Right: registering a new "
    "device with the serial number and the pairing code shown on its screen.",
    [("Back to Physical Masters", "W07"), ("Register", "W07")],
    window(f'''
      {wtitle("PM-0012 · Room B-112", None, wbtn("Request re-sync", None, "secondary"))}
      <div class="dd">
        <div class="wcard">
          <div class="wc-h">Display now</div>
          <div class="eink mini"><div class="ek-row"><b>B-112</b><span>Safe Hold</span></div><div class="ek-big">Attendance unavailable</div><div class="ek-s">Please inform the instructor · PM-0012</div></div>
          <div class="ev-log">
            <div>{dot("red")} 08:41 Entered Safe Hold — no reliable time</div>
            <div>{dot("orange")} 08:39 Connection lost</div>
            <div>{dot("green")} 07:58 Synchronised schedule and time</div>
          </div>
        </div>
        <div class="wcard">
          <div class="wc-h">Register a new device</div>
          <div class="wf"><label>Serial number</label><div class="win-in">PM-0025</div></div>
          <div class="wf"><label>Pairing code (shown on the device)</label><div class="win-in mono">482 917</div></div>
          <div class="wf"><label>Room</label><div class="win-in">D-104 {icon("chev_d", 12)}</div></div>
          {wbtn("Register", "W07", "primary wide")}
        </div>
      </div>''', ADMIN_NAV, "W07", "Institution Admin", "Işık University"), kind="web")

register(
    "W09", "Default attendance policies", "Web · Institution Admin", "Institution Admin", ["UC-16"],
    "Institution defaults and the limits within which instructors may change a course policy, plus the minimum "
    "ratio used to highlight students in reports.",
    [("Save", "W02")],
    window(f'''
      {wtitle("Policies", "Defaults for courses without their own policy")}
      <div class="form-grid">
        <div class="wcard"><div class="wc-h">Default evaluation</div>
          <div class="frow"><span>Verification windows</span>{stepper(4)}</div>
          <div class="frow"><span>Required windows</span>{stepper(3)}</div>
          <div class="frow"><span>Time tolerance</span><span class="muted">5 min</span></div></div>
        <div class="wcard"><div class="wc-h">Limits for instructors</div>
          <div class="frow"><span>Windows</span><span class="muted">2 – 6</span></div>
          <div class="frow"><span>Tolerance up to</span><span class="muted">10 min</span></div>
          <div class="frow"><span>Additional evidence</span>{toggle(True)}</div></div>
        <div class="wcard span2"><div class="wc-h">Reporting</div>
          <div class="frow"><span>Attendance threshold used to highlight students</span><span class="muted">70%</span></div></div>
      </div>
      <div class="wactions">{wbtn("Save", "W02", "primary")}</div>''', ADMIN_NAV, "W09", "Institution Admin", "Işık University"), kind="web")

register(
    "W10", "Reports and data retention", "Web · Institution Admin", "Institution Admin", ["UC-17"],
    "Institution-wide attendance and the retention rules required by KVKK. Records under an open review are kept "
    "until the review is closed.",
    [("Dashboard", "W02")],
    window(f'''
      {wtitle("Reports & retention", "Fall 2026", wbtn("Export", None, "secondary", "export"))}
      <div class="form-grid two">
        <div class="wcard"><div class="wc-h">Attendance by faculty</div>
          <div class="hbar"><span>Engineering</span><i style="width:91%"></i><b>91%</b></div>
          <div class="hbar"><span>Economics</span><i style="width:86%"></i><b>86%</b></div>
          <div class="hbar"><span>Arts & Sciences</span><i style="width:83%"></i><b>83%</b></div>
          <div class="hbar"><span>Architecture</span><i style="width:88%"></i><b>88%</b></div></div>
        <div class="wcard"><div class="wc-h">Retention</div>
          <div class="frow"><span>Raw evidence</span><span class="muted">180 days</span></div>
          <div class="frow"><span>Attendance records</span><span class="muted">End of term + 2 years</span></div>
          <div class="frow"><span>Audit log</span><span class="muted">5 years</span></div>
          <div class="frow"><span>Next run</span><span class="muted">1 November · anonymise</span></div></div>
      </div>''', ADMIN_NAV, "W10", "Institution Admin", "Işık University"), kind="web")

register(
    "P01", "Platform overview", "Web · Platform Admin", "System Admin", ["UC-18"],
    "Service health and the device fleet across all institutions, without any attendance content (NFR-S4).",
    [("Institutions", "P02"), ("Firmware & fleet", "P03")],
    window(f'''
      {wtitle("Platform overview", "All institutions · no personal data")}
      <div class="kpi-row">
        <div class="kpi"><span>API</span><b class="g sm">Operational</b><em>p95 412 ms</em></div>
        <div class="kpi"><span>MQTT broker</span><b class="g sm">Operational</b><em>58 devices connected</em></div>
        <div class="kpi"><span>Database</span><b class="g sm">Operational</b><em>backup 03:00</em></div>
        <div class="kpi"><span>Institutions</span><b>3</b><em>2 active</em></div>
      </div>
      <div class="wcard"><div class="wc-h">Device fleet by state</div>
        <div class="stack"><span class="s-b" style="flex:14"></span><span class="s-g" style="flex:42"></span><span class="s-o" style="flex:4"></span><span class="s-r" style="flex:2"></span></div>
        <div class="stack-l"><span><i class="s-b"></i>Broadcasting 14</span><span><i class="s-g"></i>Ready 42</span><span><i class="s-o"></i>Offline Operation 4</span><span><i class="s-r"></i>Safe Hold 2</span></div>
      </div>''', PLATFORM_NAV, "P01", "System Admin", "PRUVISION Platform"), kind="web")

register(
    "P02", "Institutions", "Web · Platform Admin", "Superadmin", ["UC-19"],
    "Tenants of the platform. Suspending an institution blocks access but keeps its data until its retention "
    "period ends.",
    [("Overview", "P01"), ("New institution", "P02")],
    window(f'''
      {wtitle("Institutions", None, wbtn("New institution", "P02", "primary", "plus"))}
      {table(["Institution", "Status", "Members", "Devices", "Institution Admin"], [
          ["Işık University", f'{dot("green")} Active', "3,412", "24", "Ayşe Kara"],
          ["Pilot Campus B", f'{dot("green")} Active', "640", "6", "—"],
          ["Demo Institution", f'{dot("gray")} Suspended', "35", "1", "—"],
      ])}''', PLATFORM_NAV, "P02", "Superadmin", "PRUVISION Platform"), kind="web")

register(
    "P03", "Firmware releases and device fleet", "Web · Platform Admin", "System Admin", ["UC-18"],
    "Signed firmware is rolled out to a pilot group first. A device that fails to boot the new image rolls back "
    "automatically and is reported here (NFR-R5).",
    [("Overview", "P01")],
    window(f'''
      {wtitle("Firmware & fleet", None, wbtn("Upload release", None, "primary", "upload"))}
      {table(["Version", "Channel", "Rollout", "Rolled back"], [
          ["1.2.0", badge("Stable", "green"), '<span class="prog"><i style="width:94%"></i></span> 58 / 62', "0"],
          ["1.2.1-rc1", badge("Pilot", "orange"), '<span class="prog"><i style="width:60%"></i></span> 3 / 5', "1"],
          ["1.1.4", badge("Previous"), "4 devices", "—"],
      ])}''', PLATFORM_NAV, "P03", "System Admin", "PRUVISION Platform"), kind="web")


# ================================================================ PHYSICAL MASTER DISPLAY
def eink(title, body):
    return f'<div class="pm-box"><div class="eink">{body}</div><div class="pm-cap">{title}</div></div>'


register(
    "D01", "Physical Master display states", "Physical Master", "Students and instructors in the classroom", ["UC-03", "UC-04", "UC-15"],
    "The classroom device has a small 2.13-inch, 250 × 122 e-paper display (a 1.8-inch TFT is the alternative). "
    "Its four content states follow the device state machine (RAD Figure 12). The QR code is meant for close-range "
    "scanning only.",
    [("Ready → Broadcasting: Session detail (student)", "S03"), ("QR → Add evidence", "S04"), ("Safe Hold → Device detail", "W08")],
    f'''<div class="pm-grid">
      {eink("Ready", '<div class="ek-row"><b>B-204</b><span>Ready</span></div><div class="ek-big">Next: COMP4902</div><div class="ek-s">09:00 – 09:50 · Graduation Project</div>')}
      {eink("Broadcasting", f'<div class="ek-split"><div><div class="ek-row"><b>COMP4902</b></div><div class="ek-big">Window 3 / 4</div><div class="ek-s">B-204 · until 09:36</div><div class="ek-s">Keep the app open</div></div>{L("S04", qr_svg("PRUVISION-B204-COMP4902-W3", 92), "ek-qr")}</div>')}
      {eink("Offline Operation", '<div class="ek-row"><b>COMP4902</b><span>Offline</span></div><div class="ek-big">Window 3 / 4</div><div class="ek-s">Broadcasting from stored schedule</div>')}
      {L("W08", eink("Safe Hold", '<div class="ek-row"><b>B-112</b><span>Safe Hold</span></div><div class="ek-big">Attendance unavailable</div><div class="ek-s">Please inform the instructor · PM-0012</div>'))}
    </div>''', kind="device")


# ================================================================ assembly
ORDER_GROUPS = [
    ("Mobile app · Common", ["M01", "M02", "M03"]),
    ("Mobile app · Student", ["S01", "S02", "S03", "S04", "S05", "S06", "S07"]),
    ("Mobile app · Instructor", ["I01", "I02", "I03", "I04", "I05", "I06", "I07", "I08"]),
    ("Web panel · Institution Admin", ["W01", "W02", "W03", "W04", "W05", "W06", "W07", "W08", "W09", "W10"]),
    ("Web panel · Platform Admin", ["P01", "P02", "P03"]),
    ("Classroom device", ["D01"]),
]
WALKS = [
    ("SCN-01 Automatic attendance", ["M01", "M02", "M03", "S01", "S03"]),
    ("SCN-02 Review of a record", ["I01", "I04", "I05", "I06"]),
    ("SCN-04 Mobile Master session", ["I01", "I02", "I03", "I04"]),
    ("SCN-05 Additional evidence (QR)", ["S01", "S03", "S04", "D01"]),
    ("SCN-06 Importing a new term", ["W01", "W02", "W05", "W06"]),
    ("SCN-07 / 08 Physical Master", ["W07", "W08", "D01"]),
]


def index_page():
    groups = ""
    for gname, ids in ORDER_GROUPS:
        items = "".join(f'<a class="ix" href="#{i}"><span class="ix-c">{i}</span>{esc(TITLES[i])}</a>' for i in ids)
        groups += f'<div class="ixg"><h3>{gname}</h3>{items}</div>'
    walks = ""
    for name, ids in WALKS:
        path = f'<span class="wk-arrow">{icon("arrow_r", 11)}</span>'.join(
            f'<a href="#{i}" class="wk-step">{i}</a>' for i in ids)
        walks += f'<div class="wk"><b>{name}</b><div class="wk-path">{path}</div></div>'
    return f'''
    <section class="page cover" id="index">
      <div class="cv-l">
        <div class="logo-mark">{icon("broadcast", 30)}</div>
        <div class="cv-k">RAD Section 3.4.4 · Companion document</div>
        <h1 class="cv-t">PRUVISION</h1>
        <p class="cv-s">User Interface — Navigational Paths and Screen Mock-ups</p>
        <div class="cv-meta">Ata Kılıç · 22COMP1035<br>COMP/SOFT4902/4912 Graduation Design Project · Işık University<br>October 2026</div>
        <div class="cv-how"><b>How to navigate</b>
          <p>Every screen is one page. Buttons, rows, cards, tabs and sidebar items inside a mock-up are links to the screen they open, exactly as in the app. The panel next to each screen lists the same destinations, and every page links back to this index.</p></div>
        <div class="cv-walk"><b>Suggested walkthroughs</b>{walks}</div>
      </div>
      <div class="cv-r">{groups}</div>
    </section>'''


def info_panel(pid, k):
    m = META[pid]
    ucs = " ".join(f'<span class="uc">{u}</span>' for u in m["ucs"])
    links = "".join(
        f'<a class="dest" href="#{t}"><span>{esc(lab)}</span><em>{t} · {esc(TITLES[t])}</em>{icon("chev_r", 13, "chev")}</a>'
        for lab, t in m["links"])
    prev_id = PAGES[k - 1] if k > 0 else None
    next_id = PAGES[k + 1] if k + 1 < len(PAGES) else None
    pn = ""
    if prev_id:
        pn += f'<a class="pn" href="#{prev_id}">{icon("chev_l", 13)} {prev_id}</a>'
    pn += f'<a class="pn" href="#index">Index</a>'
    if next_id:
        pn += f'<a class="pn" href="#{next_id}">{next_id} {icon("chev_r", 13)}</a>'
    return f'''
    <aside class="info">
      <div class="i-code">{pid}</div>
      <h2 class="i-t">{esc(m["title"])}</h2>
      <div class="i-role">{esc(m["role"])}</div>
      <div class="i-ucs">{ucs}</div>
      <p class="i-p">{esc(m["purpose"])}</p>
      <div class="i-h">Navigates to</div>
      <div class="dests">{links}</div>
      <div class="i-pn">{pn}</div>
    </aside>'''


def page(pid, k):
    m = META[pid]
    return f'''
    <section class="page k-{m["kind"]}" id="{pid}">
      <header class="ph"><span class="ph-b">PRUVISION · Screen mock-ups</span><span class="ph-g">{esc(m["group"])}</span><a href="#index" class="ph-i">Index</a></header>
      <div class="pbody"><div class="stage">{m["body"]}</div>{info_panel(pid, k)}</div>
      <footer class="pf"><span>RAD_22COMP1035 · Section 3.4.4</span><span>{k + 2} / {len(PAGES) + 1}</span></footer>
    </section>'''


def main():
    css = open(os.path.join(HERE, "style.css"), encoding="utf-8").read()
    body = index_page() + "".join(page(pid, k) for k, pid in enumerate(PAGES))
    # sanity: every link points to an existing page
    ids = set(PAGES) | {"index"}
    import re
    bad = sorted({t for t in re.findall(r'href="#([A-Za-z0-9]+)"', body) if t not in ids})
    if bad:
        raise SystemExit(f"broken links: {bad}")
    doc = f'''<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>PRUVISION · UI Mock-ups · 22COMP1035</title><style>{css}</style></head><body>{body}</body></html>'''
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(doc)
    print(f"{len(PAGES) + 1} pages -> {OUT}")


if __name__ == "__main__":
    main()
