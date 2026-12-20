# Decision log

Each technical call in this project is written down as: the question, the options, the evidence, the choice, and the reason. The point is to answer "why did you do it that way?" in an interview with facts, not memory.

Two parts:
- **Part A, the classifier study (2026-12-17 to 12-19).** The first version of the project read job emails and sorted them with rules, a local AI model, or both. It was measured, then replaced. The measurements are kept.
- **Part B, the Job Logger (2026-12-19 on).** A Chrome extension that logs a job to the sheet from the job page in one click.

Labels used below: **measured** means we ran it and counted. **From the docs** means read in official Chrome or Google docs. **From memory** means believed but not checked.

Full discussion of each call lives in the source records: `docs/archive/PLAN.md`, `docs/archive/PLAN-grill.md`, `docs/archive/PLAN-responsive-grill.md`, `docs/local-model-choice-design.md`, `docs/paste-link-tracker-design.md`, `PLAN.md`, `docs/plan-stage3-grill.md`, `docs/plan-interrogate-grill.md`.

## Index

| # | Decision | Choice |
|---|---|---|
| **Part A: classifier study** | | |
| A1 | Where the AI model runs | On the laptop (Ollama), not a cloud API |
| A2 | Which local models | Qwen3 4B and 8B, thinking off |
| A3 | Test data | 293 hand-labeled emails, 50 locked away as a held-out set |
| A4 | Keeping the held-out score honest | Freeze the rules, run held-out once, lock files enforce it |
| A5 | Getting usable answers from the model | JSON schema, evidence first, check, one retry, else "invalid" |
| A6 | Trusting the model's confidence | Not used anywhere |
| A7 | Rules, model, or both | Hybrid: rules first, model when rules are unsure |
| A8 | After held-out: change the rules? | Stricter rules v3 with the 8B model |
| A9 | Pulling company and job title from an email | Rules first, model fallback, word-for-word check |
| A10 | Google sign-in for a personal tool | Own Cloud project, "in production", unverified |
| **Pivot** | | |
| P1 | Keep reading email, or change the product? | Drop email; one-click extension; keep the study |
| P2 | What starts a log | Click on the open tab, not a pasted link |
| P3 | AI model in the extension? | No, unless the 20-posting test says so |
| **Part B: Job Logger** | | |
| B1 | Language and build | Plain JavaScript, no build step |
| B2 | Which part owns the state | The background worker |
| B3 | Sign-in and Sheets permission | Chrome's own sign-in; `spreadsheets` |
| B4 | Where the job link goes | A Link column Charles adds by hand |
| B5 | Which sites the extension may read | All sites, silent unless a job signal |
| B6 | Unknown-site prompt | Dropped; "Don't show on this site" instead |
| B7 | Workday's legal entity names | Cleaned suggestion, confirmed once per site |
| B8 | Greenhouse pages with no company data | Split the tab title, only if it cross-checks |
| B9 | Writing a row safely | Find the row ourselves, read before write, Undo restores |
| B10 | Form page loses the posting's job | Remember per tab; complete beats incomplete |
| B11 | How the card is drawn | A frame showing an extension page |
| B12 | Testing the reader without Chrome | Read a small page snapshot, not raw HTML |
| **Task 2: the 20-posting test** | | |
| B13 | How to run the test on real pages | A test-only helper extension; postings sampled from 30 days of history |
| B14 | Bar missed: add an AI model? | No; new bar is zero wrong plus one click on a repeat visit |
| B15 | Three wrong reads found | Refuse them: company must be shown on the page, and stricter splits |
| B16 | Getting Tesla and Amazon to one click | Title from tab title = heading; confirm-once memory on every site |
| B17 | Card on forms only, or postings too | Both |
| **Task 3: skeleton and sign-in** | | |
| B18 | Keeping the extension's ID fixed | Our own key pair, public half in the manifest |
| **Task 4: setup page** | | |
| B19 | Making the setup preview trustworthy | Same next-row code as the writer; checked against an independent read |
| **Task 5: sheet writer** | | |
| B20 | How the five cells are written and undone | Typed cell updates in one call; Undo restores contents and formatting |
| B21 | The logo | A: an orange tile holding a sheet whose bottom row is green with a check |
| **Task 6: reading and remembering** | | |
| B22 | What a tab remembers between the posting and the form | A job slot plus a same-site "maybe" slot; the same job keeps the posting's link |
| B23 | Data a one-page app leaves behind | The data's title must also be shown on the page; otherwise it is stale |
| **Task 7: card and popup** | | |
| B24 | How the card sits on a page, and who may log | A frame holding card.html; it must claim a one-time code before the worker takes a log from it |
| **Task 9: the trial** | | |
| B25 | Counting the trial honestly | Count at Save, not when the form appears; check the counts against the sheet with a separate read-only script |
| B26 | The card gets in the way when a job page loads | A pill first (Log · Company) that grows on hover with a morph |

---

## Part A: the classifier study

### A1. Where the AI model runs

**Question.** The tool needed an AI model to sort emails. Use a cloud API or run one on the laptop?

**Options.**
- **Local model with Ollama (chosen).**
- Cloud model API (Claude, GPT).
- Cloud hosting for the whole tool (GitHub Actions, a server).

**Evidence.** The PRD required $0 cost and that email text never leaves the laptop. The laptop has an RTX 4050 with 6 GB of graphics memory and 15.5 GB of RAM (measured).

**Choice and reason.** Local. Email is private, and a cloud call sends its full text to a third party. The cost is accuracy and speed: a small local model is weaker than a large cloud one. That cost was measured in A7.

**What would change it.** If the local model had scored poorly and privacy had been relaxed.

### A2. Which local models

**Question.** Which models fit a 6 GB graphics card and are worth testing?

