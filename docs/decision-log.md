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

**Evidence.** Not measured yet. That's task 2: about 20 real postings scored against what each page shows.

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

Pending: task 2 adds the 20-posting scores and decides two things: whether an AI model is needed (P3), and whether the card shows on forms only or on both postings and forms.
