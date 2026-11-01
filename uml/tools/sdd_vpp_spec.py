"""Write the Visual Paradigm builder spec for the SDD diagrams.

The diagrams mirror Figures 1-10 of the SDD (sdd/tex/sections/*.tex); change
both together. Element names follow the code in apps/api, apps/mobile and
firmware/.

Usage: python3 uml/tools/sdd_vpp_spec.py OUTPUT.tsv
"""

import sys

from vpp_common import emit, emit_sequence, write

COMPONENT_DIAGRAM = "ComponentDiagram"
DEPLOYMENT_DIAGRAM = "DeploymentDiagram"
PACKAGE_DIAGRAM = "PackageDiagram"
CLASS_DIAGRAM = "ClassDiagram"

CHAR_W = 7


def box_w(name, stereo="", minimum=150):
    return max(minimum, len(name) * CHAR_W + 40, len(stereo) * CHAR_W + 50)


def place(did, mid, x, y, w, h, parent=""):
    emit("SHAPE", did, mid, x, y, w, h, parent, "")


def conn(did, rid, a, b, points=""):
    emit("CONN", did, rid, a, b, points)


# --------------------------------------------------------------------------
# Packages
# --------------------------------------------------------------------------

emit("PKG", "pkg_sys", "Subsystem Decomposition", "")
emit("PKG", "pkg_api", "Backend API", "")
emit("PKG", "pkg_mob", "Mobile Application", "")
emit("PKG", "pkg_fw", "Physical Master Firmware", "")
emit("PKG", "pkg_dep", "Deployment", "")
emit("PKG", "pkg_dyn", "Dynamic Model", "")

# --------------------------------------------------------------------------
# Figure 1. Subsystems and connectors (component diagram)
# --------------------------------------------------------------------------

SUBSYSTEMS = [
    # id, name, stereotype, x, y, w, h
    ("ins", "Instructor Mobile App", "subsystem", 40, 200, 210, 70),
    ("stu", "Student Mobile App", "subsystem", 40, 380, 210, 70),
    ("pm", "Physical Master Firmware", "subsystem", 40, 620, 210, 70),
    ("browser", "Administrator's Browser", "external", 350, 20, 200, 60),
    ("web", "Web Panel (Next.js BFF)", "subsystem", 680, 20, 220, 70),
    ("api", "Backend API (NestJS modular monolith)", "subsystem", 640, 200, 300, 270),
    ("broker", "MQTT Broker (Eclipse Mosquitto)", "subsystem", 330, 620, 240, 70),
    ("sis", "Student Information System (e.g. EduMetrics)", "external", 1060, 200, 320, 60),
    ("db", "PostgreSQL", "database", 1060, 290, 200, 60),
    ("mail", "SMTP Mail Server", "external", 1060, 380, 200, 60),
    ("push", "FCM / APNs", "external", 1060, 470, 200, 60),
]
CONNECTORS = [
    # kind, id, from, to, label
    ("DEP", "browser_web", "browser", "web", "HTTPS"),
    ("DEP", "web_api", "web", "api", "REST/JSON (server side)"),
    ("DEP", "ins_api", "ins", "api", "HTTPS REST"),
    ("DEP", "stu_api", "stu", "api", "HTTPS REST"),
    ("ASSOC", "pm_broker", "pm", "broker", "MQTT, mTLS"),
    ("ASSOC", "broker_api", "broker", "api", "MQTT"),
    ("DEP", "pm_api", "pm", "api", "HTTPS (one-time enrolment)"),
    ("DEP", "api_db", "api", "db", "SQL (Prisma)"),
    ("DEP", "api_sis", "api", "sis", "HTTPS"),
    ("DEP", "api_mail", "api", "mail", "SMTP"),
    ("DEP", "api_push", "api", "push", "push (no content)"),
    ("DEP", "pm_stu", "pm", "stu", "BLE advertising"),
    ("DEP", "ins_stu", "ins", "stu", "BLE advertising"),
]
CONN_POINTS = {
    "ins_api": "250,235;640,235",
    "stu_api": "250,415;640,415",
    "pm_api": "145,690;145,730;780,730;780,470",
    "broker_api": "570,655;700,655;700,470",
    "api_sis": "940,230;1060,230",
    "api_db": "940,320;1060,320",
    "api_mail": "940,410;1060,410",
    "api_push": "940,455;1000,455;1000,500;1060,500",
}

