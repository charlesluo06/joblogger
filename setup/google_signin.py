"""One-time Google sign-in for the email tracker.

Opens a browser, asks for read-only Gmail and Google Sheets access, and saves the
login token OUTSIDE the repo (in ~/.emailtracker). Then proves the connection by
asking Gmail how many messages the mailbox holds (counts only, no email text).
"""
import os
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from googleapiclient.discovery import build

SECRETS_DIR = Path.home() / ".emailtracker"
CLIENT_FILE = SECRETS_DIR / "client_secret.json"
TOKEN_FILE = SECRETS_DIR / "token.json"
SCOPES = [
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/spreadsheets",
]


def get_credentials() -> Credentials:
    creds = None
    if TOKEN_FILE.exists():
        creds = Credentials.from_authorized_user_file(str(TOKEN_FILE), SCOPES)
    if creds and creds.valid:
        return creds
    if creds and creds.refresh_token:
        creds.refresh(Request())
    else:
        creds = _browser_sign_in()
    TOKEN_FILE.write_text(creds.to_json())
    return creds


def _browser_sign_in() -> Credentials:
    """Sign in via the browser. Uses a threaded local server because the stock
    helper handles one connection at a time and hangs when a browser opens an
    idle connection first."""
    flow = InstalledAppFlow.from_client_secrets_file(str(CLIENT_FILE), SCOPES)
    result = {}
    done = threading.Event()

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            query = parse_qs(urlparse(self.path).query)
            if "code" in query or "error" in query:
                result["url"] = f"http://127.0.0.1:{server.server_port}{self.path}"
                self.send_response(200)
                self.send_header("Content-Type", "text/plain; charset=utf-8")
                self.end_headers()
                self.wfile.write(b"Signed in. You can close this tab.")
                done.set()
            else:
                self.send_response(404)
                self.end_headers()

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.daemon_threads = True
    flow.redirect_uri = f"http://127.0.0.1:{server.server_port}/"
    threading.Thread(target=server.serve_forever, daemon=True).start()

    auth_url, _ = flow.authorization_url(access_type="offline", prompt="consent")
    print("Opening browser. If nothing opens, visit this URL:\n" + auth_url, flush=True)
    webbrowser.open(auth_url)
    if not done.wait(timeout=300):
        server.shutdown()
        raise TimeoutError("No sign-in reply within 5 minutes")
    server.shutdown()
    # The reply came over http on this machine's loopback address only, which is
    # allowed for desktop apps; the library's https-only check must be relaxed.
    os.environ["OAUTHLIB_INSECURE_TRANSPORT"] = "1"
    flow.fetch_token(authorization_response=result["url"])
    return flow.credentials


if __name__ == "__main__":
    creds = get_credentials()
    gmail = build("gmail", "v1", credentials=creds)
    profile = gmail.users().getProfile(userId="me").execute()
    print("Signed in as:", profile["emailAddress"])
    print("Messages in mailbox:", profile["messagesTotal"])
    print("Token saved to:", TOKEN_FILE)
