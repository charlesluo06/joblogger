// Task 2 helper server (test only). Serves the page list to the harness extension and saves the snapshots it sends.
// Run: node tools/task2/server.js   (listens on 127.0.0.1:8765, local only)
// Real data stays outside the repo, in ~/.emailtracker/data/task2/.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const DATA = path.join(os.homedir(), ".emailtracker", "data", "task2");
const SNAPS = path.join(DATA, "snapshots");
fs.mkdirSync(SNAPS, { recursive: true });

// The harness can only inject files from its own folder, so copy the real snapshot.js in on start.
fs.copyFileSync(path.join(__dirname, "..", "..", "extension", "snapshot.js"), path.join(__dirname, "harness", "snapshot.js"));

function pageList() {
  const pages = JSON.parse(fs.readFileSync(path.join(DATA, "pages.json"), "utf8"));
  const only = process.argv[2] ? new Set(process.argv[2].split(",")) : null; // optional: rerun some ids
  const list = [];
  for (const p of pages.postings) {
    list.push({ id: p.id, kind: "posting", url: p.posting });
    if (p.form && p.form !== p.posting) list.push({ id: p.id, kind: "form", url: p.form });
  }
  for (const n of pages.non_job) list.push({ id: n.id, kind: "nonjob", url: n.url });
  return only ? list.filter((x) => only.has(x.id)) : list;
}

http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method === "GET" && req.url === "/pages") {
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify(pageList()));
  }
  if (req.method === "POST" && req.url === "/snapshot") {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const s = JSON.parse(body);
      const file = path.join(SNAPS, `${s.id}__${s.kind}.json`.replace(/[^\w.-]/g, "_"));
      fs.writeFileSync(file, JSON.stringify(s, null, 1));
      console.log(`saved ${path.basename(file)}  frames=${s.frames.length}  ${s.error || ""}`);
      res.end("ok");
    });
    return;
  }
  res.statusCode = 404;
  res.end();
}).listen(8765, "127.0.0.1", () => console.log(`task2 server on http://127.0.0.1:8765, ${pageList().length} pages; saving to ${SNAPS}`));
