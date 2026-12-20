"""Print a short-lived Google access token (Sheets scope) for local test scripts, e.g. tools/task5/run.js.
The token is only printed to the terminal that asked for it; it is never written to a file."""
from google.auth.transport.requests import Request

from google_signin import get_credentials

creds = get_credentials()
if not creds.valid:
    creds.refresh(Request())
print(creds.token)
