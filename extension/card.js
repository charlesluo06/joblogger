// @ts-check
/**
 * The card (docs/design-stage2.md "Card holds the row"), used twice:
 *   - on the page, in a frame the page script adds (card.html#<one-time code>), top-right, under the toolbar;
 *   - as the toolbar popup (card.html?popup), the backup when the card was closed or isn't shown.
 * It only shows things and sends clicks to the worker. Nothing is written without a click on Log or Save.
 * All page text (company, title) goes in as text, never as HTML.
 */
const params = new URLSearchParams(location.search);
const inPopup = params.has("popup");
const nonce = location.hash.slice(1);
document.body.classList.add(inPopup ? "popup" : "in-page");
const shell = /** @type {HTMLElement} */ (document.getElementById("shell"));
const send = (msg) => chrome.runtime.sendMessage(inPopup ? { ...msg, tabId } : msg);

/** @type {number|undefined} */ let tabId;
/** @type {any} */ let info = null;      // the worker's tabView answer
/** @type {any} */ let job = null;       // the job on show: {company, title, url, companyStatus, titleStatus, suggestion, memoryKey}
let jobKey = "";
/** @type {any} */ let preview = null;   // {nextRow, above, gid, duplicate} or null
/** @type {any} */ let state = { kind: "loading" };
let menuOpen = false;
/** Which side of the page the card sits on (reader.js places the frame; this only picks the slide direction). */
let side = "left";
/** @type {any} */ let undoTimer = null;
const UNDO_SECONDS = 7;

const REASONS = {
  "signed-out": ["Your Google sign-in expired, so I couldn't reach your sheet. Sign in again and I'll save this row.", "Sign in again"],
  offline: ["I couldn't reach Google. Check the internet connection, then try again.", "Try again"],
  "no-access": ["This Google account can't edit your sheet any more. Check the sheet's sharing, or pick another sheet in setup.", "Open setup"],
  "not-found": ["Your sheet wasn't found. It may have been deleted or moved.", "Open setup"],
  "sheet-changed": ["Your sheet's tab was renamed or removed since setup.", "Open setup"],
  "no-setup": ["Job Logger isn't set up yet.", "Open setup"],
  other: ["Something went wrong while saving.", "Try again"],
};
const FIELD_NAMES = { company: "Company", role: "Role", date: "Applied", status: "Status", link: "Link" };

// ---------- small helpers ----------

