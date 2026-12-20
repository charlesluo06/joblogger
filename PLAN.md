# PLAN: Job Logger (Stage 3)

Status: APPROVED by Charles on 2026-12-19 (v2, Stage 3 gate passed). Revised after `/pstack:interrogate` (7 verified findings) and two grills. System diagram: docs/system-design.html (also at https://claude.ai/artifact/Q1RKQFyn96jjroafncCYDx, private).
Inputs: PRD.md (approved; F3 and F4 lines revised 2026-12-19, need re-approval), docs/design-stage2.md, docs/paste-link-tracker-design.md. Decision records: docs/plan-stage3-grill.md, docs/plan-interrogate-grill.md. The email-era plan is in docs/archive/PLAN.md.

Method: pstack architect (sketch two shapes, pick one) and sharpen (start from the rawest material, name what proves it right besides us, test anything a test can settle), then interrogate (3 adversaries tried to break the plan with real runs). Facts marked **[checked]** were read in the sheet copy, on public job pages, or in the official Chrome and Google docs on 2026-12-19.

---

## 0. What we learned before finishing the plan

### From the sheet copy (`tracker-copy`, tab `Applications`, read-only)

| Finding | What it changes |
|---|---|
| Columns are Company, Role, Status, Applied, Online Assessment, Interview, Offer, Emailed. **No link column.** | Charles adds a Link column (I) by hand. |
| Emailed (H) is a checkbox in all 999 rows, so every row "has data". | Google's "append a row" call would land at row 1000. The tool finds the next row itself: the first row after the last filled Company, Role or Link cell. |
| **Status (C) holds `=IF(A<>"","Applied","")` in 993 rows** (Charles's autofill). | The tool writes Status anyway, replacing the formula in that row (Charles's call: the extension can take over from the formulas). Undo puts the formula back. |
| Status is a dropdown (Applied, Assessment, Interviewing, Offer, Rejected, Accepted). | Setup offers the dropdown's own words. |
| Applied (D) holds plain date values (no formulas), format mm/dd/yy, strict "valid date" rule. Locale en_US. | The date is written the way a person types it ("12/19/26"), so the sheet stores a real date. If a script fills dates when Company is typed, it won't fire: simple "on edit" scripts don't run for edits made through the API. |
| No filters, protected ranges or tables. | The next-row rule picks row 26 on today's data. |

### From real job pages (the interrogate run)

| Site | Structured job data? | Company | Title |
|---|---|---|---|
| Workday (NVIDIA, Salesforce, Intel, GE, Adobe) | Yes | **Legal entity name**: "2100 NVIDIA USA", "100 Salesforce, Inc.", or empty | Correct |
| Greenhouse job boards (Anthropic, Discord, Figma) | **None** | Only in the tab title: "Job Application for X at Anthropic" | Heading |
| Greenhouse on company career sites (Stripe, Airbnb, Coinbase... 11 of 18 boards) | Some (Stripe yes, Airbnb no) | Varies | Form sits in a Greenhouse **frame** |
| Lever | Yes on the posting, **none on the /apply form** | "Palantir Technologies" | Contains `&amp;` in the raw data |
| Ashby | Yes, clean | Correct | Correct |
| SmartRecruiters | No JSON block; uses the other schema.org format (microdata) | In the microdata | In the microdata |

---

## 1. Chosen approach and why

**A Chrome extension in plain JavaScript, no build step, no libraries.** A background worker keeps all the state and is the only part that writes to the sheet. The card on the page and the toolbar popup are the same small extension page shown in two places. A page script on every site stays silent unless the page is a job posting or an application form. It reads company and title from the page's structured job data and the tab title, never invents them, and asks when they're missing or unclear. It signs in with Chrome's own Google sign-in and writes to the sheet with Google's Sheets API.

### Main choices

| Choice | Picked | Lost, and why |
|---|---|---|
| Language | Plain JavaScript with type notes checked by VS Code (`// @ts-check`) | TypeScript or a framework needs a build step: more moving parts for a 6-screen extension Charles doesn't hand-edit. |
| Card on the page | A small frame showing an extension page (`card.html`), the same page the popup shows | Drawing it in the page's own code (Shadow DOM) means a second UI copy and page styles leaking in. |
| Where state lives | Background worker owns it; saved in Chrome's session storage (per-tab jobs, the waiting job, last write for Undo) and local storage (setup, company memory, hidden sites, counts) | Card or page state dies when the page changes; Chrome can stop the worker any time, so nothing lives only in memory. |
| Sign-in | `chrome.identity.getAuthToken`, "Chrome Extension" sign-in client in the existing Google Cloud project **[checked]**; Chrome is signed in with an account that can edit the sheet (grill 1, Q2) | `launchWebAuthFlow` asks again about every hour. Fallback only. |
| Sheets permission | `spreadsheets` (grill 1, Q3) | `drive.file` needs Google's file picker, which extensions can't load. |
| Site access | **All sites** (`https://*/*`), silent unless job signals are found (grill 2, Q3). The same site access Simplify (installed) has, without its tabs, cookies or network-request permissions | A short list of hiring sites misses most Greenhouse jobs, which live on company career sites; each company would need its own Chrome prompt. |
| Writing a row | Find the row ourselves, read the 5 target cells (formulas included), write the 5 cells in one call; Undo writes back what was there | "Append" guesses row 1000 because of the checkbox column. Clearing cells on Undo would lose the Status formula. |
| Stable extension ID | Make our own key once; public half in the manifest | The Web Store route needs a $5 developer account. The sign-in client is tied to the ID. |
| Email-era code | Stays in `classifier/` and `setup/`; new code in `extension/` | Moving it breaks the scripts' imports for no gain. |
| AI model | None, unless task 2 finds fewer than 18 of 20 right | First grill, Q3. |

### Two shapes considered (architect step)

- **Shape 1 (picked): the background worker owns everything.** Page scripts only read the page and report "this tab shows job X" or "this frame has a form". The card and popup only show what the worker sends and send back clicks. One owner for each piece of state, one way to log, and the views know nothing about the sheet.
- **Shape 2: the card does the work.** The page script draws the card, remembers the job and calls the sheet. It fails: page scripts can't get a sign-in token, their memory dies when the page changes, and the popup would need its own copy.

---

## 2. Architecture

```
 job posting / form page                     extension (Charles's laptop)                 Google
 ┌────────────────────────┐   "this tab      ┌──────────────────────────────┐
 │ page script (reader)   │ ─ shows job X" ─▶│ background worker            │
 │  builds a page snapshot│                  │  per-tab job memory          │   Sheets API
 │  extract.js reads it   │                  │  company memory (Workday)    │ ─────────────▶ his sheet
 │  ┌──────────────────┐  │                  │  waiting job, one write at a │   (5 cells)
 │  │ card (card.html) │◀─┼── job to show ───│  time, duplicate check, Undo │
 │  └──────────────────┘  │── Log / Undo ───▶│  sign-in token from Chrome   │
 │  [hiring-site frame] ──┼─ "form here" ───▶│                              │
 └────────────────────────┘                  └──────────────────────────────┘
          toolbar popup (same card.html) ◀──────────┘   setup page (options.html)
```

### Parts (all in `extension/`)

| File | Job | Owns |
|---|---|---|
| `manifest.json` | Permissions, scripts, sign-in client | |
| `snapshot.js` | Turns the live page into a small **page snapshot**: address, tab title, structured-data text blocks, microdata job fields, headings, form signals | nothing |
| `extract.js` | Pure functions: snapshot in, `{company, title, companyStatus}` out. Decodes HTML codes like `&amp;`, splits the tab title, strips job-ID numbers, flags entity names. Used by the extension and by task 2's tests (which build snapshots from saved pages), so it needs no HTML reader | nothing |
| `normalize.js` | Matching key for duplicates (task 6's rule plus HTML-code decoding), ported from `classifier/extract.py` | nothing |
| `reader.js` | Page script in every page and frame: builds the snapshot, watches address changes inside one-page apps (Workday), reports to the worker. Only the top page shows the card; frames only report "a form is here" | nothing |
| `worker.js` | Messages, per-tab memory, company memory, hidden sites, the write queue, Undo, counts | all state |
| `sheet.js` | Sheets calls: read mapped columns, read target cells, write cells, write back | nothing |
| `card.html/js/css` | The approved "Card holds the row" design, all states; card and popup | nothing |
| `options.html/js` | Setup page | |

### Data shapes (sketched before code)

```js
Snapshot  = { url, tabTitle, jsonld: string[], microdata: {title?, company?}, headings: string[],
              hasResumeField: boolean, isFrame: boolean }
Job       = { company: string|null, title: string|null, url, source: "this-page" | "job-page-left",
              foundBy: "structured" | "title-split" | "typed",
              companyStatus: "found" | "confirm" | "missing", suggestion?: string, siteKey }
Setup     = { sheetId, tab, cols: { company, role, date, status, link }, statusWord, hiddenSites: string[] }
LogResult = { kind: "logged", row, job, before: CellContents[] }
          | { kind: "duplicate", row, date }
          | { kind: "needs-input", job, missing: ("company"|"title")[] }
          | { kind: "failed", reason: "signed-out" | "no-access" | "offline" | "sheet-changed", job }
```

### Reading company and title (rules from the interrogate run)

1. **Structured data** (JSON block, or microdata for SmartRecruiters): title, and company from the hiring organization. All text has HTML codes decoded.
2. **Entity names never go in silently.** If the company is empty, starts with a code (a first word containing a digit, like "2100" or "Y99000"), is a web address ("sephora.com"), **isn't shown anywhere on the page** (tab title, headings, site name: Amazon's "Amazon.com Services LLC"), or the page is on Workday, the company is not written as found. Instead:
   - If Charles already confirmed a company for this site and this data name, use it (company memory, below).
   - Otherwise the fill-in form opens with a **suggestion**: the entity name with the code and endings like Inc, Ltd, LLC, Corporation, USA removed ("NVIDIA"). He confirms or fixes it in one click, and it's remembered. (Grill 2, Q1; widened by task 2.)
3. **Tab-title split** when there's no structured company (Greenhouse): try "... at C", "C - T", "T @ C", "T | C". Accept only if the other half matches the title found separately (heading or structured data), compared with the duplicate key. Otherwise the company is missing. (Grill 2, Q2.) Task 2 additions: the tab's "- Application" ending is dropped first; generic headings ("Job Description") can't confirm a split; a company half with role words ("Engineer") or a 5+ digit number is refused. **A tab title (or part of it) equal to a heading confirms the title even when no company comes with it** (Tesla, Apple, SBC).
3b. **Company memory, every site (task 2).** Once Charles types or confirms a company, it's remembered under the company's site (the host; on shared hiring sites like Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Jobvite and Rippling, the host plus the company part of the path) **and** the name the page's data gave. So a Twitch job on amazon.jobs is asked once even after Amazon was confirmed there.
4. **Job-ID numbers** stuck to the start or end of a title are removed (PRD F2's one exception).
5. **Missing anything → fill-in form**, never a half row.

### Remembering the job in a tab

- When a page gives a **complete** job (company and title, from structured data or a checked split), the worker stores it for that tab, replacing the old one.
- A page that gives an **incomplete** read (a form page with no data, like Lever's /apply) **never replaces** a complete job in the same tab. The card then shows the remembered job, says "From the job page you just left", and logs the posting's link, not the form's.
- When a tab is opened from another tab, the new tab gets a copy of the opener's job (Chrome reports which tab opened it **[checked]**).

### When the card appears

The page script runs everywhere but stays silent unless the page has a job signal: structured job data, a hiring-site form or frame (Greenhouse, Lever, Ashby, Workday, SmartRecruiters, iCIMS), or a resume upload field. **Decided by task 2: the card slides in on both job postings and form pages** (forms recognized on 15 of 20 jobs, postings on 16 of 20, either one on 19 of 20; silent on all 20 ordinary pages, including job lists and careers search). It also shows on a form page with no job signal of its own (Oracle's apply pages, an apply address or resume field) when the tab already holds a remembered job. The card menu has **Don't show on this site**, undone from setup (grill 2, Q4). The PRD's unknown-site prompt is gone: with all-sites access it had nothing left to do.

### Flow of one log

1. A job posting loads. `reader.js` builds a snapshot, `extract.js` reads it, the worker keeps the job for that tab (rules above).
2. On a form page the card appears with the job and its source line.
3. **Log this job** → worker: if company or title is missing (or the company needs confirming), it returns `needs-input` and the fill-in form opens. Otherwise it reads the mapped Company, Role and Link columns, checks for a duplicate by link or by matching company and title, finds the next row, reads the 5 target cells as they are now (formulas included), and writes the 5 cells in one call. Writes go one at a time, so two fast clicks can't pick the same row.
4. The card turns green: "Logged in row N", Undo for a few seconds. Undo writes back exactly what each cell held before (the Status formula included), and only if the cells still hold what was written.
5. On failure the job stays as the waiting job with a plain reason and one retry button.

### Permissions, and why each is needed (learning goal 1)

| Permission | Why | What it would let the extension see |
|---|---|---|
| `identity` | Get a Google sign-in token from Chrome | Nothing on pages |
| `storage` | Setup, per-tab jobs, waiting job, company memory, hidden sites, counts | Nothing on pages |
| `host_permissions: https://*/*` and a page script on every page and frame | Spot job pages and forms anywhere, including company career sites and Greenhouse frames | Every https page. Chrome warns "read and change all your data on all websites". Nothing is sent anywhere except the 5 cells to his sheet |
| `scripting` | Toolbar click on a tab that was open before the extension loaded | Same pages as above |
| `web_accessible_resources: card.html` | Lets pages show the card frame **[checked]** | Nothing; uses a changing address so pages can't easily detect the extension |

Not requested: `tabs`, `cookies`, `webRequest`, `activeTab` (not needed with site access), email access.

---

## 3. Task list (build order)

Every task follows Stage 4: build, run on real pages and the sheet copy, check the acceptance criteria, Charles explains it back, small commit. Real data stays out of the repo (`C:\Users\charl\.emailtracker\`).

| # | Task | Done when | PRD |
|---|---|---|---|
| 1 | **Decision log.** `docs/decision-log.md`: each technical call from the classifier study and the pivot as question, options, evidence, choice and reason, plus this plan's calls (site access, entity names, title split, formulas). New entries are added as tasks make calls. | Charles reads it and can answer "why did you…" for each entry | Learning goal 2 |
| 2 | **DONE 2026-12-19, results in docs/decision-log.md B13–B16.** **20-posting test (before any extension code).** Pick ~20 recent postings from Chrome history across his usual sites, each with its form page, plus ~20 ordinary non-job pages. Write `snapshot.js` and `extract.js`; run them on each page **loaded in his real Chrome**. Score company and title against what the page visibly shows and what he typed in the sheet. Record: right / wrong / asked, by site; which reading rule fired; entity names caught; title-split hits and misses; job detection on postings (should fire) and on ordinary pages (should stay silent); form signals; frames; new-tab Apply. Unit tests (`node --test`) on snapshots built from saved pages kept outside the repo. | Scores in the decision log. Zero wrong (an "asked" is not wrong). ≥18/20 right or asked-with-correct-suggestion → no AI model. Card rule decided: forms only, or both | Success measure 1, F1, F2, F4 |
| 3 | **DONE 2026-12-19, decision log B18.** **Skeleton and sign-in.** Manifest with the permissions above, own key for a fixed ID, "Chrome Extension" sign-in client with only `spreadsheets`; the setup page reads the header row of `tracker-copy`. | Sign-in works; header row shown; unverified-app warning seen and noted; Chrome's install warning compared with the permissions table; sign-in checked after a Chrome restart | F7 |
| 4 | **DONE 2026-12-19, decision log B19. Polish pass against the Stage 2 canvas (Nunito bundled, copy trimmed) happens with task 7.** **Setup page.** Sheet link → tab list → column dropdowns pre-guessed from headers (Link column included) → status words from the dropdown → preview of the next row → hidden-sites list → Save. Check that the new column I didn't copy H's checkbox rule. | Saved setup survives a restart; preview matches what task 5 writes | F6 |
| 5 | **DONE 2026-12-19, decision log B20.** **Sheet writer.** Next-row rule, duplicate check, read-then-write of the 5 cells (as typed; a value starting with = + - @ gets a leading apostrophe so it can't run as a formula), write queue, Undo that restores formulas, plain-language errors. **Proof:** a read-only Python check (existing sign-in) comparing the whole sheet copy before and after: **formulas**, values, formatting and rules, listing every changed cell. | Diff after a log shows exactly the 5 cells of the new row; after Undo, no differences at all (Status formula back); duplicates by link and by name caught; signed-out and offline give the right messages and the job stays | F1 (write, Undo), F5, F6, F7 |
| 6 | **DONE 2026-12-20, decision log B22-B23.** **Reading and remembering.** `reader.js` in every page and frame, the job-signal check, per-tab memory with the complete-beats-incomplete rule, address changes in one-page apps, copy to tabs opened from a posting, company memory for Workday sites. | On real postings: posting → form in the same tab, in a new tab, and inside a Greenhouse frame on a company site all give the right job, link and source line; a second NVIDIA job logs in one click | F2, F3, F4 |
| 7 | **DONE 2026-12-20, decision log B24 (iCIMS still 504, unchecked).** **Card and popup.** The approved design and its states in `card.html`; card on form pages (per task 2), stays put while scrolling, × logs nothing; Don't show on this site; popup as the backup; fill-in form with the company suggestion. | Each state seen on a real page; works on Greenhouse (board and company site), Lever, Ashby and Workday; closing logs nothing | F1, F3, F4 |
| 8 | **DONE 2026-12-20, docs/acceptance.md.** **Full check, then the real sheet.** Every PRD acceptance criterion run once on real postings against `tracker-copy`, results written down; then set up on the real sheet. | All criteria pass on real runs | All |
| 9 | **DONE 2026-12-20 (B25): usage counters, setup-page counts, trial_check.py, README and resume-line drafts. The 7-day trial was dropped by Charles on 2026-12-20 ("no need for a trial, we can just keep improving it over time"); the counters stay as usage counts.** **7-day trial, README, resume lines.** Counts kept on the laptop (logs, fill-in form opened, fields typed, suggestions confirmed or changed, duplicates stopped, Undo used, card hidden on a site). Charles notes corrections. README: what it is, install, how it works, the classifier study, permissions table. | Good-enough bar met (7 days, 0 wrong rows uncorrected); numbers recorded | Success measures, definition of done |

**Predict, then compare (new ground):** before task 6, Charles writes 3-4 lines on how he'd make the card on a form page know the job from the page before. Then we compare with section 2.

### How Charles learns while Claude writes the code
Claude writes all code. Code is shown only at: the permissions in `manifest.json` (task 3), the reading rules in `extract.js` (task 2), the next-row, duplicate and Undo logic (task 5), and the per-tab memory messages (task 6). Each task ends with a short quiz and an explain-back.

---

## 4. Risks and how to test them early

| Risk | Early test |
|---|---|
| Wrong company from structured data (Workday entity names; others unknown) | Entity-name rule plus confirm-once; task 2 scores every site against what the page visibly shows. |
| Tab-title split cuts in the wrong place | Accepted only when the other half matches the title found separately; task 2 counts hits and misses. |
| Job detection fires on pages he's only browsing, or misses a real one | Task 2 measures both on his pages. A false alarm costs one ×; a miss means using the toolbar button; nothing is written without a click. |
| Form page loses the posting's job (no data on the form, new tab, frame) | Complete-beats-incomplete rule, opener copy, frames report to the worker; task 6 tests all three on real sites. |
| Broad site access: a bug could read pages it shouldn't need | The only network calls go to the Sheets API; the reader keeps only the snapshot fields; task 3 reviews Chrome's warning against the table. |
| Overwriting or losing sheet content (Status formula, checkboxes, other columns) | Read before write; Undo restores contents; task 5's diff compares formulas too. |
| Next-row rule picks the wrong row | Task 5 diff on the copy; rows found by the last filled Company, Role or Link cell. |
| Two fast clicks write to the same row | One write at a time in the worker; double-click test in task 5. |
| Sign-in behaves differently than the docs say | Task 3 comes early; fallback is `launchWebAuthFlow`. |
| A page blocks or hides the card frame | Task 7 checks the main sites; the toolbar popup is the backup. |
| Chrome stops the background worker between clicks | No state only in memory; task 6 logs after the worker restarts (chrome://serviceworker-internals). |
| Duplicate check misses a row he typed differently ("Palantir" vs "Palantir Technologies") | Link check runs first; name check only as backup. The usage check (tools/task9/trial_check.py) lists any duplicates that slip through. |

---

## 5. Proof that doesn't rely on Claude's word (sharpen step)

- **Company and title right:** what the page visibly shows and his own hand-typed rows, not the extractor's output.
- **Only the mapped cells changed, and Undo restores them:** the before/after sheet diff (formulas included) and the sheet's version history.
- **Permissions as claimed:** Chrome's install warning and chrome://extensions details against the table in section 2.
- **Usage numbers:** counts kept by the extension, checked against the rows added to the sheet (tools/task9/trial_check.py).

---

## 6. Out of scope (from the PRD)
Email reading, AI model (unless task 2 says otherwise), paste-a-link, dashboards or badges, other trackers or users, publishing, reminders, mobile, SWE/AI tags.

---

## 7. Decisions from the grills

Grill 1 (docs/plan-stage3-grill.md):
- **Link column:** Charles adds a Link column (I) by hand; setup maps it.
- **Sign-in:** Chrome's own, with an account that can edit the sheet (edit access is enough).
- **Sheets permission:** `spreadsheets`.

Interrogate follow-ups (docs/plan-interrogate-grill.md):
- **Workday company:** fill-in form with a cleaned suggestion, confirmed once per Workday site, then remembered.
- **Greenhouse company:** tab-title split, checked against the title found separately.
- **Site access:** all sites, silent unless job signals are found (as Simplify does, with fewer permissions).
- **Unknown-site prompt:** dropped; the card gets "Don't show on this site".
- **Status formula:** the extension may replace it (Charles); Undo restores it.

---

## Plain-language glossary

- **Background worker:** the part of the extension that runs behind the scenes. It keeps the jobs and talks to Google. Chrome can pause it any time, so it saves everything in Chrome's storage.
- **Page script:** extension code that runs inside a web page and can read it. Here it only reads the job and adds the card.
- **Page snapshot:** the few pieces of a page the tool reads (address, tab title, structured data, headings, form signs), gathered into one small object.
- **Frame (iframe):** a small window showing one web page inside another. The card is one; some company sites show their Greenhouse form in one.
- **Structured job data:** a hidden, machine-readable block on many job pages listing the title and company (for Google Jobs). Microdata is a second format for the same thing.
- **Entity name:** the legal company name Workday puts in its structured data, like "2100 NVIDIA USA".
- **Tab-title split:** taking the company from the browser tab's title, like "Job Application for X at Anthropic".
- **Manifest:** the extension's ID card: its name, files and the permissions it asks for.
- **Sign-in client:** the entry in Google Cloud that tells Google "this extension may ask for sheet access".
- **Token:** a short-lived pass Google gives after sign-in; each call to the sheet carries it.
- **One-page app:** a site like Workday that changes what you see without loading a new page.
- **Sheet diff:** a list of every cell that changed between two snapshots of the sheet, formulas included.
