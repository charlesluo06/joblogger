"""Task 8: add the Link column to Charles's REAL sheet, the same way as on tracker-copy (column I, header "Link").

  python tools/task8/add_link_column.py --check          read only: tabs, column count, H and I headers, anything in I
  python tools/task8/add_link_column.py --yes            add it (Charles asked for this, 2026-12-20)

The sheet ID comes from ~/.emailtracker/config.json ("sheet_real_id"), never from the repo.
Adding a column at the end makes Sheets copy the last column (H, the Emailed checkboxes) into it: rule, FALSE
values and format. So after writing I1 = "Link", the copied checkbox rule and values in I2 down are removed,
exactly as on the copy. Refuses to run if column I already holds anything.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "setup"))
from googleapiclient.discovery import build  # noqa: E402
from google_signin import get_credentials  # noqa: E402

TAB = "Applications"
cfg = json.loads((Path.home() / ".emailtracker" / "config.json").read_text())
SID = cfg["sheet_real_id"]
api = build("sheets", "v4", credentials=get_credentials()).spreadsheets()


def tab_props():
    meta = api.get(spreadsheetId=SID, fields="properties.title,sheets(properties(sheetId,title,gridProperties))").execute()
    print("sheet:", meta["properties"]["title"], "| tabs:", [s["properties"]["title"] for s in meta["sheets"]])
    return next(s["properties"] for s in meta["sheets"] if s["properties"]["title"] == TAB)


def column_i_report(rows):
    """Every cell in column I that holds a value or a rule (beyond the header)."""
    if tab_props()["gridProperties"]["columnCount"] < 9:
        return []
    grid = api.get(spreadsheetId=SID, ranges=[f"'{TAB}'!I1:I{rows}"], includeGridData=True,
                   fields="sheets.data.rowData.values(formattedValue,dataValidation)").execute()
    found = []
    for r, row in enumerate(grid["sheets"][0]["data"][0].get("rowData", []), 1):
        c = (row.get("values") or [{}])[0]
        if c.get("formattedValue") or c.get("dataValidation"):
            found.append((r, c.get("formattedValue"), c.get("dataValidation", {}).get("condition", {}).get("type")))
    return found


tab = tab_props()
cols, rows = tab["gridProperties"]["columnCount"], tab["gridProperties"]["rowCount"]
head = api.values().get(spreadsheetId=SID, range=f"'{TAB}'!A1:Z1").execute().get("values", [[]])[0]
print(f"columns in grid: {cols}, rows: {rows}")
print("header:", {chr(65 + i): h for i, h in enumerate(head)})
before = column_i_report(rows)
print("column I cells with a value or rule:", before[:10], f"({len(before)} total)")

if "--check" in sys.argv or "--yes" not in sys.argv:
    sys.exit()
if before:
    sys.exit("column I already holds something; not changing it")

if cols < 9:
    api.batchUpdate(spreadsheetId=SID, body={"requests": [{"appendDimension": {
        "sheetId": tab["sheetId"], "dimension": "COLUMNS", "length": 9 - cols}}]}).execute()
    print("added", 9 - cols, "column(s)")
api.values().update(spreadsheetId=SID, range=f"'{TAB}'!I1", valueInputOption="RAW", body={"values": [["Link"]]}).execute()
print("wrote I1 = Link")
rng = {"sheetId": tab["sheetId"], "startRowIndex": 1, "endRowIndex": rows, "startColumnIndex": 8, "endColumnIndex": 9}
api.batchUpdate(spreadsheetId=SID, body={"requests": [
    {"setDataValidation": {"range": rng}},  # no rule given = copied checkbox rule removed
    {"repeatCell": {"range": rng, "cell": {}, "fields": "userEnteredValue"}},  # copied FALSE values removed
]}).execute()
print(f"cleared copied checkboxes in I2:I{rows}")
print("column I cells with a value or rule now:", column_i_report(rows))
