# PRD: Job Application Tracker

Status: approved by Charles on 2026-12-17 (Stage 1 done). Revised version (Sheets plug-in, HUD F9) re-approved by Charles on 2026-12-17; Stage 2 (HUD mockups) approved the same day. Revised 2026-12-17 after approval: the tracker plugs into the user's own Google Sheet instead of providing its own table view (F3-F6, F8 changed; Stage 2 table design dropped). No hard deadline. A checkpoint review is set two weeks after building starts; nothing is cut automatically.

## 1. Problem

**Who:** Charles, CS student at UC Riverside (graduating June 2028), applying for Summer 2027 software engineering internships and a second bucket of AI-engineer internships.

**What hurts:** He applies to many roles with no record of what he applied to, when, or what happened next. Logging by hand is annoying enough that he doesn't do it, so applications, deadlines (online assessments) and replies get lost.

**How it is handled today:** a Google Sheets tracker kept by hand. The sheet stays; this project fills it in. Other users are expected to have their own trackers too, but v1 supports Google Sheets only.

**Existing tools:** Simplify (auto-tracking with Gmail matching), Huntr (browser extension, ~90k users) and several open-source Gmail-to-Sheets trackers already do this. This project does not claim to be a new category. It is worth building because (a) Charles will use it, and (b) it measures a rules-based email classifier against an LLM one, and against a hybrid of the two, on accuracy, cost and speed. That produces concrete resume numbers and fills a gap in LLM-API and evaluation experience.

## 2. Success measures

**Good-enough bar (when to stop building):** Charles uses the tracker for 7 days and does not create any application or status by hand. Editing a wrong or missing field and reviewing emails the tracker could not match are allowed; they are counted, not forbidden.

**Numbers to record:**
- Accuracy per email category (application received, rejection, OA invite, interview invite, not job-related) on the held-out test set, for three approaches: rules only, local LLM only, and hybrid. Target: 90% or better per category, with the example count shown next to each number.
- Cost per 100 emails and time per email for each approach.
- Share of real applications in the 7-day trial captured with correct company, role and date. Target: 90% or better.
- Number of emails Charles had to correct by hand during the trial.
- Share of emails marked "ambiguous" during labeling (flag if above 10%).

## 3. Key features and acceptance criteria

**F1. Find job emails.** The tracker reads Charles's Gmail inbox. An email is job-related only if it is about a specific application Charles submitted.
- Given an inbox with job and non-job emails, when the tracker runs, then non-job emails are labeled "not job-related" and create no records.
- Recruiter cold emails and job-board newsletters or digests are "not job-related".

**F2. Classify each job email** into: application received, rejection, OA invite, interview invite, not job-related. See "Labeling rules" below.
- Given the held-out test set, when each approach runs, then per-category accuracy is recorded and each category with at least 10 examples meets 90% or is reported as a miss.
- A category with fewer than 10 examples in the held-out set is reported as "not enough data", not as pass or fail.

**F3. Add an application row from a confirmation email.** The record is a row in the user's Google Sheet.
- Given a confirmation email for a role with no row yet, when it is processed, then a row exists in the sheet with company, role, date applied and a link if the email contains one, written into the columns the user mapped (F5).
- Given the same email processed twice, then only one row exists.
- Given two different confirmation emails for the same company and role, then they attach to one row, not two. Given two different roles at the same company, then they are two records. Two emails are the same application only if the company text and the role text match exactly the earlier email's text; anything else is a separate record or shown as unmatched.

**F4. Update status from later emails.**
- Given an existing row, when a rejection, OA or interview email for it arrives, then that row's status cell changes (subject to F6) and the email is kept in the tool's own history for that row.
- Given an email that cannot be matched to any row, then it is listed on an "Unmatched" tab in the sheet for review, not silently dropped or attached to the wrong row. Unmatched emails should be rare because every application is expected to be tracked.

**F5. Plug into the user's own sheet.** The tool has no table view of its own.
- Given a Google Sheet, when the user first connects it, then the user maps once which of their columns is company, role, date, status and link; after that the tool reads and writes only those columns (plus the tag column and the Unmatched tab, see F8 and F4).
- Given a mapped sheet, when the tool writes, then it never touches other columns, rows it did not match, or the user's formatting.
- Given the user's own status wording (for example "Applied" versus "Submitted"), then the user maps each of the four statuses to their wording once.

