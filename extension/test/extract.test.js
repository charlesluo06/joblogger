// Unit tests for the reading rules on small hand-made snapshots (public job-page strings only).
// Real page snapshots stay outside the repo; tools/task2/score.js runs on those.
const test = require("node:test");
const assert = require("node:assert/strict");
const { extract, jobSignals, splitTitle, cleanEntity, siteKeyOf } = require("../extract.js");
const { normalize, trimIds, decodeEntities } = require("../normalize.js");

const snap = (o) => ({ url: "https://example.com/", tabTitle: "", jsonld: [], microdata: { isJob: false },
  headings: [], form: {}, frames: [], ...o });
const jobLd = (title, org) => JSON.stringify({ "@context": "https://schema.org", "@type": "JobPosting", title,
  hiringOrganization: org === undefined ? undefined : { "@type": "Organization", name: org } });

test("HTML codes are decoded, double-encoded too", () => {
  assert.equal(decodeEntities("R&amp;D"), "R&D");
  assert.equal(decodeEntities("R&amp;amp;D"), "R&D");
  assert.equal(decodeEntities("Summer &#39;27"), "Summer '27");
});

test("matching key ignores case, dash style, spaces, end punctuation", () => {
  assert.equal(normalize("Software  Engineer \u2013 Intern."), normalize("software engineer - intern"));
  assert.notEqual(normalize("Intern"), normalize("Intern, Summer 2027"));
});

test("job IDs at the ends are trimmed, years are kept", () => {
  assert.equal(trimIds("Software Engineer I (346600)"), "Software Engineer I");
  assert.equal(trimIds("R3547 Software Intern"), "Software Intern");
  assert.equal(trimIds("Software Engineer Intern, Summer 2027"), "Software Engineer Intern, Summer 2027");
});

test("structured data gives both, decoded", () => {
  const r = extract(snap({ url: "https://jobs.lever.co/palantir/x", tabTitle: "Palantir Technologies - Forward Deployed Engineer", jsonld: [jobLd("Forward Deployed Engineer, R&amp;D", "Palantir Technologies")] }));
  assert.equal(r.title, "Forward Deployed Engineer, R&D");
  assert.equal(r.company, "Palantir Technologies");
  assert.equal(r.companyStatus, "found");
});

test("Workday entity name is never written: confirm with a cleaned suggestion", () => {
  const r = extract(snap({ url: "https://nvidia.wd5.myworkdayjobs.com/x", jsonld: [jobLd("Software Intern", "2100 NVIDIA USA")] }));
  assert.equal(r.companyStatus, "confirm");
  assert.equal(r.company, null);
  assert.equal(r.suggestion.company, "NVIDIA");
});

test("Workday company remembered for the site and entity name is used", () => {
  const r = extract(snap({ url: "https://nvidia.wd5.myworkdayjobs.com/x", jsonld: [jobLd("Software Intern", "2100 NVIDIA USA")] }),
    { "nvidia.wd5.myworkdayjobs.com|2100 nvidia usa": "NVIDIA" });
  assert.equal(r.company, "NVIDIA");
  assert.equal(r.companyBy, "memory");
});

test("memory is kept per data name: a Twitch job on amazon.jobs is not logged as Amazon", () => {
  const memory = { "atoz.amazon|amazon.com services llc": "Amazon" };
  const twitch = extract(snap({ url: "https://atoz.amazon/en-us/jobs/job/1", tabTitle: "Intern | AtoZ Amazon",
    jsonld: [jobLd("Intern", "Twitch Interactive, Inc.")] }), memory);
  assert.equal(twitch.companyStatus, "confirm");
  const amazon = extract(snap({ url: "https://atoz.amazon/en-us/jobs/job/2", tabTitle: "Intern | AtoZ Amazon",
    jsonld: [jobLd("Intern", "Amazon.com Services LLC")] }), memory);
  assert.equal(amazon.company, "Amazon");
});

test("memory keys: shared hiring sites are split by company, own sites by host", () => {
  assert.equal(siteKeyOf("https://jobs.lever.co/pivotal/abc/apply"), "jobs.lever.co/pivotal");
  assert.equal(siteKeyOf("https://job-boards.greenhouse.io/andurilindustries/jobs/1"), "job-boards.greenhouse.io/andurilindustries");
  assert.equal(siteKeyOf("https://www.tesla.com/careers/search/job/293527"), "www.tesla.com");
});

test("tab title equal to a heading gives the title; company asked, then remembered (Tesla)", () => {
  const page = snap({ url: "https://www.tesla.com/careers/search/job/293527",
    tabTitle: "Internship, Data Engineer, Fleet Data, Self-Driving (Summer 2027)",
    headings: ["Tesla homepageCareersSkip to main content", "Build your Career at Tesla", "Internship, Data Engineer, Fleet Data, Self-Driving (Summer 2027)"] });
  const first = extract(page);
  assert.equal(first.title, "Internship, Data Engineer, Fleet Data, Self-Driving (Summer 2027)");
  assert.equal(first.companyStatus, "missing");
  const again = extract(page, { [first.memoryKey]: "Tesla" });
  assert.equal(again.company, "Tesla");
});

