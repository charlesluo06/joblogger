// @ts-check
/**
 * Background worker: the only part that signs in and talks to Google (PLAN.md section 2, shape 1).
 * Chrome may stop this worker at any time, so nothing is kept only in memory: setup and hidden sites
 * live in chrome.storage.local.
 *
 * Messages: loadSetup (read only), saveSetup, unhideSite (task 4); logJob, undo (task 5);
 * pageRead, tabView, confirmCompany (task 6); preview, hideSite (task 7); countEvent (task 9).
 */
importScripts("normalize.js", "sheet.js", "extract.js", "tabs.js");
const G = /** @type {any} */ (globalThis);
const { loadSetup, sheetIdFrom, FIELDS, logJob, undoLog, serial, previewRow } = G.JobLoggerSheet;
const { extract, siteKeyOf } = G.JobLoggerExtract;
const Tabs = G.JobLoggerTabs;

/** One write at a time (task 5): two fast clicks can never pick the same row. */
const queue = serial();
/** One tab-memory change at a time (task 6): the top page and its frames report at once. */
const memQueue = serial();

/*
 * Per-tab memory (task 6), in session storage so it survives the worker being stopped and is gone when
 * Chrome closes. Key "tab:<id>" holds { job, maybe, page }: job and maybe as in tabs.js; page = what the
 * current top address has shown so far ({ url, isJob, isForm }), reset whenever the address changes.
 */
const tabKey = (tabId) => `tab:${tabId}`;
async function getEntry(tabId) {
  return (await chrome.storage.session.get(tabKey(tabId)))[tabKey(tabId)] || null;
}
/** Change one tab's memory through the queue; fn gets the entry and returns the new one. */
function updateEntry(tabId, fn) {
  return memQueue(async () => {
    const next = await fn(await getEntry(tabId));
    await chrome.storage.session.set({ [tabKey(tabId)]: next });
    return next;
  });
}

/** What the card on this tab's top page should show now, and whether to show it at all. */
async function tabView(tabId, tabUrl) {
  const entry = await getEntry(tabId);
  const view = Tabs.view(entry, tabUrl);
  const page = entry?.page?.url === tabUrl ? entry.page : { isJob: false, isForm: false };
  const { hiddenSites = [] } = await chrome.storage.local.get("hiddenSites");
  const hidden = hiddenSites.includes(siteKeyOf(tabUrl));
  // The card shows on postings and forms (PLAN "When the card appears"); never on a hidden site.
  const show = !hidden && (page.isJob || page.isForm);
  const { setup } = await chrome.storage.local.get("setup");
  const { waitingJob } = await chrome.storage.session.get("waitingJob");
  return { view, show, hidden, page, tabUrl, siteKey: siteKeyOf(tabUrl), waitingJob: waitingJob ?? null,
    setup: validSetup(setup) ? { sheetId: setup.sheetId, tab: setup.tab, statusWord: setup.statusWord } : null };
}

/** Tell the tab's top page (frame 0) what to show. The page may be gone; that's fine. */
async function pushView(tabId, tabUrl) {
  const v = await tabView(tabId, tabUrl);
  const { debug } = await chrome.storage.local.get("debug");
  chrome.tabs.sendMessage(tabId, { type: "tabJob", ...v, debug: !!debug }, { frameId: 0 }).catch(() => {});
}

/**
 * Trial counts (task 9), kept on the laptop only; the setup page shows them and can start a new count.
 * Writes go through memQueue so two events at once can't lose one.
 */
function count(name) {
  return memQueue(async () => {
    const { counts = {} } = await chrome.storage.local.get("counts");
    counts[name] = (counts[name] || 0) + 1;
    await chrome.storage.local.set({ counts });
  });
}
/** What the card may count from the fill-in form (PLAN task 9). Anything else is refused. */
const CARD_COUNTS = new Set([
  "formUsed:title", "formUsed:company", "formUsed:both", "formUsed:confirm", "formUsed:user",
  "companyTyped", "titleTyped", "suggestionConfirmed", "suggestionChanged",
]);

/** A Google token from Chrome's own sign-in. interactive=true may show Google's consent window once. */
async function getToken(interactive) {
  try {
    const result = await chrome.identity.getAuthToken({ interactive });
    return typeof result === "string" ? result : result?.token ?? null;
  } catch (e) {
    console.warn("getAuthToken failed:", e);
    return null;
  }
}

/** Run a Sheets call with a token; if Google says the token is stale, drop it from Chrome's cache and retry once. */
async function withToken(fn, interactive = true) {
  let token = await getToken(interactive);
  if (!token) return { ok: false, reason: "signed-out", detail: "Chrome gave no token" };
  let res = await fn(token);
  if (!res.ok && res.reason === "signed-out") {
    await chrome.identity.removeCachedAuthToken({ token });
    token = await getToken(interactive);
    if (token) res = await fn(token);
  }
  return res;
}

