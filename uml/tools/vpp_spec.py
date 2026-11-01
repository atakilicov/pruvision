"""Write the Visual Paradigm builder spec (tab-separated) from model.py.

The VP plugin in uml/vp-plugin reads this file and creates every model
element and diagram shape at the coordinates computed here.

Usage: python3 uml/tools/vpp_spec.py OUTPUT.tsv
"""

import sys

import model as M
from vpp_common import emit, diagram_name, emit_sequence, write

UC_DIAGRAM = "UseCaseDiagram"
CLASS_DIAGRAM = "ClassDiagram"
STATE_DIAGRAM = "StateDiagram"

# --------------------------------------------------------------------------
# Packages and shared model elements
# --------------------------------------------------------------------------

emit("PKG", "pkg_uc", "Use Case Model", "")
emit("PKG", "pkg_cls", "Analysis Object Model", "")
emit("PKG", "pkg_types", "Data Types", "pkg_cls")
emit("PKG", "pkg_dyn", "Dynamic Model", "")

for aid, name in M.ACTORS.items():
    emit("ACTOR", f"actor_{aid}", name, "pkg_uc")
emit("SYSTEM", "system", "PRUVISION Platform", "pkg_uc")
for uid, name in M.USE_CASES.items():
    emit("UC", uid, f"{uid[:2]}-{uid[2:]} {name}", "system")
for a, u in M.UC_LINKS:
    emit("ASSOC", f"ucl_{a}_{u}", f"actor_{a}", "", u, "", "")

for t in M.DATA_TYPES:
    emit("DATATYPE", t, t, "pkg_types")
for e, lits in M.ENUMERATIONS.items():
    emit("ENUM", e, e, "pkg_types", ",".join(lits))
for name, c in M.CLASSES.items():
    emit("CLASS", name, name, "1" if c.get("abstract") else "0", "pkg_cls")
for name, c in M.CLASSES.items():
    for an, at in c["attrs"]:
        emit("ATTR", name, an, at)
    for on, params in c["ops"]:
        emit("OP", name, on, ",".join(f"{p}:{t}" for p, t in params))
for name, c in M.CLASSES.items():
    if c.get("parent"):
        emit("GEN", f"gen_{name}", name, c["parent"])
for aid, a, ma, b, mb, label in M.ASSOCIATIONS:
    emit("ASSOC", aid, a, ma, b, mb, label)

# --------------------------------------------------------------------------
# Use case diagrams
# --------------------------------------------------------------------------

# Vertical order of use cases and actor anchor use cases (actor is placed
# level with the middle of its anchors).
UC_LAYOUT = {
    "01_UseCase_Student_Instructor": {
        "order": ["UC04", "UC05", "UC03", "UC02", "UC01", "UC06", "UC07", "UC08", "UC09", "UC10"],
        "anchor": {"Student": ["UC04", "UC01"], "Instructor": ["UC02", "UC10"]},
    },
    "02_UseCase_Institution_Admin": {
        "order": ["UC01", "UC11", "UC12", "UC14", "UC15", "UC16", "UC17", "UC13"],
        "anchor": {"InstitutionAdmin": ["UC01", "UC17"], "ExternalIS": ["UC13", "UC13"]},
    },
    "03_UseCase_Platform_Admin": {
        "order": ["UC18", "UC01", "UC19"],
        "anchor": {"SystemAdmin": ["UC18", "UC18"], "Superadmin": ["UC19", "UC19"]},
    },
}

for d in M.USE_CASE_DIAGRAMS:
    did = d["file"]
    lay = UC_LAYOUT[did]
    emit("DIAGRAM", did, UC_DIAGRAM, d["title"], "pkg_uc")
    uc_w, uc_h, gap, top = 340, 58, 22, 70
    sys_x, sys_y = 300, 30
    n = len(lay["order"])
    sys_h = top + n * (uc_h + gap) + 10
    emit("SHAPE", did, "system", sys_x, sys_y, uc_w + 80, sys_h, "", "")
    ys = {}
    for k, u in enumerate(lay["order"]):
        y = sys_y + top + k * (uc_h + gap)
        ys[u] = y
        emit("SHAPE", did, u, sys_x + 40, y, uc_w, uc_h, "system", "")
    for a in d["actors"]:
        lo, hi = lay["anchor"][a]
        cy = (ys[lo] + ys[hi] + uc_h) // 2
        emit("SHAPE", did, f"actor_{a}", 110, cy - 30, 30, 60, "", "")
    for a, u in M.UC_LINKS:
        if a in d["actors"] and u in d["use_cases"]:
            emit("CONN", did, f"ucl_{a}_{u}", f"actor_{a}", u, "")

# --------------------------------------------------------------------------
# Class diagrams
# --------------------------------------------------------------------------

NOTE_POS = {
    "Fig06_Class_Institutional_Academic": (20, 40, 300, 70),
}

CLASS_POS = {
    "Fig06_Class_Institutional_Academic": {
        "UserAccount": (400, 30),
        "Enrollment": (840, 30),
        "DataImportJob": (20, 260),
        "InstitutionalMembership": (400, 260),
        "Course": (840, 300),
        "Institution": (400, 520),
        "Room": (20, 580),
    },
    "Fig07_Class_Attendance_Master": {
        "Course": (40, 60),
        "AttendanceSession": (380, 60),
        "AttendancePolicy": (760, 20),
        "VerificationWindow": (760, 220),
        "AttendanceRecord": (760, 440),
        "AttendanceEvidence": (1160, 260),
        "AttendanceReview": (1160, 600),
        "UserAccount": (380, 470),
        "AttendanceMaster": (40, 330),
        "PhysicalMaster": (20, 640),
        "MobileMaster": (250, 640),
    },
}


