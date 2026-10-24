"""Generate PlantUML sources and a single XMI 2.1 model from model.py.

Usage: python3 uml/tools/generate.py
Outputs (relative to uml/):
  puml/*.puml                  one file per diagram (VPasCode / PlantUML)
  RAD_22COMP1035_UML.xmi       whole model for Visual Paradigm Desktop import
"""

import os
import re
from xml.sax.saxutils import escape, quoteattr

import model as M

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUML_DIR = os.path.join(ROOT, "puml")
XMI_PATH = os.path.join(ROOT, "RAD_22COMP1035_UML.xmi")

STYLE = """skinparam shadowing false
skinparam monochrome true
skinparam defaultFontName Helvetica
skinparam defaultFontSize 13
skinparam roundcorner 6
skinparam classAttributeIconSize 0
skinparam packageStyle rectangle
skinparam sequenceMessageAlign left
hide circle"""


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


# --------------------------------------------------------------------------
# PlantUML
# --------------------------------------------------------------------------

def puml_use_case(d):
    out = ["@startuml " + d["file"], STYLE, "left to right direction", ""]
    for a in d["actors"]:
        out.append(f'actor "{M.ACTORS[a]}" as {a}')
    out.append('rectangle "PRUVISION Platform" {')
    for u in d["use_cases"]:
        out.append(f'  usecase "{u[:2]}-{u[2:]}\\n{M.USE_CASES[u]}" as {u}')
    out.append("}")
    for a, u in M.UC_LINKS:
        if a in d["actors"] and u in d["use_cases"]:
            out.append(f"{a} -- {u}")
    out.append("@enduml\n")
    return "\n".join(out)


def puml_class(d):
    out = ["@startuml " + d["file"], STYLE, "skinparam linetype ortho",
           "left to right direction", "hide empty members", ""]
    subset = d.get("member_subset", {})
    for name in d["classes"]:
        c = M.CLASSES[name]
        attrs, ops = c["attrs"], c["ops"]
        if name in subset:
            keep_a, keep_o = subset[name]
            attrs = [a for a in attrs if a[0] in keep_a]
            ops = [o for o in ops if o[0] in keep_o]
        kind = "abstract class" if c.get("abstract") else "class"
        out.append(f"{kind} {name} {{")
        for an, at in attrs:
            out.append(f"  +{an}: {at}")
        out.append("  --")
        for on, params in ops:
            ps = ", ".join(f"{p}: {t}" for p, t in params)
            out.append(f"  +{on}({ps})")
        out.append("}")
    out.append("")
    assoc = {a[0]: a for a in M.ASSOCIATIONS}
    for aid in d["associations"]:
        _, a, ma, b, mb, label = assoc[aid]
        out.append(f'{a} "{ma}" -- "{mb}" {b} : {label}')
    for name, c in M.CLASSES.items():
        if c.get("parent") and name in d["classes"] and c["parent"] in d["classes"]:
            out.append(f"{c['parent']} <|-- {name}")
    for target, text in d.get("notes", []):
        out.append(f"note bottom of {target}")
        out.extend("  " + line for line in text.split("\n"))
        out.append("end note")
    out.append("@enduml\n")
    return "\n".join(out)


ARROWS = {"sync": "->", "async": "->>", "reply": "-->"}


def puml_sequence(d):
    out = ["@startuml " + d["file"], STYLE, "autonumber", ""]
    for pid, kind, label in d["participants"]:
        out.append(f'{kind} "{label}" as {pid}')
    out.append("")
    for s in d["steps"]:
        k = s[0]
        if k == "msg":
            _, src, dst, text, sort = s
            out.append(f"{src} {ARROWS[sort]} {dst}: {text}")
        elif k in ("loop", "alt", "opt"):
            out.append(f"{k} {s[1]}")
        elif k == "else":
            out.append(f"else {s[1]}")
        elif k == "end":
            out.append("end")
        elif k == "note":
            parts = s[1]
            over = parts[0] if len(parts) == 1 else f"{parts[0]}, {parts[-1]}"
            out.append(f"note over {over}")
            out.extend("  " + line for line in s[2].split("\n"))
            out.append("end note")
        elif k == "divider":
            out.append(f"== {s[1]} ==")
    out.append("@enduml\n")
    return "\n".join(out)


def transition_label(trigger, guard, effect):
    label = trigger
    if guard:
        label += f" [{guard}]"
    if effect:
        label += f" / {effect}"
    return label


def puml_state(d):
    out = ["@startuml " + d["file"], STYLE, ""]
    for sid, label, acts in d["states"]:
        out.append(f'state "{label}" as {sid}')
        for act in acts:
            out.append(f"{sid} : {act}")
    out.append("")
    for src, dst, trig, guard, eff in d["transitions"]:
        label = transition_label(trig, guard, eff)
        out.append(f"{src} --> {dst} : {label}")
    out.append("@enduml\n")
    return "\n".join(out)


