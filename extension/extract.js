// @ts-check
/**
 * Reading rules: page snapshot in, job out. Pure functions, no page access, so Node tests run the same code.
 *
 *   extract(snapshot, companyMemory) -> Read
 *   jobSignals(snapshot) -> { isJob, isForm, signals }
 *
 * Rules (PLAN.md section 2, "Reading company and title"):
 *  1. Structured data (JSON block, else microdata): title, and company from hiringOrganization. HTML codes decoded.
 *  2. Entity names never go in silently: on Workday, or when the company is empty, starts with a code
 *     ("2100 NVIDIA USA"), is a web address ("sephora.com") or isn't shown anywhere on the page
 *     ("Amazon.com Services LLC"), use the company remembered for this site, else ask with a cleaned suggestion.
 *  3. No structured company: split the tab title ("... at C", "C - T", "T @ C", "T | C"), accepted only
 *     when the other half matches the title found separately (structured title or a heading). A tab title
 *     (or a part of it) equal to a heading confirms the title even when no company comes with it.
 *  Memory: a company Charles confirmed once is reused for the same company site and the same data name.
 *  4. Job-ID numbers stuck to the start or end of a title are removed.
 *  5. Anything missing -> status "missing" (the fill-in form opens). Never a guess.
 */
(function (root) {
  const T = typeof module === "object" && module.exports ? require("./normalize.js") : root.JobLoggerText;
  const { cleanText, normalize, trimIds } = T;

  /**
   * @typedef {"found"|"confirm"|"missing"} Status
   * @typedef {{ company: string|null, title: string|null, companyStatus: Status, titleStatus: Status,
   *             companyBy: string|null, titleBy: string|null, suggestion: {company?: string, title?: string},
   *             siteKey: string }} Read
   */

  const HIRING_HOSTS = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|myworkdaysite\.com|smartrecruiters\.com|icims\.com)$/i;
  const WORKDAY = /(^|\.)(myworkdayjobs\.com|myworkdaysite\.com)$/i;
  const APPLY_PATH = /\/(apply|application)(\/|$|\?)|[?&]mode=(submit_)?apply\b/i;
  const PLATFORM_WORDS = /\b(greenhouse|lever|workday|smartrecruiters|icims|ashby|linkedin|indeed|careers?|jobs?|job board|hiring|application|apply)\b/i;
  // A "company" holding role words is a title cut in the wrong place (task 2: Textron "Software Engineer I (346600)").
  const ROLE_WORDS = /\b(interns?|internships?|engineer|engineering|developer|development|co-op|analyst|scientist|designer|programmer)\b/i;
  // Page headings that are not job titles, so they can't confirm a split (task 2: Taleo's "Job Description").
  // Task 6: a site heading like "Port Authority of NY & NJ Careers" (tab title and heading on Jobvite's form) is not a job title.
  const GENERIC_HEADING = /^(job description|job details|job application|application( form)?|apply( for this job)?|careers?( at .*)?|jobs?|sign in|log in|.+\s(careers?|jobs|job openings|careers? site|career opportunities))$/i;
  // Tab-title endings that belong to the site, not the job (task 2: Workable "... - Application", Tesla "... Application").
  const TAB_SUFFIX = /\s*(?:[-|\u2013\u2014]\s*)?(?:job )?(?:application|apply)$/i;
  const LEGAL_ENDINGS = /^(inc\.?|incorporated|ltd\.?|limited|llc|l\.l\.c\.|corp\.?|corporation|company|co\.?|usa|us|plc|gmbh|lp|llp|wfoe)$/i;

  function host(url) {
    try { return new URL(url).hostname.toLowerCase(); } catch { return ""; }
  }

  // ---------- rule 1: structured data ----------

  function parseJson(s) {
    try { return JSON.parse(s); } catch { /* some sites put raw newlines inside strings */ }
    try { return JSON.parse(s.replace(/[\u0000-\u001f]+/g, " ")); } catch { return null; }
  }

  function isJobType(t) {
    const types = Array.isArray(t) ? t : [t];
    return types.some((x) => typeof x === "string" && /(^|[:/])JobPosting$/i.test(x));
  }

  /** Every JobPosting object in the JSON blocks, wherever it sits (arrays, @graph, mainEntity). */
  function findJobPostings(jsonld) {
    const out = [];
    const walk = (node, depth) => {
      if (!node || typeof node !== "object" || depth > 6) return;
      if (Array.isArray(node)) { node.forEach((n) => walk(n, depth + 1)); return; }
      if (isJobType(node["@type"])) out.push(node);
      for (const key of ["@graph", "mainEntity", "itemListElement", "item"]) walk(node[key], depth + 1);
    };
    for (const s of jsonld || []) walk(parseJson(s), 0);
    return out;
  }

  function orgName(org) {
    if (!org) return null;
    if (typeof org === "string") return org;
    if (Array.isArray(org)) return orgName(org[0]);
    return typeof org.name === "string" ? org.name : null;
  }

  function structured(snap) {
    const job = findJobPostings(snap.jsonld)[0];
    if (job) {
      const title = typeof job.title === "string" ? job.title : typeof job.name === "string" ? job.name : null;
      return { by: "structured", title, company: orgName(job.hiringOrganization) };
    }
    if (snap.microdata?.isJob) return { by: "microdata", title: snap.microdata.title, company: snap.microdata.company };
    return null;
  }

  // ---------- rule 2: entity names ----------

  /** Empty, or a first word holding a digit ("2100", "Y99000", "CN05"). */
  function looksLikeEntity(company) {
    if (!company) return true;
    const first = company.trim().split(/\s+/)[0] || "";
    return /\d/.test(first);
  }

  /** "2100 NVIDIA USA" -> "NVIDIA", "100 Salesforce, Inc." -> "Salesforce". Only ever a suggestion. */
  function cleanEntity(company) {
    let words = cleanText(company).replace(/,/g, " ").replace(/\.(com|net|org|io|ai|co)\b/gi, "").split(/\s+/).filter(Boolean);
    if (words.length > 1 && /\d/.test(words[0])) words = words.slice(1);
    while (words.length > 1 && LEGAL_ENDINGS.test(words[words.length - 1])) words.pop();
    return words.join(" ");
  }

  // ---------- rule 3: tab-title split ----------

  const SEPARATORS = [" at ", " @ ", " | ", " - ", " \u2013 ", " \u2014 ", " \u00b7 "];

  /**
   * Try every place a separator appears. A part of the tab title that equals a known title (by the matching
   * key) confirms that title: two visible places agree. The other half becomes the company only if it passes
   * companyOk; otherwise the title is still confirmed and the company stays unknown (task 2: Tesla, Apple, SBC).
   * " at " only reads "title at company".
   * @returns {{company: string|null, title: string} | null}
   */
  function splitTitle(tabTitle, knownTitles) {
    const keys = new Set(knownTitles.filter((t) => t && !GENERIC_HEADING.test(cleanText(t)))
      .map((t) => normalize(trimIds(cleanText(t)))));
    if (!keys.size) return null;
    const full = cleanText(tabTitle).replace(/^job application for\s+/i, "").replace(TAB_SUFFIX, "");
    if (keys.has(normalize(trimIds(full)))) return { company: null, title: full }; // tab title is the job title
    let titleOnly = null;
    for (const sep of SEPARATORS) {
      let i = full.indexOf(sep);
      while (i > 0) {
        const left = full.slice(0, i).trim();
        const right = full.slice(i + sep.length).trim();
        const candidates = sep === " at " ? [[left, right]] : [[left, right], [right, left]];
        for (const [title, company] of candidates) {
          if (!keys.has(normalize(trimIds(title)))) continue;
          if (companyOk(company)) return { company, title };
          titleOnly ??= { company: null, title };
        }
        i = full.indexOf(sep, i + 1);
      }
    }
    return titleOnly;
  }

  function companyOk(c) {
    return c.length >= 1 && c.length <= 60 && !PLATFORM_WORDS.test(c) && !ROLE_WORDS.test(c)
      && !/[|@]|\s[-\u2013\u2014]\s|\d{5,}/.test(c);
  }

  // ---------- rule 2b (task 2): a structured company must be one the page shows ----------

  /** "sephora.com" is an address, not a name. */
  function looksLikeDomain(c) {
    return /^[\w-]+(\.[\w-]+)*\.(com|net|org|io|ai|co)$/i.test(c.trim());
  }

  /**
   * True if the company appears in what the page visibly shows: the tab title, a heading or the site name.
   * Amazon's data names "Amazon.com Services LLC" and "Twitch Interactive, Inc." while the page shows "AtoZ Amazon".
   */
  function shownOnPage(company, snap) {
    const key = normalize(company);
    const visible = normalize([snap.tabTitle, ...(snap.headings || []), snap.meta?.siteName || ""].join(" | "));
    return key.length > 0 && visible.includes(key);
  }

  /**
   * Task 6: is the data's job title the job this page shows? Workday moves between jobs without loading a
   * page and leaves the first job's data behind, so data whose title is in neither the tab title nor a
   * heading is stale. A page that shows no title or heading at all can't be checked, so it passes.
   */
  function titleShown(title, snap) {
    const tab = cleanText(snap.tabTitle || "");
    const parts = [tab, ...tab.split(/\s+(?:[-|@\u2013\u2014]|at)\s+/i), ...(snap.headings || [])];
    const shown = parts.map((t) => normalize(trimIds(cleanText(t || "")))).filter(Boolean);
    if (!shown.length) return true;
    const key = normalize(trimIds(cleanText(title)));
    return shown.some((s) => s.includes(key) || (s.length > 8 && key.includes(s)));
  }

  // ---------- confirm-once memory (task 2: every site, not only Workday) ----------

  // Hiring sites that hold many companies under one address: the first path part names the company.
  const SHARED_HOSTS = /^(job-boards\.greenhouse\.io|boards\.greenhouse\.io|jobs\.ashbyhq\.com|jobs\.lever\.co|apply\.workable\.com|jobs\.smartrecruiters\.com|jobs\.jobvite\.com|ats\.rippling\.com)$/i;

  /** One company's site: the host, plus the company part of the path on shared hiring sites. */
  function siteKeyOf(url) {
    const h = host(url);
    if (!SHARED_HOSTS.test(h)) return h;
    try { return `${h}/${new URL(url).pathname.split("/").filter(Boolean)[0] || ""}`.toLowerCase(); } catch { return h; }
  }

  /**
   * What a confirmed company is remembered under: the company's site plus the name the page's data gave
   * (empty when none). amazon.jobs posts Amazon and Twitch jobs, so "Amazon.com Services LLC" and
   * "Twitch Interactive, Inc." are remembered separately; a new name on a known site is asked once.
   */
  function memoryKeyOf(url, rawCompany) {
    return `${siteKeyOf(url)}|${normalize(rawCompany || "")}`;
  }

  // ---------- the whole read ----------

  /**
   * @param {any} snap page snapshot (snapshot.js)
   * @param {Record<string,string>} [companyMemory] memoryKey -> company Charles confirmed before
   * @returns {Read & {memoryKey: string}}
   */
  function extract(snap, companyMemory = {}) {
    const siteKey = siteKeyOf(snap.url);
    const s = structured(snap);
    const headings = (snap.headings || []).map(cleanText);
    const memoryKey = memoryKeyOf(snap.url, s?.company ? cleanText(s.company) : "");
    const read = { company: null, title: null, companyStatus: /** @type {Status} */ ("missing"),
      titleStatus: /** @type {Status} */ ("missing"), companyBy: null, titleBy: null,
      suggestion: /** @type {{company?: string, title?: string}} */ ({}), siteKey, memoryKey };

    // Title: structured data first (rules 1 and 4).
    // Stale data (task 6) loses its title; its company still names this site's employer.
    const sTitle = s?.title && titleShown(s.title, snap) ? trimIds(cleanText(s.title)) : "";
    if (sTitle) { read.title = sTitle; read.titleStatus = "found"; read.titleBy = s?.by ?? null; }

    // Company: structured, unless it is (or may be) an entity name (rule 2).
    const sCompany = s?.company ? cleanText(s.company) : "";
    const workday = WORKDAY.test(siteKey);
    const trusted = sCompany && !looksLikeEntity(sCompany) && !looksLikeDomain(sCompany) && shownOnPage(sCompany, snap);
    if (trusted && !workday) {
      read.company = sCompany; read.companyStatus = "found"; read.companyBy = s?.by ?? null;
    } else if (companyMemory[memoryKey]) {
      read.company = companyMemory[memoryKey]; read.companyStatus = "found"; read.companyBy = "memory";
    } else if (sCompany) {
      read.companyStatus = "confirm"; read.suggestion.company = cleanEntity(sCompany); read.companyBy = s?.by ?? null;
    }

    // Tab-title split when the company (or the title) is still missing (rule 3).
    if (read.companyStatus === "missing" || read.titleStatus === "missing") {
      const split = splitTitle(snap.tabTitle, [sTitle, ...headings]);
      if (split) {
        if (read.companyStatus === "missing" && split.company) { read.company = split.company; read.companyStatus = "found"; read.companyBy = "title-split"; }
        if (read.titleStatus === "missing") { read.title = trimIds(split.title); read.titleStatus = "found"; read.titleBy = "title-split"; }
      }
    }

    // Missing title: offer the first heading as a starting point in the fill-in form, never as a found value.
    if (read.titleStatus === "missing" && headings[0]) read.suggestion.title = trimIds(headings[0]);
    return read;
  }

  /** Should the page script speak up at all, and is this an application form? */
  function jobSignals(snap) {
    const h = host(snap.url);
    const signals = [];
    if (findJobPostings(snap.jsonld).length) signals.push("structured");
    if (snap.microdata?.isJob) signals.push("microdata");
    if ((snap.frames || []).some((f) => HIRING_HOSTS.test(host(f)))) signals.push("hiring-frame");
    if (snap.form?.resumeField) signals.push("resume-field");
    const applyPath = APPLY_PATH.test(snap.url);
    if (HIRING_HOSTS.test(h) && (applyPath || snap.form?.resumeField)) signals.push("hiring-form");
    const isForm = !!snap.form?.resumeField || applyPath || signals.includes("hiring-frame");
    return { isJob: signals.length > 0, isForm, signals };
  }

  const api = { extract, jobSignals, findJobPostings, splitTitle, cleanEntity, looksLikeEntity, siteKeyOf, memoryKeyOf };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.JobLoggerExtract = api;
})(globalThis);
