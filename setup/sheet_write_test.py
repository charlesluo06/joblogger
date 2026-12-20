"""Write-permission check on the COPY only: writes one word to an empty scratch cell, reads it back, clears it."""
import json
from pathlib import Path
from googleapiclient.discovery import build
from google_signin import get_credentials

cfg = json.loads((Path.home() / ".emailtracker" / "config.json").read_text())
sid, cell = cfg["sheet_copy_id"], "'Dashboard'!Z1000"
vals = build("sheets", "v4", credentials=get_credentials()).spreadsheets().values()
before = vals.get(spreadsheetId=sid, range=cell).execute().get("values")
print("cell before:", before)
if before:
    raise SystemExit("Scratch cell is not empty; stopping without writing.")
vals.update(spreadsheetId=sid, range=cell, valueInputOption="RAW", body={"values": [["write-test"]]}).execute()
print("cell after write:", vals.get(spreadsheetId=sid, range=cell).execute().get("values"))
vals.clear(spreadsheetId=sid, range=cell, body={}).execute()
print("cell after clear:", vals.get(spreadsheetId=sid, range=cell).execute().get("values"))
