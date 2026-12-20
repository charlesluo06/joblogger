// @ts-check
// Setup page. It only shows things and sends clicks to the worker; the worker talks to Google.
const el = (id) => /** @type {any} */ (document.getElementById(id));
const FIELDS = ["company", "role", "date", "status", "link"];
const LABELS = { company: "Company", role: "Role", date: "Date applied", status: "Status", link: "Link" };
const REASONS = {
  "bad-link": "That doesn't look like a Google Sheets link. Copy it from the browser's address bar while the sheet is open.",
  "signed-out": "Not signed in. Check that Chrome is signed in to the Google account that can edit the sheet, then try again.",
  "no-access": "This Google account can't open that sheet. Ask the owner for edit access, or use another sheet.",
  "not-found": "No sheet found at that link.",
  offline: "Can't reach Google. Check the internet connection and try again.",
  "not-allowed": "Job Logger refused this request. Reload the extension and try again.",
  incomplete: "Pick a different column for each of the five fields and a status word first.",
};

/** What the page currently shows: the last load from the sheet plus Charles's picks. */
let state = { loaded: null, cols: null, statusWord: "", saved: null };

const colLetter = (i) => { let s = ""; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const today = () => { const d = new Date(); return [d.getMonth() + 1, d.getDate(), d.getFullYear() % 100].map((n) => String(n).padStart(2, "0")).join("/"); };
const send = (msg) => chrome.runtime.sendMessage(msg);

// Debug switch for tests (task 6): options.html?debug=1 makes each page show what the card would hold in a
// data-job-logger attribute; ?debug=0 turns it off. Never on by default.
const debugParam = new URLSearchParams(location.search).get("debug");
if (debugParam !== null) chrome.storage.local.set({ debug: debugParam === "1" });

// Task 7: if Chrome's Site access was narrowed (on click / specific sites), the card can't appear on job pages.
chrome.permissions.contains({ origins: ["https://*/*"] }).then((all) => { el("accessWarning").hidden = all; });

function showError(reason, detail) {
  const box = el("loadError");
  box.hidden = false;
  box.textContent = (REASONS[reason] || "Something went wrong.") + (detail && !REASONS[reason] ? ` (${detail})` : "");
}

async function load({ keepCols } = { keepCols: false }) {
  el("loadError").hidden = true;
  el("load").disabled = true;
  el("load").textContent = "Loading…";
  const tab = el("tab").value || state.saved?.tab || "";
  // Saved column picks apply only to the saved sheet and tab; anything else is guessed fresh from its header.
  const savedFits = sameSheet() && state.saved?.cols && (!el("tab").value || el("tab").value === state.saved.tab);
  const res = await send({ type: "loadSetup", sheetLink: el("link").value, tab,
    cols: keepCols ? state.cols : savedFits ? state.saved.cols : null });
  el("load").disabled = false;
  el("load").textContent = "Load sheet";
  if (!res.ok) return showError(res.reason, res.detail);
  state.loaded = res;
  state.cols = { ...res.cols };
  const words = res.statusOptions;
  if (!state.statusWord || (words.length && !words.includes(state.statusWord))) {
    state.statusWord = words.includes("Applied") ? "Applied" : words[0] || state.saved?.statusWord || "Applied";
  }
  render();
}

function sameSheet() {
  const m = String(el("link").value).match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/);
  return m && m[1] === state.saved?.sheetId;
}

function render() {
  const r = state.loaded;
  el("sheetName").hidden = false;
  el("sheetName").textContent = `Sheet: ${r.title}`;
  el("tabBox").hidden = false;
  el("tab").replaceChildren(...r.tabs.map((t) => new Option(t, t, false, t === r.tab)));

  // Column pickers.
  el("colsCard").hidden = false;
  const grid = el("cols");
  grid.replaceChildren();
  for (const f of FIELDS) {
    const label = document.createElement("label");
    label.htmlFor = `col-${f}`;
    label.textContent = LABELS[f];
    const select = document.createElement("select");
    select.id = `col-${f}`;
    select.append(new Option("Choose a column", ""));
    r.header.forEach((h, i) => select.append(new Option(`${colLetter(i)} · ${h || "(no header)"}`, String(i), false, state.cols[f] === i)));
    select.addEventListener("change", () => {
      state.cols[f] = select.value === "" ? null : Number(select.value);
      load({ keepCols: true }); // re-read the next row and the column checks for the new pick
    });
    const field = document.createElement("div");
    field.className = "field";
    field.append(label, select);
    grid.append(field);
  }

  // Status word: the sheet's own dropdown words when there is one, else free text.
  const words = r.statusOptions;
  el("statusWord").hidden = !words.length;
  el("statusWordText").hidden = !!words.length;
  if (words.length) {
    el("statusWord").replaceChildren(...words.map((w) => new Option(w, w, false, w === state.statusWord)));
    el("statusNote").textContent = "These are the choices in your Status column's dropdown.";
  } else {
    // No dropdown: start from "Applied" (or the word saved before); it's a normal text box, so it can be changed.
    el("statusWordText").value = state.statusWord || "Applied";
    el("statusNote").textContent = "Your Status column has no dropdown. Job Logger writes this word; change it if you use a different one.";
  }

  renderWarnings();
  renderPreview();
  updateSave();
}

