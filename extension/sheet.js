// @ts-check
/**
 * Google Sheets calls, plus the pure rules about the sheet. Only the worker loads this file (importScripts);
 * it is the only part that talks to Google. Node tests load the pure rules through module.exports.
 * Every call carries the sign-in token from Chrome. Failures come back as a plain reason, never thrown raw:
 *   { ok: false, reason: "signed-out" | "no-access" | "not-found" | "offline" | "other", detail }
 */
(function (root) {
  const T = typeof module === "object" && module.exports ? require("./normalize.js") : root.JobLoggerText;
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

  /** Sheets stores dates as days since 12/30/1899. Today as that number, from the laptop's local date. */
  function dateSerial(d) {
    return (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 86400000;
  }

  function mmddyy(d) {
    return [d.getMonth() + 1, d.getDate(), d.getFullYear() % 100].map((n) => String(n).padStart(2, "0")).join("/");
  }

  /**
   * Is this job already in the sheet? By link first (tracking parts of the address ignored), then by company
   * and title with the matching key. rows: [{ row, company, role, link, date }]
   */
  function findDuplicate(job, rows) {
    const link = job.url ? T.linkKey(job.url) : "";
    if (link) {
      const hit = rows.find((r) => r.link && T.linkKey(r.link) === link);
      if (hit) return { row: hit.row, date: hit.date, by: "link" };
    }
    const c = T.normalize(job.company), t = T.normalize(job.title);
    if (!c || !t) return null; // a half-read job (task 7 preview) never matches by name
    const hit = rows.find((r) => T.normalize(r.company) === c && T.normalize(r.role) === t);
    return hit ? { row: hit.row, date: hit.date, by: "name" } : null;
  }

  /**
   * The five cells for one log, each with its exact type. Text goes in as text (a value starting with "=" can
   * never run as a formula), the date as a real date number, so the sheet's mm/dd/yy format and date rule hold.
   */
  function cellsFor(job, statusWord, now) {
    return {
      company: { stringValue: job.company },
      role: { stringValue: job.title },
      date: { numberValue: dateSerial(now) },
      status: { stringValue: statusWord },
      link: { stringValue: job.url },
    };
  }

  /** Same cell contents? (undefined/null both mean empty.) */
  function sameCell(a, b) {
    return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  }

  /** Run jobs one at a time, in order: two fast clicks can never pick the same row. */
  function serial() {
    let tail = Promise.resolve();
    return (fn) => {
      const run = tail.then(fn, fn);
      tail = run.catch(() => {});
      return run;
    };
  }

  // ---------- Google calls ----------

  async function call(token, url, body) {
    let res;
    try {
      res = await fetch(url, body === undefined
        ? { headers: { Authorization: `Bearer ${token}` } }
        : { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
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

  // ---------- writing (task 5) ----------

  /** The tab's numeric id, needed to address single cells. A renamed or deleted tab -> "sheet-changed". */
  async function tabGid(token, sheetId, tab) {
    const meta = await call(token, `${API}/${encodeURIComponent(sheetId)}?fields=sheets.properties(sheetId,title)`);
    if (!meta.ok) return meta;
    const hit = meta.data.sheets.find((s) => s.properties.title === tab);
    return hit ? { ok: true, gid: hit.properties.sheetId } : { ok: false, reason: "sheet-changed", detail: `tab "${tab}" not found` };
  }

  /** Company, Role, Link and Date columns as rows (for the duplicate check), plus the next row. */
  async function readRows(token, setup) {
    const { sheetId, tab, cols } = setup;
    const want = ["company", "role", "link", "date"];
    const ranges = want.map((f) => `ranges=${encodeURIComponent(`${q(tab)}!${colLetter(cols[f])}2:${colLetter(cols[f])}`)}`).join("&");
    const got = await call(token, `${API}/${encodeURIComponent(sheetId)}/values:batchGet?majorDimension=COLUMNS&${ranges}`);
    if (!got.ok) return got;
    const columns = got.data.valueRanges.map((v) => v.values?.[0] ?? []);
    const [company, role, link, date] = columns;
    const n = Math.max(...columns.map((c) => c.length));
    const rows = [];
    for (let i = 0; i < n; i++) {
      if (company[i] || role[i] || link[i]) rows.push({ row: i + 2, company: company[i] ?? "", role: role[i] ?? "", link: link[i] ?? "", date: date[i] ?? "" });
    }
    return { ok: true, rows, nextRow: nextRowFrom([company, role, link]) };
  }

  /**
   * What the five target cells hold right now, exactly: contents (formulas as formulas) and formatting.
   * Formatting is kept because Sheets turns a written web address into a clickable link on its own (task 5),
   * and Undo must put that cell back exactly. -> { cells: {field: value|null}, formats: {field: format|null} }
   */
  async function readCells(token, setup, row) {
    const { sheetId, tab, cols } = setup;
    const ranges = FIELDS.map((f) => `ranges=${encodeURIComponent(`${q(tab)}!${colLetter(cols[f])}${row}`)}`).join("&");
    const got = await call(token, `${API}/${encodeURIComponent(sheetId)}?includeGridData=true&fields=sheets.data(rowData.values(userEnteredValue,userEnteredFormat))&${ranges}`);
    if (!got.ok) return got;
    const data = got.data.sheets[0].data;
    const cells = {}, formats = {};
    FIELDS.forEach((f, i) => {
      const v = data[i]?.rowData?.[0]?.values?.[0];
      cells[f] = v?.userEnteredValue ?? null;
      formats[f] = v?.userEnteredFormat ?? null;
    });
    return { ok: true, cells, formats };
  }

  /**
   * Set the five cells in one call (all or nothing). A log sets contents only; formatting and rules are left
   * alone. Undo passes the saved formats too, so contents and formatting both return to exactly what they were.
   */
  async function writeCells(token, setup, gid, row, cells, formats) {
    const requests = FIELDS.map((f) => {
      const value = {};
      if (cells[f]) value.userEnteredValue = cells[f];
      if (formats && formats[f]) value.userEnteredFormat = formats[f];
      return {
        updateCells: {
          start: { sheetId: gid, rowIndex: row - 1, columnIndex: setup.cols[f] },
          rows: [{ values: [value] }],
          fields: formats ? "userEnteredValue,userEnteredFormat" : "userEnteredValue",
        },
      };
    });
    return call(token, `${API}/${encodeURIComponent(setup.sheetId)}:batchUpdate`, { requests });
  }

  /**
   * One log: duplicate check, next row, read the five cells as they are, write the five cells.
   * Returns LogResult (PLAN.md): logged | duplicate | needs-input | failed.
   */
  async function logJob(token, setup, job, now = new Date()) {
    const missing = ["company", "title"].filter((k) => !String(job[k] ?? "").trim());
    if (missing.length || !job.url) return { kind: "needs-input", job, missing };
    const gid = await tabGid(token, setup.sheetId, setup.tab);
    if (!gid.ok) return { kind: "failed", reason: gid.reason, detail: gid.detail, job };
    const rows = await readRows(token, setup);
    if (!rows.ok) return { kind: "failed", reason: rows.reason, detail: rows.detail, job };
    const dup = findDuplicate(job, rows.rows);
    if (dup) return { kind: "duplicate", row: dup.row, date: dup.date, by: dup.by, job };
    const row = rows.nextRow;
    const before = await readCells(token, setup, row);
    if (!before.ok) return { kind: "failed", reason: before.reason, detail: before.detail, job };
    const written = cellsFor(job, setup.statusWord, now);
    const res = await writeCells(token, setup, gid.gid, row, written);
    if (!res.ok) return { kind: "failed", reason: res.reason, detail: res.detail, job };
    return { kind: "logged", row, job, before: before.cells, beforeFormats: before.formats, written, gid: gid.gid, date: mmddyy(now) };
  }

  /** Undo: only if the five cells still hold what was written; then put back exactly what was there. */
  /**
   * Task 7, read only: what the card's sheet slice shows before anything is written. The row above the next
   * one, the next row number, and whether this job is already in the sheet (so the card can say so up front).
   */
  async function previewRow(token, setup, job) {
    const gid = await tabGid(token, setup.sheetId, setup.tab);
    if (!gid.ok) return gid;
    const rows = await readRows(token, setup);
    if (!rows.ok) return rows;
    const above = rows.rows.filter((r) => r.row < rows.nextRow).pop() || null;
    const dup = job && (job.url || (job.company && job.title)) ? findDuplicate(job, rows.rows) : null;
    const dupRow = dup ? rows.rows.find((r) => r.row === dup.row) : null;
    return { ok: true, gid: gid.gid, nextRow: rows.nextRow, above, duplicate: dup ? { ...dup, company: dupRow?.company, role: dupRow?.role } : null };
  }

  async function undoLog(token, setup, logged) {
    const now = await readCells(token, setup, logged.row);
    if (!now.ok) return now;
    const changed = FIELDS.filter((f) => !sameCell(now.cells[f], logged.written[f]));
    if (changed.length) return { ok: false, reason: "changed", fields: changed };
    const res = await writeCells(token, setup, logged.gid, logged.row, logged.before, logged.beforeFormats);
    return res.ok ? { ok: true } : res;
  }

  const api = { FIELDS, colLetter, sheetIdFrom, guessColumns, nextRowFrom, listOptions, readHeader, loadSetup,
    dateSerial, mmddyy, findDuplicate, cellsFor, sameCell, serial, readRows, readCells, logJob, undoLog, previewRow };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.JobLoggerSheet = api;
})(globalThis);
