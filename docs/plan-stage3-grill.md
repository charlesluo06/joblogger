# Stage 3 grill: open questions in the Job Logger tech plan

Decided 2026-12-19 with Charles, to close the three questions left in the PLAN.md draft. Job links go in a new **Link** column that Charles adds to his sheet by hand. Sign-in uses Chrome's own Google sign-in, because Chrome is signed in with an account that can edit the sheet. The extension asks for the `spreadsheets` permission (all his Google Sheets) and writes only to the sheet chosen in setup. No visual was made.

## Terms

- **Link column:** the sheet column that holds the address of the job posting for each row. Avoid: "URL field".
- **Chrome sign-in:** the Google account the Chrome browser itself is signed in to (the picture at the top right of Chrome), separate from being signed in on a website. Avoid: "Google login".
- **Sheets permission:** what the extension asks Google to let it do with the account; it shows on Google's consent screen. Avoid: "scope".

## Why

The draft PLAN.md was ready except for three facts and preferences only Charles could settle: where the link goes (his sheet has no link column), which Google account Chrome uses, and how broad a Sheets permission he accepts.

## Locked decisions

### Q1. Where the job link goes: a new Link column

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Charles adds a Link column (column I, after Emailed) once; setup maps it like the others (chosen)** | good | good | good | good |
| B. No new column: the Role cell becomes a clickable link | mixed | mixed | mixed | good |
| C. Don't save the link; check duplicates by company and title only | mixed | poor | poor | good |

Chosen: A. A plain column is the simplest to write, read back and compare, so the duplicate check by link (PRD F5) stays exact, and the link is visible. Best on every axis; the only cost is adding one column by hand. The tool itself never adds columns.
Rejected: B hides the link inside the Role cell's formatting, so reading it back is harder, and editing the role by hand can drop it. C loses the strongest duplicate check (two jobs with the same title at one company look identical) and breaks PRD F1, which logs the link.

### Q2. Sign-in: Chrome's own, with an account that can edit the sheet

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Chrome is signed in with an account that owns or can edit the sheet; use `chrome.identity.getAuthToken` (chosen)** | good | good | mixed | good |
| B. Use a sign-in window (`launchWebAuthFlow`) instead | mixed | mixed | mixed | mixed |

Chosen: A. Chrome's sign-in renews access by itself, so a log never stops to ask for sign-in mid-batch. Weakest axis is risk: the sign-in details are new to the project, and Google may show a one-time unverified-app warning. Task 3 tests this first.
Rejected: B works with any account, but its access expires after about an hour and can't be renewed without asking again. That is the kind of friction that made Charles skip logging. It is kept only as a fallback.
From the thread: Charles asked whether edit access counts. It does: the extension acts as the Chrome account, and Google lets any editor write cells. If the owner ever protects a range so only they can edit it, writes there fail; the tool says so in plain words and keeps the job.

### Q3. Sheets permission: `spreadsheets`

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. `spreadsheets` ("see and edit all your Google Sheets"); the code writes only the sheet in setup (chosen)** | good | good | mixed | good |
| B. `drive.file` (only the picked file), working around Google's file picker with a sandboxed page | mixed | mixed | mixed | good |

Chosen: A. It works with the plain setup page from the design and meets PRD F7 (only his sheets, no email). Weakest axis is risk: a bug could, in principle, touch another of his sheets. So the code reads one sheet ID from setup, and task 5's before/after sheet diff proves only the five cells of the new row change.
Rejected: B is narrower on paper. But Google's file picker loads Google's code from the web, which Chrome extensions (Manifest V3) may not run. The workaround adds a fragile, untested part just for setup.

## Routine choices

None beyond the three above.

## Verified facts

- `tracker-copy`, tab `Applications`, has columns Company, Role, Status, Applied, Online Assessment, Interview, Offer, Emailed, and no link column.
- `getAuthToken` needs a "Chrome Extension" sign-in client with the extension ID, and fetching a token may require being signed in to Chrome (Chrome identity docs).
- `spreadsheets` is a sensitive permission; `drive.file` is non-sensitive and covers only files used with the app (Google Sheets permission docs).

## Risks

- Unverified-app warning or sign-in behaving differently than the docs (task 3 tests early).
- Protected ranges in the sheet would block writes from a non-owner account.
- The broad permission relies on the code to stay within one sheet; the task 5 sheet diff checks it.

## Deferred

None.

## Open threads

None.