did = "SDD01_Component_Subsystems"
emit("DIAGRAM", did, COMPONENT_DIAGRAM, "Figure 1 - Component Diagram: Subsystems and Connectors", "pkg_sys")
for sid, name, stereo, *_ in SUBSYSTEMS:
    emit("ELEM", f"sub_{sid}", "component", name, "pkg_sys", stereo)
for kind, rid, a, b, label in CONNECTORS:
    if kind == "DEP":
        emit("DEP", f"c_{rid}", f"sub_{a}", f"sub_{b}", label, "")
    else:
        emit("ASSOC", f"c_{rid}", f"sub_{a}", "", f"sub_{b}", "", label, "")
for sid, _, _, x, y, w, h in SUBSYSTEMS:
    place(did, f"sub_{sid}", x, y, w, h)
emit("NOTE", did, "note_api_modules",
     "Modules: identity, institution, policy, scheduling, attendance, devices, import, "
     "reporting, platform, audit, notifications, sis (planned)",
     290, 270, 280, 110, "sub_api")
for _, rid, a, b, _ in CONNECTORS:
    conn(did, f"c_{rid}", f"sub_{a}", f"sub_{b}", CONN_POINTS.get(rid, ""))

# --------------------------------------------------------------------------
# Figure 2. Backend modules and their layers (package diagram)
# --------------------------------------------------------------------------

MODULES = [
    # id, name, layer, x
    ("institution", "institution", 0, 300),
    ("policy", "policy", 0, 720),
    ("identity", "identity", 1, 300),
    ("scheduling", "scheduling", 2, 500),
    ("attendance", "attendance", 3, 500),
    ("import", "import", 3, 200),
    ("devices", "devices", 4, 740),
    ("reporting", "reporting", 5, 200),
    ("notifications", "notifications", 5, 430),
    ("sis", "sis (planned)", 5, 660),
    ("platform", "platform", 5, 900),
    ("audit", "audit", None, 1130),
]
MODULE_DEPS = [
    ("identity", "institution"),
    ("scheduling", "identity"),
    ("scheduling", "institution"),
    ("scheduling", "policy"),
    ("attendance", "scheduling"),
    ("attendance", "identity"),
    ("import", "identity"),
    ("import", "scheduling"),
    ("devices", "attendance"),
    ("devices", "scheduling"),
    ("devices", "policy"),
    ("platform", "devices"),
    ("sis", "attendance"),
]
MOD_W, MOD_H, ROW = 170, 70, 110


def layer_y(layer):
    return 40 + (5 - layer) * ROW


did = "SDD02_Package_Backend_Modules"
emit("DIAGRAM", did, PACKAGE_DIAGRAM, "Figure 2 - Package Diagram: Backend Modules and Layers", "pkg_api")
for mid, name, _, _ in MODULES:
    emit("ELEM", f"mod_{mid}", "package", name, "pkg_api", "module")
for a, b in MODULE_DEPS:
    emit("DEP", f"use_{a}_{b}", f"mod_{a}", f"mod_{b}", "", "")
for layer in range(6):
    emit("NOTE", did, f"note_layer{layer}", f"Layer {layer}", 20, layer_y(layer) + 20, 90, 30, "")
for mid, _, layer, x in MODULES:
    if layer is None:
        place(did, f"mod_{mid}", x, layer_y(4), MOD_W, 3 * ROW + MOD_H)
    else:
        place(did, f"mod_{mid}", x, layer_y(layer), MOD_W, MOD_H)
emit("NOTE", did, "note_audit", "audit is used by every module; edges of reporting and "
     "notifications are listed in the module dependency table",
     1110, layer_y(0) + 20, 220, 90, "mod_audit")
