// @ts-check
/**
 * Per-tab job memory rules (PLAN.md "Remembering the job in a tab"). Pure functions: the worker stores
 * the results in chrome.storage.session; Node tests call them directly.
 *
 * A "read" is extract.js's output plus the job's link (url) and when it was read (at).
 * Each tab remembers an Entry = { job, maybe }:
 *   job   - the job from pages with a job signal (structured data, hiring-site form, resume field)
 *   maybe - a title read on a page with no job signal (Tesla, Apple, Oracle postings: the tab title equals
 *           the heading). Offered only on a form on the same site, since any page can look like that.
 */
(function (root) {
  const T = typeof module === "object" && module.exports ? require("./normalize.js") : root.JobLoggerText;

  /** A remembered job from another page is offered for this long; older ones are dropped. */
  const KEEP_MS = 60 * 60 * 1000;

  const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
  const fresh = (read, now) => (read && now - read.at <= KEEP_MS ? read : null);

  /** 2 = complete (company and title both found), 1 = names a job but needs input, 0 = nothing. */
  function rank(read) {
    if (!read) return 0;
    if (read.companyStatus === "found" && read.titleStatus === "found") return 2;
    return read.title || read.company || read.suggestion?.company ? 1 : 0;
  }

  const sameTitle = (a, b) => !!a?.title && !!b?.title && T.normalize(a.title) === T.normalize(b.title);

  /**
   * Complete beats incomplete. The same job read again (the form after its posting) only fills in what was
   * missing and keeps the posting's link; a different title is a different job and always wins; a read with
   * less never replaces more.
   */
  function pick(stored, read) {
    const r = rank(read);
    if (r === 0) return stored;
    if (!stored) return read;
    if (sameTitle(stored, read)) return r > rank(stored) ? { ...read, url: stored.url } : stored;
    if (read.title && stored.title) return read;
    return r > rank(stored) ? read : stored;
  }

  /**
   * The tab's memory after one page or frame read.
   * @param {{job?: any, maybe?: any}|null} entry
   * @param {boolean} quiet the page had no job signal
   */
  function remember(entry, read, quiet, now = Date.now()) {
    const job = fresh(entry?.job, now), maybe = fresh(entry?.maybe, now);
    if (quiet) return { job, maybe: read?.titleStatus === "found" ? read : maybe };
    return { job: pick(job, read), maybe };
  }

  /**
   * What the card shows on a page: the newest usable job, and whether it came from this page or from
   * the posting left behind. The link logged is always the job's own link.
   */
  function view(entry, pageUrl, now = Date.now()) {
    const job = fresh(entry?.job, now);
    const maybe = fresh(entry?.maybe, now);
    const usableMaybe = maybe && hostOf(maybe.url) === hostOf(pageUrl) ? maybe : null;
    const chosen = job && usableMaybe ? (usableMaybe.at > job.at ? usableMaybe : job) : job || usableMaybe;
    if (!chosen) return null;
    const here = T.linkKey(chosen.url) === T.linkKey(pageUrl);
    return { job: chosen, source: here ? "this-page" : "job-page-left" };
  }

  /** A new tab opened from a tab gets a copy of the opener's memory, unless it already read its own. */
  function copyToNewTab(openerEntry, newEntry) {
    return newEntry?.job || newEntry?.maybe ? newEntry : openerEntry || null;
  }

  /** After Charles confirms a company, every remembered read with the same memory key uses it. */
  function applyConfirmed(entry, memoryKey, company) {
    const fix = (read) => (read && read.memoryKey === memoryKey ? { ...read, company, companyStatus: "found", companyBy: "memory" } : read);
    return entry ? { job: fix(entry.job), maybe: fix(entry.maybe) } : entry;
  }

  /**
   * Turn extract.js's read into a remembered job. A frame's own address (a Greenhouse form embedded on a
   * company site) names the form, not the job, so a frame's job is linked to the tab's address instead.
   */
  function stamp(read, snap, tabUrl, now = Date.now()) {
    return { ...read, url: snap.isFrame && tabUrl ? tabUrl : snap.url, at: now };
  }

  /**
   * Should a page or frame tell the worker about itself? "loud" with a job signal or a form; "quiet" for a
   * top page whose tab title confirms a title (the maybe slot); otherwise it stays silent.
   * @returns {"loud"|"quiet"|null}
   */
  function reportKind(signals, read, isFrame) {
    if (signals.isJob || signals.isForm) return "loud";
    return !isFrame && read?.titleStatus === "found" ? "quiet" : null;
  }

  const api = { KEEP_MS, rank, pick, remember, view, copyToNewTab, applyConfirmed, stamp, reportKind };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.JobLoggerTabs = api;
})(globalThis);