test("a confirmed title with a platform-word company keeps the title only (Apple)", () => {
  const split = splitTitle("Software Engineering Intern, File Previewing - Jobs - Careers at Apple", ["Software Engineering Intern, File Previewing"]);
  assert.deepEqual(split, { company: null, title: "Software Engineering Intern, File Previewing" });
});

test("entity cleaning", () => {
  assert.equal(cleanEntity("100 Salesforce, Inc."), "Salesforce");
  assert.equal(cleanEntity("Y99000 General Electric Company"), "General Electric");
  assert.equal(cleanEntity("100 Intel Corporation"), "Intel");
});

test("Greenhouse tab title split, checked against the heading", () => {
  const r = extract(snap({ url: "https://job-boards.greenhouse.io/anthropic/jobs/1",
    tabTitle: "Job Application for Software Engineer at Anthropic", headings: ["Software Engineer"] }));
  assert.equal(r.company, "Anthropic");
  assert.equal(r.companyBy, "title-split");
  assert.equal(r.title, "Software Engineer");
});

test("a split whose other half doesn't match the heading is refused", () => {
  assert.equal(splitTitle("Software Engineer Intern in Olathe, Kansas | Careers at Olathe", ["Software Engineer Intern"]), null);
});

test("platform names are never taken as the company", () => {
  assert.equal(splitTitle("Software Engineering Intern | SmartRecruiters", ["Software Engineering Intern"])?.company, null);
});

// The three wrong reads task 2 found, each now refused.
test("task 2: a company the page never shows is asked, not written (Amazon)", () => {
  const r = extract(snap({ url: "https://atoz.amazon/en-us/jobs/job/10628392", tabTitle: "Jr. Software Development Engineer - Job ID: 10628392 | AtoZ Amazon",
    headings: ["Jr. Software Development Engineer"], meta: { siteName: "AtoZ Amazon" },
    jsonld: [jobLd("Jr. Software Development Engineer", "Amazon.com Services LLC")] }));
  assert.equal(r.companyStatus, "confirm");
  assert.equal(r.company, null);
});

test("task 2: a web address is not a company name (Sephora)", () => {
  const r = extract(snap({ url: "https://sephora.eightfold.ai/careers/job/1", tabTitle: "Intern, Applied AI | sephora.com",
    jsonld: [jobLd("Intern, Applied AI", "sephora.com")] }));
  assert.equal(r.companyStatus, "confirm");
  assert.equal(r.suggestion.company, "sephora");
});

test("task 2: the tab's '- Application' ending is not part of the company (Workable)", () => {
  const split = splitTitle("Front-End Intern (Summer 27') - Evolv Technologies Inc. - Application", ["Front-End Intern (Summer 27')"]);
  assert.equal(split?.company, "Evolv Technologies Inc.");
});

test("task 2: a generic heading can't confirm a split (Taleo)", () => {
  assert.equal(splitTitle("Job Description - Software Engineer I (346600)", ["Job Description", "Job Number:"]), null);
});

test("nothing found: both missing, heading offered only as a suggestion", () => {
  const r = extract(snap({ tabTitle: "Apply", headings: ["Data Intern"] }));
  assert.equal(r.titleStatus, "missing");
  assert.equal(r.companyStatus, "missing");
  assert.equal(r.suggestion.title, "Data Intern");
});

test("job signals: structured data, hiring frame, resume field; silent on a plain page", () => {
  assert.deepEqual(jobSignals(snap({ jsonld: [jobLd("X", "Y")] })).signals, ["structured"]);
  assert.ok(jobSignals(snap({ frames: ["https://job-boards.greenhouse.io/embed/job_app?for=stripe"] })).isForm);
  assert.ok(jobSignals(snap({ form: { resumeField: true } })).isForm);
  assert.equal(jobSignals(snap({})).isJob, false);
});

test("task 6: a site heading ending in Careers is never a job title (Jobvite form)", () => {
  const r = extract(snap({ url: "https://jobs.jobvite.com/panynj/job/o34cBfwE/apply",
    tabTitle: "Port Authority of NY & NJ Careers", headings: ["Port Authority of NY & NJ Careers"] }));
  assert.equal(r.titleStatus, "missing");
});

test("task 6: data left behind by Workday's in-page move loses its title, keeps its company", () => {
  const r = extract(snap({ url: "https://nvidia.wd5.myworkdayjobs.com/en-US/x/job/A/Systems_JR2023492",
    tabTitle: "NVIDIA 2027 Internships: Systems Software Engineering",
    headings: ["CAREERS AT NVIDIA", "NVIDIA 2027 Internships: Systems Software Engineering"],
    jsonld: [jobLd("NVIDIA 2027 Internships: Software Engineering", "2100 NVIDIA USA")] }));
  assert.equal(r.title, "NVIDIA 2027 Internships: Systems Software Engineering");
  assert.equal(r.titleBy, "title-split");
  assert.equal(r.companyStatus, "confirm");
  assert.equal(r.suggestion.company, "NVIDIA");
});
