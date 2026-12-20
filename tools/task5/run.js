// Task 5 real runs: the extension's own sheet.js writer against tracker-copy, from Node, with a real token.
//   TOKEN=$(python setup/print_token.py) node tools/task5/run.js <step>
// Steps: log | undo | dup | errors | race | changed
// Only ever touches tracker-copy (checked). The last log is kept in ~/.emailtracker/data/task5/ for undo.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const S = require("../../extension/sheet.js");

const DATA = path.join(os.homedir(), ".emailtracker", "data", "task5");
fs.mkdirSync(DATA, { recursive: true });
const cfg = JSON.parse(fs.readFileSync(path.join(os.homedir(), ".emailtracker", "config.json"), "utf8"));
if (!cfg.sheet_copy_id.startsWith("1cBQCx")) throw new Error("not tracker-copy");
const setup = { sheetId: cfg.sheet_copy_id, tab: "Applications", cols: { company: 0, role: 1, date: 3, status: 2, link: 8 }, statusWord: "Applied" };
const token = process.env.TOKEN;

const JOB_A = { company: "Pivotal", title: "Internship, Software Engineering (Summer 2027)", url: "https://jobs.lever.co/pivotal/3a80913d-886a-4d22-bf5e-9a011b157ec4" };
const JOB_B = { company: "Forward", title: "UI Engineer Intern", url: "https://job-boards.greenhouse.io/forwardnetworks/jobs/8228749003" };
const save = (name, v) => fs.writeFileSync(path.join(DATA, `${name}.json`), JSON.stringify(v, null, 1));
const load = (name) => JSON.parse(fs.readFileSync(path.join(DATA, `${name}.json`), "utf8"));
const show = (label, v) => console.log(label, JSON.stringify(v, (k, x) => (k === "job" ? undefined : x)));

const steps = {
  async log() {
    const r = await S.logJob(token, setup, JOB_A);
    show("log:", r);
    if (r.kind === "logged") save("last", r);
  },
  async undo() {
    for (const name of ["last2", "last"]) {
      if (!fs.existsSync(path.join(DATA, `${name}.json`))) continue;
      show(`undo ${name}:`, await S.undoLog(token, setup, load(name)));
      fs.unlinkSync(path.join(DATA, `${name}.json`));
    }
  },
  async dup() {
    // Same link with tracking added and a different title typed: caught by link.
    show("dup by link:", await S.logJob(token, setup, { ...JOB_A, title: "SWE Intern", url: JOB_A.url + "?lever-source=Simplify" }));
    // Same company and title, different link: caught by name.
    show("dup by name:", await S.logJob(token, setup, { ...JOB_A, company: "pivotal", url: "https://example.com/other" }));
  },
  async errors() {
    show("signed out (bad token):", await S.logJob("not-a-real-token", setup, JOB_B));
    const realFetch = globalThis.fetch;
    globalThis.fetch = () => Promise.reject(new TypeError("Failed to fetch"));
    show("offline:", await S.logJob(token, setup, JOB_B));
    globalThis.fetch = realFetch;
    show("tab renamed:", await S.logJob(token, { ...setup, tab: "Applications (old)" }, JOB_B));
    show("missing title:", await S.logJob(token, setup, { ...JOB_B, title: "" }));
  },
  async race() {
    // Two clicks at once through the one-at-a-time queue: two different jobs, then the same job twice.
    const run = S.serial();
    const [a, b, c] = await Promise.all([
      run(() => S.logJob(token, setup, JOB_A)), run(() => S.logJob(token, setup, JOB_B)), run(() => S.logJob(token, setup, JOB_B)),
    ]);
    show("race 1:", { kind: a.kind, row: a.row }); show("race 2:", { kind: b.kind, row: b.row }); show("race 3 (same job again):", { kind: c.kind, row: c.row, by: c.by });
    if (a.kind === "logged") save("last", a);
    if (b.kind === "logged") save("last2", b);
  },
  async changed() {
    // Log, then Charles edits the company cell by hand: Undo must refuse rather than erase his edit.
    const r = await S.logJob(token, setup, JOB_A);
    show("log:", { kind: r.kind, row: r.row });
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${setup.sheetId}/values/${encodeURIComponent(`'Applications'!A${r.row}`)}?valueInputOption=RAW`;
    const edit = (v) => fetch(url, { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ values: [[v]] }) });
    await edit("Pivotal (edited by hand)");
    show("undo after a hand edit:", await S.undoLog(token, setup, r));
    await edit("Pivotal"); // put his "edit" back to what was written, so Undo may proceed
    show("undo after the edit is reverted:", await S.undoLog(token, setup, r));
  },
};

steps[process.argv[2]]().catch((e) => { console.error(e); process.exit(1); });
