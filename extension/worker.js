// @ts-check
/**
 * Background worker: the only part that signs in and talks to Google (PLAN.md section 2, shape 1).
 * Task 3 skeleton: sign-in and reading the sheet's header row. Chrome may stop this worker at any time,
 * so nothing is kept only in memory; setup lives in chrome.storage.local.
 */
importScripts("sheet.js");
const { readHeader, sheetIdFrom } = /** @type {any} */ (globalThis).JobLoggerSheet;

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

/** Read the header row; if Google says the token is stale, drop it from Chrome's cache and try once more. */
async function readHeaderWithRetry(sheetId, tab) {
  let token = await getToken(true);
  if (!token) return { ok: false, reason: "signed-out", detail: "Chrome gave no token" };
  let res = await readHeader(token, sheetId, tab);
  if (!res.ok && res.reason === "signed-out") {
    await chrome.identity.removeCachedAuthToken({ token });
    token = await getToken(true);
    if (token) res = await readHeader(token, sheetId, tab);
  }
  return res;
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  (async () => {
    if (msg.type === "readHeader") {
      const sheetId = sheetIdFrom(msg.sheetLink);
      if (!sheetId) return reply({ ok: false, reason: "bad-link" });
      await chrome.storage.local.set({ setup: { sheetId, tab: msg.tab || null } });
      return reply(await readHeaderWithRetry(sheetId, msg.tab));
    }
    if (msg.type === "signIn") return reply({ ok: !!(await getToken(true)) });
    reply({ ok: false, reason: "unknown-message" });
  })();
  return true; // the reply comes later
});

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
