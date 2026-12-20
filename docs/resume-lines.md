# Resume lines (draft, PLAN task 9)

Numbers in [brackets] are filled in after the 7-day trial (docs/trial.md).

**Job Logger** (Chrome extension, JavaScript, Google Sheets API) · github link

- Built a Chrome extension that logs a job application into a personal Google Sheet in one click, reading company and title from the page's structured data, tab title and heading, with zero wrong reads on 20 real postings and one-click logging on 19 of 20 repeat visits.
- Designed a write path that reads before it writes, with Undo that restores the overwritten cells, formulas included, and a duplicate check, verified by an independent whole-sheet before/after diff. Used it for [N] real applications over a 7-day trial with [0] uncorrected wrong rows.
- Built and evaluated rules, local-LLM (Qwen3 8B via Ollama) and hybrid classifiers on 293 hand-labeled emails with a locked held-out set (hybrid 94%, LLM 100% on 50 held-out). Found that 18 of 86 job emails named no role, and redesigned the product around the job page instead.

Shorter variant (2 lines):

- Chrome extension (JS, Sheets API) that logs job applications from the page in one click: 0 wrong reads on 20 real postings; read-before-write with formula-safe Undo, verified by a whole-sheet diff.
- Measured rules vs local LLM vs hybrid email classifiers on 293 labeled emails with a locked held-out set; used the results to drop email and redesign around the job page.
