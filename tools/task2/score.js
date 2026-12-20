// Task 2 scorer. Runs extension/extract.js on the saved page snapshots and scores them against truth.json.
//   node tools/task2/score.js --show   one block per page: what the page gave and what the reader made of it
//   node tools/task2/score.js          the score table (needs ~/.emailtracker/data/task2/truth.json)
// Snapshots and truth stay outside the repo.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { extract, jobSignals } = require("../../extension/extract.js");
const { normalize } = require("../../extension/normalize.js");

const DATA = path.join(os.homedir(), ".emailtracker", "data", "task2");
const pages = JSON.parse(fs.readFileSync(path.join(DATA, "pages.json"), "utf8"));
const load = (id, kind) => {
  const f = path.join(DATA, "snapshots", `${id}__${kind}.json`);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
};
const top = (s) => s?.frames.find((f) => f.frameId === 0) || null;
const hostOf = (u) => { try { return new URL(u).hostname; } catch { return ""; } };

/** Page-level signals: the top page's, plus "hiring-form" or "resume-field" seen inside any frame. */
function signalsAll(s) {
  const t = top(s);
  if (!t) return { isJob: false, isForm: false, signals: ["no-snapshot"] };
  const sig = jobSignals(t);
  for (const f of s.frames.filter((f) => f.frameId !== 0)) {
    const fs_ = jobSignals(f);
    for (const x of fs_.signals) if (!sig.signals.includes(`frame:${x}`)) sig.signals.push(`frame:${x}`);
    if (fs_.isForm) sig.isForm = true;
    if (fs_.isJob) sig.isJob = true;
  }
  return sig;
}

const fmt = (r) => `company=${JSON.stringify(r.company)} [${r.companyStatus}${r.companyBy ? " by " + r.companyBy : ""}]` +
  `${r.suggestion.company ? " suggest=" + JSON.stringify(r.suggestion.company) : ""}  ` +
  `title=${JSON.stringify(r.title)} [${r.titleStatus}${r.titleBy ? " by " + r.titleBy : ""}]` +
  `${r.suggestion.title ? " suggest=" + JSON.stringify(r.suggestion.title) : ""}`;

function show() {
  for (const p of pages.postings) {
    console.log(`\n=== ${p.id} (${p.family}, ${p.set})`);
    for (const kind of ["posting", "form"]) {
      const s = load(p.id, kind);
      if (!s) continue;
      const t = top(s);
      console.log(` [${kind}] final=${t ? t.url.slice(0, 110) : "-"}`);
      if (!t) { console.log("   no top frame", s.error || ""); continue; }
      console.log(`   tab=${JSON.stringify(t.tabTitle.slice(0, 100))}  h=${JSON.stringify(t.headings.slice(0, 3).map((h) => h.slice(0, 60)))}`);
      console.log(`   site=${JSON.stringify(t.meta.siteName)} jsonld=${t.jsonld.length} micro=${t.microdata.isJob} form=${JSON.stringify(t.form)}`);
      console.log(`   frames=${JSON.stringify(s.frames.filter((f) => f.frameId !== 0).map((f) => hostOf(f.url)))}`);
      console.log(`   READ ${fmt(extract(t))}`);
      console.log(`   SIGNALS ${JSON.stringify(signalsAll(s))}`);
    }
  }
  console.log("\n=== non-job pages");
  for (const n of pages.non_job) {
    const s = load(n.id, "nonjob");
    console.log(` ${n.id.padEnd(18)} ${JSON.stringify(signalsAll(s))}`);
  }
}

/** Equal by the matching key to any accepted answer. */
const matches = (v, answers) => !!v && answers.some((a) => normalize(a) === normalize(v));

function score() {
  const truth = JSON.parse(fs.readFileSync(path.join(DATA, "truth.json"), "utf8"));
  const rows = [];
  for (const p of pages.postings) {
    const t = truth[p.id];
    if (!t) continue;
    const ps = load(p.id, "posting");
    const fsnap = load(p.id, "form");
    const r = top(ps) ? extract(top(ps)) : null;
    const judge = (value, status, suggestion, answers) => {
      if (status === "found") return matches(value, answers) ? "right" : "WRONG";
      if (status === "confirm") return matches(suggestion, answers) ? "asked-good" : "asked";
      return suggestion && matches(suggestion, answers) ? "asked-good" : "asked";
    };
    const outcomeOf = (read) => {
      const c = read ? judge(read.company, read.companyStatus, read.suggestion.company, t.company) : "asked";
      const ti = read ? judge(read.title, read.titleStatus, read.suggestion.title, t.title) : "asked";
      const o = c === "WRONG" || ti === "WRONG" ? "WRONG"
        : c === "right" && ti === "right" ? "right"
        : [c, ti].every((x) => x === "right" || x === "asked-good") ? "asked-good" : "asked";
      return { c, ti, o };
    };
    const { c, ti, o: outcome } = outcomeOf(r);
    // Repeat visit: Charles confirmed the company once on this site (first accepted answer), the page is read again.
    const memory = r && r.companyStatus !== "found" ? { [r.memoryKey]: t.company[0] } : {};
    const repeat = r ? outcomeOf(extract(top(ps), memory)).o : "asked";
    // A complete read on the form page replaces the posting's job in that tab, so it must be right too.
    const fr = top(fsnap) ? extract(top(fsnap)) : null;
    if (fr && fr.companyStatus === "found" && fr.titleStatus === "found") {
      const fc = matches(fr.company, t.company), ft = matches(fr.title, t.title);
      if (!fc || !ft) console.log(`FORM READ WRONG ${p.id}: ${JSON.stringify([fr.company, fr.title])}`);
    }
    rows.push({ id: p.id, family: p.family, set: p.set, company: c, title: ti, outcome, repeat,
      postingIsJob: signalsAll(ps).isJob, formIsForm: fsnap ? signalsAll(fsnap).isForm : signalsAll(ps).isForm });
  }
  for (const row of rows) {
    console.log(`${row.set.padEnd(5)} ${row.id.padEnd(15)} ${row.family.padEnd(15)} company=${row.company.padEnd(10)} title=${row.title.padEnd(10)} => ${row.outcome.padEnd(10)} repeat=${row.repeat.padEnd(6)} postingJob=${row.postingIsJob} formSeen=${row.formIsForm}`);
  }
  for (const set of ["core", "extra"]) {
    const rs = rows.filter((r) => r.set === set);
    const n = (o) => rs.filter((r) => r.outcome === o).length;
    const rep = (o) => rs.filter((r) => r.repeat === o).length;
    console.log(`\n${set}: ${rs.length} postings.`);
    console.log(`  first visit:  right ${n("right")}, asked with correct suggestion ${n("asked-good")}, asked ${n("asked")}, WRONG ${n("WRONG")}`);
    console.log(`  repeat visit: right ${rep("right")}, asked ${rs.length - rep("right") - rep("WRONG")}, WRONG ${rep("WRONG")}`);
    console.log(`  job detection on postings: ${rs.filter((r) => r.postingIsJob).length}/${rs.length}; form detected: ${rs.filter((r) => r.formIsForm).length}/${rs.length}`);
  }
  const nonjob = pages.non_job.map((n) => ({ ...n, sig: signalsAll(load(n.id, "nonjob")) }));
  const fired = nonjob.filter((n) => n.sig.isJob);
  console.log(`\nnon-job pages: ${nonjob.length}, card would speak up on ${fired.length}: ${fired.map((n) => `${n.id}(${n.sig.signals.join("+")})`).join(", ") || "none"}`);
}

process.argv.includes("--show") ? show() : score();
