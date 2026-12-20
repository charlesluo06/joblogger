"""Rough keyword match COUNTS per category (no email text). These are guesses, not labels:
a keyword hit can be a newsletter, and a real email can miss every keyword."""
from googleapiclient.discovery import build

from google_signin import get_credentials

gmail = build("gmail", "v1", credentials=get_credentials())

CATEGORIES = {
    "application received": '("thank you for applying" OR "received your application" OR "application received" OR "application has been submitted")',
    "rejection": '("unfortunately" OR "not moving forward" OR "other candidates" OR "decided not to" OR "will not be moving")',
    "OA invite": '("online assessment" OR assessment OR hackerrank OR codesignal OR "coding challenge" OR codility)',
    "interview invite": '(interview OR "schedule a call" OR "phone screen" OR "meet with our team")',
}


def count(query: str) -> int:
    total, token = 0, None
    while True:
        r = gmail.users().messages().list(
            userId="me", q=query, pageToken=token, maxResults=500, fields="messages/id,nextPageToken"
        ).execute()
        total += len(r.get("messages", []))
        token = r.get("nextPageToken")
        if not token:
            return total


for window in ("60d", "180d"):
    print(f"--- inbox, last {window} ---")
    for name, terms in CATEGORIES.items():
        print(f"{name}: {count(f'in:inbox newer_than:{window} {terms}')}")
