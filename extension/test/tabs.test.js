// Unit tests for per-tab job memory (tabs.js): complete beats incomplete, same job keeps the posting's link,
// a different job wins, quiet reads only on the same site, opener copy, expiry, confirmed companies.
const test = require("node:test");
const assert = require("node:assert/strict");
const { rank, remember, view, copyToNewTab, applyConfirmed, KEEP_MS } = require("../tabs.js");

const at = 1_000_000;
const posting = { company: "Pivotal", title: "Software Engineer Intern", companyStatus: "found", titleStatus: "found",
  suggestion: {}, url: "https://jobs.lever.co/pivotal/abc-123", at, memoryKey: "jobs.lever.co/pivotal|pivotal" };
const emptyForm = { company: null, title: null, companyStatus: "missing", titleStatus: "missing", suggestion: {},
  url: "https://jobs.lever.co/pivotal/abc-123/apply", at: at + 5000 };
const titleOnlyForm = { ...emptyForm, title: "Software Engineer Intern", titleStatus: "found" };
const completeForm = { ...posting, url: emptyForm.url, at: at + 5000 };
const otherJob = { ...titleOnlyForm, title: "Data Science Intern", url: "https://jobs.lever.co/pivotal/def-456" };
const loud = (entry, read, now) => remember(entry, read, false, now);

test("rank: complete, needs input, nothing", () => {
  assert.equal(rank(posting), 2);
  assert.equal(rank(titleOnlyForm), 1);
  assert.equal(rank({ ...emptyForm, companyStatus: "confirm", suggestion: { company: "NVIDIA" } }), 1);
  assert.equal(rank(emptyForm), 0);
  assert.equal(rank(null), 0);
});

test("a form page with less never replaces the complete posting", () => {
  const e = loud(null, posting, at);
  assert.equal(loud(e, emptyForm, at + 5000).job, posting);
  assert.equal(loud(e, titleOnlyForm, at + 5000).job, posting);
});

test("the same job read again on its form keeps the posting's link", () => {
  const e = loud(null, posting, at);
  assert.equal(loud(e, completeForm, at + 5000).job.url, posting.url);
  const needsCompany = { ...posting, company: null, companyStatus: "confirm", suggestion: { company: "Pivotal" } };
  const filled = loud(loud(null, needsCompany, at), completeForm, at + 5000).job;
  assert.equal(filled.company, "Pivotal");
  assert.equal(filled.url, posting.url);
});

test("a different job always wins, even when incomplete", () => {
  assert.equal(loud(loud(null, posting, at), otherJob, at + 5000).job, otherJob);
});

test("an empty tab takes any read that names a job, never an empty one", () => {
  assert.equal(loud(null, titleOnlyForm, at).job, titleOnlyForm);
  assert.equal(loud(null, emptyForm, at).job, null);
});

test("the card says where the job came from and logs the posting's link", () => {
  const e = loud(null, posting, at);
  assert.deepEqual(view(e, "https://jobs.lever.co/pivotal/abc-123?lever-source=Simplify", at), { job: posting, source: "this-page" });
  const v = view(e, emptyForm.url, at + 5000);
  assert.equal(v.source, "job-page-left");
  assert.equal(v.job.url, posting.url);
});

test("a quiet read (no job signal) is offered only on the same site", () => {
  const tesla = { ...titleOnlyForm, title: "Internship, Data Engineer", url: "https://www.tesla.com/careers/search/job/293527", at };
  const e = remember(null, tesla, true, at);
  assert.equal(e.job, null);
  assert.equal(view(e, "https://www.tesla.com/careers/search/job/apply/293527", at + 5000).job, tesla);
  assert.equal(view(e, "https://jobs.lever.co/other/1/apply", at + 5000), null);
  // A quiet read with no title is not kept; a newer quiet read on the same site beats an older job.
  assert.equal(remember(null, emptyForm, true, at).maybe, null);
  const both = remember(loud(null, posting, at), { ...tesla, at: at + 10 }, true, at + 10);
  assert.equal(view(both, "https://tesla.com/careers/search/job/apply/293527", at + 20).job.title, "Internship, Data Engineer");
  assert.equal(view(both, emptyForm.url, at + 20).job, posting);
});

test("a remembered job from another page expires after an hour", () => {
  const e = loud(null, posting, at);
  assert.equal(view(e, emptyForm.url, at + KEEP_MS + 1), null);
  assert.equal(loud(e, titleOnlyForm, at + KEEP_MS + 1).job, titleOnlyForm);
});

test("a new tab copies its opener's memory unless it read its own", () => {
  const opener = loud(null, posting, at);
  assert.equal(copyToNewTab(opener, null), opener);
  const own = loud(null, otherJob, at);
  assert.equal(copyToNewTab(opener, own), own);
  assert.equal(copyToNewTab(null, null), null);
});

test("confirming a company updates remembered reads with the same memory key only", () => {
  const nv = { ...emptyForm, title: "Intern", titleStatus: "found", companyStatus: "confirm", memoryKey: "nvidia.wd5.myworkdayjobs.com|nvidia corporation" };
  const done = applyConfirmed(loud(null, nv, at), nv.memoryKey, "NVIDIA");
  assert.equal(done.job.company, "NVIDIA");
  assert.equal(rank(done.job), 2);
  const other = loud(null, posting, at);
  assert.equal(applyConfirmed(other, nv.memoryKey, "NVIDIA").job, posting);
});
