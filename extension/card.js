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
const UNDO_SECONDS = 10;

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
      oninput: () => { grow(title); layout(); },
      onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); form.requestSubmit(); } } }); // one line of text: Enter saves
    title.value = job?.title ?? job?.suggestion?.title ?? "";
    const form = h("form", { class: "panel", onsubmit: (e) => { e.preventDefault(); save(company.value, title.value); } },
      h("div", { class: "title" }, heading), h("p", { class: "text" }, say),
      h("div", { class: "slice" }, head(), aboveRow(),
        h("div", { class: "r edit" }, h("span", { class: "num" }, rowNum()), h("span", { class: "fields" }, company, title), h("span", {}, today()))),
      why === "confirm" || why === "company" || why === "both" ? h("div", { class: "note" }, "I'll remember this company for this site, so next time it's one click.") : null,
      h("button", { class: "btn", type: "submit", disabled: state.busy }, state.busy ? "Saving…" : `Save row${rowNum() ? " " + rowNum() : ""}`));
    // In the popup the form takes focus at once; on the page only after a click or keyboard grow (render), so a
    // pill never pulls focus out of the page's own form.
    queueMicrotask(() => { grow(title); if (inPopup) { const first = /** @type {HTMLInputElement} */ (why === "title" ? title : company); first.focus(); first.select(); } });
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

// ---------- pill first, grow on hover (docs/card-pill-design.md, decision B26) ----------
// On the page the card is a small pill ("Log · Palantir"). Resting the pointer on it for GROW_REST ms, clicking it
// or tabbing to it grows it into the full card with a morph; it shrinks SHRINK_GRACE ms after the pointer leaves,
// never while you type in it, while the menu is open or while a log or Undo runs. The toolbar popup is always full.
// The shell's width and height are set in px and CSS animates them; the two faces (pill, full card) sit on top of
// each other inside it and cross-fade. The page frame is made big before growing and small after shrinking.

const GROW_REST = 150, SHRINK_GRACE = 400, MORPH_MS = 220;
const FULL_W = 344, PILL_H = 40;
const PAD_X = 28, PAD_Y = 28; // body padding around the shell (room for its shadow), see card.css
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

let big = inPopup;
let hovering = false;
let wantFocus = false; // after a click or keyboard grow, move focus into the full card
let shown = false;     // nothing shows while the page is still read (Q8)
/** @type {any} */ let growTimer = null;
/** @type {any} */ let shrinkTimer = null;
/** @type {any} */ let sizeTimer = null;
/** @type {any} */ let morphTimer = null;
let frameNow = { w: 0, h: 0 };

const pillFace = h("div", { class: "face pill-face" });
const fullFace = h("div", { class: "face full-face" });
shell.append(pillFace, fullFace);

const cut = (s, n = 22) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const logoImg = () => h("img", { src: "icons/icon-32.png", alt: "" });
const checkIcon = () => {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", "18"); svg.setAttribute("height", "18"); svg.setAttribute("viewBox", "0 0 18 18"); svg.setAttribute("aria-hidden", "true");
  const c = document.createElementNS(ns, "circle"); c.setAttribute("cx", "9"); c.setAttribute("cy", "9"); c.setAttribute("r", "9"); c.setAttribute("fill", "#1F6B43");
  const p = document.createElementNS(ns, "path"); p.setAttribute("d", "M5 9.3l2.6 2.5L13 6.4"); p.setAttribute("stroke", "#fff"); p.setAttribute("stroke-width", "2");
  p.setAttribute("fill", "none"); p.setAttribute("stroke-linecap", "round"); p.setAttribute("stroke-linejoin", "round");
  svg.append(c, p);
  return svg;
};

