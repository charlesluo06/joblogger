# PRD: One-Click Job Tracker (v2 scope)

Status: DRAFT, waiting for Charles's approval (Stage 1). Written 2026-12-19 from the pivot grill (docs/paste-link-tracker-design.md). Replaces the email-tracker PRD, now in docs/archive/PRD.md. No hard deadline.

## 1. Problem

**Who:** Charles, CS student at UC Riverside (graduating June 2028), applying for Summer 2027 software engineering and AI-engineer internships.

**What hurts:** Logging that he applied is annoying enough that he skips it, so he loses track of what he applied to and when. Changing a status later (OA, interview, offer) is not the problem: it is a quick edit he is happy to do by hand.

**How it is handled today:** a Google Sheets tracker kept by hand. The sheet stays; this tool adds the row.

**Why not email (the first design):** the email tracker built in Stage 4 could not log accurately. In real mail, 18 of 86 job emails named no job title, and some companies (Amazon) had several open applications whose emails named none of them. A wrong or missing log is worse than no tool. Logging from the job page, where the title is always shown, fixes this at the source.

**Existing tools:** Simplify and Huntr already offer browser-based job saving. This project is worth building because Charles will use it with his own sheet, and because together with the finished classifier study it gives an honest engineering story: measure, find the limit, simplify.

## 2. Success measures

**Good-enough bar (when v1 is done):** for 7 days, every application Charles submits is logged through the extension, and no row is written with a wrong company or title that he did not edit.

**Numbers to record:**
- Before building: out of about 20 recent job links, how many give company and title from structured job data or the page title. Decides whether any LLM is needed.
- During the trial: applications logged, how often the fill-in form opened, how often a row was edited afterwards, wrong rows written (target: 0), duplicates skipped.

## 3. Key features and acceptance criteria

**F1. One-click log.**
- Given Charles is on a job page or its application form, when he clicks the extension button once, then a row is added to his sheet with company, job title, date applied (MM/DD/YY, today), status "Applied" (or his chosen wording) and the page link.
- Given the row was written, then the popup shows the logged company and title with an Undo button for a few seconds; Undo removes that row.

**F2. Read company and title from the page.**
- Given a page with structured job data, then company and title come from it.
- Given a page without it, then the page's title and main heading are tried next.
- Every value written appears on the page or in its structured data; nothing is invented.
- Job-ID numbers glued to the start or end of a title (for example "R67740") are trimmed.

**F3. Remember the job page.**
- Given a job page loads on a known hiring site (Greenhouse, Lever, Ashby, Workday, SmartRecruiters, iCIMS, or a site Charles added), then the extension notes its company, title and link for that tab, in the browser only.
- Given Charles clicks on a later page in the same tab (for example Workday's "My Information" form) that has no title, then the remembered job page is used.
- Only the latest job page per tab is kept; the popup always shows which job is being logged.
- Given Charles clicks on a site not on the list, then the popup asks "Is this a job posting site?" with Add site and Not now. Add site shows Chrome's permission prompt for that site only. The click still logs from what is on the page.

**F4. Never write a half-empty row.**
- Given company or title is still missing after F2 and F3, then a small fill-in form opens with what was found already filled in; nothing is written until Charles saves it.

**F5. Skip duplicates.**
- Given the sheet already has a row with the same link, or the same company and title (ignoring letter case, dash style, extra spaces and end punctuation), then no row is added and the popup says "Already logged on MM/DD/YY".

**F6. Plug into Charles's own sheet.**
- Given first use, when Charles opens the extension's options, then he pastes his sheet's link and picks which column is company, role, date applied, status and link, and the status wording to write.
- Given a mapped sheet, then the extension writes only those columns in a new row and never changes other columns, other rows or formatting.

**F7. Google sign-in from the extension.**
- The extension signs in with Charles's Google account and asks only for Sheets access. It has no access to Gmail.
- Given the sign-in expired or the sheet can't be reached, then the popup says so in plain words ("Sheet not reachable. Sign in again.") and nothing is lost silently: the job stays in the popup to retry.

## 4. What I want to learn

The original two goals, LLM structured output and evaluating a classifier, were met by the classifier study (Stage 4, tasks 2-6), which stays in the repo with its results. For this scope, proposed (Charles to confirm):
1. How a browser extension is built: content scripts, popup, permissions, and why each permission is needed.
2. Signing in to a Google API from an extension and writing safely to someone's sheet.
3. Making and recording technical decisions: a decision log covering both designs, for interviews.

Learning method stays the same: Claude writes the code; Charles predicts, reads key snippets, and answers quizzes.

## 5. Constraints and out of scope

**Constraints**
- Budget: $0.
- Users: Charles only; the extension is loaded unpacked, not published.
- Privacy: page content stays in the browser. Only the five logged fields go to Charles's own sheet. No email access. No secrets or tokens in the repo.
- Chrome on Charles's laptop.

**Out of scope for v1**
- Reading email and updating statuses (deferred to v2 if manual status changes become real friction).
- An LLM for reading pages (added only if the 20-link test or the trial shows frequent misses).
- Pasting a link for a job you are not viewing.
- A status tab, badge or HUD beyond the popup's own messages.
- Trackers other than Google Sheets; other users; publishing to the Chrome Web Store.
- Reminders, notifications, mobile.

## 6. The classifier study (kept from the first design)

The email work stays as a finished experiment: labeled emails (local only), the rules, LLM and hybrid classifiers, and the held-out comparison (rules 92%, LLM only 100%, hybrid 94% on 50 held-out emails; dev 98 / 96 / 98). A decision log (docs/decision-log.md) records each technical call in both designs: the question, the options, the evidence and the choice.

## 7. Open questions

- The suggested SWE / AI tag from the first PRD: keep it (a keyword rule on the title writes "suggested: SWE" or "suggested: AI" into a tag column) or drop it from v1?
- Confirm the learning goals in section 4.
- Repo name: keep "email-tracker" or rename?
- To verify in the plan (from memory, not checked): Chrome's sign-in feature for extensions and the Google Cloud client it needs; which Sheets permission to ask for; click-time access to the current tab ("activeTab"); per-site permission prompts.

## 8. Plain-language glossary

- **Browser extension:** a small add-on to Chrome with a button in the toolbar. Clicking it opens a little window called the popup.
- **Content script:** the part of an extension that can look at a web page you have open. Here it only reads the job's company and title.
- **Permission:** what Chrome lets an extension do, shown to you when you install it or when it asks later. Fewer permissions means less the extension could ever see.
- **activeTab:** a permission that lets the extension read the tab you are on only at the moment you click its button.
- **Structured job data:** a hidden, machine-readable block many job pages include so Google can list the job. It names the title and company exactly.
- **Remembered job page:** the company and title the extension noted when a job page loaded, used if you click later from the application form.
- **Fill-in form:** the small form the popup shows when it couldn't find the company or title, so you type the missing part instead of getting a wrong row.
- **Log:** adding one row to your sheet for one application.
- **Column mapping:** the one-time step where you tell the extension which of your columns holds company, role, date, status and link.
- **Sign-in (OAuth):** Google's way of letting an app act on your account with only the access you approve, here Sheets only.
- **Decision log:** a list of the technical choices made in the project, each with the options, the evidence and why one was chosen.
