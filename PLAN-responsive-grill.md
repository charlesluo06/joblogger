# Responsive tracker: design decisions (grill record)

Summary: the sheet should update about when the confirmation email arrives. The Python engine still reads Gmail and classifies email (the email is the only source of truth). A small Chrome extension detects application pages and tells the engine, through Chrome native messaging, to enter fast mode: Gmail checks every 15 seconds for 15 minutes after the last sighting. Otherwise slow mode checks every 2 minutes. The extension sends no page content. No visual was drawn. Builds on PLAN.md and PLAN-grill.md.

## Terms
- **slow mode**: baseline Gmail check every 2 minutes. Avoid: idle polling.
- **fast mode**: Gmail check every 15 seconds for a 15-minute window after the last application page signal; each new signal extends it. Avoid: burst.
- **application page signal**: a message from the extension saying an application page is open; carries no page content. Avoid: capture.

## Why
Charles wants to submit an application and see it in the sheet around the time the email arrives, without hand work and without his email text leaving the laptop.

## Locked decisions

**Source of truth (q4): email only; the page only signals "check Gmail now".**

| Option | ux | correct | risk | cost |
|---|---|---|---|---|
| **A email only** | good | good | good | good |
| B page creates the row | good | poor | poor | mixed |
| C email plus page hint | mixed | mixed | mixed | good |

Rejected B: one parser per site, breaks on redesigns, reopens the PRD's out-of-scope list (browser-side capture, per-site integrations); status changes still need email. Rejected C: little gain, because exact text matching already ties emails to rows. Weakest axis of A: the row appears when the email arrives, not at the click of Submit.

**Trigger (q1): Chrome native messaging. The extension launches a short-lived Python host on demand; the host writes "fast until <time>" into the SQLite store and runs checks.**

| Option | ux | correct | risk | cost |
|---|---|---|---|---|
| **A native messaging** | good | good | mixed | good |
| B always-on local server | good | mixed | mixed | mixed |
| C signal through a sheet cell | mixed | mixed | poor | good |

Rejected B: another always-on process that can fail silently. Rejected C: routes a local signal through Google and still waits for the next scheduled run. Weakest axis of A: needs a one-time Windows registry entry plus a manifest, and works only while Chrome is open (fine, detection happens in Chrome).

**Detection (q2): a list of known application-site addresses plus a generic form check (resume upload field plus several personal-detail fields). Structure only, never page text.**

| Option | ux | correct | risk | cost |
|---|---|---|---|---|
| **A list plus form check** | good | good | mixed | good |
| B address list only | mixed | mixed | good | good |
| C manual button | poor | good | good | good |

Rejected B: misses custom company pages. Rejected C: relies on remembering. Weakest axis of A: the extension runs on all websites, a broad permission, so the content script stays tiny and readable end to end.

**Model readiness (q5): rules answer first; the model loads only for emails the rules are unsure about and is kept warm only during the fast-mode window.**

| Option | ux | correct | risk | cost |
|---|---|---|---|---|
| **A rules first, warm in fast mode** | good | good | good | good |
| B warm all day | good | good | mixed | poor |
| C always cold start | mixed | good | good | good |

## Routine choices
- Intervals (q3): slow mode every 2 minutes, fast mode every 15 seconds, window 15 minutes after the last sighting. Cost: Gmail API is free; history check about 2 quota units out of a per-user limit of 250 units per second and 1 billion units per day (from memory, confirm in task 1); about 720 checks a day in slow mode, at most 5,760 in fast mode; the local model does not run unless new mail arrived. The run log keeps only runs that did something plus a daily summary.
- Build order (q6): the extension and native messaging come right after the end-to-end scheduled run works; the badge and Status tab come after that.

## Verified facts
- Quota figures above are from memory, not checked against Google's current docs.

## Risks
- Native messaging setup on Windows (registry entry, manifest, host path) is fiddly; test it early in its task.
- All-sites extension permission is broad; keep the content script tiny and reviewed.
- A confirmation email that takes longer than 15 minutes falls back to slow mode (still caught within 2 minutes of arriving).
- Extra scheduled launches fill the run log; keep only runs that did something.
- Scope creep: the detector must stay a trigger and never read page text.

## Deferred
- Gmail push (Pub/Sub) and always-on home machine: reopen if 2-minute slow mode or laptop sleep hurts.

## Open threads
- None.
