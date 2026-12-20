# PLAN: Job Application Tracker (Stage 3)

Status: approved by Charles on 2026-12-17 (Stage 3 gate passed). Decision detail and rejected options: PLAN-grill.md.

## 1. Chosen approach and why

A Python engine runs as a short script every 2 minutes (Windows Task Scheduler), and every 15 seconds for 15 minutes after a Chrome extension sees an application page (fast mode, see PLAN-responsive-grill.md). Email is the only source of truth; the page signal carries no content. Each run reads Gmail mail new since a saved bookmark, classifies it (rules first, local Ollama LLM for unsure ones), and a separate sheet connector writes to Charles's own Google Sheet. A local SQLite file remembers what the tool wrote.

Alternatives that lost:
- TypeScript everywhere: weaker evaluation tooling.
- Long-running process or manual runs: silent death, or fails the no-hand-work bar.
- Gmail push, cloud or GitHub Actions hosting: more setup and email text leaves the laptop.
- Memory in a hidden sheet tab or JSON files: no transactions, slow, or clumsy.
- Testing-mode Google sign-in: likely breaks every 7 days.

## 2. Architecture

Components (engine never imports sheet code):
1. **Gmail reader**: fetches new messages since the history ID bookmark; first run backfills about 2 months.
2. **Classifiers** (the parts Charles writes himself): rules, local LLM, hybrid. Output: category plus confidence.
3. **Extractor**: company and role, rules first, LLM fallback; strings must appear in the email.
4. **Decision logic**: matches an email to a row by exact company and role text (normalized), picks add / update / unmatched / skipped-hand-edit.
5. **Sheet connector**: column mapping, row add (company, role, applied date, status, link), status and stage-date writes (MM/DD/YY), Unmatched tab, Status tab, tag column ("suggested: SWE/AI").
6. **Store (SQLite, outside repo and OneDrive)**: processed email IDs, last-written value per cell, per-row email history, corrections, labeled data, run log.
7. **Eval tools**: export-to-CSV, label split with fixed seed, report generator (accuracy per category with counts, cost per 100 emails, time per email, errors by cause).
8. **HUD**: Status tab written by each run; Chrome extension badge reads it (built last).

Data flow: Task Scheduler > run script > Gmail (new mail) > classifier > decision logic (with Store) > sheet connector > Sheet (rows, Unmatched, Status tab) > badge reads Status tab.

Where data lives: email text and labels only on the laptop (Store, labeled CSVs); the sheet holds company, role, dates, status, tag; tokens in a local folder outside the repo.

## 3. Task list (build order)

Each task is built, run for real, checked against its criteria and explained back before it is done.

1. **Setup and facts check.** Install Ollama and test 3-4B and 7-8B models; create Google Cloud project; verify token expiry and the production-unverified path; connect Gmail read-only and Sheets. Satisfies: groundwork for F1, F5; settles PRD section 6 facts.
2. **Export and label data.** Export about 2 months of mail to a local CSV, label by hand, split dev and held-out (fixed seed). Satisfies: F2 data, evaluation data section, ambiguous share measure.
3. **Rules classifier**, scored on dev data only. F1, F2.
4. **Local LLM classifier** with structured JSON output. F2, F7. Learning goal 1.
5. **Hybrid classifier and the comparison report**, run once on held-out; error analysis. F7. Learning goal 2.
6. **Extractor** (company, role). F3, F4.
7. **Store and decision logic** with fake data first: dedupe, same-application rule, unmatched, hand-edit detection. F3, F4, F6.
8. **Sheet connector**: first-run column and status mapping, safe writes (never touch other columns or formatting), Unmatched tab. F3, F4, F5, F6.
9. **Tag suggestion.** F8.
10. **End-to-end run plus Task Scheduler** on real mail; catch-up after sleep. F1 to F6.
11. **Fast mode: Chrome extension and native messaging.** Detect application pages (known site list plus form check, structure only), launch the Python host, keep Gmail checks at 15 seconds for 15 minutes after the last sighting; keep the model warm only in that window. F1 to F4 responsiveness; no page content captured.
12. **Status tab and run log** (log keeps only runs that did something plus a daily summary). F9.
13. **Badge** in the same extension (fall back to a pinned Status tab if time slips). F9.
14. **7-day trial and final numbers**, README, resume bullets.