**F6. Correct mistakes: your sheet edit wins.**
- Given a row whose status the user edited by hand, when a later email arrives, then the tool leaves the status cell alone and records the email as skipped. A status counts as hand-edited when the cell no longer holds what the tool last wrote.
- Given that skipped email, then it stays in the tool's history for that row, and the user can reset the row to automatic updates by restoring the tool's last value or clearing the cell.
- Corrections are kept so they can be used as labeled data.

**F7. Rules vs local LLM vs hybrid comparison.**
- Given the held-out test set, when all three approaches run, then a report shows accuracy per category with counts, cost per 100 emails, time per email, and the emails each approach got wrong.
- The hybrid runs rules first and uses the local LLM only on emails the rules are unsure about. It may not beat both single approaches; the report says so honestly if it doesn't.
- A short written error analysis groups each approach's mistakes by cause.

**F8. Tag each application SWE or AI-engineer.**
- Given a new row, when it is created, then a simple keyword rule on the role title writes a suggested tag into the tag column as "suggested: SWE" or "suggested: AI", and the user confirms by overwriting it. A suggestion is never written without the prefix.
- Filtering by tag is done with the user's own sheet filters; the tool provides no filter.
- The tag suggestion has no accuracy target and is not part of the classifier comparison.

**F9. HUD: show whether the tool is on.** The HUD is the tool's only screen of its own. It reports health and counts and cannot edit applications.
- Given the tool is running normally, when the user looks at the HUD, then it shows "on", the time of the last Gmail check and how many emails that run processed.
- Given something only the user can resolve (unmatched emails, emails skipped because of a hand-edited status, suggested tags not yet confirmed), then the HUD shows how many there are of each.
- Given Gmail, the user's Sheet or the local model is unreachable or its sign-in has expired, then the HUD shows which one failed and turns red, and the Status tab shows a plain-language line saying what to do (for example "Gmail sign-in expired. Reconnect.").
- The HUD lives in two places: a Status tab in the user's sheet (the source of truth, which also opens on a phone) and a small browser badge or popup that shows the same information (laptop only).
- Given the tool has stopped running, then the "last run" time on the Status tab stops updating, so a quiet failure is visible as a stale time. No emails or push notifications are sent in v1.
- The HUD never shows email text; counts and company and role names only.

### Labeling rules (decided)

For each email, ask what it changes or asks of Charles for that application:
- **Application received:** it only says the application was received; nothing for Charles to do.
- **Rejection:** the application is over.
- **OA invite:** Charles must complete a test, usually by a deadline.
- **Interview invite:** Charles must schedule or attend a conversation with the company.
- **Not job-related:** none of the above, or not about a specific submitted application.

If an email fits more than one, take the most actionable in this order: interview invite, OA invite, rejection, application received. If no label is clear in about 30 seconds, mark it "ambiguous": it is left out of the accuracy score and counted separately.

### Evaluation data (decided)

- Source: Charles's own Gmail, first about 2 months back, further back if a category has too few examples.
- A held-out test set of about 50 emails is labeled and never looked at while writing or tuning any classifier. Accuracy is reported on that set only.
- At least 10 examples per category in the held-out set (see F2).
- Real email text never goes into the repo.

## 4. What I want to learn

Charles chose:
1. LLM APIs and prompting for structured output.
2. Evaluating a classifier: labeled data, accuracy, comparing approaches.

Per the workflow, the classifiers, the labeled set and the comparison are the parts Charles builds himself and can explain.

## 5. Constraints and out of scope

**Constraints**
- Time: no hard deadline and no automatic cutting. A checkpoint review happens two weeks after building starts, where we decide whether to continue as planned or change the plan. v1 is done when the good-enough bar and every acceptance criterion pass.
- Budget: strictly $0 (free tiers and local models only).
- Users: Charles only for v1.
- Privacy: real emails never enter the repo. Labeled copies stay on Charles's machine. Real email text is never sent to a hosted LLM service; the LLM approach uses a local model only. The repo shows only results. No secrets or tokens in the repo.