/** The pill for the current state, or null when this state has no pill. Page text goes in as text only. */
function pill() {
  const s = state;
  const co = cut(String(job?.company || job?.suggestion?.company || ""));
  const words = (verb, rest) => [h("span", { class: "verb" }, verb), rest ? h("span", { class: "sep" }, "·") : null, rest ? h("span", { class: "co" }, rest) : null];
  const btn = (cls, label, ...kids) => h("button", { class: `pill-btn ${cls}`, "aria-label": `Job Logger: ${label}. Show the card`,
    "aria-expanded": "false", onclick: () => growCard(true) }, ...kids);
  const dot = (color) => h("span", { class: `dot-logo ${color}` }, logoImg());
  const withAction = (main, text, cls, onclick) => [main, h("button", { class: `pill-act ${cls}`, onclick: (e) => { e.stopPropagation(); onclick(); } }, text)];

  if (s.busy) return [btn("", "working", logoImg(), ...words(s.kind === "logged" ? "Undoing…" : "Saving…"))];
  switch (s.kind) {
    case "ready": return [btn("", `Log ${job?.company ?? ""}`, logoImg(), ...words("Log", co))];
    case "edit": {
      if (s.why === "user") return [btn("", `Edit ${job?.company ?? ""}`, logoImg(), ...words("Edit", co))];
      const verb = { title: "Add title", company: "Add company", both: "Add company and title", confirm: "Check company" }[s.why];
      const rest = s.why === "title" || s.why === "confirm" ? co : "";
      return [btn("needs", `${verb}${rest ? ` for ${rest}` : ""}`, dot("amber"), ...words(verb, rest))];
    }
    case "logged":
      if (s.secondsLeft > 0) {
        return withAction(btn("done", "logged", checkIcon(), ...words("Logged")), `Undo ${s.secondsLeft}s`, "", undo);
      }
      return [btn("done", `logged in row ${s.row}`, checkIcon(), ...words("Logged", `row ${s.row}`))];
    case "duplicate": return [btn("calm", `already in row ${s.row}`, logoImg(), ...words(`Already in row ${s.row}`))];
    case "undone": return [btn("calm", "undone", logoImg(), ...words("Undone"))];
    case "undo-refused": return [btn("calm", `row ${s.row} left as it is`, logoImg(), ...words(`Row ${s.row} left as is`))];
    case "failed": {
      const setupFix = (REASONS[s.reason] || REASONS.other)[1] === "Open setup";
      return withAction(btn("bad", "not saved", dot("red"), ...words("Not saved")), setupFix ? "Setup" : "Retry", "red",
        setupFix ? openSetup : () => logNow(s.job));
    }
    case "no-setup": return [btn("", "set up first", logoImg(), ...words("Set up Job Logger"))];
    default: return null;
  }
}

function render() {
  const body = (screens[state.kind] || screens.loading)();
  fullFace.replaceChildren(topBar(), ...body.filter(Boolean));
  if (inPopup) return;
  if (state.kind === "loading") return; // the frame stays 0 px tall until there's a job to show
  const p = pill();
  if (!p) big = true; // e.g. "blocked": full card only
  pillFace.replaceChildren(...(p || []));
  if (!shown) {
    shown = true;
    shell.classList.add("shown", "enter", "instant");
    requestAnimationFrame(() => requestAnimationFrame(() => shell.classList.remove("instant")));
  }
  shell.classList.toggle("big", big);
  shell.classList.toggle("small", !big);
  // The hidden face can't be focused, clicked or read out.
  fullFace.inert = !big;
  pillFace.inert = big;
  layout();
  if (big && wantFocus) {
    wantFocus = false;
    focusInside();
  }
}

/** Size the shell (CSS animates it) and the page frame: grow the frame first, shrink it after the morph. */
function layout() {
  if (inPopup || !shown) return;
  const w = big ? FULL_W : Math.ceil(pillFace.getBoundingClientRect().width) || 120;
  const ht = big ? Math.ceil(fullFace.getBoundingClientRect().height) : PILL_H;
  const target = { w: w + PAD_X, h: ht + PAD_Y };
  const now = { w: Math.max(frameNow.w, target.w), h: Math.max(frameNow.h, target.h) };
  clearTimeout(sizeTimer);
  postSize(now);
  const ms = reducedMotion.matches ? 0 : MORPH_MS;
  if (now.w !== target.w || now.h !== target.h) sizeTimer = setTimeout(() => postSize(target), ms + 40);
  const cur = shell.style.width;
  if (cur !== `${w}px` || shell.style.height !== `${ht}px`) {
    // While the shape changes, clip the faces to it; once it settles, the menu may hang outside.
    shell.classList.add("morphing");
    clearTimeout(morphTimer);
    morphTimer = setTimeout(() => shell.classList.remove("morphing"), ms + 20);
  }
  // Set the new size on the next frame, so the page has made the frame big before the card grows into it.
  requestAnimationFrame(() => { shell.style.width = `${w}px`; shell.style.height = `${ht}px`; });
}
function postSize(s) {
  frameNow = s;
  toPage({ type: "size", height: s.h, width: s.w });
}

