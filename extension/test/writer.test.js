// Unit tests for the writer's pure rules: duplicate check, link key, date number, cell types, one-at-a-time queue.
const test = require("node:test");
const assert = require("node:assert/strict");
const { findDuplicate, dateSerial, cellsFor, sameCell, serial, mmddyy } = require("../sheet.js");
const { linkKey } = require("../normalize.js");

const rows = [
  { row: 24, company: "RTX", role: "Software Engineer Intern", link: "", date: "12/17/26" },
  { row: 25, company: "Anduril", role: "Software Engineer Intern - Connected Warfare", link: "https://job-boards.greenhouse.io/andurilindustries/jobs/5275839007", date: "12/17/26" },
];

test("link key drops tracking parts and keeps job-naming ones", () => {
  assert.equal(linkKey("https://job-boards.greenhouse.io/andurilindustries/jobs/5275839007?gh_src=Simplify&utm_source=Simplify"),
    linkKey("https://job-boards.greenhouse.io/andurilindustries/jobs/5275839007/"));
  assert.notEqual(linkKey("https://stripe.com/jobs/search?gh_jid=1"), linkKey("https://stripe.com/jobs/search?gh_jid=2"));
  assert.equal(linkKey("https://www.tesla.com/careers/search/job/293527"), linkKey("https://tesla.com/careers/search/job/293527"));
});

test("duplicate by link, even when the title was typed differently", () => {
  const d = findDuplicate({ company: "Anduril Industries", title: "2027 Software Engineer Intern - Connected Warfare",
    url: "https://job-boards.greenhouse.io/andurilindustries/jobs/5275839007?gh_src=Simplify" }, rows);
  assert.deepEqual(d, { row: 25, date: "12/17/26", by: "link" });
});

test("duplicate by company and title when the row has no link", () => {
  const d = findDuplicate({ company: "rtx", title: "Software Engineer Intern.", url: "https://careers.rtx.com/job/1" }, rows);
  assert.equal(d?.by, "name");
  assert.equal(d?.row, 24);
});

test("a new job is not a duplicate", () => {
  assert.equal(findDuplicate({ company: "Pivotal", title: "Internship, Software Engineering (Summer 2027)", url: "https://jobs.lever.co/pivotal/x" }, rows), null);
});

test("date number: 12/19/26 is day 46375 since 12/30/1899", () => {
  assert.equal(dateSerial(new Date(2026, 11, 19)), 46375);
  assert.equal(mmddyy(new Date(2026, 11, 19)), "12/19/26");
});

test("cells keep their types: a company starting with = stays text", () => {
  const c = cellsFor({ company: "=HYPERLINK(\"x\")", title: "Intern", url: "https://x.test/j" }, "Applied", new Date(2026, 11, 19));
  assert.deepEqual(c.company, { stringValue: "=HYPERLINK(\"x\")" });
  assert.deepEqual(c.date, { numberValue: 46375 });
  assert.ok(sameCell(undefined, null));
  assert.ok(!sameCell({ stringValue: "a" }, null));
});

test("queue runs one at a time, in order, even when the first fails", async () => {
  const run = serial();
  const order = [];
  const slow = run(async () => { await new Promise((r) => setTimeout(r, 30)); order.push("a"); throw new Error("boom"); });
  const fast = run(async () => { order.push("b"); return "ok"; });
  await assert.rejects(slow);
  assert.equal(await fast, "ok");
  assert.deepEqual(order, ["a", "b"]);
});

test("task 7: a half-read job never matches a link-only row by name", () => {
  const linkOnly = [{ row: 30, company: "", role: "", link: "https://x.com/1", date: "" }];
  assert.equal(findDuplicate({ company: null, title: null, url: "https://y.com/2" }, linkOnly), null);
  assert.equal(findDuplicate({ company: "Acme", title: null, url: "" }, [{ row: 31, company: "Acme", role: "", link: "", date: "" }]), null);
});