/** Build an element. Strings become text nodes, so page text can never become HTML. */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}
const today = () => { const d = new Date(); return [d.getMonth() + 1, d.getDate(), d.getFullYear() % 100].map((n) => String(n).padStart(2, "0")).join("/"); };
const sheetUrl = (row) => {
  const s = info?.setup;
  if (!s) return null;
  const gid = state.gid ?? preview?.gid;
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(s.sheetId)}/edit${gid != null ? `#gid=${gid}${row ? `&range=A${row}` : ""}` : ""}`;
};
const openUrl = (url) => url && chrome.tabs.create({ url });
const openSetup = () => chrome.runtime.openOptionsPage();
const keyOf = (j) => (j ? [j.url, j.title, j.company].join("|") : "");

/** Tell the page script how tall the card is (in-page only), or that it was closed. */
function toPage(msg) {
  if (!inPopup) parent.postMessage({ jobLogger: msg.type, ...msg }, "*");
}
function closeCard() {
  toPage({ type: "close" });
}

// ---------- pieces ----------

function topBar() {
  const tools = h("div", { class: "tools" },
    info?.setup && inPopup ? h("span", { class: "tabname" }, info.setup.tab) : null,
    h("button", { class: "icon-btn", "aria-label": "More", "aria-expanded": String(menuOpen), onclick: () => { menuOpen = !menuOpen; render(); } }, "⋯"),
    inPopup ? null : h("button", { class: "icon-btn", "aria-label": "Close (logs nothing)", onclick: closeCard }, "×"));
  const menu = menuOpen ? h("div", { class: "menu", role: "menu" },
    !inPopup ? h("button", { role: "menuitem", onclick: flipSide }, side === "left" ? "Move card to the right" : "Move card to the left") : null,
    !inPopup && info?.siteKey ? h("button", { role: "menuitem", onclick: hideSite }, "Don't show on this site") : null,
    inPopup && info?.hidden ? h("button", { role: "menuitem", onclick: unhideSite }, "Show the card on this site again") : null,
    h("button", { role: "menuitem", onclick: openSetup }, "Open setup")) : null;
  return h("div", { class: "top" },
    h("span", { class: "brand" }, h("img", { src: "icons/icon-32.png", alt: "" }), "Job Logger"), tools, menu);
}

const head = () => h("div", { class: "r head" }, h("span"), h("span", {}, "Company"), h("span", {}, "Role"), h("span", {}, "Applied"));
function aboveRow() {
  const a = preview?.above;
  return a ? h("div", { class: "r above" }, h("span", {}, a.row), h("span", {}, a.company), h("span", {}, a.role), h("span", {}, a.date)) : null;
}
const rowNum = () => (preview?.nextRow ?? "");

/** The row about to be written (dashed: not saved yet), or written (green), or already there (grey). */
function slice(kind, values) {
  const cls = { new: "r new", done: "r done", old: "r old" }[kind];
  return h("div", { class: "slice" }, head(), kind === "old" ? null : aboveRow(),
    h("div", { class: cls }, h("span", { class: "num" }, values.row ?? ""), h("span", {}, values.company), h("span", {}, values.title), h("span", {}, values.date)));
}

const backArrow = () => {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", "16"); svg.setAttribute("height", "16"); svg.setAttribute("viewBox", "0 0 16 16"); svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(ns, "path");
  p.setAttribute("d", "M10 3L5 8l5 5"); p.setAttribute("stroke", "#6B554C"); p.setAttribute("stroke-width", "2"); p.setAttribute("fill", "none");
  p.setAttribute("stroke-linecap", "round"); p.setAttribute("stroke-linejoin", "round");
  svg.append(p);
  return svg;
};
const errIcon = () => {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", "22"); svg.setAttribute("height", "22"); svg.setAttribute("viewBox", "0 0 22 22"); svg.setAttribute("aria-hidden", "true");
  const c = document.createElementNS(ns, "circle"); c.setAttribute("cx", "11"); c.setAttribute("cy", "11"); c.setAttribute("r", "11"); c.setAttribute("fill", "#B42318");
  const p = document.createElementNS(ns, "path"); p.setAttribute("d", "M11 6v6.5M11 15.6v.4"); p.setAttribute("stroke", "#fff"); p.setAttribute("stroke-width", "2.4"); p.setAttribute("stroke-linecap", "round");
  svg.append(c, p);
  return svg;
};

const fromLeft = () => info?.view?.source === "job-page-left";

/** The title box grows to show the whole title. */
function grow(t) {
  t.style.height = "auto";
  t.style.height = `${t.scrollHeight + 4}px`;
}

// ---------- screens ----------

const screens = {
  loading: () => [h("div", { class: "panel" }, h("p", { class: "text" }, "Reading this page…"))],

  blocked: () => [h("div", { class: "panel" }, h("p", { class: "text" }, "This card wasn't opened by Job Logger, so it can't log anything here."))],

  "no-setup": () => [
    h("div", { class: "panel" }, h("div", { class: "title" }, "Set up Job Logger first"),
      h("p", { class: "text" }, "Pick your sheet and its columns once. After that, logging a job takes one click.")),
    h("button", { class: "btn", onclick: openSetup }, "Open setup")],

  "no-job": () => [
    h("div", { class: "panel" }, h("div", { class: "title" }, "No job on this page"),
      h("p", { class: "text" }, "Open a job posting or its application form and I'll find the job."),
      info?.hidden ? h("p", { class: "note" }, "The card is hidden on this site. ", h("button", { class: "link", onclick: unhideSite }, "Show it again")) : null),
    siteAccessNote()],

  ready: () => [
    h("div", { class: "panel" }, h("div", { class: "title" }, "Found this job"),
      slice("new", { row: rowNum(), company: job.company, title: job.title, date: today() }),
      h("div", { class: "note" }, `${fromLeft() ? "From the job page you just left" : "From this page"} · not saved yet`)),
    h("button", { class: "btn", onclick: () => logNow(job), disabled: state.busy }, state.busy ? "Logging…" : "Log this job"),
    h("button", { class: "link", onclick: () => edit("user") }, "Something's wrong? Edit first")],

  edit: () => {
    const why = state.why;
    const heading = { title: "One thing missing", company: "One thing missing", both: "Two things missing", confirm: "Check the company", user: "Edit before saving" }[why];
    const say = {
      title: "I couldn't see the job title on this page. Type it into the row and I'll save it.",
      company: "I couldn't see the company on this page. Type it into the row and I'll save it.",
      both: "I couldn't find the company or the job title here. Type them into the row and I'll save it.",
      confirm: "This page names the company by its legal name. I trimmed it to what you'd write; fix it if needed.",
      user: "Change anything that's wrong, then save.",
    }[why];
    const company = h("input", { id: "company", value: job?.company ?? job?.suggestion?.company ?? "", placeholder: "Company", "aria-label": "Company",
      class: why === "company" || why === "both" || why === "confirm" ? "need" : null, autocomplete: "off", required: true });
    const title = h("textarea", { id: "title", rows: "2", placeholder: "Job title", "aria-label": "Job title",
      class: why === "title" || why === "both" ? "need" : null, required: true,
      oninput: () => grow(title),
      onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); form.requestSubmit(); } } }); // one line of text: Enter saves
    title.value = job?.title ?? job?.suggestion?.title ?? "";
    const form = h("form", { class: "panel", onsubmit: (e) => { e.preventDefault(); save(company.value, title.value); } },
      h("div", { class: "title" }, heading), h("p", { class: "text" }, say),
      h("div", { class: "slice" }, head(), aboveRow(),
        h("div", { class: "r edit" }, h("span", { class: "num" }, rowNum()), h("span", { class: "fields" }, company, title), h("span", {}, today()))),
      why === "confirm" || why === "company" || why === "both" ? h("div", { class: "note" }, "I'll remember this company for this site, so next time it's one click.") : null,
      h("button", { class: "btn", type: "submit", disabled: state.busy }, state.busy ? "Saving…" : `Save row${rowNum() ? " " + rowNum() : ""}`));
    queueMicrotask(() => { grow(title); const first = /** @type {HTMLInputElement} */ (why === "title" ? title : company); first.focus(); first.select(); });
    return [form, state.back ? h("button", { class: "link", onclick: () => { state = { kind: "ready" }; render(); } }, "Cancel") : null];
  },

  logged: () => [
    h("div", { class: "panel" }, h("div", { class: "title ok" }, "Logged. Here it is in your sheet."),
      slice("done", { row: state.row, company: state.job.company, title: state.job.title, date: state.date }),
      h("div", { class: "note" }, "Status ", h("strong", {}, info?.setup?.statusWord ?? ""), " · link saved"),
      fromLeft() ? h("div", { class: "from" }, backArrow(), h("span", {}, "Taken from the job page you opened earlier in this tab, since this form page doesn't show the job.")) : null,
      state.undoError ? h("div", { class: "note" }, state.undoError) : null),
    h("div", { class: "row-actions" },
      h("button", { class: "link", onclick: () => openUrl(sheetUrl(state.row)) }, "Open my sheet"),
      state.secondsLeft > 0 ? h("button", { class: "btn small", onclick: undo, disabled: state.busy }, state.busy ? "Undoing…" : `Undo · ${state.secondsLeft}s`) : null)],

  undone: () => [
    h("div", { class: "panel" }, h("div", { class: "title calm" }, `Undone. Row ${state.row} is back as it was.`),
      h("p", { class: "text" }, "Nothing from this job is in your sheet now.")),
    h("button", { class: "link", onclick: () => { state = { kind: "ready" }; refreshPreview(); } }, "Log it again")],

  "undo-refused": () => [
    h("div", { class: "panel" }, h("div", { class: "title calm" }, `Left row ${state.row} as it is`),
      h("p", { class: "text" }, `You changed ${state.fields.map((f) => FIELD_NAMES[f] || f).join(" and ")} in that row after it was logged, so I didn't undo it.`)),
    h("button", { class: "btn ghost", onclick: () => openUrl(sheetUrl(state.row)) }, `Show me row ${state.row}`)],

  duplicate: () => [
    h("div", { class: "panel" }, h("div", { class: "title calm" }, "You already logged this one"),
      slice("old", { row: state.row, company: state.company ?? job?.company, title: state.role ?? job?.title, date: state.date }),
      h("div", { class: "note" }, `Already logged${state.date ? ` on ${state.date}` : ""}: ${state.by === "link" ? "same link" : "same company and title"} as row ${state.row}. Nothing new was added.`)),
    h("button", { class: "btn ghost", onclick: () => openUrl(sheetUrl(state.row)) }, `Show me row ${state.row}`)],

  failed: () => {
    const [say, action] = REASONS[state.reason] || REASONS.other;
    const w = state.job;
    const act = action === "Open setup" ? openSetup : () => logNow(w);
    return [
      h("div", { class: "panel" },
        h("div", { class: "err" }, errIcon(), h("div", {}, h("div", { class: "title bad" }, "Not saved yet"), h("p", { class: "text" }, say))),
        w ? h("div", { class: "waiting" }, h("div", { class: "c" }, w.company ?? ""), h("div", { class: "t" }, w.title ?? ""), h("div", { class: "note" }, `Waiting · ${today()}`)) : null),
      h("button", { class: "btn", onclick: act, disabled: state.busy }, state.busy ? "Trying…" : action),
      h("div", { class: "note center" }, "This job stays here until it's saved.")];
  },
};