Checkpoint review two weeks after building starts (from PRD).

## 3b. How Charles learns while Claude writes the code

Claude writes all code. Charles does not hand-write code or learn syntax. Learning comes from active recall, not from typing.

Methods, used per task:
- **Predict:** before a run or result, Charles writes a one-or-two-line guess (for example "rules will fail on rejections with polite wording"). Compared with the real result afterward.
- **Show code:** Claude shows a short snippet only where reading it teaches a learning goal or a key risk. Everything else is run and checked, not read.
- **Quiz:** after the task, Claude asks 2-3 questions (what would break if X changed, why this and not that). The task is not done until Charles answers them.
- **Explain back:** Charles explains the key idea in his own words.

| Task | Predict | Code shown to Charles | Quiz focus |
|---|---|---|---|
| 1 Setup, auth | does sign-in survive a week? | none | token expiry, scopes, why Gmail is read-only |
| 2 Label data | which category is rarest? | none (the labels are his work) | why a held-out set, why a fixed seed, what ambiguous means |
| 3 Rules classifier | which category fails first? | a few of the rules | why rules miss odd wording |
| 4 LLM classifier | will a bigger model beat rules? | the prompt and the JSON schema | structured output, what to do when output is invalid |
| 5 Hybrid and report | does hybrid beat both? | the metric calculation | accuracy per class, overfitting to the dev set, reading the error analysis |
| 6 Extractor | how often rules find the role | the exact-match and normalization step | why exact match, what lands in Unmatched |
| 7 Store and decision logic | none | the hand-edit check (F6) | what happens if the SQLite file is lost |
| 8 Sheet connector | none | the write-safety check (never touch other columns) | why writes are limited to mapped columns |
| 9 Tags | none | none | tag is a suggestion only |
| 10 End-to-end | how many emails land in Unmatched | none | the bookmark and catch-up after sleep |
| 11 Fast mode | none | none (shown working on a real application) | why the page sends no content, why native messaging |
| 12-13 Status tab, badge | none | none | what each red state means |
| 14 Trial | the 7-day numbers before the run | none | reading the final numbers honestly |

Goal 1 (LLM APIs, structured output) is mainly tasks 4 and 6; goal 2 (evaluating a classifier) is mainly tasks 2, 3 and 5. These get the most prediction, code walkthrough and quizzing.


**Checkpoints.** After each task that Claude did not spend long on (the quick ones, such as 1, 9, 12 and 13), Claude asks once whether Charles has questions. If Charles says "just build, no questions" for a task or a stretch of tasks, Claude follows that and skips the checkpoints and quizzes there until Charles asks for them again. Learning tasks (2 to 5) keep their predict and quiz steps unless Charles waives them.

## 4. Risks and early tests

- Google token expiry: tested in task 1; if sign-in breaks in testing, switch scope plan.
- Local model quality or speed on 6GB VRAM: measured in task 1 and 4 before committing to the hybrid design.
- Hand-edit detection (F6) with date cells and your own statuses (Offer, Accepted): unit tests with fake sheets in task 7; real-sheet dry run in task 8 with a copy.
- Exact-match rule creating many Unmatched rows: count in task 10; revisit only if frequent.
- Losing the SQLite file: back it up outside OneDrive; sheet is never damaged by it.
- Writing to the real sheet: develop against a copy of the sheet first.
- Privacy: no email text, tokens or labels in the repo; check before every commit.

## 5. Open items

