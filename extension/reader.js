// @ts-check
/**
 * Page script, in every https page and frame (PLAN.md section 2). It builds the page snapshot, decides
 * whether the page is worth mentioning, and tells the worker. It keeps no state the worker needs:
 * the worker owns the tab's job memory.
 *
 * Silent unless the page has a job signal or a form (or, on the top page only, a tab title that confirms a
 * job title). Re-reads when a one-page app (Workday) changes the address or the tab title, and a few
 * seconds after load, since some sites add their job data late.
 * Only the top page will show the card (task 7); frames only report.
 */
(function () {
  const g = /** @type {any} */ (globalThis);
  const { takeSnapshot } = g.JobLoggerSnapshot;
  const { extract, jobSignals } = g.JobLoggerExtract;
  const { reportKind } = g.JobLoggerTabs;

  let lastSent = "";
  let lastUrl = location.href;
  let lastTitle = document.title;
  /** @type {number[]} */
  let timers = [];

  function report() {
    if (!chrome.runtime?.id) return stop(); // the extension was reloaded; this copy of the script is orphaned
    const snap = takeSnapshot();
    const signals = jobSignals(snap);
    const kind = reportKind(signals, extract(snap, {}), snap.isFrame);
    if (!kind) return;
    const key = JSON.stringify([snap, kind]);
    if (key === lastSent) return; // nothing new since the last report
    lastSent = key;
    chrome.runtime.sendMessage({ type: "pageRead", snap, signals, quiet: kind === "quiet" }).catch(() => {});
  }

  /** Read now, then again shortly, since job data and headings often arrive after the page "loads". */
  function readSoon() {
    timers.forEach(clearTimeout);
    report();
    timers = [600, 2000, 5000].map((ms) => setTimeout(report, ms));
  }

  // One-page apps change the address without loading a page; Chrome gives page scripts no event for that.
  const watch = setInterval(() => {
    if (location.href !== lastUrl || document.title !== lastTitle) {
      lastUrl = location.href;
      lastTitle = document.title;
      readSoon();
    }
  }, 700);

  function stop() {
    clearInterval(watch);
    timers.forEach(clearTimeout);
  }

  if (window.top === window) {
    // The worker tells the top page which job this tab holds and whether to show the card (drawn in task 7).
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg?.type !== "tabJob") return;
      g.JobLoggerCard?.update(msg);
      // Debug only (turned on from the setup page with ?debug=1): lets a test read what the card would show.
      if (msg.debug) document.documentElement.dataset.jobLogger = JSON.stringify({ show: msg.show, ...msg.view && {
        company: msg.view.job.company, title: msg.view.job.title, companyStatus: msg.view.job.companyStatus,
        suggestion: msg.view.job.suggestion, link: msg.view.job.url, source: msg.view.source } });
      else delete document.documentElement.dataset.jobLogger;
    });
  }

  readSoon();
})();