/** Popup only: if Chrome was set to let Job Logger read only some sites, the card can't appear everywhere. */
function siteAccessNote() {
  return state.limitedAccess ? h("div", { class: "panel" }, h("div", { class: "title calm" }, "Site access is limited"),
    h("p", { class: "text" }, "Chrome lets Job Logger read only some sites, so the card may not appear. In the extension's details, set Site access to \"On all sites\".")) : null;
}

function render() {
  const pill = collapsed && !inPopup && pillText();
  shell.classList.toggle("pill", !!pill);
  if (pill) {
    shell.replaceChildren(h("button", { class: "pill-btn", "aria-label": `Job Logger: ${pill}. Show the card`, onclick: () => expand() },
      h("img", { src: "icons/icon-32.png", alt: "" }), h("span", {}, pill)));
    return;
  }
  const body = (screens[state.kind] || screens.loading)();
  shell.replaceChildren(topBar(), ...body.filter(Boolean));
  if (!collapsed && settled() && !hovering && !collapseTimer) maybeCollapse(4000); // give time to read first
}

// ---------- shrinking to a pill (task 7, after Charles's test: the full card was in the way) ----------
// Once there's nothing left to do (logged and the Undo time is over, already logged, undone), the card
// shrinks to a small pill as soon as the pointer leaves it. Hovering, clicking or tabbing to it grows it back.
// Before logging, the card stays full size: it is asking for a click.