**Options.**
- **qwen3:4b and qwen3:8b, thinking off (chosen).**
- 4B only.
- Add a 14B model.
- Qwen3 and Llama, four models in all.
- Thinking mode on.

**Evidence.** The 4B is about 2.5 GB and fits fully in graphics memory. The 8B is about 5 GB and might spill into slower RAM (sizes measured by download; fit measured in task 4). A 14B would not fit. Which family is better on job emails couldn't be said without testing.

**Choice and reason.**
- Two sizes from one family, so "does bigger help?" gets a measured answer.
- Charles picked Qwen only, to save about 7 GB of downloads and test time, with Llama kept as the fallback. Claude's recommendation had changed to testing both families.
- Thinking off: the job is a short label, and the speed budget was tight (checks every 2 minutes).

**Result (measured, dev set).**

| Model | Accuracy | Time per email |
|---|---|---|
| qwen3:4b | 94% | 1.1 s |
| qwen3:8b | 96% | 2.9 s |

Each model gave one invalid answer. Charles predicted the 8B would be slower, and it was.

### A3. Test data

**Question.** How do we know if a classifier is any good?

**Options.**
- **Export mail to a local file, label it by hand, split it with a fixed random seed (chosen).**
- A labeling web page.
- Gmail labels.

**Evidence.** Gmail labels need write access to the mailbox and give no clean split.

**Choice and reason.**
- Charles labeled 293 emails.
- A script set aside 50 as the **held-out set**: 10 application received, 10 rejection, 10 online assessment, 20 not job-related. The 20 came from a random slice of the inbox, so they're an honest sample.
- The seed is 42, and the split script refuses to run a second time, so the held-out set can't be reshuffled for a better score.
- Claude may read the other 243 (the **dev set**) to write rules. It may never read the held-out emails.

**Gaps found (measured).**
- Zero real interview emails existed, so the interview category could not be scored.
- 5 emails were ambiguous and are never scored.

### A4. Keeping the held-out score honest

**Question.** If you tune rules while looking at the test results, the score stops meaning anything. How do we stop that?

**Choice.**
- Freeze the rules before the held-out run.
- Save a fingerprint (SHA-256 hash) of `classifier/rules.py`. The evaluation script refuses to run on held-out if the file changed.
- Run held-out **once** per model; a lock file blocks a second run.

**Evidence.** The rules scored 99% of dev emails at 99% accuracy, but they were written while reading those emails, so a drop on held-out was expected. Held-out rules-only came in at 92%, which confirms it.

**Reason.** It's the same discipline as a real test set: you can only spend it once.

**Exception, recorded openly.** Charles asked to see the 4B model on held-out too. It ran after the 8B results were known, so it's marked **report only** and was not used to choose a model.

### A5. Getting usable answers from the model

**Question.** A language model writes free text. How do we get one category out of it every time?

**Options.**
- Ask for an answer in plain text and parse it.
- **Make the model fill a JSON schema, then check it anyway (chosen).**

**Choice.** `classifier/llm.py`:
1. Ollama restricts the output to a JSON shape: `evidence`, then `category` (one of five), then `confidence`.
2. `evidence` comes first on purpose. The model quotes the deciding words before it picks a category.
3. The answer is checked anyway: valid JSON, a known category, confidence between 0 and 1.
4. If the check fails, or the answer is cut off or times out (60 s), it asks once more with more randomness (temperature 0.5).
5. If that also fails, the answer is `"invalid"` and gets counted, never guessed.

**Reason.** The shape restriction makes bad output rare, and the check catches the rest. An invalid answer is a number in the report, not a wrong row.

### A6. Trusting the model's confidence

**Question.** The model reports a confidence. Can it decide when to ask a human?

**Evidence (measured, dev set).** Both models gave confidence of 0.9 or more on answers that were wrong.

**Choice.** Model confidence is used nowhere. Only the rules' own "unsure" decides when the model is asked.

**Reason.** A number that is high whether the answer is right or wrong carries no information.

### A7. Rules, model, or both

**Question.** Which classifier should the tool use?

**Options.**
- Rules only.
- Model only.
- **Hybrid: rules first, model only when the rules say "unsure" (chosen).**

**Evidence (measured).** Held-out was run once, with qwen3:8b, on 50 emails.

| | Rules only | Model only | Hybrid |
|---|---|---|---|
| Dev (238 scored) | 98% | 96% | 98% |
| Held-out (50) | 92% (46) | 100% (50) | 94% (47) |
| Both sets pooled | | 279/288 | 281/288 |

- All 3 hybrid errors on held-out were rules that were wrong **but sure**, so those emails never reached the model.
- The model was needed for only 1 held-out email.
- Charles predicted the hybrid would beat both. It beat rules, not the model.

**Choice and reason.** Hybrid. The order flipped between dev and held-out, and pooled over both sets the two are within 2 emails. That's too few emails to call a winner. The hybrid answers most emails instantly without loading the model, which mattered because Charles was worried about laptop heat and fan noise.

**Honest limit.** The held-out set is now used up. Any rule change after this point has no clean test.

### A8. After the held-out run: change the rules?

**Question.** The held-out errors were "wrong but sure" rules. Should the rules be made more cautious?

**Options.**
- Keep rules v2.
- **Rules v3: send more emails to the model (chosen by Charles).**

**Choice.** In v3, these cases go to the model instead of being guessed:
- any email the rules would call an interview;
- a weak "we received it" phrase on its own;
- job words with no matching rule.

**Evidence (measured, dev only, since no clean test was left).**
- The share of emails sent to the model rose from 1% to 14%.
- Hybrid with 8B stayed at 234/238. With 4B it was 233/238, and 4B called an application email an "interview".

