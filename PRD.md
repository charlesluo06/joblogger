# PRD: One-Click Job Tracker

Status: APPROVED by Charles on 2026-12-19 (Stage 1 gate passed). Revised 2026-12-19 after Stage 2 design: logging now starts from a card on the page with a "Log this job" button (F1, F3). Revised again 2026-12-19 after the Stage 3 interrogate (docs/plan-interrogate-grill.md): the card works on any site, so the unknown-site prompt is gone and "Don't show on this site" replaces it (F1, F3); a confirm-once company suggestion for legal entity names (F4). Re-approved by Charles on 2026-12-19, together with PLAN.md. Revised again 2026-12-19 after the Stage 4 20-posting test (approved by Charles 2026-12-19): the before-building target is now zero wrong plus one-click on a repeat visit (success measures); the card also shows on job postings (F1); confirm-once memory works on every site (F4). Written 2026-12-19 after the pivot grill. Replaces the email-tracker PRD (docs/archive/PRD.md). This PRD says what the tool must do, not how: technical choices from the grill (docs/paste-link-tracker-design.md) are inputs to Stage 3 and are decided there.

## 1. Problem

**Who:** Charles, CS student at UC Riverside (graduating June 2028), applying for Summer 2027 software engineering and AI-engineer internships.

**What hurts:** Logging that he applied is annoying enough that he skips it, so he loses track of what he applied to and when. Changing a status later (OA, interview, offer) is not the problem: it is a quick edit he is happy to do by hand.

**How it is handled today:** a Google Sheets tracker kept by hand. The sheet stays; this tool adds the row for him.

**What was tried first:** a tracker that read his job emails (Stage 4 of the first design). It could not log accurately: 18 of 86 real job emails named no job title, and some companies had several open applications whose emails named none of them. A wrong or missing log is worse than no tool. The job posting itself always shows the company and title, so logging happens there instead. The email work is kept as a finished experiment (the classifier study: rules vs LLM vs hybrid, measured on held-out emails) and written up in a decision log.

**Existing tools:** Simplify and Huntr already save jobs from the browser. This is worth building because Charles will use it with his own sheet, and together with the classifier study it gives an honest engineering story: build, measure, find the limit, simplify.

## 2. Success measures

**Good-enough bar (when v1 is done):** for 7 days, every application Charles submits is logged with the tool, and no row is written with a wrong company or title that he did not correct.

**Numbers to record:**
- Before building: on about 20 of Charles's recent job postings, how many give the right company and title automatically. Target (revised 2026-12-19 after the test, approved by Charles): zero wrong, and right in one click on a repeat visit to the same site for 18 of 20 or better. First-visit numbers are recorded too. Result: zero wrong; first visit 9 right and 4 asked with the right suggestion; repeat visit 19 of 20 (the 20th, iCIMS, could not be loaded that day).
- During the 7-day trial: applications logged; how often he had to type the company or title himself; how often he corrected a row afterwards; wrong rows written without his correction (target: 0); duplicates prevented.

## 3. Key features and acceptance criteria

**F1. One-click log from a card on the page.**
- Given Charles opens an application form on any site (and hasn't hidden the card on that site), then a small card appears in the top-left corner of the page (moved from top-right on 2026-12-20 at Charles's request, because Simplify's panel covered it; the card's menu can move it to the right; once done it shrinks to a small pill that grows back on hover) showing the company and title it found, marked as not saved yet, with a "Log this job" button. The card also appears on job postings (decided by the 20-posting test: forms were recognized on 15 of 20 jobs, and on Greenhouse the posting and the form are one page). It looks the same on every kind of page.
- Given the card is showing, when he clicks "Log this job" once, then a row is added to his sheet with company, job title, today's date (MM/DD/YY), status "Applied" (or his chosen wording) and the link to the posting. Nothing is written until he clicks.
- The card stays while he scrolls and fills in the form, and can be closed; closing it logs nothing. The toolbar button opens the same "Log this job" view for when the card is closed or didn't appear. The card's menu offers "Don't show on this site", which he can undo in setup.
- Given a row was just written, then the tool shows the logged company and title and offers Undo for a few seconds; Undo puts the row back exactly as it was before (including any formula that was there).