let collapsed = false;
let hovering = false;
/** @type {any} */ let collapseTimer = null;

function pillText() {
  if (state.kind === "logged") return `Logged · row ${state.row}`;
  if (state.kind === "duplicate") return `Already in row ${state.row}`;
  if (state.kind === "undone") return "Undone";
  return null;
}
/** Is the card done, so it may shrink? */
const settled = () => !!pillText() && !(state.kind === "logged" && state.secondsLeft > 0) && !state.busy && !menuOpen;

function maybeCollapse(delay = 900) {
  clearTimeout(collapseTimer);
  collapseTimer = null;
  if (inPopup || collapsed || hovering || !settled()) return;
  collapseTimer = setTimeout(() => {
    collapseTimer = null;
    if (hovering || !settled()) return;
    collapsed = true;
    render();
  }, delay);
}
function expand() {
  clearTimeout(collapseTimer);
  collapseTimer = null;
  if (!collapsed) return;
  collapsed = false;
  render();
}

// ---------- actions ----------

async function refreshPreview() {
  render();
  const p = await send({ type: "preview", job: job && { company: job.company, title: job.title, url: job.url } }).catch(() => null);
  preview = p?.ok ? p : null;
  if (preview?.duplicate && (state.kind === "ready" || (state.kind === "edit" && !state.busy && state.why !== "user"))) {
    state = { kind: "duplicate", ...preview.duplicate };
  }
  render();
}

