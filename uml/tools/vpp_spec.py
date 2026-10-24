"""Write the Visual Paradigm builder spec (tab-separated) from model.py.

The VP plugin in uml/vp-plugin reads this file and creates every model
element and diagram shape at the coordinates computed here.

Usage: python3 uml/tools/vpp_spec.py OUTPUT.tsv
"""

import sys

import model as M

UC_DIAGRAM = "UseCaseDiagram"
CLASS_DIAGRAM = "ClassDiagram"
SEQ_DIAGRAM = "InteractionDiagram"
STATE_DIAGRAM = "StateDiagram"

lines = []


def emit(*cols):
    lines.append("\t".join(str(c).replace("\t", " ").replace("\n", "\\n") for c in cols))


def diagram_name(title):
    # "Figure 8. Sequence Diagram: X" -> "Figure 8 - Sequence Diagram: X"
    return title.replace(". ", " - ", 1) if title.startswith("Figure") else title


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

CHAR_W = 7
HEAD_Y = 30


def seq_layout(d):
    parts = [p[0] for p in d["participants"]]
    idx = {p: k for k, p in enumerate(parts)}
    widths = {p: max(110, len(label) * 8 + 24) for p, _, label in d["participants"]}
    # minimum distance between lifeline centres
    need = {}
    for s in d["steps"]:
        if s[0] != "msg":
            continue
        _, a, b, text, _ = s
        tw = len(text) * CHAR_W + 60
        if a == b:
            i = idx[a]
            if i + 1 < len(parts):
                need[(i, i + 1)] = max(need.get((i, i + 1), 0), tw + 20)
        else:
            i, j = sorted((idx[a], idx[b]))
            need[(i, j)] = max(need.get((i, j), 0), tw)
    xs = [80 + widths[parts[0]] // 2]
    for j in range(1, len(parts)):
        x = xs[j - 1] + max(170, (widths[parts[j - 1]] + widths[parts[j]]) // 2 + 40)
        for (a, b), w in need.items():
            if b == j:
                x = max(x, xs[a] + w)
        xs.append(x)
    return parts, idx, widths, xs


def covered_of(steps, start):
    """Lifelines touched by messages from the fragment opening at `start`."""
    depth, covered = 0, set()
    for s in steps[start:]:
        if s[0] in ("loop", "alt", "opt"):
            depth += 1
        elif s[0] == "end":
            depth -= 1
            if depth == 0:
                break
        elif s[0] == "msg":
            covered.update((s[1], s[2]))
    return covered


for d in M.SEQUENCES:
    did = d["file"]
    emit("DIAGRAM", did, SEQ_DIAGRAM, diagram_name(d["title"]), "pkg_dyn")
    parts, idx, widths, xs = seq_layout(d)

    # first pass: y positions for every step
    y = HEAD_Y + 90
    events = []  # (step, y)
    for s in d["steps"]:
        k = s[0]
        if k == "msg":
            y += 18
            events.append((s, y))
            y += 46 if s[1] == s[2] else 30
        elif k in ("loop", "alt", "opt"):
            y += 10
            events.append((s, y))
            y += 40
        elif k == "else":
            y += 6
            events.append((s, y))
            y += 30
        elif k == "end":
            y += 8
            events.append((s, y))
            y += 14
        elif k == "note":
            h = 22 + 16 * (s[2].count("\n") + 1)
            events.append((s, y, h))
            y += h + 18
        elif k == "divider":
            events.append((s, y))
            y += 50
    total_h = y + 40

    for p, kind, label in d["participants"]:
        w = widths[p]
        x = xs[idx[p]] - w // 2
        if kind == "actor":
            emit("LIFELINE", did, f"{did}_{p}", label, "actor", xs[idx[p]] - 15, HEAD_Y, 30, total_h - HEAD_Y)
        else:
            emit("LIFELINE", did, f"{did}_{p}", label, kind, x, HEAD_Y, w, total_h - HEAD_Y)

    # second pass: fragments, operands, messages, notes
    stack = []  # [frag_id, operand_id, x, w, y_start, operand list]
    frag_n = op_n = msg_n = note_n = 0
    pending = []  # (frag_id, operands[(id, guard, y0)], x, w, y0, parent_operand, covered)
    out_frag, out_msg = [], []

    for ei, ev in enumerate(events):
        s = ev[0]
        k = s[0]
        if k in ("loop", "alt", "opt"):
            frag_n += 1
            # locate the opening step by identity among steps
            start = next(n for n, st in enumerate(d["steps"]) if st is s)
            cov = covered_of(d["steps"], start)
            depth = len(stack)
            lo = min(xs[idx[p]] for p in cov)
            hi = max(xs[idx[p]] for p in cov)
            margin = 60 - 14 * depth
            fx, fw = lo - margin, (hi - lo) + 2 * margin
            # self messages need room on the right
            fw += 40 * (depth == 0)
            fid = f"{did}_frag{frag_n}"
            parent_op = stack[-1]["ops"][-1][0] if stack else ""
            op_n += 1
            stack.append({"id": fid, "op": k, "x": fx, "w": fw, "y": ev[1], "parent": parent_op,
                          "cov": cov, "ops": [(f"{did}_op{op_n}", s[1], ev[1])]})
        elif k == "else":
            op_n += 1
            stack[-1]["ops"].append((f"{did}_op{op_n}", s[1], ev[1]))
        elif k == "end":
            fr = stack.pop()
            fr["y_end"] = ev[1]
            out_frag.append(fr)
        elif k == "msg":
            msg_n += 1
            _, a, b, text, sort = s
            xa, xb = xs[idx[a]], xs[idx[b]]
            yy = ev[1]
            if a == b:
                pts = f"{xa},{yy};{xa + 40},{yy};{xa + 40},{yy + 22};{xa},{yy + 22}"
            else:
                pts = f"{xa},{yy};{xb},{yy}"
            operand = stack[-1]["ops"][-1][0] if stack else ""
            out_msg.append(("MSG", did, f"{did}_m{msg_n}", f"{did}_{a}", f"{did}_{b}", text, sort,
                            str(msg_n), operand, pts))
        elif k == "note":
            note_n += 1
            ps = s[1]
            lo = min(xs[idx[p]] for p in ps)
            hi = max(xs[idx[p]] for p in ps)
            nx = lo - 70
            nw = max(hi - lo + 140, max(len(l) for l in s[2].split("\n")) * CHAR_W + 30)
            out_msg.append(("NOTE", did, f"{did}_note{note_n}", s[2], nx, ev[1], nw, ev[2], ""))
        elif k == "divider":
            note_n += 1
            mid = (xs[0] + xs[-1]) // 2
            out_msg.append(("NOTE", did, f"{did}_note{note_n}", s[1], mid - 120, ev[1], 240, 32, ""))

    # fragments must exist (outer first) before operands, messages are placed after
    out_frag.sort(key=lambda fr: (fr["y"], -fr["w"]))
    for fr in out_frag:
        cov = ",".join(f"{did}_{p}" for p in sorted(fr["cov"], key=lambda p: idx[p]))
        emit("FRAG", did, fr["id"], fr["op"], fr["parent"], fr["x"], fr["y"], fr["w"], fr["y_end"] - fr["y"], cov)
        for n, (oid, guard, oy) in enumerate(fr["ops"]):
            oy_end = fr["ops"][n + 1][2] if n + 1 < len(fr["ops"]) else fr["y_end"]
            top = oy + (22 if n == 0 else 0)
            emit("OPERAND", did, oid, fr["id"], guard, fr["x"], top, fr["w"], oy_end - top)
    for row in out_msg:
        emit(*row)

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

with open(sys.argv[1], "w", encoding="utf-8") as fh:
    fh.write("\n".join(lines) + "\n")
print(f"{len(lines)} spec lines -> {sys.argv[1]}")