function problems() {
  const r = state.loaded;
  const out = [];
  const missing = FIELDS.filter((f) => state.cols[f] === null);
  if (missing.length) out.push(`Choose a column for ${missing.map((f) => LABELS[f]).join(", ")}.`);
  const seen = {};
  for (const f of FIELDS) {
    const c = state.cols[f];
    if (c === null) continue;
    if (seen[c]) out.push(`${LABELS[seen[c]]} and ${LABELS[f]} both point at column ${colLetter(c)}. Each needs its own column.`);
    else seen[c] = f;
  }
  if (r.linkRule && state.cols.link !== null) {
    const L = colLetter(state.cols.link);
    out.push(`The Link column (${L}) has a ${r.linkRule === "BOOLEAN" ? "checkbox" : "data validation"} rule, probably copied from the column next to it. ` +
      `A link can't be written into it. In Sheets, select ${L}2 down to the bottom, then Data → Data validation → Remove rule, and load the sheet again.`);
  }
  return out;
}

function renderWarnings() {
  el("warnings").replaceChildren(...problems().map((p) => Object.assign(document.createElement("li"), { textContent: p })));
}

function renderPreview() {
  const r = state.loaded;
  el("previewCard").hidden = false;
  const used = FIELDS.map((f) => state.cols[f]).filter((c) => c !== null);
  const width = Math.max(r.header.length, ...used.map((c) => c + 1));
  const sample = { company: "Company from the job", role: "Job title", date: today(), status: currentWord(), link: "https://… (the posting)" };
  const fieldAt = {};
  for (const f of FIELDS) if (state.cols[f] !== null) fieldAt[state.cols[f]] = f;

  const letters = document.createElement("tr");
  letters.className = "letters";
  letters.append(document.createElement("th"), ...Array.from({ length: width }, (_, i) => Object.assign(document.createElement("th"), { textContent: colLetter(i) })));
  const head = document.createElement("tr");
  head.append(Object.assign(document.createElement("th"), { className: "rownum", textContent: "1" }),
    ...Array.from({ length: width }, (_, i) => Object.assign(document.createElement("th"), { textContent: r.header[i] || "" })));
  const row = document.createElement("tr");
  row.className = "new";
  row.append(Object.assign(document.createElement("td"), { className: "rownum", textContent: String(r.nextRow) }),
    ...Array.from({ length: width }, (_, i) => {
      const f = fieldAt[i];
      return Object.assign(document.createElement("td"), f ? { textContent: sample[f] } : { className: "unused", textContent: "left as is" });
    }));
  el("preview").replaceChildren(letters, head, row);
  el("previewLine").textContent = `Job Logger will write to row ${r.nextRow}, the first row after the last filled Company, Role or Link cell. Columns marked “left as is” are never touched.`;

  // What sits in the target cells now.
  const notes = [];
  for (const f of FIELDS) {
    const now = String(r.before?.[f] ?? "");
    if (!now || state.cols[f] === null) continue;
    const cell = `${colLetter(state.cols[f])}${r.nextRow}`;
    const formula = now.startsWith("=");
    const li = document.createElement("li");
    li.append(`${LABELS[f]} (${cell}) ${formula ? "holds the formula" : "already holds"} `,
      Object.assign(document.createElement("code"), { textContent: now }),
      `. Logging replaces it${formula ? " in that row" : ""}; Undo puts it back.`);
    notes.push(li);
  }
  el("notes").replaceChildren(...notes);
}

const currentWord = () => (state.loaded?.statusOptions.length ? el("statusWord").value || state.statusWord : el("statusWordText").value.trim());

function updateSave() {
  const ok = state.loaded && problems().length === 0 && !!currentWord();
  el("save").disabled = !ok;
}