**Out of scope for v1** (all confirmed by Charles)
- Capturing applications when submitted on a job site (browser-side capture). Email-driven only.
- Per-site integrations: Workday, Greenhouse, Lever, Ashby.
- Offer detection (too few examples to measure).
- Other users, accounts, sign-up, onboarding, the 20-30 user goal.
- Reminders and notifications (for example OA deadline alerts).
- Sending emails or auto-replies.
- Mobile app and any screen or table view of the tool's own (the user's sheet is the view).
- Emailing or notifying the user when the tool breaks (the HUD and Status tab are the only signal in v1). Showing last-change text or trial counters (hand corrections, ambiguous share) on the HUD; those go in the evaluation report.
- Trackers other than Google Sheets (Notion, Airtable, CSV export). The email engine is kept separate from the sheet connector so they can be added later.
- Scoring company and role extraction as a separate measure (the 90% capture target in the 7-day trial covers it in practice).
- A recruiter-outreach category.
- A conflict-resolution screen for hand edits.
- Any measurement of the tag suggestion.

## 6. Facts to carry into Stage 3 (not decisions)

- Writing to the user's sheet needs a Google Sheets permission in addition to Gmail read access; check the narrowest option (for example one spreadsheet only) in Stage 3.
- The tool must remember what it last wrote in each row to apply the F6 rule; where that record lives is a Stage 3 decision.
- Reading Gmail needs a restricted scope. An unverified app is capped at 100 users and verification takes weeks; fine for one user.
- I believe refresh tokens for apps in testing mode expire after about 7 days, which could break the 7-day trial. Unverified; check in Stage 3.
- The local-model requirement depends on Charles's hardware (see open questions).

## 7. Open questions

Answered during this stage: Gmail inbox; first run reads about 2 months of past mail; all applications expected to be tracked; 90% accuracy per category and 90% capture in the trial; no deadline with a two-week checkpoint; tag in v1 with keyword suggestion; labeling rules; out-of-scope list; held-out set, hybrid arm and error analysis; local model only; recruiter and newsletter emails are not job-related; at least 10 examples per category; hand edits are locked.

Also answered:
- Charles has run a local LLM before, so the local-model-only rule stands. Exact model choice and hardware limits are a Stage 3 check.
- The checkpoint is two weeks after building starts, at Claude's discretion; no calendar date needed.
- "Same application" means the company and role text match exactly with the text of the earlier email. Consequence: "Software Engineer Intern" and "Software Engineer Intern, Summer 2027" would not match and would appear as unmatched for review. Revisit only if that happens often in the trial.

Added in the 2026-12-17 revision: v1 supports Google Sheets only; the tool adds rows and updates status cells; the user maps their columns once; a hand-edited status wins over later emails; tags and unmatched emails live in the sheet.

Still open: Charles's actual sheet layout (columns, status wording, one row per application?) is not recorded yet; the mapping in F5 depends on it. Check in Stage 3 with a copy of the header row only, no real data.

## 8. Plain-language glossary

Short explanations of the ideas in this PRD. Added so each new concept is understood before it is built.

- **Classifier:** a program that reads an email and picks a label for it, such as "rejection".
- **Rules-based classifier:** it labels by fixed checks you write, like "the subject contains 'unfortunately' means rejection". Fast and free, but misses unusual wording.
- **LLM (large language model):** an AI that reads text and answers questions about it. Here it is asked "which label fits this email?". Handles odd wording better but is slower and costs compute.
- **Local model:** an LLM that runs on your own computer, so your emails never go to another company.
- **Hybrid:** rules first, and the LLM only for emails the rules are unsure about. The idea is to keep the speed of rules and the understanding of an LLM.
- **Accuracy:** the share of emails labeled correctly. 90% means 9 right out of 10.
- **Labeled set:** emails where you wrote down the right answer yourself. It is the answer key the classifiers are graded against.
- **Held-out test set:** a part of the labeled set you never look at while building. Grading on emails you tuned against would be like studying the exam, so the score would look better than it really is.
- **Backfill:** the first run reading old mail (about 2 months), not only new mail.
- **OA (online assessment):** a coding test a company sends after you apply.
- **Ambiguous:** an email you cannot label in about 30 seconds. It is counted separately and left out of the score.
- **Unmatched:** an email about an application the tracker has no row for. It is listed on an Unmatched tab in your sheet for you to review.
- **HUD:** the small status indicator for the tool: on or off, last run, what needs your attention, and which connection failed. You never edit applications in it.
- **Column mapping:** the one-time step where you tell the tool which of your sheet's columns holds company, role, date, status and link.
- **Hand-edited status:** a status cell whose value is no longer the one the tool last wrote. The tool leaves it alone.
- **Gmail scope:** the permission level an app asks Google for. Reading mail is a "restricted" scope, which is why wide public use needs a long Google review.
