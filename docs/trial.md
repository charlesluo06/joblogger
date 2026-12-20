# 7-day trial (PLAN task 9)

**Goal (PRD success measure):** for 7 days, every application Charles submits is logged with Job Logger, and no row is written with a wrong company or title that he did not correct.

## How it runs

1. **Day 1:** reload the extension (chrome://extensions → Job Logger → reload). On the setup page, under **Trial counts**, click **Start a new count** twice. That sets every count to 0 and records the start date.
2. **Every application:** log it with the card (or the toolbar button if the card didn't appear). If you had to log one by hand, add a line under "Notes" saying why.
3. **When you fix a row the tool wrote** (wrong company, wrong title, anything), add a line under "Notes". A wrong row you fixed still meets the bar. A wrong row you didn't notice doesn't.
4. **Day 7:** copy the Trial counts into the table below, then run
   `python tools/task9/trial_check.py --since <start MM/DD/YY> --until <end MM/DD/YY>`
   (read-only) and copy its numbers in too.

## What is counted (on the laptop only)

| Count | When it goes up |
|---|---|
| Jobs logged | A row was written |
| Duplicates stopped | A log was refused because the link (or company and title) is already in the sheet |
| Undo used | Undo put a row back |
| Fill-in form: title / company / both missing | You saved the fill-in form because the card couldn't see that field |
| Fill-in form: check the company | You saved the form that asks you to confirm a cleaned-up legal name |
| Fill-in form: "Edit first" clicked | You chose to edit a job the card had found completely |
| Company / Title typed or changed | At save, that field differed from what the card had filled in |
| Company suggestion confirmed / changed | On the "check the company" form, you kept or changed the suggestion |
| Card hidden on a site | "Don't show on this site" |
| Not saved (reason) | A log failed (signed out, offline, …); the job waited on the card |

**Rows corrected afterwards** can't be counted by the extension. They come from the notes below.

## Notes (one line each: date, row, what happened)

-

## Results (day 7)

| Measure | Number |
|---|---|
| Trial dates | |
| Rows in the window with a Link (logged by the tool) | |
| Rows in the window without a Link (typed by hand) | |
| Jobs logged minus Undo used (should match the line above) | |
| Fill-in form used (all kinds) | |
| Company typed / title typed | |
| Suggestions confirmed / changed | |
| Rows corrected afterwards | |
| Wrong rows left uncorrected (target 0) | |
| Duplicates stopped / duplicates that got through | |

**Bar met?**
