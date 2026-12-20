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

  /**
   * The card on the page (task 7): a frame holding card.html, top-right, just under the toolbar, fixed while
   * scrolling. The frame keeps the page's styles out and the page's scripts away from the card. × hides it
   * for this job until the tab shows a different job.
   */
  const card = {
    /** @type {HTMLIFrameElement|null} */ frame: null,
    dismissed: "",
    key: "",
    creating: false,
    async update(msg) {
      const key = msg.view?.job?.url || location.href;
      if (!msg.show || this.dismissed === key) return this.remove();
      this.key = key;
      if (this.frame?.isConnected) return this.frame.contentWindow?.postMessage({ jobLogger: "refresh" }, CARD_ORIGIN);
      // The page reads itself several times while loading; only the first read may make the card.
      if (this.creating) return;
      this.creating = true;
      try {
        const code = await chrome.runtime.sendMessage({ type: "cardNonce" }).catch((e) => ({ ok: false, error: String(e) }));
        if (msg.debug) document.documentElement.dataset.jobLoggerCard = JSON.stringify({ code: code?.ok ? "ok" : code });
        if (!code?.ok) return;
        const f = document.createElement("iframe");
        f.src = `${chrome.runtime.getURL("card.html")}#${code.nonce}`;
        f.title = "Job Logger";
        f.setAttribute("allowtransparency", "true");
        f.style.cssText = "all:initial;position:fixed;top:4px;width:372px;height:0;border:0;z-index:2147483647;" +
          "background:transparent;color-scheme:normal;display:block;visibility:visible;opacity:1;transform:none;";
        placeCard(f);
        document.documentElement.append(f);
        this.frame = f;
      } finally {
        this.creating = false;
      }
    },
    remove() {
      this.frame?.remove();
      this.frame = null;
    },
  };
  const CARD_ORIGIN = new URL(chrome.runtime.getURL("")).origin;

  /**
   * Which side the card sits on. Left by default: autofill extensions like Simplify dock their panel on the
   * right on the same top layer, and whichever is added last covers the other. The card's menu flips it.
   * Read once at start and kept up to date, so placing the card never waits.
   */
  let cardSide = "left";
  chrome.storage.local.get("cardSide").then((r) => { cardSide = r.cardSide || "left"; if (card.frame) placeCard(card.frame); }).catch(() => {});
  function placeCard(f) {
    f.style.setProperty("left", cardSide === "left" ? "4px" : "auto", "important");
    f.style.setProperty("right", cardSide === "left" ? "auto" : "4px", "important");
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.cardSide) return;
    cardSide = changes.cardSide.newValue || "left";
    if (card.frame) placeCard(card.frame);
  });

  // Only our own frame may size or close the card: a page can't fake event.source.
  addEventListener("message", (e) => {
    if (!card.frame || e.source !== card.frame.contentWindow || e.origin !== CARD_ORIGIN) return;
    if (e.data?.jobLogger === "size") {
      card.frame.style.height = `${Math.min(Number(e.data.height) || 0, innerHeight - 8)}px`;
      card.frame.style.width = `${Math.min(Math.max(Number(e.data.width) || 372, 60), 372)}px`;
    }
    if (e.data?.jobLogger === "side") {
      cardSide = e.data.side === "right" ? "right" : "left";
      placeCard(card.frame);
    }
    if (e.data?.jobLogger === "close") {
      card.dismissed = card.key;
      card.remove();
    }
  });

  if (window.top === window) {
    // The worker tells the top page which job this tab holds and whether to show the card.
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg?.type !== "tabJob") return;
      card.update(msg);
      // Debug only (turned on from the setup page with ?debug=1): lets a test read what the card would show.
      if (msg.debug) document.documentElement.dataset.jobLogger = JSON.stringify({ show: msg.show, ...msg.view && {
        company: msg.view.job.company, title: msg.view.job.title, companyStatus: msg.view.job.companyStatus,
        suggestion: msg.view.job.suggestion, link: msg.view.job.url, source: msg.view.source } });
      else delete document.documentElement.dataset.jobLogger;
    });
  }

  readSoon();
})();
