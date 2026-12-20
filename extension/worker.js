// @ts-check
/**
 * Background worker: the only part that signs in and talks to Google (PLAN.md section 2, shape 1).
 * Chrome may stop this worker at any time, so nothing is kept only in memory: setup and hidden sites
 * live in chrome.storage.local.
 *
 * Messages (task 4): loadSetup (read only), saveSetup, unhideSite.
 */
importScripts("sheet.js");
const { loadSetup, sheetIdFrom, FIELDS } = /** @type {any} */ (globalThis).JobLoggerSheet;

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
async function withToken(fn) {
  let token = await getToken(true);
  if (!token) return { ok: false, reason: "signed-out", detail: "Chrome gave no token" };
  let res = await fn(token);
  if (!res.ok && res.reason === "signed-out") {
    await chrome.identity.removeCachedAuthToken({ token });
    token = await getToken(true);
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
  async unhideSite(msg) {
    const { hiddenSites = [] } = await chrome.storage.local.get("hiddenSites");
    await chrome.storage.local.set({ hiddenSites: hiddenSites.filter((s) => s !== msg.site) });
    return { ok: true };
  },
};

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  const handler = handlers[msg?.type];
  if (!handler) return reply({ ok: false, reason: "unknown-message" });
  handler(msg).then(reply, (e) => reply({ ok: false, reason: "other", detail: String(e) }));
  return true; // the reply comes later
});

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
