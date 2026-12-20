"""Counts inbox messages from the last ~2 months (counts only, no email text)."""
from googleapiclient.discovery import build

from google_signin import get_credentials

gmail = build("gmail", "v1", credentials=get_credentials())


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


print("Inbox, last 60 days:", count("in:inbox newer_than:60d"))
print("Anywhere (excl. spam/trash), last 60 days:", count("newer_than:60d"))