- Meaning of the "emailed" checkbox (tool leaves it alone until decided).
- Native messaging setup on Windows and the broad all-sites extension permission (task 11); keep the content script tiny.
- Exact local model names and speeds (task 1). Settled: qwen3:4b and qwen3:8b, thinking off (docs/local-model-choice-design.md).

Added 2026-12-18 after task 4 (dev results). Decide in task 5, once held-out numbers exist:
- **How much the LLM is needed.** On dev the frozen rules decided 99% of emails, so the LLM would run on about 1%. If that holds on held-out, the slower but more accurate 8B may be the better pick, and fast mode (task 11) may not need to keep the model warm: a 6-11 s cold load on a rare email is acceptable.
- **LLM confidence is not usable.** Both models gave 0.9+ confidence on wrong answers. Routing uses the rules' "unsure" only; no feature may rely on LLM confidence (including flagging emails for review).
- **Interview label is untested.** Zero real interview emails exist, and both LLMs produced false "interview" answers. Option for task 7: show interview predictions in the review list without changing the status cell until real examples have been seen.
- **Task 5 held-out result (2026-12-19, run once, qwen3:8b, 50 emails, no interview examples):** rules only 46/50 (92%), LLM only 50/50 (100%), hybrid 47/50 (94%). The LLM was needed for 1 email. All 3 hybrid errors were rules that answered wrongly but were sure, so the email never reached the LLM (oa called not_job, oa called applied, applied called interview). On dev the order was reversed: hybrid 98%, rules 98%, LLM 96%. Pooled over both sets: hybrid 281/288, LLM 279/288. Too few emails to call a winner. The held-out set is now used up, so any rule change made after this has no clean test until the task 14 trial. Full output: ~/.emailtracker/data/heldout_results_2026-12-19.txt.
- **qwen3:4b on held-out, report only (2026-12-19, run after the 8B result was seen, so it may not be used to choose the model):** LLM only 49/50 (98%), hybrid 47/50 (94%, same 3 errors), 0.9 s on the 1 LLM email. 4B's one miss was the same applied email that the rules called interview. Output: ~/.emailtracker/data/heldout_results_4b_report_only_2026-12-19.txt.
- **Decided 2026-12-19: rules v3 + qwen3:8b.** v3 makes the rules stricter: any interview call, a weak received phrase alone, and job words with no rule now go to the LLM instead of being guessed. Dev only (no clean test left): the LLM share goes from 1% to 14%, and the hybrid stays at 234/238 with 8B (233/238 with 4B, which called an applied email "interview"). 8B kept because the interview mistake is the most harmful one. v3 frozen (new hash in rules_frozen.sha256, v2's in rules_frozen_v2.sha256). Check heat, fan noise and accuracy in the task 14 trial; if heat is a problem, unload the model after each call or drop the broad job-word rule.
- **Task 6 extractor, dev only (2026-12-19, 86 job emails, no labels: PRD keeps extraction unscored, checked by eye):** company found 86/86 (rules 83, LLM 3); role found 68/86 (rules 53, LLM 15), 18 not found. The LLM ran on 34 emails, median 1.3 s. By-eye check: about 1-2 companies and 2 roles look wrong or vague (e.g. "SK" for SK hynix; "Software Development Engineer (SDE)" for a general Amazon program). **Decide in task 7:** the 18 emails with no job title (mostly OA reminders, test-completed notices, short rejections) cannot pass the exact company + role match, so they would all go to Unmatched, which is far from "rare". Option: if the company has exactly one open row, attach the email to it; otherwise Unmatched. Also seen: one TikTok application's title differs between the OA email and the rejection ("...-Engineering)" vs "...-Engineering)- 2027 Summer"), so exact match splits them, as the PRD expected.
- **Main error type is non-job mail called a job email.** OA or rejection emails with no matching row go to Unmatched and change nothing; a false "application received" could add a bogus row. Count these in task 10.