function growCard(byUser) {
  clearTimeout(growTimer);
  clearTimeout(shrinkTimer);
  if (big) return;
  big = true;
  wantFocus = !!byUser;
  render();
}
function shrinkCard() {
  clearTimeout(growTimer);
  clearTimeout(shrinkTimer);
  if (!big || inPopup || !pill()) return;
  big = false;
  menuOpen = false;
  if (fullFace.contains(document.activeElement)) /** @type {HTMLElement} */ (document.activeElement).blur();
  render();
}
const typing = () => document.hasFocus() && !!document.activeElement?.matches?.("input, textarea");
const mustStayBig = () => !!state.busy || menuOpen || typing() || !pill();
/** Shrink a little after the pointer has gone, unless it comes back or the card is in use. */
function scheduleShrink() {
  clearTimeout(shrinkTimer);
  if (inPopup || !big || hovering || mustStayBig()) return;
  shrinkTimer = setTimeout(() => { if (!hovering && !mustStayBig()) shrinkCard(); }, SHRINK_GRACE);
}
/** After a click or keyboard grow: the field to fill in, else the main button. */
function focusInside() {
  const el = /** @type {HTMLElement|null} */ (fullFace.querySelector(".need") || fullFace.querySelector(".btn") || fullFace.querySelector("button"));
  el?.focus();
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.select();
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
  wantFocus = true;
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
    }, 1000);
  } else if (r.kind === "duplicate") {
    const d = preview?.duplicate;
    state = { kind: "duplicate", row: r.row, date: r.date, by: r.by, company: d?.row === r.row ? d.company : j.company, role: d?.row === r.row ? d.role : j.title };
  } else if (r.kind === "needs-input") {
    state = { kind: "edit", why: r.missing.length === 2 ? "both" : r.missing[0] };
    wantFocus = big;
  } else {
    state = { kind: "failed", reason: r.reason || "other", job: j };
  }
  render();
  scheduleShrink(); // the pointer may have left while it was saving (Q5: Undo then lives in the pill)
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
  scheduleShrink();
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
  if (!inPopup && !hovering) big = false; // a new job on the page starts as a pill again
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
  // Escape shrinks the full card back to the pill; on the pill it closes the card (logs nothing).
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (big && pill()) { menuOpen = false; shrinkCard(); } else closeCard();
  });
  // Content that changes size on its own (fonts loading, a long title wrapping) re-sizes the card and frame.
  new ResizeObserver(() => layout()).observe(fullFace);
  new ResizeObserver(() => { if (!big) layout(); }).observe(pillFace);
  // Q2: rest GROW_REST ms on the pill to grow it; leave for SHRINK_GRACE ms to shrink it.
  shell.addEventListener("mouseenter", () => {
    hovering = true;
    clearTimeout(shrinkTimer);
    if (!big) growTimer = setTimeout(() => growCard(false), GROW_REST);
  });
  shell.addEventListener("mouseleave", () => {
    hovering = false;
    clearTimeout(growTimer);
    scheduleShrink();
  });
  // Tabbing to the pill grows it (a mouse click grows it through the button's own click).
  pillFace.addEventListener("focusin", (e) => {
    if (/** @type {Element} */ (e.target).matches?.(".pill-btn:focus-visible")) growCard(true);
  });
  // Focus leaving a field (or the page taking focus back) may let it shrink.
  shell.addEventListener("focusout", () => setTimeout(scheduleShrink));
  addEventListener("blur", () => scheduleShrink());
}
document.addEventListener("click", (e) => {
  if (menuOpen && !(/** @type {Element} */ (e.target)).closest?.(".menu, [aria-label=More]")) { menuOpen = false; render(); scheduleShrink(); }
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
