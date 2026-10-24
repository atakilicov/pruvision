"""Top-level literal parameters of pruvision_enclosure.scad, for the drawing scripts."""

import ast
import re
from pathlib import Path

SCAD = Path(__file__).resolve().parent.parent / "pruvision_enclosure.scad"


def scad_params(path=SCAD):
    """Top-level `name = value;` assignments that are plain literals."""
    params = {}
    for line in path.read_text().splitlines():
        m = re.match(r"^(\w+)\s*=\s*(.+?);", line)
        if not m:
            continue
        try:
            params[m.group(1)] = ast.literal_eval(m.group(2).replace("true", "True").replace("false", "False"))
        except (ValueError, SyntaxError):
            pass
    return params
