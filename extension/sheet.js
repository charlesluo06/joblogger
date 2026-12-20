// @ts-check
/**
 * Google Sheets calls, plus the pure rules about the sheet. Only the worker loads this file (importScripts);
 * it is the only part that talks to Google. Node tests load the pure rules through module.exports.
 * Every call carries the sign-in token from Chrome. Failures come back as a plain reason, never thrown raw:
 *   { ok: false, reason: "signed-out" | "no-access" | "not-found" | "offline" | "other", detail }
 */
(function (root) {
  const API = "https://sheets.googleapis.com/v4/spreadsheets";
  const FIELDS = /** @type {const} */ (["company", "role", "date", "status", "link"]);

  // ---------- pure rules (tested in Node) ----------

  /** 0 -> "A", 25 -> "Z", 26 -> "AA". */
  function colLetter(i) {
    let s = "";
    for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
  }

  /** The sheet ID out of a pasted Google Sheets link (or the ID itself). */
  function sheetIdFrom(linkOrId) {
    const m = String(linkOrId).match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/);
    if (m) return m[1];
    return /^[A-Za-z0-9_-]{20,}$/.test(String(linkOrId).trim()) ? String(linkOrId).trim() : null;
  }

  // For each field: an exact header name first, then a looser word. Exact beats loose; each column is used once.
  const GUESS = {
    company: [/^(company|company name|employer|organi[sz]ation)$/i, /company|employer/i],
    role: [/^(role|title|job title|position|job)$/i, /role|title|position/i],
    date: [/^(applied|date applied|applied on|application date|date)$/i, /applied|date/i],
    status: [/^(status|stage)$/i, /status/i],
    link: [/^(link|url|job link|job url|posting|posting link)$/i, /link|url/i],
  };

  /** Header row -> { company: 0, role: 1, ... } (column index, or null when no header fits). */
  function guessColumns(header) {
    const names = header.map((h) => String(h ?? "").trim());
    /** @type {Record<string, number|null>} */
    const cols = { company: null, role: null, date: null, status: null, link: null };
    const used = new Set();
    for (const strength of [0, 1]) {
      for (const f of FIELDS) {
        if (cols[f] !== null) continue;
        const i = names.findIndex((n, idx) => n && !used.has(idx) && GUESS[f][strength].test(n));
        if (i >= 0) { cols[f] = i; used.add(i); }
      }
    }
    return cols;
  }

  /**
   * The next row to write (1-based sheet row): the first row after the last filled Company, Role or Link cell.
   * Not Google's "append": the Emailed checkbox fills every row, so append would land at the bottom (PLAN.md B9).
   * @param {string[][]} columns values of the company, role and link columns from row 2 down
   */
  function nextRowFrom(columns) {
    let last = 0; // index within the data rows; 0 = no data
    for (const col of columns) {
      for (let i = col.length - 1; i >= 0; i--) {
        if (String(col[i] ?? "").trim() !== "") { last = Math.max(last, i + 1); break; }
      }
    }
    return last + 2; // +1 past the last filled data row, +1 for the header row
  }

  /** Dropdown words from a cell's data validation rule, or [] when it isn't a plain list. */
  function listOptions(validation) {
    const c = validation?.condition;
    if (c?.type !== "ONE_OF_LIST") return [];
    return (c.values || []).map((v) => v.userEnteredValue).filter(Boolean);
  }

  // ---------- Google calls ----------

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

  const q = (tab) => `'${tab.replace(/'/g, "''")}'`;

  /** Tab names, then row 1 of the first tab (or the named tab). Reads only. */
  async function readHeader(token, sheetId, tabName) {
    const meta = await call(token, `${API}/${encodeURIComponent(sheetId)}?fields=properties.title,sheets.properties.title`);
    if (!meta.ok) return meta;
    const tabs = meta.data.sheets.map((s) => s.properties.title);
    const tab = tabName && tabs.includes(tabName) ? tabName : tabs[0];
    const row = await call(token, `${API}/${encodeURIComponent(sheetId)}/values/${encodeURIComponent(`${q(tab)}!1:1`)}`);
    if (!row.ok) return row;
    return { ok: true, title: meta.data.properties.title, tabs, tab, header: row.data.values?.[0] ?? [] };
  }

  /**
   * Everything the setup page shows, read only: header, column guesses (unless cols are given), the status
   * dropdown's words, rules on the link column, the next row, and what its five target cells hold now (formulas too).
   */
  async function loadSetup(token, sheetId, tabName, givenCols) {
    const head = await readHeader(token, sheetId, tabName);
    if (!head.ok) return head;
    const cols = givenCols && FIELDS.every((f) => f in givenCols) ? givenCols : guessColumns(head.header);
    const base = `${API}/${encodeURIComponent(sheetId)}`;
    const letter = (f) => (cols[f] === null ? null : colLetter(cols[f]));

    // Next row, from the Company, Role and Link columns.
    const keyCols = ["company", "role", "link"].map(letter).filter(Boolean);
    let nextRow = 2;
    if (keyCols.length) {
      const ranges = keyCols.map((L) => `ranges=${encodeURIComponent(`${q(head.tab)}!${L}2:${L}`)}`).join("&");
      const got = await call(token, `${base}/values:batchGet?majorDimension=COLUMNS&${ranges}`);
      if (!got.ok) return got;
      nextRow = nextRowFrom(got.data.valueRanges.map((v) => v.values?.[0] ?? []));
    }

    // Status dropdown (row 2 of the status column) and any rule on the link column (rows 2-6).
    const gridRanges = [];
    if (letter("status")) gridRanges.push(`${q(head.tab)}!${letter("status")}2`);
    if (letter("link")) gridRanges.push(`${q(head.tab)}!${letter("link")}2:${letter("link")}6`);
    let statusOptions = [];
    let linkRule = null;
    if (gridRanges.length) {
      const g = await call(token, `${base}?includeGridData=true&fields=sheets.data(startColumn,rowData.values(dataValidation))&` +
        gridRanges.map((r) => `ranges=${encodeURIComponent(r)}`).join("&"));
      if (!g.ok) return g;
      for (const d of g.data.sheets[0].data) {
        const rules = (d.rowData || []).map((r) => r.values?.[0]?.dataValidation).filter(Boolean);
        if (cols.status !== null && d.startColumn === cols.status) statusOptions = listOptions(rules[0]);
        if (cols.link !== null && d.startColumn === cols.link && rules.length) linkRule = rules[0].condition?.type || "a rule";
      }
    }

    // What the five target cells in the next row hold right now (formulas as written).
    const targets = FIELDS.filter((f) => cols[f] !== null);
    let before = {};
    if (targets.length) {
      const ranges = targets.map((f) => `ranges=${encodeURIComponent(`${q(head.tab)}!${letter(f)}${nextRow}`)}`).join("&");
      const got = await call(token, `${base}/values:batchGet?valueRenderOption=FORMULA&${ranges}`);
      if (!got.ok) return got;
      targets.forEach((f, i) => { before[f] = got.data.valueRanges[i].values?.[0]?.[0] ?? ""; });
    }

    return { ok: true, sheetId, title: head.title, tabs: head.tabs, tab: head.tab, header: head.header,
      cols, statusOptions, linkRule, nextRow, before };
  }

  const api = { FIELDS, colLetter, sheetIdFrom, guessColumns, nextRowFrom, listOptions, readHeader, loadSetup };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.JobLoggerSheet = api;
})(globalThis);
