"""Task 9: read-only check of the 7-day trial against Charles's REAL sheet.

  python tools/task9/trial_check.py --since 12/21/26 [--until 12/27/26]

Lists every row whose Applied date falls in the trial window, split into rows with a Link (logged by Job
Logger: it always writes the link) and rows without one (typed by hand, so a job the card missed or wasn't
used for). Then it looks for duplicates that slipped through: the same link twice, or the same company and
role twice across the WHOLE sheet, with at least one of the pair inside the window.

Compare "logged with a link" against "Jobs logged" minus "Undo used" on the setup page's Trial counts.
Only reads. The sheet ID comes from ~/.emailtracker/config.json ("sheet_real_id"), never from the repo.
Uses its own sign-in (setup/google_signin.py), none of the extension's code.
"""
import argparse
import json
import re
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "setup"))
from googleapiclient.discovery import build  # noqa: E402
from google_signin import get_credentials  # noqa: E402

TAB = "Applications"
HEADERS = {"company": "Company", "role": "Role", "date": "Applied", "link": "Link"}


def day(text: str):
    """MM/DD/YY or MM/DD/YYYY (what the sheet shows) to a date; None if it isn't one."""
    for fmt in ("%m/%d/%y", "%m/%d/%Y"):
        try:
            return datetime.strptime(text.strip(), fmt).date()
        except ValueError:
            pass
    return None


def norm(text: str) -> str:
    """Same idea as the extension's duplicate check: case, spaces and punctuation don't count."""
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


def link_key(url: str) -> str:
    """A link without its tracking part (?utm..., #...) and trailing slash."""
    return re.sub(r"[?#].*$", "", url.strip()).rstrip("/").lower()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--since", required=True, help="first trial day, MM/DD/YY")
    ap.add_argument("--until", help="last trial day, MM/DD/YY (default: today)")
    a = ap.parse_args()
    since = day(a.since)
    until = day(a.until) if a.until else datetime.now().date()
    if not since or not until:
        sys.exit("Dates must look like 12/21/26.")

    sid = json.loads((Path.home() / ".emailtracker" / "config.json").read_text())["sheet_real_id"]
    api = build("sheets", "v4", credentials=get_credentials()).spreadsheets()
    rows = api.values().get(spreadsheetId=sid, range=f"'{TAB}'!A1:Z").execute().get("values", [])
    head = rows[0]
    try:
        col = {k: head.index(h) for k, h in HEADERS.items()}
    except ValueError as e:
        sys.exit(f"Header not found: {e}. Header row is {head}")

    def cell(r, k):
        return r[col[k]].strip() if len(r) > col[k] else ""

    table = [(n, {k: cell(r, k) for k in HEADERS}) for n, r in enumerate(rows[1:], 2)]
    table = [(n, r) for n, r in table if r["company"] or r["role"] or r["link"]]
    window = [(n, r) for n, r in table if (d := day(r["date"])) and since <= d <= until]
    linked = [(n, r) for n, r in window if r["link"]]
    typed = [(n, r) for n, r in window if not r["link"]]

    print(f"Trial window {since:%m/%d/%y} to {until:%m/%d/%y}: {len(window)} rows")
    print(f"\nLogged by Job Logger (has a Link): {len(linked)}")
    for n, r in linked:
        print(f"  row {n}: {r['date']}  {r['company']} | {r['role']}")
    print(f"\nTyped by hand (no Link): {len(typed)}")
    for n, r in typed:
        print(f"  row {n}: {r['date']}  {r['company']} | {r['role']}")

    in_window = {n for n, _ in window}
    seen_link, seen_name, dups = {}, {}, []
    for n, r in table:
        for key, seen, by in ((link_key(r["link"]) if r["link"] else "", seen_link, "same link"),
                              (f"{norm(r['company'])}|{norm(r['role'])}" if r["company"] and r["role"] else "", seen_name, "same company and role")):
            if not key:
                continue
            if key in seen and (n in in_window or seen[key] in in_window):
                dups.append((seen[key], n, by))
            seen.setdefault(key, n)
    print(f"\nDuplicates touching the window: {len(dups)}")
    for first, second, by in dups:
        print(f"  rows {first} and {second}: {by}")


if __name__ == "__main__":
    main()