MOD_POINTS = {
    ("identity", "institution"): "385,550;385,590",
    ("scheduling", "identity"): "520,440;520,465;450,465;450,480",
    ("scheduling", "institution"): "560,440;560,575;455,575;455,590",
    ("scheduling", "policy"): "640,440;640,625;720,625",
    ("attendance", "scheduling"): "585,330;585,370",
    ("attendance", "identity"): "500,300;420,300;420,480",
    ("import", "identity"): "330,330;330,480",
    ("import", "scheduling"): "350,330;350,405;500,405",
    ("devices", "attendance"): "750,220;750,295;670,295",
    ("devices", "scheduling"): "800,220;800,405;670,405",
    ("devices", "policy"): "880,220;880,590",
    ("platform", "devices"): "960,110;960,185;910,185",
    ("sis", "attendance"): "690,110;690,140;560,140;560,260",
}
for a, b in MODULE_DEPS:
    conn(did, f"use_{a}_{b}", f"mod_{a}", f"mod_{b}", MOD_POINTS.get((a, b), ""))

# --------------------------------------------------------------------------
# Figure 3. Layers of a simple and of a rich feature (class diagram)
# --------------------------------------------------------------------------

emit("ELEM", "feat_rooms", "package", "rooms", "mod_scheduling", "feature")
emit("ELEM", "feat_sessions", "package", "sessions", "mod_scheduling", "feature")
emit("ELEM", "pkg_shared", "package", "shared", "pkg_api", "shared kernel")
LAYER_CLASSES = [
    # id, name, stereotype, parent, x, y
    ("RoomsController", "RoomsController", "controller", "feat_rooms", 40, 40),
    ("RoomsService", "RoomsService", "service", "feat_rooms", 40, 150),
    ("RoomsRepository", "RoomsRepository", "repository", "feat_rooms", 40, 260),
    ("SessionsController", "SessionsController", "controller", "feat_sessions", 380, 40),
    ("SessionsService", "SessionsService", "service", "feat_sessions", 380, 150),
    ("SessionRepository", "SessionRepository", "port", "feat_sessions", 380, 260),
    ("AttendanceSessionDomain", "AttendanceSession", "domain", "feat_sessions", 760, 150),
    ("SessionPrismaRepository", "SessionPrismaRepository", "adapter", "feat_sessions", 760, 260),
    ("PrismaClient", "PrismaClient", "library", "pkg_shared", 420, 400),
]
LAYER_DEPS = [
    ("RoomsController", "RoomsService"),
    ("RoomsService", "RoomsRepository"),
    ("RoomsRepository", "PrismaClient"),
    ("SessionsController", "SessionsService"),
    ("SessionsService", "AttendanceSessionDomain"),
    ("SessionsService", "SessionRepository"),
    ("SessionPrismaRepository", "AttendanceSessionDomain"),
    ("SessionPrismaRepository", "PrismaClient"),
]

did = "SDD03_Class_Feature_Layers"
emit("DIAGRAM", did, CLASS_DIAGRAM, "Figure 3 - Class Diagram: Layers of a Simple and of a Rich Feature", "pkg_api")
for cid, name, stereo, parent, _, _ in LAYER_CLASSES:
    emit("ELEM", f"cls_{cid}", "class", name, parent, stereo)
for a, b in LAYER_DEPS:
    emit("DEP", f"ldep_{a}_{b}", f"cls_{a}", f"cls_{b}", "", "")
emit("REAL", "real_session_port", "cls_SessionRepository", "cls_SessionPrismaRepository")
for cid, name, stereo, _, x, y in LAYER_CLASSES:
    place(did, f"cls_{cid}", x, y, box_w(name, stereo, 220), 50)
emit("NOTE", did, "note_simple", "Simple feature (e.g. rooms)", 40, 0, 220, 30, "")
emit("NOTE", did, "note_rich", "Rich feature (e.g. sessions): framework-free domain, repository port and adapter",
     380, 0, 560, 30, "")
LAYER_POINTS = {
    ("RoomsRepository", "PrismaClient"): "150,310;150,425;420,425",
    ("SessionPrismaRepository", "PrismaClient"): "900,310;900,425;640,425",
}
for a, b in LAYER_DEPS:
    conn(did, f"ldep_{a}_{b}", f"cls_{a}", f"cls_{b}", LAYER_POINTS.get((a, b), ""))
conn(did, "real_session_port", "cls_SessionRepository", "cls_SessionPrismaRepository")

