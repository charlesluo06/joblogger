"""Read-only check: list tab names and the header row (row 1) of the tracker copy.
Prints no data rows. The sheet ID lives in ~/.emailtracker/config.json, not the repo."""
import json
from pathlib import Path

from googleapiclient.discovery import build

from google_signin import get_credentials

cfg = json.loads((Path.home() / ".emailtracker" / "config.json").read_text())
sheets = build("sheets", "v4", credentials=get_credentials())
meta = sheets.spreadsheets().get(spreadsheetId=cfg["sheet_copy_id"],
                                 fields="properties.title,sheets.properties").execute()
print("Spreadsheet title:", meta["properties"]["title"])
for s in meta["sheets"]:
    p = s["properties"]
    print(f"Tab: {p['title']!r} ({p['gridProperties']['rowCount']} rows x {p['gridProperties']['columnCount']} cols)")
first = meta["sheets"][0]["properties"]["title"]
row = sheets.spreadsheets().values().get(spreadsheetId=cfg["sheet_copy_id"],
                                         range=f"'{first}'!1:1").execute()
print("Header row:", row.get("values", [[]])[0])
