"""Local labeling page. Serves ONLY on 127.0.0.1 and reads/writes files in ~/.emailtracker/data.

Run:  python setup/label_tool.py      then open http://127.0.0.1:8765
Each click saves immediately to labels.csv (id,label), so you can stop and resume.
Email text never leaves this machine and never touches the repo.
"""
import csv
import json
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

DATA = Path.home() / ".emailtracker" / "data"
EMAILS = DATA / "emails.csv"
LABELS = DATA / "labels.csv"
PORT = 8765
VALID = {"applied", "rejected", "oa", "interview", "not_job", "ambiguous"}

lock = threading.Lock()


def load_emails() -> list[dict]:
    with open(EMAILS, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def load_labels() -> dict[str, str]:
    if not LABELS.exists():
        return {}
    with open(LABELS, newline="", encoding="utf-8") as f:
        return {r["id"]: r["label"] for r in csv.DictReader(f)}


def save_labels(labels: dict[str, str]) -> None:
    tmp = LABELS.with_suffix(".tmp")
    with open(tmp, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["id", "label"])
        for i, lab in labels.items():
            w.writerow([i, lab])
    tmp.replace(LABELS)  # atomic swap, so a crash never leaves a half-written file


PAGE = r"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Label emails</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  :root { --bg:#f6f5f2; --card:#fff; --ink:#1d1d1b; --mute:#6b6a65; --line:#e3e1db; --accent:#2f5d50; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--ink); font:16px/1.5 system-ui, "Segoe UI", sans-serif; }
  main { max-width: 860px; margin: 0 auto; padding: 20px 16px 120px; }
  header { display:flex; align-items:center; gap:16px; margin-bottom:14px; }
  h1 { font-size:18px; margin:0; }
  .bar { flex:1; height:8px; background:var(--line); border-radius:99px; overflow:hidden; }
  .bar > div { height:100%; background:var(--accent); width:0; transition:width .2s; }
  .count { color:var(--mute); font-size:14px; white-space:nowrap; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:18px 20px; }
  .meta { color:var(--mute); font-size:14px; margin-bottom:4px; word-break:break-word; }
  .subject { font-size:20px; font-weight:650; margin:2px 0 12px; word-break:break-word; }
  .body { white-space:pre-wrap; word-break:break-word; max-height:46vh; overflow:auto;
          border-top:1px solid var(--line); padding-top:12px; font-size:15px; }
  .chip { display:inline-block; margin-left:8px; padding:1px 10px; border-radius:99px; background:#e7efe9;
          color:var(--accent); font-size:13px; font-weight:600; }
  .buttons { position:fixed; left:0; right:0; bottom:0; background:var(--bg); border-top:1px solid var(--line);
             padding:12px 16px; }
  .buttons .row { max-width:860px; margin:0 auto; display:flex; flex-wrap:wrap; gap:8px; }
  button { font:inherit; border:1px solid var(--line); background:var(--card); border-radius:10px; padding:10px 14px;
           cursor:pointer; color:var(--ink); }
  button:hover { border-color:var(--accent); }
  button:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
  button .k { display:inline-block; min-width:1.4em; font-weight:700; color:var(--accent); }
  button.nav { color:var(--mute); }
  details { margin:0 0 12px; color:var(--mute); font-size:14px; }
  summary { cursor:pointer; }
  details p { margin:6px 0; }
  .done { text-align:center; padding:40px 10px; }
</style></head>
<body><main>
  <header><h1>Label emails</h1><div class="bar"><div id="fill"></div></div><div class="count" id="count"></div></header>
  <details><summary>Labeling rules (click to open)</summary>
    <p><b>Application received:</b> only says it was received; nothing for you to do.</p>
    <p><b>Rejection:</b> the application is over.</p>
    <p><b>OA invite:</b> you must complete a test, usually by a deadline.</p>
    <p><b>Interview invite:</b> you must schedule or attend a conversation.</p>
    <p><b>Not job-related:</b> none of the above, or not about an application you submitted (recruiter cold emails and newsletters count here).</p>
    <p>If it fits more than one, take the most actionable: interview, OA, rejection, received. If nothing is clear in about 30 seconds, press Ambiguous.</p>
  </details>
  <div class="card" id="card"></div>
</main>
<div class="buttons"><div class="row" id="buttons"></div></div>
<script>
const LABELS = [
  ["applied","Application received"],["rejected","Rejection"],["oa","OA invite"],
  ["interview","Interview invite"],["not_job","Not job-related"],["ambiguous","Ambiguous"]];
const NAME = Object.fromEntries(LABELS);
let emails = [], labels = {}, i = 0;

const $ = id => document.getElementById(id);
function btn(text, onclick, cls) { const b = document.createElement("button"); b.innerHTML = text; if (cls) b.className = cls; b.onclick = onclick; return b; }

function buildButtons() {
  const row = $("buttons"); row.innerHTML = "";
  LABELS.forEach(([key, name], n) => row.appendChild(btn(`<span class="k">${n+1}</span>${name}`, () => choose(key))));
  row.appendChild(btn("&larr; Back", () => go(i - 1), "nav"));
  row.appendChild(btn("Skip &rarr;", () => go(i + 1), "nav"));
}

function render() {
  const done = Object.keys(labels).length;
  $("count").textContent = `${done} / ${emails.length} labeled`;
  $("fill").style.width = (100 * done / emails.length) + "%";
  const card = $("card"); card.innerHTML = "";
  if (i >= emails.length) {
    const tally = {}; Object.values(labels).forEach(l => tally[l] = (tally[l] || 0) + 1);
    const d = document.createElement("div"); d.className = "done";
    d.innerHTML = "<h2>All emails reached</h2>";
    const p = document.createElement("p");
    p.textContent = LABELS.map(([k, n]) => `${n}: ${tally[k] || 0}`).join("   |   ") +
      (done < emails.length ? `   (${emails.length - done} still unlabeled; press Back to find them)` : "");
    d.appendChild(p); card.appendChild(d); return;
  }
  const e = emails[i];
  const meta = document.createElement("div"); meta.className = "meta";
  meta.textContent = `${i + 1} of ${emails.length}  |  ${e.date}  |  From: ${e.from}`;
  if (labels[e.id]) { const c = document.createElement("span"); c.className = "chip"; c.textContent = NAME[labels[e.id]]; meta.appendChild(c); }
  const subj = document.createElement("div"); subj.className = "subject"; subj.textContent = e.subject;
  const body = document.createElement("div"); body.className = "body"; body.textContent = e.body;
  card.append(meta, subj, body);
}

function go(n) { i = Math.max(0, Math.min(emails.length, n)); render(); }

async function choose(label) {
  if (i >= emails.length) return;
  const id = emails[i].id;
  const r = await fetch("/api/label", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({id, label}) });
  if (!r.ok) { alert("Could not save that label; nothing changed."); return; }
  labels[id] = label;
  // advance to the next unlabeled email after this one, else the next one
  let n = i + 1; while (n < emails.length && labels[emails[n].id]) n++;
  go(n < emails.length ? n : i + 1);
}

