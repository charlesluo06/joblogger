# Rethink: one-click job tracker (browser extension)

Decided 2026-12-19 in a grill session. The project pivots from an email-reading tracker to a small Chrome extension. When you apply, one click on the extension button logs the job in your Google Sheet: company, job title, date applied (MM/DD/YY), status "Applied" and the link. Company and title come from the page's structured job data, then the page title and heading. If you have already moved on to the application form, the extension uses the job page it remembered for that tab. If the title still can't be found, a small form opens instead of writing a half-empty row. Status changes (OA, interview, offer) stay manual. The extension signs in to Google itself and writes to Sheets directly, with no Python and no email access. The email work from tasks 2-5 is kept as a finished, written-up experiment (the classifier study) and recorded in a decision log for interviews. Before any extension code, about 20 of your recent job links are tested to see whether structured data is enough. If it is, no LLM is used.

## Terms

- **Log:** adding one row to your sheet for one application: company, role, date applied, status Applied and the link. Avoid: "entry", "record".
- **Job page:** the web page of one job posting, the one you apply from (Greenhouse, Lever, Workday, Ashby, a company careers site). Avoid: "application site", "JD".
- **Structured job data:** a hidden, machine-readable block many job pages include for Google Jobs, listing the job title, company and more (schema.org "JobPosting" data). Avoid: "metadata", "schema".
- **Classifier study:** the finished work from tasks 2-5: labeled emails and the rules vs LLM vs hybrid comparison with held-out numbers. Avoid: "email engine".
- **Remembered job page:** the company and title the extension noted when a job page loaded in a tab, kept in the browser and used if you click later from the form page. (Term introduced in Q4.)
- **Fill-in form:** the small popup form shown when company or title is missing; you type the missing part and save. (Term introduced in Q5.)

## Why

In Charles's words: "I don't want to mess up a log because there are multiple roles in a company and an email is missing the job title. There's too many factors... Even with the LLM, they're missing information in some emails, which would mess with the logging, and the logging should be accurate." And: "I think hand changing the status to OA, interview, or offer isn't much friction at all. I think the annoying part and the pain point was just logging that I applied to a company. So we can make this much simpler, the project much simpler and faster to build."

Evidence behind it (task 6, dev data): 18 of 86 job emails name no job title. Amazon alone had about five open applications whose reminders name none of them. Exact matching on company and title could not place those emails, and guessing could mark the wrong application.

## Locked decisions

### Q1. The email side and the classifier study: drop email from v1, keep the study

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Drop email from v1; keep the classifier study as a finished, written-up experiment; email status updates become a v2 idea (chosen)** | good | good | good | good |
| B. Keep email status updates in v1, matching against rows created from links | mixed | mixed | poor | mixed |
| C. Drop email and delete the classifier work | good | good | mixed | good |

Chosen: A. You get the simple, accurate tool, and the evaluation numbers already earned stay (held-out: rules 92%, LLM 100%, hybrid 94%; dev: 98/96/98). The resume story is stronger for it: measured an email classifier, found email can't say which role a message is about, simplified the design. A is best on every axis. What it gives up is automatic status changes, which Charles considers low friction to do by hand.
Rejected: B brings back the exact problem the pivot removes (emails with no title, several roles per company). C throws away finished, measured work.
Follow-up from the thread: write a decision log (docs/decision-log.md) with each technical call as question, options, evidence, choice and reason. It covers Qwen 4B vs 8B, rules vs LLM vs hybrid with held-out numbers, freezing the rules and the one-time held-out run, the stricter v3 rules, the word-for-word check, and this pivot. Purpose: interview questions about technical trade-offs.