# --------------------------------------------------------------------------
# Figure 4. Components of the mobile application (component diagram)
# --------------------------------------------------------------------------

MOBILE = [
    # id, name, stereotype, x, y, w
    ("routes", "Screens (Expo Router): M01-M03, S01-S07, I01-I08", "UI", 40, 30, 1180),
    ("auth", "lib/auth: session, token refresh, phone binding", "", 40, 170, 270),
    ("apic", "lib/api: typed REST client, query cache", "", 340, 170, 270),
    ("evid", "lib/evidence: collector, matching, queue, QR", "", 640, 170, 290),
    ("mast", "lib/master: Mobile Master window timing", "", 960, 170, 260),
    ("sec", "SecureStore: refresh token, installation ID", "storage", 40, 320, 270),
    ("bg", "attendance-background (Android), background-time (iOS)", "native module", 340, 320, 300),
    ("sql", "SQLite: evidence queue, last schedule", "storage", 660, 320, 250),
    ("ble", "lib/ble: scanner, encoding, packet layout", "", 660, 450, 270),
    ("adv", "ble-advertiser (Swift, Kotlin)", "native module", 960, 320, 260),
    ("blem", "react-native-ble-manager", "library", 660, 580, 270),
]
MOBILE_DEPS = [
    ("routes", "auth"), ("routes", "apic"), ("routes", "evid"), ("routes", "mast"),
    ("auth", "sec"), ("evid", "sql"), ("evid", "ble"), ("evid", "apic"), ("apic", "auth"),
    ("mast", "adv"), ("ble", "blem"), ("bg", "evid"),
]
MOBILE_POINTS = {
    ("evid", "ble"): "930,210;950,210;950,480;930,480",
}

did = "SDD04_Component_Mobile"
emit("DIAGRAM", did, COMPONENT_DIAGRAM, "Figure 4 - Component Diagram: Mobile Application", "pkg_mob")
for mid, name, stereo, *_ in MOBILE:
    emit("ELEM", f"mob_{mid}", "component", name, "pkg_mob", stereo)
for a, b in MOBILE_DEPS:
    emit("DEP", f"mdep_{a}_{b}", f"mob_{a}", f"mob_{b}", "", "")
for mid, _, _, x, y, w in MOBILE:
    place(did, f"mob_{mid}", x, y, w, 70)
for a, b in MOBILE_DEPS:
    conn(did, f"mdep_{a}_{b}", f"mob_{a}", f"mob_{b}", MOBILE_POINTS.get((a, b), ""))

# --------------------------------------------------------------------------
# Figure 5. Components of the Physical Master firmware (component diagram)
# --------------------------------------------------------------------------

FIRMWARE = [
    # id, name, x, y
    ("main", "main: start-up", 560, 30),
    ("prov", "provisioning: key pair, CSR, pairing code", 60, 170),
    ("link", "link: MQTT over mTLS", 540, 170),
    ("mast", "master: state machine (1 Hz)", 960, 170),
    ("ident", "identity: NVS storage", 20, 320),
    ("net", "net: Wi-Fi", 270, 320),
    ("sched", "schedule: 7-day plan", 480, 320),
    ("time", "timesync: SNTP, server check", 710, 320),
    ("tok", "tokens: HMAC-SHA-256", 980, 320),
    ("beacon", "beacon: NimBLE advertising", 1210, 320),
    ("ui", "ui, display: LVGL, GC9A01", 1100, 470),
    ("btn", "button, led", 860, 470),
]
FIRMWARE_DEPS = [
    ("main", "prov"), ("main", "link"), ("main", "mast"),
    ("prov", "ident"), ("prov", "net"), ("link", "net"), ("link", "ident"),
    ("mast", "link"), ("mast", "sched"), ("mast", "time"), ("mast", "tok"), ("mast", "beacon"),
    ("mast", "ui"), ("ui", "btn"),
]

did = "SDD05_Component_Firmware"
emit("DIAGRAM", did, COMPONENT_DIAGRAM, "Figure 5 - Component Diagram: Physical Master Firmware", "pkg_fw")
for fid, name, *_ in FIRMWARE:
    emit("ELEM", f"fw_{fid}", "component", name, "pkg_fw", "")