**F2. Correct company and title, never invented.**
- Given a job posting, when it is logged, then the company and title are the ones shown on that posting.
- Every company and title written appears on the posting; the tool never guesses or rewrites them, apart from removing a job-ID number stuck to the start or end of a title (for example "R67740").

**F3. Works after moving on to the application form.**
- Given Charles opened a job posting and then moved on to its application form in the same tab, then the card on the form shows the job from the posting he came from, and clicking "Log this job" logs that job.
- The tool always shows which job it is about to log or just logged, and where it came from ("From this page" or "From the job page you just left").

**F4. Never write a half-empty row.**
- Given the company or title can't be found, when he clicks, then a small form opens with what was found filled in, and nothing is written until he completes and saves it.
- Given the posting's data names a legal company entity instead of the company shown (for example Workday's "2100 NVIDIA USA"), when he clicks, then the form opens with a suggested company ("NVIDIA") for him to confirm or fix.
- Given he typed or confirmed the company once on a site (for example Tesla, whose pages name no company), then later jobs on that site with the same company data log in one click. A different company name in the data on the same site (Twitch on amazon.jobs) is asked once again.

**F5. No duplicates.**
- Given the sheet already has a row with the same link, or the same company and title (ignoring letter case, dash style, extra spaces and end punctuation), when he clicks, then no row is added and the tool says "Already logged on MM/DD/YY".

**F6. Plug into Charles's own sheet.**
- Given first use, when Charles sets up the tool, then he chooses his sheet, which column is company, role, date applied, status and link, and the status wording to write.
- Given a set-up sheet, when the tool logs, then it writes only those columns in a new row and never changes other columns, other rows or formatting.

**F7. Safe access and clear failures.**
- The tool can reach only Charles's sheets. It has no access to his email.
- Given the sheet can't be reached or the sign-in expired, when he clicks, then the tool says so in plain words and keeps the job ready to retry; nothing is lost silently.

## 4. What I want to learn

The original goals (LLM structured output, evaluating a classifier) were met by the classifier study, which stays in the repo. For this scope (confirmed by Charles 2026-12-19):
1. How a browser tool is built and why each permission it asks for is needed.
2. Making and recording technical decisions with evidence (the decision log, for interviews).

Google sign-in is built and explained only as far as the project needs; it is not a learning goal.

Method stays the same: Claude writes the code; Charles predicts, reads key snippets, explains back and answers quizzes.

## 5. Constraints and out of scope

**Constraints**
- Time: no deadline or time box (Charles's choice). v1 is done when the good-enough bar in section 2 passes.
- Budget: $0.
- Platform: Chrome on Charles's laptop.
- Users: Charles only.
- Privacy: what Charles browses stays on his laptop; only the five logged fields go to his own sheet. No email access. No secrets, tokens or personal data in the repo.

**Out of scope for v1**
- Reading email and updating statuses automatically (a v2 idea if manual status changes become real friction).
- An AI model for reading postings (considered only if the 20-posting test or the trial shows frequent misses).
- Logging a job you are not viewing (pasting a link).
- A status dashboard, badge or tab beyond the tool's own messages.
- Trackers other than Google Sheets; other users; publishing the tool publicly.
- Reminders, notifications, mobile.
- A suggested SWE / AI tag on each row.

## 6. Open questions (each answered before Stage 3)

None open. Answered by Charles on 2026-12-19:
1. **SWE / AI tag:** dropped from v1 (added to out of scope).
2. **Learning goals:** keep the browser-tool and decision-log goals; drop Google sign-in as a goal (section 4).
3. **Repo name:** keep "email-tracker".

## Plain-language glossary

- **Job posting:** the web page for one job, the one you apply from.
- **Application form:** the pages after "Apply" where you fill in your details; they often don't show the job title.
- **Log:** adding one row to your sheet for one application.
- **Card:** the small Job Logger box that appears in the top-right corner of a job page or form, with the job it found and the "Log this job" button.
- **Column setup:** the one-time step where you tell the tool which of your columns holds company, role, date, status and link.
- **Permission:** what Chrome lets a browser tool see or do. You approve it, and fewer permissions means less the tool could ever see.
- **Sign-in:** Google's way of letting an app use your account with only the access you approve, here your sheets and nothing else.
- **Classifier study:** the finished email experiment from the first design, comparing a rules-based, an AI and a mixed approach on real emails.
- **Decision log:** a list of the project's technical choices, each with the options, the evidence and why one was chosen.