### Q2. Trigger: one click on the extension button

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| A. Paste a link into the popup | mixed | mixed | mixed | good |
| **B. Click the extension button; it reads the open tab (chosen, in Charles's words)** | good | good | good | good |
| C. Both button and paste box | good | good | mixed | good |

Chosen (Charles's answer): "there are times where i move very fast from the job desc page to the information page, it should also just be one click of a button." This is B. The open tab is fully loaded, so the extension reads what you see, including Workday pages that build themselves with scripts. A pasted link must be downloaded fresh, and script-built pages often come back nearly empty. The fast jump to the form page is handled by Q4.
Rejected: A, because pasting adds steps, and pasted Workday links are the case most likely to come back without a title. C adds that same less reliable paste path. Pasting can return in v2 if logging from a list of links becomes common.

### Q3. Finding company and title: structured job data, no LLM unless proven necessary

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Structured job data first, then page title and headings; no LLM (chosen, in Charles's words)** | good | mixed | mixed | good |
| B. Structured data first, local LLM fallback with word-for-word check | good | good | mixed | mixed |
| C. Local LLM on every page | mixed | good | mixed | poor |
| D. Separate readers per hiring site | good | good | poor | good |

Chosen (Charles's answer): "structured job data but if the LLM is unnecessary we can scrap it, should just be a simple extension." So A, with B held in reserve: Q6 measures whether structured data plus page title is enough on about 20 real links. The LLM comes back only if that number is poor. Weakest axis of A is correctness on pages without structured data. There the fill-in form (Q5) catches the miss instead of a wrong row.
Rejected: B is the fallback if Q6 shows misses. Its cost is model latency and laptop heat. C runs the model on every page for no gain where structured data exists. D breaks whenever a site changes its layout.

### Q4. Clicking on the application form: remember the job page per tab

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. When a job page loads, note its company and title for that tab (browser only); the click uses the current page, else the remembered job page (chosen)** | good | good | mixed | good |
| B. Read only the current page; empty form if nothing found | poor | good | good | good |
| C. Look back through the tab's recent pages only at click time | good | mixed | good | good |

Chosen: A. It keeps one click even after you've moved to the form, which is how Charles applies. Weakest axis is risk: it needs permission to look at pages as they load (limited by Q10), and it could remember the wrong job if two postings were opened in one tab. It keeps only the latest, and the popup shows which job it is logging.
Rejected: B gives up one click on the pages used most. C doesn't work, because an extension can see the addresses of pages you've left but not their content, so it would often have no title.
Fallback order on click (from the thread):
1. Structured job data on the current page.
2. The current page's title and main heading.
3. The remembered job page for this tab.
4. If the title is still missing, the fill-in form opens with whatever was found (usually company and link). It never writes a row with a blank title and never guesses.

### Q8. Writing to the sheet: the extension signs in and writes directly

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Extension signs in with Google itself and writes to Sheets directly; nothing else running (chosen)** | good | good | mixed | good |
| B. Extension hands data to a local Python helper reusing the existing sign-in | mixed | mixed | mixed | good |

Chosen: A. It's one piece, installed once, with nothing to keep running. It drops Gmail access entirely, so the tool can only touch sheets. Weakest axis is risk: the Chrome sign-in setup is new work, and its details are unverified. These come from memory and must be checked in the plan: Chrome's identity feature, a new "Chrome extension" sign-in client in the existing Google Cloud project, which Sheets permission to request, and whether Google shows a one-time unverified-app warning.
Rejected: B reuses tested Python code but needs Python plus a native-messaging bridge, which is more moving parts than the whole extension.

### Q10. Site access: known hiring sites for remembering, any site on click

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Remember job pages only on known hiring sites (Greenhouse, Lever, Ashby, Workday, SmartRecruiters, iCIMS, plus sites you add); the click works on any site (chosen)** | good | good | good | good |
| B. Remember on all sites, reading only structured job data | good | good | mixed | good |
| C. No remembering; the click reads only the current tab | poor | mixed | good | good |

Chosen: A. It's a short, honest permission list that covers most of Charles's applications. The click still works everywhere through Chrome's click-time access to the current tab (believed to be the "activeTab" permission; verify in the plan). Best on every axis. What it gives up is remembering on career sites not yet added.
Unknown-site prompt (from the thread): when you click on a site not on the list, the popup says "This site isn't on your job-site list. Is it a job posting site?" with Add site and Not now. Add site triggers Chrome's own permission prompt for just that site, and job pages there are remembered from then on. The current click still logs from what's on the page, so the flow isn't blocked.
Rejected: B asks to read every site you visit, more than needed. C breaks the jump-to-the-form flow.

## Routine choices

- **Q5. Write on click when both company and title were found; show the fill-in form only when something is missing.** After writing, the popup shows the logged row with Undo for a few seconds. Always-write (A) would write blanks or junk; always-confirm (B) costs a second click every time.
- **Q6. Test before building.** Take about 20 recent job links from the sheet's link column and count how many give company and title from structured data or the page title. Decide on the LLM from that number and record the result in the decision log. Workday links may need checking in the browser, because a downloaded copy can differ from the loaded page.
- **Q7. Skip duplicates.** If the sheet already has a row with the same link, or the same company and title, it doesn't add one. Company and title are compared with task 6's normalize step (ignoring case, dash style, extra spaces and end punctuation). The popup says "Already logged on MM/DD/YY". Two different jobs with the same company and identical title would be treated as one; the link check is the main test, and the popup message lets you add it by hand.
- **Q9. One-time column setup in the extension's options.** Paste the sheet's link, then pick which column is company, role, date applied, status and link. It never touches other columns. The status text is configurable, default "Applied". Date format is MM/DD/YY.
- **Q11. Restart the paperwork per the workflow.** Move the old PRD.md and PLAN.md (plus their grill records) to docs/archive/. Then write a new short PRD from this doc, a quick popup design, and a new short PLAN, each approved by Charles before the next.
- **Q12. v1 is done when:** for 7 days every application is logged through the extension, with zero rows holding a wrong company or title written without Charles's edit. Count how often the fill-in form opened and how often he edited a row; these are the README and resume numbers.

## Verified facts

- Task 6 dev data: 18 of 86 job emails name no job title. About five Amazon applications were open while its assessment reminders named none.
- Classifier study results (from PLAN.md section 5): held-out rules 92%, LLM only 100% (8B) / 98% (4B, report only), hybrid 94%; dev 98 / 96 / 98.
- Task 1 set up a Google Cloud project, in production, with Gmail read-only and Sheets permissions, plus a test copy of the sheet (tracker-copy).
- Not verified (from memory, to check in the plan): Chrome identity sign-in and the client type it needs; which Sheets permission to request; activeTab click-time access; optional per-site permission prompts; how many of Charles's job sites carry structured job data.

## Risks

- Structured job data may be missing on some sites, especially Workday and company career sites. Q6 measures it; the fill-in form catches misses; the LLM fallback is the reserve.
- Remembered job page could be the wrong job if two postings were opened in one tab before applying. The popup shows the job being logged, and Undo is available.
- The Chrome sign-in setup is new and unverified. Google may show an unverified-app warning, and permission choices affect that.
- Duplicate check could merge two real jobs with identical company and title but different links. Mitigated by the link check and the popup message.
- Page layouts and data change over time. Structured data is a Google standard, so it's more stable than reading page layouts.

## Deferred

- **Email status updates (v2).** Reopen if manual status changes turn out to be real friction. Rows created from job pages would carry exact titles, which helps matching, but titleless emails remain unsolvable without a job ID or thread clue.
- **LLM fallback for extraction.** Reopen if the Q6 test or the 7-day trial shows structured data plus page title missing often.
- **Paste-a-link logging.** Reopen if logging jobs you aren't viewing becomes common.

## Open threads

- Repo name: the GitHub repo is still "email-tracker". A rename can be decided in the new PRD.
- What happens to the email-era code (classifier/, setup/): kept in the repo as the classifier study. Whether to move it under a folder like `experiments/` is a plan-stage choice.
- The old PLAN's HUD idea (Status tab, badge) is not part of this design. The extension's popup shows the result of each click.