**Reason.** A false "interview" is the most harmful mistake, and the 8B didn't make it. v3 was frozen with a new hash; v2's hash is kept.

### A9. Pulling company and job title from an email

**Question.** How do we get the company and job title without the model making them up?

**Options.**
- Model only.
- Rules only.
- **Rules first, model only when rules find nothing (chosen).**

**Choice.** `classifier/extract.py`:
- **Word-for-word check.** Every returned string must appear in the email, ignoring case and spacing. A model answer that isn't in the text is thrown away. This stops invented company names.
- **Matching key.** `normalize()` makes the key for "same application". It removes typing differences only: letter case, dash style, extra spaces, end punctuation. "Intern" and "Intern, Summer 2027" stay different on purpose.

**Evidence (measured, dev, 86 job emails, checked by eye).**

| | Rules | Model fallback | Total found |
|---|---|---|---|
| Company | 83 | 3 | 86/86 |
| Job title | 53 | 15 | 68/86 |

- **18 of 86 emails name no job title at all.** This number caused the pivot (P1).
- Charles predicted the rules would find the title "most of the time": 53 of 86, about 78% of the emails that name a title.

### A10. Google sign-in for a personal tool

**Question.** How does a personal tool sign in to Google without breaking every week?

**Options.**
- **Own Google Cloud project set to "in production", unverified (chosen).**
- Testing mode.
- An app password plus a service account.

**Evidence.** Testing-mode sign-ins were believed to expire after about 7 days (from memory), which would break a 7-day trial. The production path worked in task 1 (measured). Whether the token renews past 7 days gets checked after 2026-12-25.

**Choice and reason.** Production, unverified. Google shows a one-time "unverified app" warning, which is fine for a tool only Charles uses. The same Cloud project is reused by the Job Logger (B3).

---

## The pivot

### P1. Keep reading email, or change the product?

**Question.** The extractor showed many emails can't say which application they're about. Keep going, or change the product?

**Options.**
- **Drop email; build a one-click extension that logs from the job page; keep the classifier study as finished, measured work (chosen).**
- Keep email status updates, matched against rows created from job pages.
- Drop email and delete the classifier work.

**Evidence (measured).**
- 18 of 86 job emails name no job title.
- Amazon had about five open applications at once, and its assessment reminders named none of them.
- Exact matching couldn't place those emails, and guessing could update the wrong application.

**Choice and reason.** In Charles's words: "the logging should be accurate", and changing the status by hand "isn't much friction at all. The annoying part... was just logging that I applied." The job page has the exact company and title at the moment he applies, so logging moved there. Keeping email updates would bring back the same problem. Deleting the study would throw away measured results.

**Interview line.** I measured an email classifier, found that email can't reliably say which role a message is about, and simplified the design to read the job page instead.

### P2. What starts a log

**Question.** Should Charles paste a link, or click while on the page?

**Options.**
- Paste a link.
- **Click; the extension reads the open tab (chosen).**
- Both.

**Evidence.** A pasted link has to be downloaded fresh. Pages that build themselves with scripts (Workday) often come back nearly empty that way. The open tab is fully loaded. Charles moves fast from the posting to the form.

**Choice.** Click. The jump to the form is handled by remembering the job per tab (B10). Paste-a-link is deferred.

### P3. An AI model in the extension?

**Question.** Is the page's structured job data enough to find the company and title, or is a model needed?

**Options.**
- **Structured data, then tab title and heading; no model (chosen).**
- Structured data with a local model fallback.
- A model on every page.
- A separate reader per hiring site.

**Evidence.** Measured in task 2 (B14): zero wrong; 13 of 20 on first visits, 19 of 20 on repeat visits. No AI model.

**Choice and reason.** Charles: "if the LLM is unnecessary we can scrap it, should just be a simple extension." The model comes back only if fewer than 18 of 20 postings are right or asked with the correct suggestion. A miss opens the fill-in form instead of writing a wrong row. Per-site readers break whenever a site changes its page code.

---

## Part B: the Job Logger

### B1. Language and build

**Question.** TypeScript or a framework, or plain JavaScript?

**Options.**
- **Plain JavaScript with type notes checked by VS Code (`// @ts-check`), no build step (chosen).**
- TypeScript or a UI framework.

**Reason.** A build step adds moving parts to a six-screen extension that Charles doesn't edit by hand. Type notes still catch many mistakes in the editor.

### B2. Which part owns the state

**Question.** Where do the remembered job, the waiting job and the last write (for Undo) live?

**Options.**
- **Shape 1: the background worker owns all state and is the only part that writes to the sheet (chosen).**
- Shape 2: the card on the page does the work.

**Evidence (from the docs).**
- Page scripts can't get a sign-in token.
- A page script's memory dies when the page changes.
- Chrome can stop the background worker at any time.

**Choice and reason.** Shape 1. There's one owner for each piece of state, and the card and popup only display. Because the worker can be stopped, nothing lives only in its memory: everything is saved to Chrome's session or local storage. Shape 2 can't work, for the reasons above, and the popup would need its own copy.

### B3. Sign-in and Sheets permission

**Question.** How does the extension sign in, and how much Sheets access does it ask for?

**Options for sign-in.**
- **Chrome's own sign-in, `chrome.identity.getAuthToken` (chosen).**
- A sign-in window, `launchWebAuthFlow` (kept as the fallback).

**Options for permission.**
- **`spreadsheets`, which covers all his sheets (chosen).**
- `drive.file`, which covers only the file he picks.

**Evidence (from the docs).**
- `getAuthToken` needs a "Chrome Extension" sign-in client tied to a fixed extension ID.
- `launchWebAuthFlow` access lasts about an hour, then asks again.
- `drive.file` needs Google's file picker, which loads code from the web, and Manifest V3 extensions may not run that.

