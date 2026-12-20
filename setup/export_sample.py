"""Export a labeling sample of inbox mail to LOCAL CSVs, appending to what is already there.

Output goes to ~/.emailtracker/data (outside the repo and OneDrive):
  emails.csv   id, date, from, subject, body   <- what you read while labeling
  sources.csv  id, source                       <- 'random' or 'keyword:<group>', kept apart so it
                                                   does not hint at the answer while labeling
Emails already in emails.csv are never exported again. Settings below (WINDOW, N_RANDOM,
N_PER_KEYWORD_GROUP) are those of the latest batch; fixed seed, so a rerun picks the same emails.
Real email text is never written inside the repo.
"""
import base64
import csv
import random
import re
import time
from html import unescape
from pathlib import Path

from googleapiclient.discovery import build
from googleapiclient.errors import HttpError

from google_signin import get_credentials

SEED = 42
# Batch 2: days 61 to 180. (Batch 1 used "in:inbox newer_than:60d", 100 random + 25 per group.)
WINDOW = "in:inbox newer_than:180d older_than:60d"
N_RANDOM = 20
N_PER_KEYWORD_GROUP = {"application received": 20, "rejection": 15, "OA invite": 15, "interview invite": 30}
BODY_LIMIT = 3000  # characters kept per email
OUT_DIR = Path.home() / ".emailtracker" / "data"

KEYWORD_GROUPS = {
    "application received": '("thank you for applying" OR "received your application" OR "application received" OR "application has been submitted")',
    "rejection": '("unfortunately" OR "not moving forward" OR "other candidates" OR "decided not to" OR "will not be moving")',
    "OA invite": '("online assessment" OR assessment OR hackerrank OR codesignal OR "coding challenge" OR codility)',
    "interview invite": '(interview OR "schedule a call" OR "phone screen" OR "meet with our team")',
}

gmail = build("gmail", "v1", credentials=get_credentials())


def list_ids(query: str) -> list[str]:
    ids, token = [], None
    while True:
        r = gmail.users().messages().list(
            userId="me", q=query, pageToken=token, maxResults=500, fields="messages/id,nextPageToken"
        ).execute()
        ids += [m["id"] for m in r.get("messages", [])]
        token = r.get("nextPageToken")
        if not token:
            return ids


def _decode(data: str) -> str:
    return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4)).decode("utf-8", errors="replace")


def _find_part(payload: dict, mime: str) -> str | None:
    if payload.get("mimeType") == mime and payload.get("body", {}).get("data"):
        return _decode(payload["body"]["data"])
    for part in payload.get("parts", []) or []:
        found = _find_part(part, mime)
        if found:
            return found
    return None


def body_text(payload: dict) -> str:
    text = _find_part(payload, "text/plain")
    if text is None:
        html = _find_part(payload, "text/html") or ""
        html = re.sub(r"(?is)<(script|style).*?</\1>", " ", html)
        text = unescape(re.sub(r"<[^>]+>", " ", html))
    return re.sub(r"\s+", " ", text).strip()[:BODY_LIMIT]


def fetch(msg_id: str) -> dict:
    # Gmail caps requests per minute; on a rate-limit error wait and try again.
    for attempt in range(8):
        try:
            m = gmail.users().messages().get(userId="me", id=msg_id, format="full").execute()
            break
        except HttpError as e:
            if e.resp.status not in (403, 429) or attempt == 7:
                raise
            time.sleep(15 * (attempt + 1))
    headers = {h["name"].lower(): h["value"] for h in m["payload"].get("headers", [])}
    return {
        "id": msg_id,
        "date": headers.get("date", ""),
        "from": headers.get("from", ""),
        "subject": headers.get("subject", ""),
        "body": body_text(m["payload"]),
    }


rng = random.Random(SEED)
OUT_DIR.mkdir(parents=True, exist_ok=True)
EMAILS_FILE, SOURCES_FILE = OUT_DIR / "emails.csv", OUT_DIR / "sources.csv"

# Never re-export an email that is already in the sample (and possibly already labeled).
already = set()
if EMAILS_FILE.exists():
    with open(EMAILS_FILE, newline="", encoding="utf-8") as f:
        already = {r["id"] for r in csv.DictReader(f)}

all_ids = [i for i in list_ids(WINDOW) if i not in already]
chosen = {i: "random" for i in rng.sample(all_ids, min(N_RANDOM, len(all_ids)))}

for group, terms in KEYWORD_GROUPS.items():
    candidates = [i for i in list_ids(f"{WINDOW} {terms}") if i not in chosen and i not in already]
    n = N_PER_KEYWORD_GROUP[group]
    for i in rng.sample(candidates, min(n, len(candidates))):
        chosen[i] = f"keyword:{group}"

rows = [fetch(i) for i in chosen]
rng.shuffle(rows)  # mixed order, so position does not reveal the source


def append_rows(path: Path, fieldnames: list[str], new_rows: list[dict]) -> None:
    """Append to an existing CSV (keeping its header), or create it with a header."""
    is_new = not path.exists()
    with open(path, "a", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fieldnames)
        if is_new:
            w.writeheader()
        w.writerows(new_rows)


append_rows(EMAILS_FILE, ["id", "date", "from", "subject", "body"], rows)
append_rows(SOURCES_FILE, ["id", "source"], [{"id": i, "source": s} for i, s in chosen.items()])

counts: dict[str, int] = {}
for s in chosen.values():
    counts[s] = counts.get(s, 0) + 1
print("Appended", len(rows), "new emails to", OUT_DIR)
for s, n in sorted(counts.items()):
    print(f"  {s}: {n}")
