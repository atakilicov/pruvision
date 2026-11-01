"""Shared parts of the Visual Paradigm spec writers (vpp_spec.py for the RAD,
sdd_vpp_spec.py for the SDD): the line buffer and the sequence diagram layout.

A sequence is a dict with "file", "title", "participants" [(id, kind, label)]
and "steps" (msg / loop / alt / opt / else / end / note / divider).
"""

SEQ_DIAGRAM = "InteractionDiagram"

lines = []


def emit(*cols):
    lines.append("\t".join(str(c).replace("\t", " ").replace("\n", "\\n") for c in cols))


def diagram_name(title):
    # "Figure 8. Sequence Diagram: X" -> "Figure 8 - Sequence Diagram: X"
    return title.replace(". ", " - ", 1) if title.startswith("Figure") else title


def write(path):
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")
    print(f"{len(lines)} spec lines -> {path}")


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


def emit_sequence(d, pkg):
    did = d["file"]
    emit("DIAGRAM", did, SEQ_DIAGRAM, diagram_name(d["title"]), pkg)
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