**Choice and reason.** Chrome is signed in with an account that can edit the sheet, so access renews by itself and never stops a busy day to ask. `spreadsheets` is broader than needed, so the code reads one sheet ID from setup, and task 5's before/after sheet diff proves only five cells change.

### B4. Where the job link goes

**Question.** The sheet has no link column. Where does the link go?

**Options.**
- **Charles adds a Link column (I) by hand; setup maps it (chosen).**
- Make the Role cell a clickable link.
- Don't save the link.

**Reason.** A plain column is easiest to write, read back and compare, so the duplicate check by link stays exact. A link hidden in Role formatting is fragile. With no link, two jobs with the same title at one company look identical. The tool never adds columns itself.

### B5. Which sites the extension may read

**Question.** Most Greenhouse jobs live on company career sites, not on greenhouse.io. How much site access?

**Options.**
- A short list of hiring sites, plus one Chrome prompt per company career site.
- **All sites; stay silent unless the page has a job signal (chosen by Charles).**
- Decide by task 2's count (Claude's recommendation).

**Evidence (measured).**
- 11 of 18 Greenhouse boards checked point to company career sites.
- Simplify, installed in Charles's Chrome, asks for every site (`*://*/*`) plus tabs, cookies and network requests.

**Choice and reason.** All sites. A Chrome prompt in front of most new companies is the friction the tool exists to remove. The cost is Chrome's broadest warning ("read and change all your data on all websites"). It's limited by asking for no tabs, cookies or network-request permissions, and by sending nothing anywhere except the five cells.

**What site access doesn't decide.** Detection reliability depends on the signals checked (structured job data, a hiring-site form or frame, a resume upload field), not on access. Task 2 measures false alarms and misses.

### B6. The unknown-site prompt

**Question.** The design had a prompt: "This site isn't on your job-site list. Add it?" Does it still make sense?

**Options.**
- **Drop it; the card menu gets "Don't show on this site", undone in setup (chosen).**
- Drop it with nothing in its place.
- Keep a site list.

**Reason.** With all-sites access (B5), the prompt protects nothing. "Don't show on this site" silences a site where the card is noise. A site list would bring back the upkeep B5 removed.

### B7. Workday's legal entity names

**Question.** Workday's structured data gives the legal entity, not the brand. What goes in the Company cell?

**Options.**
- **A fill-in form with a cleaned suggestion, confirmed in one click and remembered for that Workday site (chosen).**
- Clean it automatically and write it with no question.
- An empty company box every time.
- Match against companies already in the sheet.

**Evidence (measured, real Workday pages).**
- Entity names seen: "2100 NVIDIA USA", "CN05 NVIDIA Shanghai WFOE", "100 Salesforce, Inc.", "776 Intel China Ltd.", "Y99000 General Electric Company".
- Adobe and Capital One gave an empty company.
- The visible page shows no clean company name either.

**Choice and reason.** Nothing is written unconfirmed. Automatic cleaning would write "NVIDIA USA", or "General Electric" for a GE Aerospace job, which is exactly the wrong row the PRD forbids. Matching against the sheet fails on short names like "Box". The cost is one extra click the first time per Workday company.

### B8. Greenhouse pages with no company data

**Question.** Greenhouse job boards have no structured data. Where does the company come from?

**Options.**
- **Split the tab title ("Job Application for X at Anthropic"), accepted only when the other half matches the title found separately (chosen).**
- Read each site's hidden page data.
- Always ask.

**Evidence (measured).** The Anthropic and Discord boards have no JobPosting data. The company appears only in the tab title.

**Choice and reason.**
- The patterns tried are "... at C", "C - T", "T @ C" and "T | C".
- The cross-check stops a cut in the wrong place.
- An unusual format falls back to the fill-in form, which is safe but costs a click.
- Per-site hidden data breaks when a site changes its page code.
- Task 2 counts hits and misses.

### B9. Writing a row safely

**Question.** How do we add a row without damaging the sheet?

**Evidence (measured, sheet copy).**
- The Emailed checkbox fills all 999 rows, so Google's "append" call would land at row 1000.
- Status holds Charles's autofill formula `=IF(A<>"","Applied","")` in 993 rows.
- Applied has a strict date rule.

**Choice.**
- The tool finds the next row itself: the first row after the last filled Company, Role or Link cell.
- It reads the five target cells, formulas included, then writes them in one call.
- Writes go one at a time, so two fast clicks can't take the same row.
- Undo writes back exactly what was there, formula included, and only if the cells still hold what was written.
- Charles decided the tool may replace the Status formula in that row.
- Dates are written as typed ("12/19/26"), so the sheet stores a real date.
- A value starting with = + - @ gets a leading apostrophe, so it can't run as a formula.

**Reason.** "Append" picks the wrong row, and clearing cells on Undo would erase the formula. Task 5 proves it with a before/after diff of the whole sheet copy, formulas included.

### B10. The form page loses the posting's job

**Question.** On Lever, the /apply page has no structured data and no heading. How does a click there still log the right job?

**Evidence (measured).** Lever's Palantir posting has structured data, and its /apply page has none.

**Choice.**
- The worker remembers the last **complete** job (company and title) for each tab.
- An incomplete read never replaces a complete one.
- The card says "From the job page you just left" and logs the posting's link, not the form's.
- A tab opened from a posting gets a copy of the opener's job. Chrome reports which tab opened it (from the docs).

**Reason.** Clicking from the form is how Charles applies. Reading only the current page would give an empty form on the page he uses most. Looking back through history at click time doesn't work: an extension can see the addresses of pages you've left, but not their content.

**Learning step.** Before task 6, Charles writes his own 3-4 lines on how he'd solve this, then compares them with this entry.

### B11. How the card is drawn

**Question.** Draw the card inside the page's own code, or as a separate extension page?

