"""Read-only proof for task 5: snapshot the whole tracker copy, and compare two snapshots cell by cell.

  python setup/sheet_diff.py snap NAME        save every tab's cells (contents incl. formulas, formats, rules)
  python setup/sheet_diff.py diff NAME1 NAME2 list every cell or tab property that differs

Snapshots go to ~/.emailtracker/data/task5/ (outside the repo). Uses its own sign-in (google_signin.py), none
of the extension's code, so it checks the extension instead of trusting it. Refuses any sheet but the copy.
"""
import json
import sys
from pathlib import Path

from google.auth.transport.requests import AuthorizedSession

from google_signin import get_credentials

OUT = Path.home() / ".emailtracker" / "data" / "task5"
CFG = json.loads((Path.home() / ".emailtracker" / "config.json").read_text())


def col(i: int) -> str:
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def snap(name: str) -> None:
    # A plain HTTPS session: the whole-sheet answer is large and very repetitive (999 rows of the same formats),
    # which the default client (httplib2) mistakes for a compression bomb and refuses.
    session = AuthorizedSession(get_credentials())
    res = session.get(f"https://sheets.googleapis.com/v4/spreadsheets/{CFG['sheet_copy_id']}", params={
        "includeGridData": "true", "fields": (
            "sheets(properties(title,gridProperties),conditionalFormats,protectedRanges,"
            "data(startRow,startColumn,rowData(values(userEnteredValue,userEnteredFormat,dataValidation))))")})
    res.raise_for_status()
    got = res.json()
    cells, props = {}, {}
    for s in got["sheets"]:
        title = s["properties"]["title"]
        props[title] = {"grid": s["properties"].get("gridProperties"), "cf": s.get("conditionalFormats"),
                        "protected": s.get("protectedRanges")}
        for d in s.get("data", []):
            for r, row in enumerate(d.get("rowData", []), d.get("startRow", 0)):
                for c, v in enumerate(row.get("values", []), d.get("startColumn", 0)):
                    if v:
                        cells[f"{title}!{col(c)}{r + 1}"] = v
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{name}.json").write_text(json.dumps({"cells": cells, "props": props}))
    print(f"snapshot {name}: {len(cells)} cells with content, format or rule, {len(props)} tabs")


def diff(a: str, b: str) -> None:
    A = json.loads((OUT / f"{a}.json").read_text())
    B = json.loads((OUT / f"{b}.json").read_text())
    changed = []
    for key in sorted(set(A["cells"]) | set(B["cells"])):
        x, y = A["cells"].get(key, {}), B["cells"].get(key, {})
        for part in sorted(set(x) | set(y)):
            if x.get(part) != y.get(part):
                changed.append(f"  {key} {part}: {json.dumps(x.get(part))} -> {json.dumps(y.get(part))}")
    for tab in sorted(set(A["props"]) | set(B["props"])):
        if A["props"].get(tab) != B["props"].get(tab):
            changed.append(f"  tab {tab!r} properties changed")
    print(f"diff {a} -> {b}: {len(changed)} difference(s)")
    print("\n".join(changed))


if __name__ == "__main__":
    {"snap": lambda: snap(sys.argv[2]), "diff": lambda: diff(sys.argv[2], sys.argv[3])}[sys.argv[1]]()