for a, b in FIRMWARE_DEPS:
    emit("DEP", f"fdep_{a}_{b}", f"fw_{a}", f"fw_{b}", "", "")
for fid, name, x, y in FIRMWARE:
    place(did, f"fw_{fid}", x, y, box_w(name, minimum=200), 70)
FIRMWARE_POINTS = {
    ("link", "ident"): "560,240;560,280;120,280;120,320",
}
for a, b in FIRMWARE_DEPS:
    conn(did, f"fdep_{a}_{b}", f"fw_{a}", f"fw_{b}", FIRMWARE_POINTS.get((a, b), ""))

# --------------------------------------------------------------------------
# Figure 6. Deployment for the pilot (deployment diagram)
# --------------------------------------------------------------------------

NODES = [
    # id, kind, name, stereotype, parent, x, y, w, h
    ("srv", "node", "Pilot server (Linux, located in Turkey)", "device", "", 520, 230, 600, 400),
    ("docker", "node", "Docker", "execution environment", "srv", 550, 300, 540, 310),
    ("cweb", "node", "web: Next.js server", "container", "docker", 580, 370, 220, 80),
    ("capi", "node", "api: NestJS (Node.js)", "container", "docker", 840, 370, 220, 80),
    ("cmq", "node", "mosquitto: MQTT broker", "container", "docker", 580, 510, 220, 80),
    ("cdb", "node", "postgres: PostgreSQL 17", "container", "docker", 840, 510, 220, 80),
    ("sp", "node", "Student phone (iOS / Android)", "device", "", 40, 30, 300, 150),
    ("ip", "node", "Instructor phone (iOS / Android)", "device", "", 40, 290, 300, 150),
    ("pc", "node", "Administrator's computer", "device", "", 670, 30, 300, 140),
    ("pm", "node", "Physical Master (ESP32-S3 + GC9A01)", "device", "", 40, 560, 300, 170),
    ("fcm", "node", "FCM / APNs", "external", "", 1220, 240, 200, 70),
    ("smtp", "node", "SMTP server", "external", "", 1220, 380, 200, 70),
    ("sisn", "node", "SIS (EduMetrics)", "external", "", 1220, 520, 200, 70),
]
ARTIFACTS = [
    # id, name, parent, x, y, w
    ("app_s", "PRUVISION app", "sp", 80, 100, 220),
    ("app_i", "PRUVISION app", "ip", 80, 360, 220),
    ("browser", "web browser", "pc", 710, 95, 220),
    ("fwimg", "firmware image (OTA slot A or B)", "pm", 60, 640, 260),
]
PATHS = [
    # id, a, b, label
    ("p_web_api", "cweb", "capi", "HTTP"),
    ("p_api_db", "capi", "cdb", "SQL :5432"),
    ("p_api_mq", "capi", "cmq", "MQTT :1883"),
    ("p_sp_srv", "sp", "srv", "HTTPS :443"),
    ("p_ip_srv", "ip", "srv", "HTTPS :443"),
    ("p_pc_srv", "pc", "srv", "HTTPS :443"),
    ("p_pm_srv", "pm", "srv", "MQTT/TLS :8883 (mTLS); HTTPS :443 (enrolment, firmware)"),
    ("p_pm_ip", "pm", "ip", "BLE 2.4 GHz"),
    ("p_ip_sp", "ip", "sp", "BLE 2.4 GHz"),
    ("p_srv_fcm", "srv", "fcm", "HTTPS"),
    ("p_srv_smtp", "srv", "smtp", "SMTP"),
    ("p_srv_sis", "srv", "sisn", "HTTPS"),
]
PATH_POINTS = {
    "p_sp_srv": "340,105;640,105;640,230",
    "p_pm_srv": "340,645;440,645;440,560;520,560",
    "p_pm_ip": "190,560;190,440",
    "p_ip_sp": "190,290;190,180",
}

did = "SDD06_Deployment"
emit("DIAGRAM", did, DEPLOYMENT_DIAGRAM, "Figure 6 - Deployment Diagram: Pilot Deployment", "pkg_dep")
for nid, kind, name, stereo, parent, *_ in NODES:
    emit("ELEM", f"node_{nid}", kind, name, f"node_{parent}" if parent else "pkg_dep", stereo)