**Options.**
- **A small frame showing `card.html`, the same page the toolbar popup shows (chosen).**
- Draw it into the page (Shadow DOM).

**Reason.** One UI serves both the card and the popup. Page styles can't leak in. The frame address changes, so pages can't easily detect the extension (from the docs). Drawing into the page means two copies of the UI.

### B12. Testing the reader without Chrome

**Question.** How can the company-and-title reader be tested on saved pages, outside Chrome?

**Evidence (measured).** Node 22 has no built-in HTML reader (`DOMParser` is undefined).

**Choice.** `snapshot.js` turns the live page into a small object: address, tab title, structured-data text, microdata fields, headings, form signals. `extract.js` reads only that object. Tests build snapshots from saved pages and run `extract.js` with `node --test`.

**Reason.** The same reading rules run in Chrome and in tests, with no HTML library. Reading a few fields instead of the whole page also keeps the all-sites page script (B5) small.

---

## Task 2: the 20-posting test (2026-12-19)

### B13. How to run the test on real pages

**Question.** The reader has to run on pages loaded in Charles's real Chrome, because Workday, Oracle and Tesla build their pages with scripts. How do we do that for about 70 pages?

**Options.**
- **A test-only helper extension (chosen).** Loaded once, it opens each page, snapshots every frame, and sends the snapshot to a local server that saves it on the laptop.
- Browser-automation calls from Claude, one page at a time: about 150 calls, with the reader's code pasted into each.

**Choice and reason.** The helper. It runs unattended, it captures frames from other sites (Greenhouse inside a company site), and the saved snapshots let the rules be rescored in Node any time without reopening pages. Code: `tools/task2/`. Data stays in `~/.emailtracker/data/task2/`.

**The sample (measured from 30 days of Chrome history).** About 160 unique jobs across 15 site families:

| Family | Jobs | Family | Jobs |
|---|---|---|---|
| Workday | 39 | Oracle Cloud | 15 |
| Greenhouse | 19 | iCIMS | 9 |
| Ashby | 18 | Workable | 6 |
| Tesla | 16 | SmartRecruiters | 5 |
| Amazon | 16 | Lever | 3 |