/** A setup is complete when the sheet, tab, all five columns (all different) and a status word are set. */
function validSetup(s) {
  if (!s?.sheetId || !s.tab || !s.statusWord?.trim()) return false;
  const picked = FIELDS.map((f) => s.cols?.[f]);
  return picked.every((c) => Number.isInteger(c)) && new Set(picked).size === picked.length;
}

const handlers = {
  async loadSetup(msg) {
    const sheetId = sheetIdFrom(msg.sheetLink);
    if (!sheetId) return { ok: false, reason: "bad-link" };
    return withToken((token) => loadSetup(token, sheetId, msg.tab, msg.cols));
  },
  async saveSetup(msg) {
    if (!validSetup(msg.setup)) return { ok: false, reason: "incomplete" };
    const { sheetId, tab, cols, statusWord } = msg.setup;
    await chrome.storage.local.set({ setup: { sheetId, tab, cols, statusWord: statusWord.trim(), savedAt: new Date().toISOString() } });
    return { ok: true };
  },
  /**
   * Log one job. The result is LogResult (PLAN.md). The last write is kept in session storage for Undo;
   * a failed job is kept as the waiting job, so nothing is lost if Chrome stops this worker.
   */
  async logJob(msg) {
    const { setup } = await chrome.storage.local.get("setup");
    if (!validSetup(setup)) return { kind: "failed", reason: "no-setup", job: msg.job };
    const result = await queue(() => withToken(async (token) => {
      const r = await logJob(token, setup, msg.job);
      // withToken retries on "signed-out"; give it that shape for failed writes.
      return r.kind === "failed" ? { ok: false, reason: r.reason, result: r } : { ok: true, result: r };
    }));
    const r = result.result ?? { kind: "failed", reason: result.reason, detail: result.detail, job: msg.job };
    if (r.kind === "logged") {
      await chrome.storage.session.set({ lastLog: { ...r, at: Date.now() }, waitingJob: null });
      await count("logs");
    } else if (r.kind === "failed") {
      await chrome.storage.session.set({ waitingJob: { ...msg.job, reason: r.reason } });
      await count(`failed:${r.reason}`);
    } else if (r.kind === "duplicate") {
      await chrome.storage.session.set({ waitingJob: null });
      await count("duplicatesStopped");
    }
    return r;
  },
  /**
   * The page script asks for a one-time code before it adds the card frame (task 7). Any site can read the
   * frame's address and embed card.html itself, so the card must hand this code back (claimCard) before the
   * worker takes a log from it.
   */
  async cardNonce(_msg, sender) {
    if (sender.tab?.id == null || sender.frameId !== 0) return { ok: false };
    const nonce = crypto.randomUUID();
    await chrome.storage.session.set({ [`card:${sender.tab.id}`]: { nonce, frameId: null } });
    return { ok: true, nonce };
  },
  async claimCard(msg, sender) {
    const key = `card:${sender.tab?.id}`;
    const rec = (await chrome.storage.session.get(key))[key];
    if (!rec || !msg.nonce || rec.nonce !== msg.nonce || rec.frameId != null) return { ok: false };
    await chrome.storage.session.set({ [key]: { nonce: rec.nonce, frameId: sender.frameId } });
    return { ok: true };
  },
  /** The card's Undo undoes its own row only, never a later log from another tab. */
  async undo(msg) {
    const { setup } = await chrome.storage.local.get("setup");
    const { lastLog } = await chrome.storage.session.get("lastLog");
    if (!lastLog || (msg.row != null && lastLog.row !== msg.row)) return { ok: false, reason: "nothing-to-undo" };
    const res = await queue(() => withToken((token) => undoLog(token, setup, lastLog)));
    if (res.ok) {
      await chrome.storage.session.set({ lastLog: null });
      await count("undos");
    }
    return res;
  },
  /**
   * A page or frame read itself (reader.js). Read it with the company memory, fold it into the tab's
   * memory with the complete-beats-incomplete rules, then tell the top page what to show.
   */
  async pageRead(msg, sender) {
    const tabId = sender.tab?.id, tabUrl = sender.tab?.url;
    if (tabId == null || !tabUrl) return { ok: false };
    const { companyMemory = {} } = await chrome.storage.local.get("companyMemory");
    const now = Date.now();
    const read = Tabs.stamp(extract(msg.snap, companyMemory), msg.snap, tabUrl, now);
    await updateEntry(tabId, (entry) => {
      const next = Tabs.remember(entry, read, !!msg.quiet, now);
      let page = entry?.page?.url === tabUrl ? entry.page : { url: tabUrl, isJob: false, isForm: false };
      if (!msg.quiet) page = { url: tabUrl, isJob: page.isJob || !!msg.signals?.isJob, isForm: page.isForm || !!msg.signals?.isForm };
      return { ...next, page };
    });
    await pushView(tabId, tabUrl);
    return { ok: true };
  },
  /**
   * Task 7: the card's sheet slice before anything is written (row above, next row, already logged?).
   * Never pops up Google's sign-in on its own: a page load is not a click.
   */
  async preview(msg) {
    const { setup } = await chrome.storage.local.get("setup");
    if (!validSetup(setup)) return { ok: false, reason: "no-setup" };
    return withToken((token) => previewRow(token, setup, msg.job), false);
  },
  /** "Don't show on this site" from the card menu; undone from the setup page. */
  async hideSite(msg, sender) {
    const site = msg.siteKey;
    if (!site) return { ok: false };
    const { hiddenSites = [] } = await chrome.storage.local.get("hiddenSites");
    if (!hiddenSites.includes(site)) await chrome.storage.local.set({ hiddenSites: [...hiddenSites, site] });
    await count("sitesHidden");
    if (sender.tab?.id != null && sender.tab.url) await pushView(sender.tab.id, sender.tab.url);
    return { ok: true };
  },
  /** The card and popup ask what this tab holds (task 7). */
  async tabView(msg, sender) {
    const tabId = msg.tabId ?? sender.tab?.id;
    const tab = await chrome.tabs.get(tabId);
    return tabView(tabId, tab.url);
  },
  /**
   * Charles confirmed or typed a company for a page's data name. Remember it for that site and name
   * (extract.js rule 3b), and apply it to every open tab holding a read with the same key.
   */
  async confirmCompany(msg) {
    const company = String(msg.company || "").trim();
    if (!msg.memoryKey || !company) return { ok: false, reason: "incomplete" };
    const { companyMemory = {} } = await chrome.storage.local.get("companyMemory");
    companyMemory[msg.memoryKey] = company;
    await chrome.storage.local.set({ companyMemory });
    const all = await chrome.storage.session.get(null);
    for (const key of Object.keys(all).filter((k) => k.startsWith("tab:"))) {
      const tabId = Number(key.slice(4));
      await updateEntry(tabId, (entry) => entry && { ...Tabs.applyConfirmed(entry, msg.memoryKey, company), page: entry.page });
    }
    return { ok: true };
  },
  /** The card counts what happened in its fill-in form (task 9). */
  async countEvent(msg) {
    const names = (Array.isArray(msg.names) ? msg.names : []).filter((n) => CARD_COUNTS.has(n));
    for (const n of names) await count(n);
    return { ok: true };
  },
  async unhideSite(msg) {
    const { hiddenSites = [] } = await chrome.storage.local.get("hiddenSites");
    await chrome.storage.local.set({ hiddenSites: hiddenSites.filter((s) => s !== msg.site) });
    return { ok: true };
  },
};

