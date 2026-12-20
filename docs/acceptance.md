# Acceptance check (task 8)

Every PRD acceptance criterion (PRD.md section 3), run once on real postings against **tracker-copy**, before Job Logger is set up on the real sheet. "Diff" means `setup/sheet_diff.py`: a whole-sheet snapshot before and after (5 tabs, 113,170 cells). It uses its own sign-in and none of the extension's code.

Status: ✅ passed on a real run · ⏳ to run · ⚠️ passes with a noted difference

## Writer checks run by Claude (2026-12-20, `tools/task5/run.js` + diff)

These run the extension's own `sheet.js` against the copy. The rows Charles had logged by then (26–28) were left alone; the test used row 29.

| Check | Result |
|---|---|
| Log writes one row in the next empty row | ✅ Row 29. The diff shows exactly the 5 mapped cells, plus Sheets' own link format on the Link cell |
| Same link (with tracking added) is stopped | ✅ "duplicate, row 29, 12/20/26, by link"; diff 0 |
| Same company and title, other link, other letter case | ✅ "by name"; diff 0. Dashes, extra spaces and a trailing full stop are also ignored (checked on the matching code) |
| Signed out / offline / tab renamed / no title | ✅ signed-out / offline / sheet-changed / needs-input; diff 0 |
| Undo | ✅ Diff 0 against before, Status formula back |
| Two jobs clicked at once, then the first again | ✅ Rows 29 and 30, then "duplicate of row 30"; both undone, diff 0 |
| Undo after a hand edit | ✅ Refused, naming Company; after the edit was reverted, Undo gave diff 0 |

## PRD criteria

| PRD | Criterion | How | Status |
|---|---|---|---|
| F1 | Card appears on an application form, top-left (moved from top-right, see B24), company + title + "not saved yet" + Log this job | Real page | ✅ task 7 (Pivotal, NVIDIA) |
| F1 | Card also appears on job postings, same look | Real page | ✅ task 7 |
| F1 | One click writes company, title, today's date (MM/DD/YY), "Applied", link; nothing before the click | Real page + diff | ✅ task 7: rows 26–28 exactly; pages read and cards shown wrote nothing |
| F1 | Card stays while scrolling and filling the form | Real page | ✅ Charles step 1 |
| F1 | × closes it and logs nothing | Real page + diff | ✅ task 7 |
| F1 | Toolbar button opens the same Log view when the card is closed | Real page | ✅ Charles step 2 |
| F1 | "Don't show on this site", undone in setup | Real page | ✅ task 7 |
| F1 | Logged company and title shown, Undo for a few seconds (7 s), puts the row back exactly, formula included | Real page + diff | ✅ task 7 (diff 0) |
| F2 | Company and title are the ones on the posting; only job-ID numbers trimmed | Real pages | ✅ task 2 (0 wrong of 20, plus 8 extras); task 6 replay (0 wrong of 22) |
| F3 | Posting then form in the same tab: the form's card shows and logs the posting's job | Real page | ✅ task 6 (Pivotal, Workday) · ✅ logged from the form, Charles step 1 |
| F3 | Source line "From this page" / "From the job page you just left" | Real page | ✅ task 6 |
| F4 | Company or title missing: form opens with what was found; nothing written until saved | Real page + diff | ✅ Charles step 3 (Tesla: no company on the page) |
| F4 | Legal entity name: suggestion to confirm ("NVIDIA" from "2100 NVIDIA USA") | Real page | ✅ task 7 |
| F4 | Confirmed once on a site: later jobs there log in one click | Real page | ✅ task 7 (NVIDIA, rows 27–28) · ✅ Tesla, Charles step 3 |
| F4 | A different company name in the data on the same site is asked again (Twitch on amazon.jobs) | Real page | ✅ Charles step 4 |
| F5 | Same link, or same company and title: no row, "Already logged on MM/DD/YY" | Real page + diff | ✅ writer checks above; card text now says "Already logged on …" · ✅ seen on the card, Charles step 2 |
| F6 | Setup: sheet, five columns, status wording | Real page | ✅ task 4 |
| F6 | Writes only those columns in a new row; never other columns, rows or formatting | Diff | ⚠️ Only the 5 cells change. Google Sheets itself turns the written web address into a clickable link, which is a format change in the Link cell (a column Job Logger writes). Undo removes it too. Noted for Charles to accept |
| F7 | Reaches only his sheets, no email | Manifest | ✅ task 3: one Google scope (spreadsheets), Chrome shows no other permission |
| F7 | Sheet unreachable or signed out: plain words, the job kept to retry | Real page | ✅ writer checks above; card state on the test page · ✅ real card while offline, Charles step 5 |

## Charles's steps (on tracker-copy)

Claude can't drive pages that show the card (its browser tool refuses pages with another extension's frame), so these need Charles's clicks. Claude diffs the sheet after them and cleans the test rows.

1. **Same tab, scroll, log from the form.** Open the Pivotal posting, click "Apply for this job" (same tab), scroll down the form, then click Log this job on the card. Undo within 7 s.
2. **Popup and duplicate.** On the Pivotal posting, close the card with ×, click the toolbar icon, and log from the popup. Reload the page: the card says "Already logged on 12/20/26". (Leave this row; Claude removes it.)
3. **Missing company, then one click.** Open a Tesla posting (tesla.com/careers/search/job/293527). The card asks for the company: type Tesla, Save. Then open another Tesla posting (…/job/283995): it should log in one click. (Tesla may already be remembered from your earlier Tesla log; then step 3 shows one click straight away. Say so.)
4. **Asked again for another name on the same site.** Open amazon.jobs/en-us/jobs/10628392 (data: "Amazon.com Services LLC"): confirm "Amazon" but don't save if you prefer. Then amazon.jobs/en-us/jobs/10622146 (data: "Twitch Interactive"): it must ask again, not reuse Amazon.
5. **Offline.** On any posting, turn Wi-Fi off, click Log this job: "Not saved yet … couldn't reach Google" with the job kept. Turn Wi-Fi on, click Try again: it logs.

## Results

**2026-12-20: all criteria pass.**
- **Writer checks:** run by Claude, each with a whole-sheet diff.
- **Card steps 1–5:** run by Charles on real pages, who reported that all five worked.
- **Sheet after his run:** compared with before, one net new row: Tesla, "Internship, Software Engineer, Robotaxi Experience (Summer 2027)", row 29. Only its 5 cells changed, plus the link format. That fits his steps, since the other logs were undone. No other cell changed.

**One noted difference (F6):** Sheets' own clickable-link format in the Link cell. Charles to accept or reject.

**Also seen during the check:**
- **Charles had already used the card for real applications on the copy** (rows 26–28; he logged them in his real sheet too).
- **Simplify listing links.** One of those rows was logged from Simplify's listing page, so its link is a simplify.jobs address, not the company's posting. Open question: treat simplify.jobs as a job site, or point to the real posting.

## Real sheet (2026-12-20)

- **Link column added** to "Internship Tracker - Charles Luo" at Charles's request, as on the copy (`tools/task8/add_link_column.py`). Diff: I1 = "Link" with the header style, column I's format copied from H, no checkboxes; nothing else changed.
- **Setup switched** to the real sheet; debug switch off.
- **First real log:** GoFundMe, "Infrastructure Security Intern (2027)", row 49, with the Greenhouse link. Diff (read only, `sheet_diff.py snap --real`): only row 49's cells changed (A, B, C, D, I).
- **Note:** C49 held the Status formula `=IF(A49<>"","Applied","")`; the log writes the word "Applied" over it, as designed (the shown value is the same). Undo puts the formula back.