# --------------------------------------------------------------------------
# XMI 2.1 (UML 2.1), the format Visual Paradigm imports via
# File > Import > XMI.
# --------------------------------------------------------------------------

def xid(*parts):
    return "_" + "_".join(re.sub(r"[^A-Za-z0-9]", "", str(p)) for p in parts)


class X:
    def __init__(self):
        self.lines = []
        self.depth = 0

    def open(self, tag, **attrs):
        self.lines.append("  " * self.depth + f"<{tag}{self._a(attrs)}>")
        self.depth += 1

    def close(self, tag):
        self.depth -= 1
        self.lines.append("  " * self.depth + f"</{tag}>")

    def leaf(self, tag, **attrs):
        self.lines.append("  " * self.depth + f"<{tag}{self._a(attrs)}/>")

    def text(self, tag, value):
        self.lines.append("  " * self.depth + f"<{tag}>{escape(value)}</{tag}>")

    @staticmethod
    def _a(attrs):
        s = ""
        for k, v in attrs.items():
            if v is None:
                continue
            k = k.replace("xmi_", "xmi:").rstrip("_")
            s += f" {k}={quoteattr(str(v))}"
        return s


def opaque(x, tag, eid, body, xtype="uml:OpaqueExpression"):
    x.open(tag, xmi_type=xtype, xmi_id=eid)
    x.text("body", body)
    x.close(tag)


def mult(x, owner_id, m):
    lo, _, hi = m.partition("..")
    hi = hi or lo
    lo = "0" if lo == "*" else lo
    x.leaf("lowerValue", xmi_type="uml:LiteralInteger", xmi_id=owner_id + "_lo", value=lo)
    x.leaf("upperValue", xmi_type="uml:LiteralUnlimitedNatural", xmi_id=owner_id + "_hi", value=hi)


def xmi_use_cases(x):
    x.open("packagedElement", xmi_type="uml:Package", xmi_id=xid("pkg", "usecase"), name="Use Case Model")
    for aid, name in M.ACTORS.items():
        x.leaf("packagedElement", xmi_type="uml:Actor", xmi_id=xid("actor", aid), name=name)
    for uid, name in M.USE_CASES.items():
        x.leaf("packagedElement", xmi_type="uml:UseCase", xmi_id=xid("uc", uid),
               name=f"{uid[:2]}-{uid[2:]} {name}")
    for a, u in M.UC_LINKS:
        asid = xid("ucassoc", a, u)
        ea, eu = asid + "_a", asid + "_u"
        x.open("packagedElement", xmi_type="uml:Association", xmi_id=asid, memberEnd=f"{ea} {eu}")
        x.leaf("ownedEnd", xmi_type="uml:Property", xmi_id=ea, type=xid("actor", a), association=asid)
        x.leaf("ownedEnd", xmi_type="uml:Property", xmi_id=eu, type=xid("uc", u), association=asid)
        x.close("packagedElement")
    x.close("packagedElement")


def type_id(t):
    if t in M.PRIMITIVES:
        return xid("prim", t)
    if t in M.DATA_TYPES:
        return xid("dt", t)
    if t in M.ENUMERATIONS:
        return xid("enum", t)
    if t in M.CLASSES:
        return xid("cls", t)
    raise KeyError(t)


def xmi_types(x):
    x.open("packagedElement", xmi_type="uml:Package", xmi_id=xid("pkg", "types"), name="Data Types")
    for p in M.PRIMITIVES:
        x.leaf("packagedElement", xmi_type="uml:PrimitiveType", xmi_id=xid("prim", p), name=p)
    for d in M.DATA_TYPES:
        x.leaf("packagedElement", xmi_type="uml:DataType", xmi_id=xid("dt", d), name=d)
    for e, lits in M.ENUMERATIONS.items():
        eid = xid("enum", e)
        if not lits:
            x.leaf("packagedElement", xmi_type="uml:Enumeration", xmi_id=eid, name=e)
            continue
        x.open("packagedElement", xmi_type="uml:Enumeration", xmi_id=eid, name=e)
        for lit in lits:
            x.leaf("ownedLiteral", xmi_type="uml:EnumerationLiteral", xmi_id=xid("lit", e, lit), name=lit)
        x.close("packagedElement")
    x.close("packagedElement")