/*
 * Who may send what (task 7). Extension pages outside a tab (setup page, toolbar popup) may send anything.
 * Inside a tab, the page script (a content script) may only report reads and ask for a card code; every
 * other message must come from the card frame that claimed this tab's one-time code.
 */
const FROM_PAGE_SCRIPT = new Set(["pageRead", "cardNonce"]);
const EXT_ORIGIN = chrome.runtime.getURL("");
const CARD_URL = chrome.runtime.getURL("card.html");
async function allowed(msg, sender) {
  if (sender.id !== chrome.runtime.id) return false;
  if (!sender.tab) return true;
  // The setup page open in a tab: an extension page that websites can't embed (not web-accessible).
  if (sender.url?.startsWith(EXT_ORIGIN) && !sender.url.startsWith(CARD_URL)) return true;
  if (FROM_PAGE_SCRIPT.has(msg.type)) return true;
  if (msg.type === "claimCard") return !!sender.url?.startsWith(CARD_URL);
  if (!sender.url?.startsWith(CARD_URL)) return false;
  const key = `card:${sender.tab.id}`;
  const rec = (await chrome.storage.session.get(key))[key];
  return !!rec && rec.frameId === sender.frameId;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const handler = handlers[msg?.type];
  if (!handler) return reply({ ok: false, reason: "unknown-message" });
  allowed(msg, sender)
    .then((ok) => (ok ? handler(msg, sender) : { ok: false, reason: "not-allowed" }))
    .then(reply, (e) => reply({ ok: false, reason: "other", detail: String(e) }));
  return true; // the reply comes later
});

// A tab opened from another tab (Apply opens a new tab) starts with a copy of the opener's job.
chrome.tabs.onCreated.addListener((tab) => {
  if (tab.id == null || tab.openerTabId == null) return;
  const opener = tab.openerTabId;
  getEntry(opener).then((openerEntry) => {
    if (!openerEntry) return;
    const copy = { job: openerEntry.job ?? null, maybe: openerEntry.maybe ?? null };
    return updateEntry(tab.id, (own) => {
      const kept = Tabs.copyToNewTab(copy, own);
      return { ...kept, page: own?.page ?? null };
    });
  });
});

// A closed tab's memory goes with it.
chrome.tabs.onRemoved.addListener((tabId) => {
  memQueue(() => chrome.storage.session.remove([tabKey(tabId), `card:${tabId}`]));
});