async function renderHidden() {
  const { hiddenSites = [] } = await chrome.storage.local.get("hiddenSites");
  const list = el("hidden");
  if (!hiddenSites.length) {
    list.replaceChildren(Object.assign(document.createElement("li"), { className: "muted", textContent: "None. The card shows on every site with a job on it." }));
    return;
  }
  list.replaceChildren(...hiddenSites.map((site) => {
    const li = document.createElement("li");
    const btn = Object.assign(document.createElement("button"), { className: "link", textContent: "Show again" });
    btn.addEventListener("click", async () => { await send({ type: "unhideSite", site }); renderHidden(); });
    li.append(Object.assign(document.createElement("span"), { textContent: site }), btn);
    return li;
  }));
}

// ---------- usage counts (task 9) ----------
// Kept on this laptop only (chrome.storage.local "counts"); "countsSince" is when the current count started.

const COUNT_LINES = [
  ["logs", "Jobs logged"],
  ["duplicatesStopped", "Duplicates stopped"],
  ["undos", "Undo used"],
  ["formUsed:title", "Fill-in form: title missing"],
  ["formUsed:company", "Fill-in form: company missing"],
  ["formUsed:both", "Fill-in form: both missing"],
  ["formUsed:confirm", "Fill-in form: check the company"],
  ["formUsed:user", "Fill-in form: “Edit first” clicked"],
  ["companyTyped", "Company typed or changed"],
  ["titleTyped", "Title typed or changed"],
  ["suggestionConfirmed", "Company suggestion confirmed as shown"],
  ["suggestionChanged", "Company suggestion changed"],
  ["sitesHidden", "Card hidden on a site"],
];

async function renderCounts() {
  const { counts = {}, countsSince } = await chrome.storage.local.get(["counts", "countsSince"]);
  el("countsSince").textContent = countsSince
    ? `Since ${new Date(countsSince).toLocaleDateString()} (${Math.floor((Date.now() - Date.parse(countsSince)) / 86400000)} days). Only on this laptop.`
    : "Since Job Logger was installed. Only on this laptop.";
  const failed = Object.keys(counts).filter((k) => k.startsWith("failed:")).map((k) => [k, `Not saved (${k.slice(7)})`]);
  const known = new Set(COUNT_LINES.map(([k]) => k));
  const other = Object.keys(counts).filter((k) => !known.has(k) && !k.startsWith("failed:")).map((k) => [k, k]);
  el("counts").replaceChildren(...[...COUNT_LINES, ...failed, ...other].map(([k, label]) => {
    const li = document.createElement("li");
    li.append(Object.assign(document.createElement("span"), { textContent: label }),
      Object.assign(document.createElement("strong"), { textContent: String(counts[k] || 0) }));
    return li;
  }));
}

let resetArmed = false;
el("countsReset").addEventListener("click", async () => {
  if (!resetArmed) {
    resetArmed = true;
    el("countsResetNote").hidden = false;
    setTimeout(() => { resetArmed = false; el("countsResetNote").hidden = true; }, 5000);
    return;
  }
  resetArmed = false;
  el("countsResetNote").hidden = true;
  await chrome.storage.local.set({ counts: {}, countsSince: new Date().toISOString() });
  renderCounts();
});
chrome.storage.onChanged.addListener((changes, area) => { if (area === "local" && changes.counts) renderCounts(); });

function showSaved(setup) {
  el("saved").textContent = setup?.savedAt ? `Saved ${new Date(setup.savedAt).toLocaleString()}` : "Not saved yet";
}

el("load").addEventListener("click", () => load());
el("link").addEventListener("keydown", (e) => { if (e.key === "Enter") load(); });
el("tab").addEventListener("change", () => { state.cols = null; load(); });
el("statusWord").addEventListener("change", () => { state.statusWord = el("statusWord").value; renderPreview(); updateSave(); });
el("statusWordText").addEventListener("input", () => { state.statusWord = el("statusWordText").value; renderPreview(); updateSave(); });
el("save").addEventListener("click", async () => {
  const r = state.loaded;
  const setup = { sheetId: r.sheetId, tab: r.tab, cols: state.cols, statusWord: currentWord() };
  const res = await send({ type: "saveSetup", setup });
  if (!res.ok) return showError(res.reason, res.detail);
  state.saved = (await chrome.storage.local.get("setup")).setup;
  showSaved(state.saved);
});

// On open: show the saved setup, then load the sheet so the preview is current.
(async () => {
  const { setup } = await chrome.storage.local.get("setup");
  state.saved = setup || null;
  showSaved(setup);
  renderHidden();
  renderCounts();
  if (setup?.sheetId) {
    el("link").value = `https://docs.google.com/spreadsheets/d/${setup.sheetId}/edit`;
    if (setup.statusWord) state.statusWord = setup.statusWord;
    load();
  }
})();
