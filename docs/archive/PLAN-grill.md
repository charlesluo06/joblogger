# Email tracker tech plan: design decisions (grill record)

Summary: a Python engine runs as a short script every 15 minutes under Windows Task Scheduler. It reads new Gmail since a saved bookmark, classifies each email (rules first, local Ollama LLM for unsure cases), and a sheet connector writes status, stage dates and new rows into the user's own Google Sheet. A local SQLite file remembers what was written, processed email IDs and history. A Status tab in the sheet is the HUD source of truth; a Chrome extension badge reads that tab. No visual was drawn.

## Terms
- **engine**: reads Gmail, classifies, decides meaning; knows nothing about Sheets. Avoid: backend.
- **sheet connector**: reads and writes the user's Google Sheet. Avoid: sync.
- **stage date**: the sheet's date columns for applied, online assessment, interview, offer; the tool fills applied, OA, interview in MM/DD/YY. Avoid: timestamp.

## Why
Charles applies to many internships and never logs them by hand. His sheet stays; the tool fills it from Gmail (PRD.md). The tech plan must keep email text on his laptop, cost $0, and be explainable by him.

## Locked decisions

**Language (q1): Python engine and evaluation, small JavaScript for the browser badge.**

| Option | ux | correct | risk | cost |
|---|---|---|---|---|
| **A Python + JS badge** | good | good | good | good |
| B TypeScript everywhere | good | mixed | mixed | good |

Rejected B: weaker tooling for evaluation and local-LLM work, the two things to be learned.

**Stage dates (q4): write company, role, status plus applied, OA and interview dates in MM/DD/YY (company and role on new rows); leave offer, accepted and the "emailed" checkbox to the user.**

| Option | ux | correct | risk | cost |
|---|---|---|---|---|
| **A status + stage dates** | good | good | mixed | good |
| B status + applied date only | mixed | good | good | good |
| C also tick "emailed" | good | poor | poor | good |

Rejected B: leaves date columns to fill by hand. Rejected C: the checkbox's meaning is unknown. F6 (hand-edit lock) now covers date cells too.

**Memory (q5): local SQLite file outside the repo and outside OneDrive.**

| Option | ux | correct | risk | cost |
|---|---|---|---|---|
| **A SQLite** | good | good | mixed | good |
| B hidden sheet tab | mixed | mixed | poor | good |
| C JSON files | good | poor | poor | good |

Rejected B: slow, no transactions, email metadata on Google. Rejected C: corrupts on crash, no queries.

**Running (q6): Windows Task Scheduler runs a script every ~15 minutes; it checks the Gmail bookmark (history ID) and exits.**

| Option | ux | correct | risk | cost |
|---|---|---|---|---|
| **A scheduled script** | good | good | good | good |
| B long-running process | mixed | mixed | mixed | mixed |
| C manual runs | poor | good | good | good |

Rejected B: dies silently, harder to test. Rejected C: fails the no-manual-work bar. Gmail push (Pub/Sub) and cloud hosting were rejected for v1: extra setup, weekly watch renewal, and cloud hosting would send email text to a third party. While the laptop is off, nothing updates; the first run after wake catches up from the bookmark and the Status tab's stale time shows the gap.

**Sign-in (q7): own Google Cloud project set to "in production", unverified; scopes Gmail read-only and Sheets (all sheets).**

| Option | ux | correct | risk | cost |
|---|---|---|---|---|
| **A production, unverified** | mixed | good | mixed | good |
| B testing mode, re-sign-in weekly | poor | mixed | poor | good |
| C IMAP app password + service account | mixed | mixed | mixed | good |

Rejected B: breaks the 7-day trial if the 7-day expiry holds. Rejected C: less standard. The token file lives outside the repo and OneDrive.

**Extraction (q9): rules first for company and role; local LLM only if rules find nothing; both strings must appear in the email; normalize whitespace and case before matching.**

| Option | ux | correct | risk | cost |
|---|---|---|---|---|
| A LLM only | good | good | mixed | mixed |
| B rules only | mixed | mixed | mixed | good |
| **C rules then LLM** | good | good | good | good |

**HUD badge (q10): Chrome extension reads the Status tab via the Sheets API.**

| Option | ux | correct | risk | cost |
|---|---|---|---|---|
| **A extension reads Status tab** | good | good | mixed | good |
| B local status file + local server | good | mixed | mixed | good |
| C no extension; pinned Status tab | mixed | good | good | good |

Built last; fall back to C if time slips. Rejected B: an always-on server that can fail silently.

**Labeling (q11): export emails to a local CSV outside the repo, label by hand, split dev vs held-out with a fixed random seed in a script.**

| Option | ux | correct | risk | cost |
|---|---|---|---|---|
| **A CSV + split script** | mixed | good | good | good |
| B local labeling page | good | good | mixed | mixed |
| C Gmail labels | good | mixed | mixed | good |

Upgrade to B if reading in cells annoys; the labels file format stays the same. Rejected C: needs Gmail write scope, no clean split.

**Volume (q12): all inbox mail goes through the classifier; rules answer "not job-related" instantly for obvious cases.**

| Option | ux | correct | risk | cost |
|---|---|---|---|---|
| **A classify all** | good | good | good | mixed |
| B keyword pre-filter | good | mixed | mixed | good |
| C known senders only | poor | poor | poor | good |

Rejected B: a hidden pre-filter biases the accuracy numbers.

## Routine choices
- Local model (q8): Ollama; start with a 3-4B model and try a 7-8B 4-bit model as a comparison arm. Hardware: RTX 4050 Laptop, 6GB VRAM, 15.5GB RAM; Ollama not installed yet. Exact model names and speeds are measured in the first task.
- Sheet layout (q3): columns Company (name), Role (company), Status (Applied, Assessment, Interviewing, Offer, Rejected, Accepted), date columns for applied, online assessment, interview, offer, and an "emailed" checkbox as the last column.
- Hardware (q2): this laptop is the daily machine and runs the tool.

## Verified facts
- GPU: NVIDIA RTX 4050 Laptop, 6141 MiB; RAM 15.5GB; CPU Core Ultra 7 155H. Python and Node are installed; Ollama is not.

## Risks
- Testing-mode token expiry (about 7 days) is believed, not verified; verify in task 1.
- Sheet uses statuses outside the PRD's four (Offer, Accepted); the mapping must leave them alone, and F6 must never overwrite them.
- Exact-match rule for "same application" may send many emails to Unmatched.
- Loss of the SQLite file breaks hand-edit detection until rebuilt.
- The 6GB GPU limits context size; long emails must be truncated.
- The Chrome extension adds a second sign-in and is the most code for the least learning value.

## Deferred
- The meaning of the "emailed" checkbox: reopen if the user wants it filled automatically.
- Gmail push notifications and an always-on home machine: reopen if the 15-minute delay or laptop sleep hurts.

## Open threads
- None.