- The 20 core postings follow that mix: 5 Workday, 3 Greenhouse (one inside Stripe's own site), 2 each of Ashby, Tesla, Amazon and Oracle, and 1 each of iCIMS, Workable, SmartRecruiters and Lever.
- 8 extras cover the rare families. 20 non-job pages include tricky ones: job lists and careers search pages.
- Lever turned out to be rare for Charles (3 jobs), although the plan treated it as a main site. Tesla, Amazon and Oracle weren't in the plan at all.
- Most visits came from Simplify or Jobright links, which often land straight on the form.

**Swaps, recorded openly.**
- Two postings had closed: Sonatype became Pivotal, and McKinstry became Port Authority.
- iCIMS returned "504 Gateway Timeout" for two different companies (Garmin, ViaSat). It's scored as "asked" and gets checked again in task 7.

### B14. Bar missed: add an AI model?

**Question.** The plan said: under 18 of 20 right (or asked with the correct suggestion), consider an AI model. The first visit scored 13. Add one?

**Evidence (measured, 20 core postings, rules after the B15 fixes).**

| | Right | Asked, good suggestion | Asked | Wrong |
|---|---|---|---|---|
| First visit | 9 | 4 | 7 | **0** |
| Repeat visit (company confirmed once) | 19 | | 1 (iCIMS 504) | **0** |

- None of the misses is a wrong row. Each one opens the fill-in form.
- They're concentrated on sites Charles applies to again and again: Tesla 16 times and Amazon 16 times in 30 days.
- Detection: forms recognized on 15 of 20 jobs, postings on 16 of 20. The card stayed silent on all 20 non-job pages.
- Charles predicted "above the bar", meaning 18 or more. It wasn't, on first visits.

**Options.**
- An AI model, as the plan's bar says.
- **Two rules without AI (B16), and a new bar (chosen by Charles).**
- Accept the result as it is.

**Choice and reason.** No AI model. Its mistakes would be silent wrong rows, the failure the PRD rules out, while today's misses are only questions. It would also add heat and delay. The PRD target becomes: zero wrong, and right in one click on a repeat visit for 18 of 20 or better. First-visit numbers are still recorded.

**Honest limit.** The repeat visit is simulated: the same page is read again with Charles's one confirmation played back. Task 6 checks it for real with a second job on the same site.

### B15. Three wrong reads found

**Question.** The first run produced three rows that would have been wrong. What stops them?

**Evidence (measured).**
- **Amazon:** the page's data names "Amazon.com Services LLC" and "Twitch Interactive, Inc.". The page shows "AtoZ Amazon".
- **Workable form:** the tab title "... - Evolv Technologies Inc. - Application" split into the company "Evolv Technologies Inc. - Application".
- **Taleo:** the heading "Job Description" matched half of the tab title "Job Description - Software Engineer I (346600)", so the job title became the company.

**Choice.**
- A structured company is written only if the page shows it: in the tab title, a heading or the site name. Otherwise it's asked, with a cleaned suggestion.
- A web address ("sephora.com") is treated the same way.
- The tab's "- Application" ending is dropped before splitting.
- Generic headings ("Job Description", "Apply") can't confirm a split.
- A "company" containing role words ("Engineer", "Intern") or a 5+ digit number is refused.

**Reason.** Each fix only turns a write into a question, never the reverse, and each has its own unit test. The same rule caught Sephora in the extras.

### B16. Getting Tesla and Amazon to one click

**Question.** Tesla has no structured data, and Amazon's company is never shown on its pages. How do those reach one click without an AI model?

**Choice.**
1. **Title from the tab title when it equals a heading.** Two visible places agree, the same standard as the title split (B8). This also works when the other half of the tab title isn't a usable company ("... - Jobs - Careers at Apple" confirms the title and leaves the company to ask).
2. **Confirm-once memory on every site, not only Workday.** It's keyed by the company's site and the name the page's data gives:
   - The site is the host. On shared hiring sites (Greenhouse, Lever, Ashby and so on) it's the host plus the company part of the path, so two companies on Lever never share an answer.
   - The data name is part of the key because amazon.jobs posts Amazon and Twitch jobs. Confirming "Amazon" must not log a later Twitch job as Amazon. A new name on a known site is asked once.

**Evidence (measured).** First-visit titles became right on Tesla ×2, SBC, Rippling and Apple. On repeat visits, 19 of 20 core postings and 6 of 8 extras were right in one click, with zero wrong.

### B17. Card on forms only, or postings too

**Question.** The plan left open whether the card shows only on application forms or also on job postings.

**Evidence (measured).**
- Forms were recognized on 15 of 20 jobs. The misses: Stripe (its apply form isn't on the posting page), Amazon (login wall), Intuitive's one-click form (nothing to see), and ViaSat (504).
- Postings were recognized on 16 of 20. Showing on either one covers 19 of 20.
- On Greenhouse, the posting and the form are one page.

**Choice.** Both. The card also shows on a form page with no job signal of its own, such as Oracle's apply steps, when the tab already holds a remembered job.

**Reason.** Forms alone would miss a quarter of jobs. The cost is that the card can appear while Charles is only reading a posting. One × closes it, and nothing is written without a click.

---

## Task 3: skeleton and sign-in (2026-12-19)

### B18. Keeping the extension's ID fixed

**Question.** Chrome's sign-in client is tied to one extension ID. How do we keep the ID the same?

**Options.**
- **Make our own key pair once; put the public half in the manifest's `key` (chosen).**
- Publish to the Chrome Web Store, which assigns the ID. That needs a $5 developer account and a review.
- Leave the ID to Chrome. An unpacked extension's ID depends on its folder path, so moving the folder breaks sign-in.

**Choice and reason.** Our own key. `tools/make_extension_key.js` writes the private half to `~/.emailtracker/extension-key.pem`, outside the repo. It refuses to overwrite an existing key, and it prints the ID: Chrome's ID is the first 16 bytes of the SHA-256 of the public key, with each hex digit written as a letter from a to p.

**Evidence (measured).**
- The ID Chrome showed, `joinhnpkieinmjhjjafphoehkchaccec`, matched the one the script computed.
- `getAuthToken` signed in. Google showed its "unverified app" warning once.
- The sign-in still worked after a full Chrome restart, with no new prompt.

**Install warning, compared with the permissions table (measured).**
- The Details page shows one line: "Allow this extension to read and change all your data on websites you visit: On all sites".
- `identity`, `storage` and `scripting` add no lines of their own.
- That dropdown is Charles's to change. If he sets it to "On click" or "On specific sites", the card can't appear by itself. Task 7 has to detect that and say so, instead of failing silently.

---

## Task 4: setup page (2026-12-19)

### B19. Making the setup preview trustworthy

**Question.** The setup page previews the next row. How do we know the real write in task 5 will land in the same place?

**Choice.**
- **One next-row function.** `nextRowFrom` in `sheet.js` (the first row after the last filled Company, Role or Link cell) feeds the preview now and the writer in task 5. Two copies of the rule could drift apart.
- **Columns guessed from the header,** exact names before loose words, each column used once. Charles can change any pick, and the next row is re-read on every change.
- **The status word comes from the sheet's own Status dropdown** when there is one, so the tool can't write a word the dropdown rejects.
- **The page reads the five target cells first.** It says what sits there now, for example the Status formula in C26 that logging will replace.
- **A rule on the Link column blocks Save,** with steps to remove it.

**Evidence (measured).**
- **The checkbox risk is real.** Adding column I to tracker-copy copied H's checkbox rule and a FALSE value into all 998 data rows. Claude cleared them (`I2:I999`). The same can happen on the real sheet in task 8, so the warning blocks Save.
- **An independent read agreed with the page.** A separate Python read, using none of the extension's code, gave next row 26, the six dropdown words and the C26 formula. The page showed the same.
- **The guesses were right on the first try:** all five columns, as Charles predicted.
- **The warning and the save both work.** Pointing Link at the Emailed column showed the warning and disabled Save, and the saved setup survived a Chrome restart.

---

## Task 5: sheet writer (2026-12-19)

### B20. How the five cells are written and undone

**Question.** How do we write one row so it can't damage the sheet, and so Undo puts it back exactly?

**Options.**
- Write the values as if typed (`USER_ENTERED`), with an apostrophe guard for values starting with = + - @. This was the plan.
- **Typed cell updates (`updateCells`) in one batch call (chosen).**

**Choice.**
- **Each cell gets its exact type.** Text is stored as text, so a company starting with "=" can never run as a formula. The date is stored as a real date number (days since 12/30/1899), so the sheet's mm/dd/yy format and its strict date rule both accept it.
- **All five cells change in one call,** all or nothing.
- **Before writing, the tool reads each cell's contents (formulas included) and its formatting.**
- **Undo writes both back,** and only if the five cells still hold what was written. Otherwise it says which cell Charles changed.
- **Writes go one at a time** through a queue (`serial()`).

**Why formatting too (found by the diff).** On the first real log the diff showed 6 changes, not 5. When a web address is written into a cell, Sheets turns that cell into a clickable link on its own. A clickable link is fine to keep, but a contents-only Undo left the link formatting behind, so Undo saved formatting too.

**Evidence (measured on tracker-copy).** The whole copy is 5 tabs and 113,170 cells. Each one was compared by `setup/sheet_diff.py`, which uses its own sign-in and none of the extension's code.

| Run | Result |
|---|---|
| Log | Row 26 written. Exactly the 5 cells changed, plus Sheets' automatic link format on the Link cell. The Status formula was replaced. |
| Same link with tracking added, different title | Duplicate, caught by link: "row 26, 12/19/26". No change. |
| Same company and title, other link | Duplicate, caught by name. No change. |
| Bad token / no network / renamed tab / no title | signed-out / offline / sheet-changed / needs-input. No change. |
| Undo | **0 differences** from before, formula back |
| Three clicks at once (two jobs, then the first again) | Rows 26 and 27, then "duplicate of row 27". Undoing both gave 0 differences. |
| Undo after Charles edited the company cell by hand | Refused, naming the cell, so his edit is kept. After the edit was reverted, Undo gave 0 differences. |

**How it was run.** `tools/task5/run.js` ran the extension's own `sheet.js` in Node, with a real token from `setup/print_token.py`. In the extension, the same code runs in the worker behind a queue, with the last log and any waiting job kept in Chrome's session storage. The card that calls it comes in task 7.

---

## Adding an entry

When a task makes a call, add it here in the same shape:

```
### Bn. <the question in a few words>

**Question.** ...
**Options.** The chosen one first, in bold, then the others.
**Evidence.** Mark each fact: measured, from the docs, or from memory.
**Choice and reason.** ...
**What would change it.** (optional)
```

Entries B13–B17 came from task 2.

---

### B21. The logo (2026-12-19)

**Options.** Three drawings on a Claude Design canvas (https://claude.ai/artifact/MVJvWVkmZP45LZSfCMKMeg, private), all in the approved theme:
- **A: the written row (chosen by Charles).** An orange tile holding a small white sheet whose bottom row is green with a check.
- B: a cream "J" on a dark tile with an orange bar.
- C: a white card with an orange row sliding in, no tile.

**Why A.** It shows what the tool does: a new row lands in your sheet. The solid orange tile reads at 16 px on both light and dark toolbars, where B's dark tile and C's outline fade. The cost is a second colour (the green "just written" row from the card), next to the single orange accent.

**Files.** `extension/icons/logo.svg` (48 and 128 px) and `logo-small.svg` (16 and 32 px, fewer shapes and no thin lines). `tools/make_icons.js` turns them into the PNGs with headless Chrome.

---

## Task 6: reading and remembering (2026-12-20)

### B22. What a tab remembers between the posting and the form

**Question.** The form page often names no job (Lever's /apply, Workday's sign-in step, a new tab). What does the card show there, and which link does it log?

**Choice** (`extension/tabs.js`, worker in `worker.js`, page script `reader.js`).
- **Each tab remembers a job** from pages with a job signal. Complete beats incomplete: a page with less never replaces more.
- **The same job read again keeps the posting's link.** On the first try the form's complete read (Lever /apply, Workday /apply) replaced the posting and logged the form's address. Now it only fills in missing values.
- **A different title is a different job** and always wins.
- **A "maybe" slot** for postings with no job signal at all (Tesla, Apple, Oracle, Rippling), where the tab title equals the heading. It's offered only on a form on the same site, because any page can look like that.
- **A new tab gets a copy** of its opener's memory.
- **A remembered job is offered for one hour.** Closing the tab drops it.
- **Frames report too.** A frame's job is linked to the tab's address, because the frame's own address names the form, not the job.

**Evidence.**
- **Replay** (`tools/task6/replay.js`) plays task 2's 22 saved posting→form pairs through the extension's own code:
  - **0 wrong.** 21 of 22 form pages show the posting's job and link. The rest ask for a company the page never gives, as on a first visit in task 2. Apple's form is a sign-in on another site, so nothing is offered there.
  - Before the "maybe" slot, Tesla ×2, EGSD and Rippling showed nothing. Before "same job keeps the link", the forms logged their own address.
  - The replay also found a reading bug: "Port Authority of NY & NJ Careers" was taken as a title. Headings ending in Careers or Jobs are now generic.
- **Real pages in Chrome** (read through a test switch, `options.html?debug=1`):

| Check | Result |
|---|---|
| Posting → form in the same tab (Pivotal, Lever) | Posting's job and link, "from the job page you just left" |
| Posting → form in a new tab (Cisco, Ctrl+click Apply) | Same, copied from the opener |
| Greenhouse frame on a company site (SambaNova, no job data on the page itself) | Job read from inside the frame, linked to the company page |
| Workday apply step (NVIDIA "Sign In") | Posting's job and link |
| Second NVIDIA job | Same company-memory key as the first, so after one confirm it reads as complete |

### B23. Data a one-page app leaves behind

**Problem (found on the real page).** Workday moves between jobs without loading a page, and it leaves the first job's data block in place. After clicking a second NVIDIA job, the address, tab title and heading all named job 2, but the data still said job 1. The card showed job 1.

**Choice.** The data's title counts only if it's also shown on the page: in the tab title (or one of its parts) or a heading. Otherwise the title is ignored and found the usual way. The company is kept, since stale data on the same site still names the same employer.

**Evidence.**
- After the fix, the same click shows job 2 with its own link.
- Task 2's score is unchanged.
- Of the 28 saved frames with job data, only Microsoft's sign-in step now skips its data title. It shows neither the title nor a heading, and the replay still shows the right job there from the posting.

---

## Task 7: card and popup (2026-12-20)

### B24. How the card sits on a page, and who may log

**Question.** The card lives on other people's web pages. How do we keep the page's styles and scripts away from it, and stop a page from logging jobs through it?

**Options.**
- Draw the card straight into the page (closed shadow DOM). A page can't read it, but our font has to be added to the page itself, and the popup would need a second copy of the card.
- **A frame holding the extension's own card.html (chosen),** the same file the toolbar popup uses.

**The catch.** Any site can read a frame's address and embed card.html itself.

**Choice.**
- **One-time code.** Before adding the frame, the page script asks the worker for a one-time code and puts it in the frame's address. The card hands it back once ("claim"), and from then on the worker takes messages only from that frame.
- **Each sender may only send its own messages:**

| Sender | Allowed to send |
|---|---|
| Page script | Page reads and a code request only |
| Setup page and popup | Anything (websites can't embed them) |
| A copy of the card reusing the code | Refused |

- **Messages from the page carry nothing.** The card always asks the worker for the job itself, so a page can't feed it one.
- **× hides the card for that job,** until the tab shows a different job.
- **The card sits top-left, not top-right (changed after Charles's test).** Simplify docks its panel on the right, on the same top layer, and whichever is added last covers the other, so our card was hidden until Simplify was closed. Most autofill extensions dock on the right. The card's ⋯ menu has "Move card to the right/left", saved in Chrome storage.
- **Once done, the card shrinks to a pill (Charles: the full card was too much in the way).** After a log (once the 7 s Undo time is over; Charles cut it from 10 s), on "already logged" and after Undo, it shrinks to a small pill ("Logged · row 26") when the pointer leaves it. Hovering, clicking or tabbing to the pill grows it back. Before logging it stays full size. The frame shrinks with it, so the page underneath stays clickable. Pushing the page aside like Simplify was turned down: it changes every site's layout and would fight Simplify doing the same.

**Evidence.**
- **Gate check** (`tools/task7/gate-check.js`, the worker run in Node): page script logging is refused; an unclaimed card is refused; a second claim of the same code is refused; the claimed card is allowed; the setup tab is allowed.
- **Every card state on a test page** (`tools/task7/card-preview.html`: the real card files with a stand-in worker, screenshots compared with the canvas):
  - found / ready
  - logged from the form page, with the Undo countdown
  - confirm company (NVIDIA)
  - title missing
  - already logged
  - not saved yet (waiting job)
  - Undo refused after a hand edit
  - set up first
  - popup with no job and the limited-site-access warning
- **Charles on real pages, tracker-copy** (whole-sheet diff):
  - Log then Undo left no change.
  - A second Log of Pivotal wrote row 26, and the reload then said "already logged".
  - NVIDIA asked "Check the company" once (row 27). The second NVIDIA job logged in one click (row 28).
  - × and "Don't show on this site" wrote nothing.
  - The diff showed exactly those 3 rows (15 cells plus Sheets' link format). Restoring them gave **0 differences**.

**Found while testing.**
- **A script name the browser reserves.** card.js named a function `top`, a name every page already uses and can't replace, so the whole script was refused. Renamed.
- **The setup page was refused by the gate.** It runs in a tab, so the first version of the gate treated it like a web page. Fixed, and covered by the gate check.
- **My browser tool can't act on a page that holds another extension's frame.** So the card on real pages was checked by Charles, and the states on the test page.
- **iCIMS still returns 504 after 10 s** (ViaSat), the same as in task 2. It stays unchecked.

**Also in this task.**
- Nunito is bundled (`extension/fonts/`, open font licence).
- The setup page follows the canvas (numbered steps, columns three across), and warns when Chrome's site access is limited.
- The duplicate check never matches a half-read job by name.
- `setup/sheet_diff.py restore` cleans test rows from the copy.

## Task 9: the trial (2026-12-20)

### B25. Counting the trial honestly

**Question.** The trial needs numbers (PRD success measures): how often the fill-in form was needed, how often Charles typed a field, and whether the counts can be trusted.

**Options.**
- Count when the fill-in form appears.
- **Count when the fill-in form is saved (chosen).**
- Don't count; work it out from the sheet afterwards.

**Evidence.** The card is rebuilt on every page load, so a form page that needs input shows the form again on each reload and each new tab. Counting on appearance would count one job several times. The sheet alone can't say which cells were typed and which were filled in.

**Choice and reason.**
- The card sends its counts at Save. It reports which form it was (title, company, both, check the company, Edit first), and whether the company and title differ from what it had filled in. For "check the company" it reports whether the suggestion was kept or changed.
- The worker accepts only a fixed list of count names from the card, and counts go through a queue so two at once can't lose one.
- The old "companies confirmed" count is gone. It went up on every typed company, so it mixed confirms with corrections.
- The setup page shows the counts and can start a new count, recording the start date.
- `tools/task9/trial_check.py` reads the real sheet with its own sign-in. Rows with a Link were logged by the tool, rows without one were typed by hand. It also lists duplicates that got through, by link or by company and role. So the counts are checked against the sheet, not taken on the extension's word.
- Rows corrected afterwards can't be counted by the extension. Charles notes them in `docs/trial.md`.

**Later the same day.** Charles dropped the 7-day trial: "no need for a trial we can just keep improving it overtime." The counters stay as plain usage counts (renamed on the setup page), and `docs/trial.md` was removed.

### B26. The card gets in the way when a job page loads

**Question.** The full card opened on every posting and form. How should it show that it can log without covering the page?

**Choice.** A pill first that grows on hover (grill on 2026-12-20). The full record, with options and ratings, is in `docs/card-pill-design.md`, and the prototype is in `docs/card-pill-visual.html`. In short: the pill says **Log · Company**. It grows after the pointer rests 150 ms with a 220 ms morph and shrinks 400 ms after the pointer leaves. A needs-input pill gets an amber dot. Undo lives in the pill (**Logged · Undo 5s**). There's a grey **Already in row 31** pill and a red **Not saved · Retry** pill. Nothing shows while the page is still being read.
