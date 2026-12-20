// @ts-check
/**
 * Google Sheets calls. Only the worker loads this file (importScripts); it is the only part that talks to Google.
 * Every call carries the sign-in token from Chrome. Failures come back as a plain reason, never thrown raw.
 *
 *   readHeader(token, sheetId) -> { ok: true, title, tabs: string[], tab, header: string[] }
 *                               | { ok: false, reason: "signed-out" | "no-access" | "not-found" | "offline" | "other", detail }
 */
(function (root) {
  const API = "https://sheets.googleapis.com/v4/spreadsheets";

  async function call(token, url) {
    let res;
    try {
      res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    } catch (e) {
      return { ok: false, reason: "offline", detail: String(e) };
    }
    if (res.ok) return { ok: true, data: await res.json() };
    const reason = res.status === 401 ? "signed-out" : res.status === 403 ? "no-access" : res.status === 404 ? "not-found" : "other";
    return { ok: false, reason, detail: `${res.status} ${await res.text().catch(() => "")}`.slice(0, 300) };
  }

  /** Tab names, then row 1 of the first tab (or the named tab). Reads only; writes nothing. */
  async function readHeader(token, sheetId, tabName) {
    const meta = await call(token, `${API}/${encodeURIComponent(sheetId)}?fields=properties.title,sheets.properties.title`);
    if (!meta.ok) return meta;
    const tabs = meta.data.sheets.map((s) => s.properties.title);
    const tab = tabName && tabs.includes(tabName) ? tabName : tabs[0];
    const range = encodeURIComponent(`'${tab.replace(/'/g, "''")}'!1:1`);
    const row = await call(token, `${API}/${encodeURIComponent(sheetId)}/values/${range}`);
    if (!row.ok) return row;
    return { ok: true, title: meta.data.properties.title, tabs, tab, header: row.data.values?.[0] ?? [] };
  }

  /** The sheet ID out of a pasted Google Sheets link (or the ID itself). */
  function sheetIdFrom(linkOrId) {
    const m = String(linkOrId).match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/);
    if (m) return m[1];
    return /^[A-Za-z0-9_-]{20,}$/.test(String(linkOrId).trim()) ? String(linkOrId).trim() : null;
  }

  root.JobLoggerSheet = { readHeader, sheetIdFrom };
})(globalThis);