def xmi_classes(x):
    x.open("packagedElement", xmi_type="uml:Package", xmi_id=xid("pkg", "analysis"), name="Analysis Object Model")
    # navigable association ends are owned by the association (analysis level)
    for name, c in M.CLASSES.items():
        cid = xid("cls", name)
        x.open("packagedElement", xmi_type="uml:Class", xmi_id=cid, name=name,
               isAbstract="true" if c.get("abstract") else None)
        if c.get("parent"):
            x.leaf("generalization", xmi_type="uml:Generalization",
                   xmi_id=xid("gen", name), general=xid("cls", c["parent"]))
        for an, at in c["attrs"]:
            x.leaf("ownedAttribute", xmi_type="uml:Property", xmi_id=xid("attr", name, an),
                   name=an, visibility="public", type=type_id(at))
        for on, params in c["ops"]:
            oid = xid("op", name, on)
            if not params:
                x.leaf("ownedOperation", xmi_type="uml:Operation", xmi_id=oid, name=on, visibility="public")
                continue
            x.open("ownedOperation", xmi_type="uml:Operation", xmi_id=oid, name=on, visibility="public")
            for pn, pt in params:
                x.leaf("ownedParameter", xmi_type="uml:Parameter", xmi_id=xid("param", name, on, pn),
                       name=pn, direction="in", type=type_id(pt))
            x.close("ownedOperation")
        x.close("packagedElement")
    for aid, a, ma, b, mb, label in M.ASSOCIATIONS:
        asid = xid("assoc", aid)
        ea, eb = asid + "_a", asid + "_b"
        x.open("packagedElement", xmi_type="uml:Association", xmi_id=asid, name=label,
               memberEnd=f"{ea} {eb}")
        # Multiplicity of an end describes how many instances of its type
        # relate to one instance at the opposite end.
        x.open("ownedEnd", xmi_type="uml:Property", xmi_id=ea, type=xid("cls", a), association=asid)
        mult(x, ea, ma)
        x.close("ownedEnd")
        x.open("ownedEnd", xmi_type="uml:Property", xmi_id=eb, type=xid("cls", b), association=asid)
        mult(x, eb, mb)
        x.close("ownedEnd")
        x.close("packagedElement")
    x.close("packagedElement")


SORTS = {"sync": "synchCall", "async": "asynchSignal", "reply": "reply"}


def xmi_sequence(x, d):
    iid = xid("int", d["file"])
    x.open("packagedElement", xmi_type="uml:Interaction", xmi_id=iid, name=d["title"].split(": ", 1)[1])
    x.open("ownedComment", xmi_type="uml:Comment", xmi_id=iid + "_doc")
    x.text("body", f"{d['title']} ({d['scenario']})")
    x.close("ownedComment")
    lifelines = {pid: xid("ll", d["file"], pid) for pid, _, _ in d["participants"]}
    all_ll = " ".join(lifelines.values())
    for pid, _, label in d["participants"]:
        x.leaf("lifeline", xmi_type="uml:Lifeline", xmi_id=lifelines[pid], name=label)

    messages = []
    n_msg = n_frag = n_note = 0
    open_frags = []  # stack of tags currently open: "fragment" or "operand"

    def open_operand(guard):
        nonlocal n_frag
        n_frag += 1
        opid = xid("opd", d["file"], n_frag)
        x.open("operand", xmi_type="uml:InteractionOperand", xmi_id=opid)
        if guard:
            x.open("guard", xmi_type="uml:InteractionConstraint", xmi_id=opid + "_g")
            opaque(x, "specification", opid + "_gs", guard)
            x.close("guard")

    for s in d["steps"]:
        k = s[0]
        if k == "msg":
            n_msg += 1
            _, src, dst, text, sort = s
            mid = xid("msg", d["file"], n_msg)
            x.leaf("fragment", xmi_type="uml:MessageOccurrenceSpecification",
                   xmi_id=mid + "_s", covered=lifelines[src], message=mid)
            x.leaf("fragment", xmi_type="uml:MessageOccurrenceSpecification",
                   xmi_id=mid + "_r", covered=lifelines[dst], message=mid)
            messages.append((mid, f"{n_msg}: {text}", SORTS[sort]))
        elif k in ("loop", "alt", "opt"):
            n_frag += 1
            x.open("fragment", xmi_type="uml:CombinedFragment", xmi_id=xid("cf", d["file"], n_frag),
                   interactionOperator=k, covered=all_ll)
            open_operand(s[1])
        elif k == "else":
            x.close("operand")
            open_operand(s[1])
        elif k == "end":
            x.close("operand")
            x.close("fragment")
        elif k in ("note", "divider"):
            n_note += 1
            body = s[2] if k == "note" else f"== {s[1]} =="
            x.open("ownedComment", xmi_type="uml:Comment", xmi_id=xid("note", d["file"], n_note),
                   annotatedElement=" ".join(lifelines[p] for p in s[1]) if k == "note" else iid)
            x.text("body", body.replace("\n", " "))
            x.close("ownedComment")
    for mid, name, sort in messages:
        x.leaf("message", xmi_type="uml:Message", xmi_id=mid, name=name, messageSort=sort,
               sendEvent=mid + "_s", receiveEvent=mid + "_r")
    x.close("packagedElement")


