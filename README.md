# Job Logger

A Chrome extension that adds the job you're applying to as a row in your own Google Sheet with one click.

I track internship applications in a Google Sheet, and I kept forgetting to log them. Updating a row later (online assessment, interview, offer) is quick. Adding the row in the first place is the part I skipped. Job Logger does that part. On a job posting or application form, a small card shows the company and title it found and a **Log this job** button. One click writes company, title, today's date, status and the posting's link into the next empty row of the sheet.

This repo also holds the project it replaced: an email classifier I built and measured first (see [The classifier study](#the-classifier-study)). It worked, but it showed that emails can't say reliably which application they're about. So I dropped email and log from the job page instead.

## What it does

- **Finds the job on the page.** It reads the page's structured job data (`JobPosting`), then the tab title and main heading. Rules handle the known traps: Workday's legal entity names ("2100 NVIDIA USA"), Greenhouse forms inside a frame on a company's own site, and one-page apps that leave the last job's data behind after you move to a new one.
- **Never guesses.** If it can't see the company or title, the card opens a fill-in form instead of writing a wrong row. When a company name looks like a legal entity name, it suggests a cleaned-up version and asks you once. After that it remembers your answer for that site.
- **Keeps the job when you move to the form.** Many "Apply" buttons go to a form page that doesn't name the job, sometimes in a new tab. Each tab remembers the job from the posting, and a tab opened from a posting starts with a copy of it.
- **Writes only the five columns you map.** Before writing, it reads the target row so Undo can put back exactly what was there, formulas included (Undo works for 7 seconds). Writes go one at a time, so two fast clicks can't land in the same row.
- **Stops duplicates.** If the link is already in the sheet, it doesn't write the row (the same company and title also counts, as a backup check). The card shows the row you logged before.
- **Stays out of the way.** The card shows only on pages that look like a job posting or application form. It shrinks to a small pill once you've logged, and "Don't show on this site" hides it on a site.

## Install (for your own use)

The extension isn't on the Chrome Web Store. To run it yourself you need your own Google sign-in client, because the one in `manifest.json` belongs to my Google Cloud project.

1. Clone the repo. In Chrome, open `chrome://extensions`, turn on Developer mode, click **Load unpacked** and pick the `extension/` folder.
2. In Google Cloud, create a project, enable the Google Sheets API, and create an OAuth client of type **Chrome Extension** for your extension's ID. Put its client ID in `manifest.json` under `oauth2.client_id`. To keep the ID the same across reloads, make your own key with `node tools/make_extension_key.js` and put the public key in `manifest.json`'s `key` field.
3. Add a column for the job link to your sheet (for example a header "Link").
4. Open the extension's options page. Paste your sheet's link, pick the tab, check the column guesses, pick the status word, and save. The preview shows exactly what the next row will look like.

Tests for the reading rules, tab memory and sheet logic run in plain Node:

```
node --test extension/test/*.test.js
```

## How it works

```
page (every https page and frame)      background worker               your Google Sheet
  reader.js: job signals? read it  -->  per-tab memory (session)
                                        company memory (local)
  card.html (in a frame) <---------->   logJob / undo / preview   -->   Sheets API: read row, write 5 cells
  toolbar popup (same card)             the only part that signs in
```

- **`reader.js`** runs in every page and frame but stays silent unless the page has job signals (job data, a resume upload field, a hiring-site form or frame). It sends a small snapshot to the worker, never the whole page.
- **`extract.js`** turns a snapshot into company and title, each marked found, suggested or missing. The order is fixed: structured data, then tab title and heading, then the confirm-once memory.
- **`tabs.js`** decides what each tab remembers. A complete reading beats an incomplete one, the same job keeps its posting link, and memory expires after an hour.
- **`worker.js`** is the only part with a Google token. Chrome can stop it at any time, so everything it knows lives in `chrome.storage`.
- **`sheet.js`** finds the next row (after the last filled Company, Role or Link cell), checks for duplicates, writes the cells as typed text, and keeps the row's previous contents for Undo. A value starting with `= + - @` gets a leading apostrophe, so text from a page can't run as a formula.
- **`card.js`** draws the card. It runs in its own frame, and the worker accepts a log only from the frame that claimed a one-time code. A website that embeds the card itself can't log anything.

All technical decisions, with the options considered and the evidence, are in [docs/decision-log.md](docs/decision-log.md). The product requirements are in [PRD.md](PRD.md) and the build plan is in [PLAN.md](PLAN.md).

### Permissions, and why each is needed

| Permission | Why | What it lets the extension see |
|---|---|---|
| `identity` | Get a Google sign-in token from Chrome's own sign-in | Nothing on pages |
| `storage` | Setup, per-tab jobs, a job waiting to be saved, company memory, hidden sites, trial counts | Nothing on pages |
| Sheets scope `spreadsheets` | Read the header row and write the five cells | Your Google Sheets. The narrower `drive.file` scope needs Google's file picker, which extensions can't load |
| `host_permissions: https://*/*` and a page script in every frame | Spot job pages and forms anywhere, including company career sites and Greenhouse frames | Every https page. Chrome warns "read and change all your data on all websites". Nothing leaves the laptop except the cells written to your sheet |
| `scripting` | Toolbar click on a tab that was open before the extension loaded | Same pages as above |
| `web_accessible_resources` | Lets pages show the card frame | Nothing |

Not requested: `tabs`, `cookies`, `webRequest`, `activeTab`, or any email access.

## How it was tested

- **20-posting test, before any extension code.** I ran the reader on 20 of my recent job postings in my own Chrome and on 20 ordinary pages. The bar was zero wrong rows, and at least 18 of 20 right or asked with the correct suggestion. Results: **0 wrong**. On a first visit, 9 were right and 4 asked with the right suggestion. On a repeat visit to the same site, 19 of 20 were right in one click (the 20th site, iCIMS, returned errors that day). The card fired on 0 of the 20 ordinary pages. Because the bar was met without one, the extension uses no AI model.
- **Whole-sheet diff.** `setup/sheet_diff.py` uses its own sign-in, separate from the extension, to snapshot every cell of a copy of the sheet (values, formulas, formats, rules) before and after a log. After a log, only the new row's five cells differ. After Undo, nothing differs.
- **Acceptance run.** Every requirement in the PRD was run once on real postings (Greenhouse, Lever, Ashby, Workday) against the sheet copy before the extension touched the real sheet. Results are in [docs/acceptance.md](docs/acceptance.md).

## 7-day trial

<!-- Filled in at the end of the trial (PLAN task 9). -->

Goal: for 7 days, every application I submit is logged with the tool, and no wrong row stays in the sheet uncorrected.

The extension counts events on the laptop only (Trial counts on the options page). `tools/task9/trial_check.py` reads the sheet to compare those counts with the rows actually added that week and to look for duplicates that got past the check.

| Measure | Result |
|---|---|
| Trial dates | _pending_ |
| Applications logged with the tool | _pending_ |
| Applications typed by hand instead | _pending_ |
| Times I typed the company or title myself | _pending_ |
| Company suggestions confirmed / changed | _pending_ |
| Rows I corrected afterwards | _pending_ |
| Wrong rows left uncorrected (target 0) | _pending_ |
| Duplicates stopped / duplicates that got through | _pending_ |

## The classifier study

The first version of this project read my job emails and sorted them by type (application received, rejection, online assessment, not job-related). I built three classifiers and measured them on emails I labeled by hand:

- **Rules:** keyword and pattern rules (`classifier/rules.py`).
- **Model:** a local LLM (Qwen3 8B through Ollama on the laptop, so no email left the machine), with a JSON schema, evidence first, and one retry (`classifier/llm.py`).
- **Hybrid:** rules first, and the model only when the rules are unsure (`classifier/hybrid.py`).

I labeled 293 emails. A script set aside 50 as a held-out set before any rule was written. The rules were then frozen, and lock files allowed exactly one held-out run.

| | Rules only | Model only | Hybrid |
|---|---|---|---|
| Dev set (238 scored) | 98% | 96% | 98% |
| Held-out (50) | 92% | 100% | 94% |
| Both pooled | | 279/288 | 281/288 |

The order flipped between dev and held-out, and pooled over both sets the model and the hybrid are within 2 emails, which is too close to call. I kept the hybrid because it answers almost every email without loading the model. All three hybrid errors on held-out were rules that were wrong but sure, so I made the rules send more cases to the model (rules v3).

**Why I stopped.** Pulling the company and title out of each email showed the real limit. 18 of 86 job emails named no job title at all, and Amazon's assessment reminders didn't say which of five open applications they were about. A tracker that updates the wrong row is worse than none. The job posting always shows the company and title, so logging moved there, and the email work stayed as a finished, measured experiment. The full reasoning is in [docs/decision-log.md](docs/decision-log.md) (A1–A10, P1–P3).

**A note on the data.** The emails are mine and stay outside this repo (in `~/.emailtracker/`). The AI coding assistant I built this with (Claude) read the dev-set emails to help write rules. It never read the held-out emails, and the held-out score was produced by one locked run.

## Repo layout

| Path | What's there |
|---|---|
| `extension/` | The Chrome extension and its tests |
| `classifier/` | The email classifiers and their evaluation scripts |
| `setup/` | Google sign-in, labeling and data-split scripts for the study; `sheet_diff.py` for the before/after sheet check |
| `tools/` | Helpers for each build task (20-posting test harness, key and icon makers, trial check) |
| `docs/` | Decision log, design notes, acceptance results, system diagram |
