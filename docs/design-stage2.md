# Stage 2: popup design (approved)

Approved by Charles on 2026-12-19. Canvas: https://claude.ai/artifact/1236QS4kti7pNpqQN8on7x (private to Charles).

## How we got here

- Round 1: four directions (A Punch card, B Row landing, C Friendly app, D The usual), each in three states at 360 px popup width.
- Round 2: Charles asked for a mix of B and C; three layouts in C's look around B's sheet slice.
- Round 3: Charles picked variant 1, "Card holds the row"; the remaining states and the setup page were added. Filler text is to be trimmed later.

## Chosen direction: Card holds the row

Look: warm tinted popup background, white rounded cards, Nunito (rounded sans), one orange (#C2410C) used only for things you can press, a soft green highlight for the row just written. A small slice of the sheet (row number, Company, Role, Applied) shows exactly what was written.

## How logging starts (added 2026-12-19, after approval)

- Nothing is logged without a click on **Log this job**.
- **Card on the page (main way):** when the tool spots an application form on an approved site, a card slides into the top-right corner, just under the browser toolbar. It shows the company, title and a source line ("From this page" / "From the job page you just left"). It keeps the Card holds the row look: a slice of the sheet with the row above and the new row in its place, with a dashed outline meaning not saved yet. Below it: Log this job, a small "Edit first" link, and × to close. After Log, the card turns green ("Logged in row N") with Undo and Open my sheet.
- **One card everywhere:** a description page, a form page, or both on one page all get the same card; only the source line changes. If forms can't be told from job pages reliably, the card shows on both (to be tested in Stage 3, alongside the 20-posting test).
- **Toolbar popup (backup):** for a closed card or an unapproved site. It shows "Found this job" with the dashed row and Log this job, then the screens below.
- Cost: reading pages on approved hiring sites in the background; Chrome warns about this at install.

## What each screen must show

1. **Just logged:** "Logged" line, the sheet slice with the new row highlighted (row number, company, full title, date), status and link saved, Undo with a countdown, Open my sheet.
2. **Title missing (fill-in):** why it's missing, the new row with the title cell as an input, Save row N. Nothing is written until saved.
3. **Already logged:** the existing row and its date, "nothing new was added", a button to open that row.
4. **Logged from the form page:** like 1, plus a note that the job came from the job page seen earlier in the tab.
5. ~~**Unknown site:** the log still happens; a second card asks whether to add the site (Add site / Not now) and says Chrome will ask permission for that one site.~~ Dropped 2026-12-19 (docs/plan-interrogate-grill.md): the tool reads all sites, so there is nothing to add. Replaced by a "Don't show on this site" item in the card's menu, and a **Confirm company** variant of state 2: the company cell is an input holding the suggestion (for example "NVIDIA" from "2100 NVIDIA USA"), with a note that it will be remembered for this site.
6. **Sheet not reachable:** "Not saved yet", plain reason (for example sign-in expired), the waiting job, one button (Sign in again); the job stays until saved.
7. **Setup page (browser tab, once):** Google account (sheets only, no email), sheet link and tab, a column for each of the five fields plus the status word, a preview of the next row, the hidden-sites list (sites where "Don't show on this site" was chosen; was the job-site list), Save setup. Dates are MM/DD/YY.

## Open for later

- Trim filler text in the popup copy (Charles).
- Card and popup sheet slice show only the columns the tool writes (row number, Company, Role, Applied, and Status/Link if room); never Online Assessment, Interview, Offer or other columns left as is. The full-width row with "left as is" cells belongs on the setup page only (Charles, 2026-12-19, task 4).