def xmi_state_machine(x, d):
    smid = xid("sm", d["file"])
    x.open("packagedElement", xmi_type="uml:StateMachine", xmi_id=smid,
           name=d["title"].split(": ", 1)[1])
    x.open("ownedComment", xmi_type="uml:Comment", xmi_id=smid + "_doc",
           annotatedElement=xid("cls", d["context"]))
    x.text("body", f"{d['title']}. Context: {d['context']} ({d['scenario']})")
    x.close("ownedComment")
    rid = smid + "_region"
    x.open("region", xmi_type="uml:Region", xmi_id=rid, name="main")
    init, final = rid + "_initial", rid + "_final"
    x.leaf("subvertex", xmi_type="uml:Pseudostate", xmi_id=init, kind="initial", name="Initial")
    for sid, label, acts in d["states"]:
        stid = xid("st", d["file"], sid)
        if not acts:
            x.leaf("subvertex", xmi_type="uml:State", xmi_id=stid, name=label)
            continue
        x.open("subvertex", xmi_type="uml:State", xmi_id=stid, name=label)
        for i, act in enumerate(acts):
            kind, _, body = act.partition(" / ")
            tag = {"entry": "entry", "do": "doActivity", "exit": "exit"}[kind]
            opaque(x, tag, f"{stid}_{tag}{i}", body, xtype="uml:OpaqueBehavior")
        x.close("subvertex")
    x.leaf("subvertex", xmi_type="uml:FinalState", xmi_id=final, name="Final")

    def vid(s, end):
        if s == "[*]":
            return init if end == "src" else final
        return xid("st", d["file"], s)

    for i, (src, dst, trig, guard, eff) in enumerate(d["transitions"], 1):
        tid = xid("tr", d["file"], i)
        x.open("transition", xmi_type="uml:Transition", xmi_id=tid, kind="external",
               name=transition_label(trig, guard, eff),
               source=vid(src, "src"), target=vid(dst, "dst"),
               guard=tid + "_guard" if guard else None)
        if guard:
            x.open("ownedRule", xmi_type="uml:Constraint", xmi_id=tid + "_guard")
            opaque(x, "specification", tid + "_gs", guard)
            x.close("ownedRule")
        if trig:
            x.leaf("trigger", xmi_type="uml:Trigger", xmi_id=tid + "_trig", name=trig)
        if eff:
            opaque(x, "effect", tid + "_eff", eff, xtype="uml:OpaqueBehavior")
        x.close("transition")
    x.close("region")
    x.close("packagedElement")


def build_xmi():
    x = X()
    x.lines.append('<?xml version="1.0" encoding="UTF-8"?>')
    x.open("xmi:XMI", **{"xmi:version": "2.1",
                         "xmlns:xmi": "http://schema.omg.org/spec/XMI/2.1",
                         "xmlns:uml": "http://schema.omg.org/spec/UML/2.1"})
    x.leaf("xmi:Documentation", exporter="PRUVISION RAD generator", exporterVersion="1.0")
    x.open("uml:Model", xmi_id=xid("model", "PRUVISION"), name="PRUVISION")
    xmi_types(x)
    xmi_use_cases(x)
    xmi_classes(x)
    x.open("packagedElement", xmi_type="uml:Package", xmi_id=xid("pkg", "dynamic"), name="Dynamic Model")
    for d in M.SEQUENCES:
        xmi_sequence(x, d)
    for d in M.STATE_MACHINES:
        xmi_state_machine(x, d)
    x.close("packagedElement")
    x.close("uml:Model")
    x.close("xmi:XMI")
    return "\n".join(x.lines) + "\n"


def main():
    files = []
    for d in M.USE_CASE_DIAGRAMS:
        files.append((d["file"], puml_use_case(d)))
    for d in M.CLASS_DIAGRAMS:
        files.append((d["file"], puml_class(d)))
    for d in M.SEQUENCES:
        files.append((d["file"], puml_sequence(d)))
    for d in M.STATE_MACHINES:
        files.append((d["file"], puml_state(d)))
    for name, text in files:
        write(os.path.join(PUML_DIR, name + ".puml"), text)
    write(XMI_PATH, build_xmi())
    print(f"{len(files)} PlantUML files -> {PUML_DIR}")
    print(f"XMI -> {XMI_PATH}")


if __name__ == "__main__":
    main()