document.addEventListener("keydown", ev => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const n = parseInt(ev.key, 10);
  if (n >= 1 && n <= 6) choose(LABELS[n - 1][0]);
  else if (ev.key === "ArrowLeft" || ev.key === "Backspace") { ev.preventDefault(); go(i - 1); }
  else if (ev.key === "ArrowRight") go(i + 1);
});

(async () => {
  emails = await (await fetch("/api/emails")).json();
  labels = await (await fetch("/api/labels")).json();
  buildButtons();
  const first = emails.findIndex(e => !labels[e.id]);
  i = first === -1 ? emails.length : first;
  // Optional link to one email: http://127.0.0.1:8765/?id=<email id>
  const wanted = emails.findIndex(e => e.id === new URLSearchParams(location.search).get("id"));
  if (wanted !== -1) i = wanted;
  render();
})();
</script></body></html>"""


class Handler(BaseHTTPRequestHandler):
    def _send(self, code: int, body: bytes, ctype: str = "application/json") -> None:
        self.send_response(code)
        self.send_header("Content-Type", ctype + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlparse(self.path).path  # ignore "?id=..." so deep links to one email work
        if path == "/":
            self._send(200, PAGE.encode(), "text/html")
        elif path == "/api/emails":
            self._send(200, json.dumps(EMAIL_LIST).encode())
        elif path == "/api/labels":
            with lock:
                self._send(200, json.dumps(load_labels()).encode())
        else:
            self._send(404, b"{}")

    def do_POST(self):
        if self.path != "/api/label":
            return self._send(404, b"{}")
        try:
            data = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
            email_id, label = data["id"], data["label"]
        except (ValueError, KeyError, TypeError):
            return self._send(400, b'{"error":"bad request"}')
        if label not in VALID or email_id not in VALID_IDS:
            return self._send(400, b'{"error":"unknown id or label"}')
        with lock:
            labels = load_labels()
            labels[email_id] = label
            save_labels(labels)
        self._send(200, b'{"ok":true}')

    def log_message(self, *args):
        pass


EMAIL_LIST = load_emails()
VALID_IDS = {e["id"] for e in EMAIL_LIST}

if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    url = f"http://127.0.0.1:{PORT}"
    print(f"Labeling page: {url}  ({len(EMAIL_LIST)} emails, {len(load_labels())} already labeled)", flush=True)
    webbrowser.open(url)
    server.serve_forever()
