// Task 6 replay: each saved posting -> form pair from task 2 is played through the extension's own reading
// and tab-memory code, as the worker would see it (every frame reports separately, the form loads in the same
// tab a minute later). Checks the card on the form page shows the right job, link and source line.
//   node tools/task6/replay.js
// Snapshots and truth stay outside the repo (~/.emailtracker/data/task2).
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { extract, jobSignals } = require("../../extension/extract.js");
const { normalize, linkKey } = require("../../extension/normalize.js");
const { remember, view, stamp, reportKind, rank } = require("../../extension/tabs.js");

const DATA = path.join(os.homedir(), ".emailtracker", "data", "task2");
const pages = JSON.parse(fs.readFileSync(path.join(DATA, "pages.json"), "utf8"));
const truth = JSON.parse(fs.readFileSync(path.join(DATA, "truth.json"), "utf8"));
const load = (id, kind) => {
  const f = path.join(DATA, "snapshots", `${id}__${kind}.json`);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
};
const matches = (v, answers) => !!v && answers.some((a) => normalize(a) === normalize(v));

/** One page load: the top page and each frame report on their own, in order; returns the tab's memory after. */
function visit(stored, saved, now) {
  const tabUrl = saved.frames.find((f) => f.frameId === 0)?.url || saved.url;
  let reported = 0;
  for (const snap of saved.frames) {
    const read = extract(snap, {});
    const kind = reportKind(jobSignals(snap), read, snap.isFrame);
    if (!kind) continue;
    reported++;
    stored = remember(stored, stamp(read, snap, tabUrl, now), kind === "quiet", now);
  }
  return { stored, tabUrl, reported };
}

let ok = 0, n = 0;
const tally = {};
for (const p of pages.postings) {
  const t = truth[p.id];
  const posting = load(p.id, "posting");
  const form = load(p.id, "form");
  if (!t || !posting || !form) continue;
  n++;
  const a = visit(null, posting, 1000);
  const b = visit(a.stored, form, 61_000);
  const v = view(b.stored, b.tabUrl, 61_000);
  const job = v?.job;
  // Right = company (or its suggestion) and title (or suggestion) match the answer key, and the link is the
  // posting's when the job came from the posting.
  const c = job && (matches(job.company, t.company) || (job.companyStatus !== "found" && matches(job.suggestion?.company, t.company)));
  const ti = job && (matches(job.title, t.title) || (job.titleStatus !== "found" && matches(job.suggestion?.title, t.title)));
  const linkOk = job && (v.source === "this-page" ? linkKey(job.url) === linkKey(b.tabUrl) : linkKey(job.url) === linkKey(a.tabUrl));
  const wrongFound = job && ((job.companyStatus === "found" && !matches(job.company, t.company)) || (job.titleStatus === "found" && !matches(job.title, t.title)));
  const verdict = !job ? "NO JOB" : wrongFound ? "WRONG" : c && ti && linkOk ? (rank(job) === 2 ? "right" : "asks-good") : "asks";
  if (verdict === "right" || verdict === "asks-good") ok++;
  tally[verdict] = (tally[verdict] || 0) + 1;
  console.log(`${p.set.padEnd(5)} ${p.id.padEnd(15)} ${verdict.padEnd(9)} source=${(v?.source || "-").padEnd(13)} ` +
    `reports=${a.reported}+${b.reported}  ${JSON.stringify(job?.company ?? job?.suggestion?.company ?? null)} / ${JSON.stringify(job?.title ?? job?.suggestion?.title ?? null)}  link=${job ? new URL(job.url).pathname.slice(0, 50) : "-"}`);
}
console.log(`\n${JSON.stringify(tally)}  (asks = the fill-in form opens for a value the page never gives)`);
console.log(`${ok}/${n} form pages show the right job (found or with the right suggestion), with the right link and no wrong value.`);