def class_size(name, subset=None):
    c = M.CLASSES[name]
    attrs, ops = c["attrs"], c["ops"]
    if subset:
        attrs = [a for a in attrs if a[0] in subset[0]]
        ops = [o for o in ops if o[0] in subset[1]]
    longest = max([len(name) + 2] + [len(a) + len(t) + 4 for a, t in attrs] +
                  [len(o) + 4 + sum(len(p) + len(t) + 4 for p, t in ps) for o, ps in ops])
    return max(150, longest * 7 + 16), 30 + 14 * (len(attrs) + len(ops))


for d in M.CLASS_DIAGRAMS:
    did = d["file"]
    emit("DIAGRAM", did, CLASS_DIAGRAM, diagram_name(d["title"]), "pkg_cls")
    for name in d["classes"]:
        x, y = CLASS_POS[did][name]
        w, h = class_size(name, d.get("member_subset", {}).get(name))
        emit("SHAPE", did, name, x, y, w, h, "", "")
    for name, (keep_a, keep_o) in d.get("member_subset", {}).items():
        c = M.CLASSES[name]
        hide_a = [a for a, _ in c["attrs"] if a not in keep_a]
        hide_o = [o for o, _ in c["ops"] if o not in keep_o]
        emit("HIDE", did, name, ",".join(hide_a), ",".join(hide_o))
    for aid in d["associations"]:
        a = next(x for x in M.ASSOCIATIONS if x[0] == aid)
        emit("CONN", did, aid, a[1], a[3], "")
    for name, c in M.CLASSES.items():
        if c.get("parent") and name in d["classes"] and c["parent"] in d["classes"]:
            emit("CONN", did, f"gen_{name}", c["parent"], name, "")
    for k, (target, text) in enumerate(d.get("notes", [])):
        nx, ny, nw, nh = NOTE_POS[did]
        emit("NOTE", did, f"note_{did}_{k}", text.replace("\n", " "), nx, ny, nw, nh, target)

# --------------------------------------------------------------------------
# Sequence diagrams
# --------------------------------------------------------------------------

for d in M.SEQUENCES:
    emit_sequence(d, "pkg_dyn")

# --------------------------------------------------------------------------
# State machine diagrams
# --------------------------------------------------------------------------

STATE_POS = {
    "Fig11_SM_Attendance_Record": {
        "[*]i": (340, 20),
        "PENDING": (200, 90, 300, 70),
        "VERIFIED": (20, 440, 220, 60),
        "REVIEW_REQUIRED": (620, 260, 260, 70),
        "MANUALLY_APPROVED": (540, 520, 240, 70),
        "REJECTED": (1050, 520, 220, 70),
        "[*]f": (640, 760),
    },
    "Fig12_SM_Physical_Master": {
        "[*]i": (590, 20),
        "Provisioning": (460, 80, 280, 72),
        "Connecting": (460, 220, 280, 72),
        "ConfigSync": (460, 360, 300, 72),
        "Ready": (460, 500, 220, 72),
        "Broadcasting": (60, 500, 240, 72),
        "OfflineOperation": (60, 720, 280, 90),
        "SafeHold": (900, 720, 260, 90),
        "[*]f": (900, 524),
    },
}

STATE_POINTS = {
    "Fig12_SM_Physical_Master": {
        ("Ready", "Broadcasting"): "460,520;300,520",
        ("Broadcasting", "Ready"): "300,552;460,552",
        ("Connecting", "SafeHold"): "740,240;980,240;980,720",
        ("SafeHold", "Connecting"): "1100,720;1100,270;740,270",
        ("ConfigSync", "SafeHold"): "760,400;1040,400;1040,720",
        ("OfflineOperation", "ConfigSync"): "120,720;120,400;460,400",
        ("OfflineOperation", "SafeHold"): "340,765;900,765",
        ("Ready", "OfflineOperation"): "520,572;520,650;300,650;300,720",
        ("Broadcasting", "OfflineOperation"): "180,572;180,720",
        ("Ready", "[*]f"): "680,536;900,536",
    },
}

for d in M.STATE_MACHINES:
    did = d["file"]
    emit("DIAGRAM", did, STATE_DIAGRAM, diagram_name(d["title"]), "pkg_dyn")
    pos = STATE_POS[did]
    ix, iy = pos["[*]i"]
    emit("INITIAL", did, f"{did}_init", ix, iy)
    fx, fy = pos["[*]f"]
    emit("FINAL", did, f"{did}_final", fx, fy)
    for sid, label, acts in d["states"]:
        x, y, w, h = pos[sid]
        entry = "; ".join(a.split(" / ", 1)[1] for a in acts if a.startswith("entry"))
        do = "; ".join(a.split(" / ", 1)[1] for a in acts if a.startswith("do"))
        emit("STATE", did, f"{did}_{sid}", label, "", x, y, w, h, entry, do, "")
    points = STATE_POINTS.get(did, {})
    for n, (src, dst, trig, guard, eff) in enumerate(d["transitions"], 1):
        label = trig + (f" [{guard}]" if guard else "") + (f" / {eff}" if eff else "")
        a = f"{did}_init" if src == "[*]" else f"{did}_{src}"
        b = f"{did}_final" if dst == "[*]" else f"{did}_{dst}"
        key = (src, "[*]f" if dst == "[*]" else dst)
        emit("TRANS", did, f"{did}_t{n}", a, b, label, points.get(key, ""))

write(sys.argv[1])