function needsOf(j) {
  if (!j) return "both";
  const c = j.companyStatus === "found" && j.company, t = j.titleStatus === "found" && j.title;
  if (c && t) return null;
  if (!c && !t) return "both";
  if (!t) return "title";
  return j.suggestion?.company ? "confirm" : "company";
}

function edit(why) {
  state = { kind: "edit", why, back: why === "user" };
  render();
}

async function logNow(j) {
  if (!j) return;
  state = { ...state, busy: true };
  render();
  const r = await send({ type: "logJob", job: { company: j.company, title: j.title, url: j.url } }).catch((e) => ({ kind: "failed", reason: "other", detail: String(e) }));
  if (r.kind === "logged") {
    state = { kind: "logged", row: r.row, date: r.date, gid: r.gid, job: j, secondsLeft: UNDO_SECONDS };
    clearInterval(undoTimer);
    undoTimer = setInterval(() => {
      if (state.kind !== "logged" || state.busy) return;
      state.secondsLeft -= 1;
      if (state.secondsLeft <= 0) clearInterval(undoTimer);
      render();
      maybeCollapse();
    }, 1000);
  } else if (r.kind === "duplicate") {
    const d = preview?.duplicate;
    state = { kind: "duplicate", row: r.row, date: r.date, by: r.by, company: d?.row === r.row ? d.company : j.company, role: d?.row === r.row ? d.role : j.title };
  } else if (r.kind === "needs-input") {
    state = { kind: "edit", why: r.missing.length === 2 ? "both" : r.missing[0] };
  } else {
    state = { kind: "failed", reason: r.reason || "other", job: j };
  }
  render();
}

/**
 * Usage counts for one use of the fill-in form (task 9): which form it was, and which fields were typed
 * rather than left as filled in. A company suggestion is either confirmed as shown or changed.
 */
function formCounts(why, company, title) {
  const shownCompany = job?.company ?? job?.suggestion?.company ?? "";
  const shownTitle = job?.title ?? job?.suggestion?.title ?? "";
  const names = [`formUsed:${why}`];
  if (why === "confirm") names.push(company === shownCompany.trim() ? "suggestionConfirmed" : "suggestionChanged");
  else if (company !== shownCompany.trim()) names.push("companyTyped");
  if (title !== shownTitle.trim()) names.push("titleTyped");
  return names;
}

async function save(company, title) {
  company = company.trim();
  title = title.trim();
  if (!company || !title) return;
  send({ type: "countEvent", names: formCounts(state.why, company, title) }).catch(() => {});
  const typedCompany = job?.memoryKey && (job.companyStatus !== "found" || company !== job.company);
  if (typedCompany) await send({ type: "confirmCompany", memoryKey: job.memoryKey, company }).catch(() => {});
  job = { ...(job || { url: info?.tabUrl }), company, title, companyStatus: "found", titleStatus: "found" };
  jobKey = keyOf(job);
  await logNow(job);
}