for aid, name, parent, *_ in ARTIFACTS:
    emit("ELEM", f"art_{aid}", "artifact", name, f"node_{parent}", "")
for pid, a, b, label in PATHS:
    emit("ASSOC", pid, f"node_{a}", "", f"node_{b}", "", label, "")
for nid, _, _, _, parent, x, y, w, h in NODES:
    place(did, f"node_{nid}", x, y, w, h, f"node_{parent}" if parent else "")
for aid, name, parent, x, y, w in ARTIFACTS:
    place(did, f"art_{aid}", x, y, w, 50, f"node_{parent}")
for pid, a, b, _ in PATHS:
    conn(did, pid, f"node_{a}", f"node_{b}", PATH_POINTS.get(pid, ""))

# --------------------------------------------------------------------------
# Figure 7. Core data model of scheduling and attendance (class diagram)
# --------------------------------------------------------------------------

TABLES = {
    # name: (module, attributes)
    "Term": ("scheduling", [("id", "UUID"), ("name", "String"), ("startsOn", "Date"), ("endsOn", "Date")]),
    "Course": ("scheduling", [("id", "UUID"), ("termId", "UUID"), ("code", "String"), ("title", "String"),
                              ("department", "String"), ("archivedAt", "DateTime")]),
    "Enrollment": ("scheduling", [("id", "UUID"), ("courseId", "UUID"), ("studentUserId", "UUID"),
                                  ("status", "EnrollmentStatus"), ("enrolledAt", "DateTime")]),
    "Room": ("scheduling", [("id", "UUID"), ("name", "String"), ("building", "String"), ("capacity", "Int")]),
    "TimetableSlot": ("scheduling", [("id", "UUID"), ("courseId", "UUID"), ("roomId", "UUID"),
                                     ("dayOfWeek", "Int"), ("startTime", "Time"), ("endTime", "Time"),
                                     ("masterType", "MasterType")]),
    "AttendanceSession": ("scheduling", [("id", "UUID"), ("slotId", "UUID"), ("startsAt", "DateTime"),
                                         ("endsAt", "DateTime"), ("state", "SessionState"),
                                         ("masterType", "MasterType"), ("planVersion", "Int"),
                                         ("identifierSecret", "Bytes"), ("policyVersionId", "UUID"),
                                         ("policyWindowCount", "Int"), ("policyRequiredCount", "Int"),
                                         ("policyToleranceMinutes", "Int"), ("version", "Int")]),
    "VerificationWindow": ("scheduling", [("id", "UUID"), ("sessionId", "UUID"), ("index", "Int"),
                                          ("startsAt", "DateTime"), ("endsAt", "DateTime")]),
    "SessionPause": ("scheduling", [("id", "UUID"), ("sessionId", "UUID"), ("pausedAt", "DateTime"),
                                    ("resumedAt", "DateTime")]),
    "AttendanceRecord": ("attendance", [("id", "UUID"), ("sessionId", "UUID"), ("studentUserId", "UUID"),
                                        ("status", "AttendanceStatus"), ("validWindowCount", "Int"),
                                        ("evaluatedAt", "DateTime"), ("anonymisedAt", "DateTime"),
                                        ("version", "Int")]),
    "AttendanceEvidence": ("attendance", [("id", "UUID"), ("recordId", "UUID"), ("eventId", "UUID"),
                                          ("windowId", "UUID"), ("windowIndex", "Int"),
                                          ("source", "EvidenceSource"), ("status", "EvidenceStatus"),
                                          ("exclusionReason", "String"), ("observedAt", "DateTime"),
                                          ("receivedAt", "DateTime"), ("rssi", "Int")]),
    "AttendanceReview": ("attendance", [("id", "UUID"), ("recordId", "UUID"), ("reviewerUserId", "UUID"),
                                        ("decision", "ReviewDecision"), ("reason", "String"),
                                        ("decidedAt", "DateTime")]),
    "PolicyVersion": ("policy", [("id", "UUID"), ("scope", "PolicyScope"), ("courseId", "UUID"),
                                 ("version", "Int"), ("windowCount", "Int"), ("requiredCount", "Int"),
                                 ("toleranceMinutes", "Int"), ("additionalEvidenceAllowed", "Boolean")]),
    "UserAccount": ("identity", [("id", "UUID"), ("email", "String"), ("fullName", "String")]),
}
TABLE_POS = {
    "Term": (40, 60), "Room": (330, 60), "Course": (40, 220), "TimetableSlot": (330, 220),
    "Enrollment": (40, 450), "AttendanceSession": (330, 430), "SessionPause": (40, 660),
    "VerificationWindow": (330, 760), "PolicyVersion": (760, 60), "UserAccount": (1120, 60),
    "AttendanceRecord": (760, 430), "AttendanceEvidence": (760, 700), "AttendanceReview": (1120, 450),
}
MODULE_FRAMES = {
    # module package shape around its tables: x, y, w, h
    "scheduling": (20, 0, 600, 920),
    "policy": (740, 0, 330, 290),
    "identity": (1100, 0, 300, 180),
    "attendance": (740, 370, 660, 580),
}
FKS = [
    # id, one, many, multiplicity at many end
    ("fk_term_course", "Term", "Course", "*"),
    ("fk_course_enr", "Course", "Enrollment", "*"),
    ("fk_course_slot", "Course", "TimetableSlot", "*"),
    ("fk_room_slot", "Room", "TimetableSlot", "*"),
    ("fk_slot_sess", "TimetableSlot", "AttendanceSession", "*"),
    ("fk_sess_win", "AttendanceSession", "VerificationWindow", "1..12"),
    ("fk_sess_pause", "AttendanceSession", "SessionPause", "*"),
    ("fk_rec_evi", "AttendanceRecord", "AttendanceEvidence", "*"),
    ("fk_rec_rev", "AttendanceRecord", "AttendanceReview", "*"),
]
FK_ONE = {"fk_slot_sess": "0..1"}
XREFS = [
    # id, from, to, label (UUID reference across modules)
    ("x_rec_sess", "AttendanceRecord", "AttendanceSession", "sessionId"),
    ("x_evi_win", "AttendanceEvidence", "VerificationWindow", "windowId"),
    ("x_sess_pol", "AttendanceSession", "PolicyVersion", "copied at start"),
    ("x_rec_user", "AttendanceRecord", "UserAccount", "studentUserId"),
]
XREF_POINTS = {
    "x_sess_pol": "600,470;690,470;690,200;760,200",
    "x_rec_user": "900,430;900,330;1200,330;1200,148",
}


