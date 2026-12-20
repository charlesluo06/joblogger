// @ts-check
/**
 * Page snapshot: the few pieces of the live page the reader needs, gathered into one small object.
 * It reads; it decides nothing. extract.js does the deciding, so the same rules run in Chrome and in Node tests.
 *
 * Snapshot = { url, tabTitle, isFrame, jsonld: string[], microdata: {isJob, title, company},
 *              headings: string[], meta: {siteName, ogTitle},
 *              form: {fileInputs, resumeField, emailField, phoneField}, frames: string[] }
 */
(function (root) {
  const RESUME = /\b(resume|résumé|cv|curriculum)\b/i;

  function text(el) {
    return (el?.textContent || "").replace(/\s+/g, " ").trim();
  }

  function microdata(doc) {
    const job = doc.querySelector('[itemtype*="schema.org/JobPosting" i]');
    if (!job) return { isJob: false, title: null, company: null };
    const title = job.querySelector('[itemprop="title"]');
    const org = job.querySelector('[itemprop="hiringOrganization"]');
    const orgName = org?.querySelector('[itemprop="name"]');
    const content = (el) => el?.getAttribute("content") || text(el) || null;
    return { isJob: true, title: content(title), company: content(orgName) || content(org) };
  }

  /** A file input counts as a resume field if its own attributes or the text just around it mention a resume. */
  function resumeField(doc) {
    const inputs = [...doc.querySelectorAll('input[type="file"]')];
    for (const input of inputs) {
      const attrs = ["name", "id", "aria-label", "data-automation-id", "accept"].map((a) => input.getAttribute(a) || "").join(" ");
      if (RESUME.test(attrs)) return true;
      let box = input.parentElement;
      for (let i = 0; i < 4 && box; i++, box = box.parentElement) {
        if (RESUME.test(text(box).slice(0, 400))) return true;
      }
    }
    // Workday and others hide the input until a button is pressed; the button names it.
    return [...doc.querySelectorAll('[data-automation-id*="resume" i], [data-automation-id*="file-upload" i]')].length > 0;
  }

  function takeSnapshot(doc = document, win = window) {
    const meta = (p) => doc.querySelector(`meta[property="${p}"], meta[name="${p}"]`)?.getAttribute("content") || null;
    return {
      url: win.location.href,
      tabTitle: doc.title || "",
      isFrame: win.top !== win,
      jsonld: [...doc.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent || "").filter(Boolean),
      microdata: microdata(doc),
      headings: [...doc.querySelectorAll("h1"), ...[...doc.querySelectorAll("h2")].slice(0, 3)].map(text).filter(Boolean).slice(0, 6),
      meta: { siteName: meta("og:site_name"), ogTitle: meta("og:title") },
      form: {
        fileInputs: doc.querySelectorAll('input[type="file"]').length,
        resumeField: resumeField(doc),
        emailField: !!doc.querySelector('input[type="email"], input[name*="email" i], input[autocomplete="email"]'),
        phoneField: !!doc.querySelector('input[type="tel"], input[name*="phone" i], input[autocomplete="tel"]'),
      },
      frames: [...doc.querySelectorAll("iframe[src]")].map((f) => f.getAttribute("src") || "").filter((s) => /^https?:/i.test(s)).slice(0, 10),
    };
  }

  const api = { takeSnapshot };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.JobLoggerSnapshot = api;
})(globalThis);