async function undo() {
  clearInterval(undoTimer);
  state = { ...state, busy: true };
  render();
  const r = await send({ type: "undo", row: state.row }).catch((e) => ({ ok: false, reason: "other", detail: String(e) }));
  if (r.ok) state = { kind: "undone", row: state.row };
  else if (r.reason === "changed") state = { kind: "undo-refused", row: state.row, fields: r.fields || [] };
  else state = { ...state, busy: false, secondsLeft: 0, undoError: `Couldn't undo: ${(REASONS[r.reason] || REASONS.other)[0]}` };
  render();
}

async function flipSide() {
  menuOpen = false;
  side = side === "left" ? "right" : "left";
  document.body.classList.toggle("right", side === "right");
  toPage({ type: "side", side }); // move now; the saved choice reaches other tabs through storage
  await chrome.storage.local.set({ cardSide: side });
  render();
}

async function hideSite() {
  menuOpen = false;
  await send({ type: "hideSite", siteKey: info?.siteKey });
  closeCard();
}
async function unhideSite() {
  menuOpen = false;
  await send({ type: "unhideSite", site: info?.siteKey });
  await refresh(true);
}

/** Ask the worker what this tab holds. A changed job resets the card; the same job keeps its state (logged, editing…). */
async function refresh(force = false) {
  info = await send({ type: "tabView" }).catch(() => null);
  if (!info) return;
  if (!info.setup) { state = { kind: "no-setup" }; return render(); }
  const v = info.view;
  const next = v?.job ?? null;
  const key = keyOf(next);
  if (!force && key === jobKey && state.kind !== "loading") return render();
  jobKey = key;
  job = next;
  preview = null;
  const waiting = info.waitingJob;
  if (waiting && (inPopup || (job && waiting.url === job.url))) {
    state = { kind: "failed", reason: waiting.reason || "other", job: waiting };
  } else if (!job && inPopup) {
    state = { kind: "no-job" };
    state.limitedAccess = !(await chrome.permissions.contains({ origins: ["https://*/*"] }));
    return render();
  } else {
    const needs = needsOf(job);
    state = needs ? { kind: "edit", why: needs } : { kind: "ready" };
  }
  await refreshPreview();
}

// ---------- start ----------

if (!inPopup) {
  // The page script asks for a refresh when the tab's job may have changed. The message carries nothing:
  // the card always asks the worker, so a page can't feed it a job.
  addEventListener("message", (e) => { if (e.data?.jobLogger === "refresh") refresh(); });
  addEventListener("keydown", (e) => { if (e.key === "Escape") closeCard(); });
  // Report the card's size so the frame on the page is never bigger than what you see (a pill leaves the page clickable).
  new ResizeObserver(() => {
    const r = document.documentElement.getBoundingClientRect();
    const pad = 28; // body side padding for the shadow
    toPage({ type: "size", height: Math.ceil(r.height), width: Math.ceil(shell.getBoundingClientRect().width) + pad });
  }).observe(shell);
  shell.addEventListener("mouseenter", () => { hovering = true; expand(); });
  shell.addEventListener("mouseleave", () => { hovering = false; maybeCollapse(); });
  shell.addEventListener("focusin", () => expand());
}
document.addEventListener("click", (e) => {
  if (menuOpen && !(/** @type {Element} */ (e.target)).closest?.(".menu, [aria-label=More]")) { menuOpen = false; render(); }
});

(async () => {
  if (!inPopup) {
    side = (await chrome.storage.local.get("cardSide")).cardSide || "left";
    document.body.classList.toggle("right", side === "right");
  }
  render();
  if (inPopup) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tab?.id;
  } else {
    // Prove to the worker that Job Logger's own page script made this frame (see worker.js claimCard).
    const claim = await send({ type: "claimCard", nonce }).catch(() => null);
    if (!claim?.ok) { state = { kind: "blocked" }; return render(); }
  }
  await refresh(true);
})();