def table_size(name):
    attrs = TABLES[name][1]
    longest = max([len(name) + 4] + [len(a) + len(t) + 4 for a, t in attrs])
    return max(200, longest * CHAR_W + 20), 46 + 14 * len(attrs)


did = "SDD07_Class_Data_Model"
emit("DIAGRAM", did, CLASS_DIAGRAM, "Figure 7 - Class Diagram: Core Data Model of Scheduling and Attendance", "pkg_api")
for name, (module, attrs) in TABLES.items():
    emit("ELEM", f"tbl_{name}", "class", name, f"mod_{module}", "table")
    for an, at in attrs:
        emit("ATTR", f"tbl_{name}", an, at)
for rid, one, many, mult in FKS:
    emit("ASSOC", rid, f"tbl_{one}", FK_ONE.get(rid, "1"), f"tbl_{many}", mult, "", "")
for rid, a, b, label in XREFS:
    emit("DEP", rid, f"tbl_{a}", f"tbl_{b}", label, "")
for module, (x, y, w, h) in MODULE_FRAMES.items():
    place(did, f"mod_{module}", x, y, w, h)
    emit("FRAME", did, f"mod_{module}")
for name, (x, y) in TABLE_POS.items():
    w, h = table_size(name)
    place(did, f"tbl_{name}", x, y, w, h)
for rid, one, many, _ in FKS:
    conn(did, rid, f"tbl_{one}", f"tbl_{many}")
for rid, a, b, _ in XREFS:
    conn(did, rid, f"tbl_{a}", f"tbl_{b}", XREF_POINTS.get(rid, ""))

# --------------------------------------------------------------------------
# Figures 8-10. Design sequences
# --------------------------------------------------------------------------

SEQUENCES = [
    {
        "file": "SDD08_Seq_Evidence_Submission",
        "title": "Figure 8. Sequence Diagram: Evidence Submission",
        "participants": [
            ("app", "participant", ":Student app"),
            ("ctl", "participant", ":EvidenceController"),
            ("svc", "participant", ":EvidenceService"),
            ("sch", "participant", ":SchedulingFacade"),
            ("ver", "participant", ":EvidenceVerifier"),
            ("db", "database", ":Database"),
        ],
        "steps": [
            ("msg", "app", "ctl", "POST /me/evidence", "sync"),
            ("msg", "ctl", "svc", "submit(user, items)", "sync"),
            ("msg", "svc", "db", "find duplicates", "sync"),
            ("msg", "db", "svc", "known IDs", "reply"),
            ("msg", "svc", "sch", "sessionContext(id)", "sync"),
            ("msg", "sch", "svc", "windows, secret", "reply"),
            ("msg", "svc", "svc", "correct clock", "sync"),
            ("msg", "svc", "ver", "verify(item, context)", "sync"),
            ("msg", "ver", "svc", "window or reason", "reply"),
            ("msg", "svc", "db", "insert evidence (tx)", "sync"),
            ("msg", "db", "svc", "ok / unique violation", "reply"),
            ("msg", "svc", "ctl", "results", "reply"),
            ("msg", "ctl", "app", "results", "reply"),
        ],
    },
    {
        "file": "SDD09_Seq_Session_End",
        "title": "Figure 9. Sequence Diagram: Session End and Evaluation",
        "participants": [
            ("clk", "participant", ":SessionClock"),
            ("ses", "participant", ":SessionsService"),
            ("db", "database", ":Database"),
            ("rel", "participant", ":OutboxRelay"),
            ("ev", "participant", ":EvaluationHandler"),
            ("dev", "participant", ":DeviceSchedule"),
        ],
        "steps": [
            ("msg", "clk", "ses", "tick()", "sync"),
            ("msg", "ses", "db", "save ENDED + SessionEnded (tx)", "sync"),
            ("msg", "rel", "db", "pending events", "sync"),
            ("msg", "db", "rel", "SessionEnded", "reply"),
            ("msg", "rel", "ev", "handle(SessionEnded)", "sync"),
            ("msg", "ev", "ev", "evaluate()", "sync"),
            ("msg", "ev", "db", "records + RecordsEvaluated (tx)", "sync"),
            ("msg", "rel", "dev", "handle(SessionChanged)", "sync"),
        ],
    },
    {
        "file": "SDD10_Seq_Provisioning",
        "title": "Figure 10. Sequence Diagram: Provisioning of a Physical Master",
        "participants": [
            ("dev", "participant", ":Physical Master"),
            ("api", "participant", ":Backend (devices)"),
            ("web", "participant", ":Web panel (admin)"),
            ("mq", "participant", ":MQTT broker"),
        ],
        "steps": [
            ("msg", "dev", "dev", "key pair, CSR, pairing code", "sync"),
            ("msg", "dev", "api", "POST enrolments (serial, code, CSR)", "sync"),
            ("msg", "api", "dev", "202 pending", "reply"),
            ("msg", "web", "api", "POST /devices/claims (serial, code, room)", "sync"),
            ("msg", "api", "api", "verify code, sign CSR", "sync"),
            ("msg", "api", "mq", "retained schedule, config", "async"),
            ("msg", "api", "web", "device", "reply"),
            ("msg", "dev", "api", "POST poll (code)", "sync"),
            ("msg", "api", "dev", "certificate, CA, broker", "reply"),
            ("msg", "dev", "mq", "CONNECT (client certificate)", "sync"),
            ("msg", "mq", "dev", "retained messages", "reply"),
            ("msg", "dev", "mq", "status: READY", "async"),
            ("msg", "mq", "api", "status", "async"),
        ],
    },
]

for d in SEQUENCES:
    emit_sequence(d, "pkg_dyn")

write(sys.argv[1])
