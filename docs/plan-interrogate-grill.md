# Grill: Job Logger plan fixes after interrogate

Decided 2026-12-19 with Charles, after `/pstack:interrogate` on PLAN.md found 7 verified problems. Four of them traded off against the PRD and needed his call. Outcome: on Workday the tool suggests a cleaned company name, which Charles confirms once per site and the tool then remembers. On Greenhouse the company is taken from the tab title, but only when the other half matches the job title found separately. The extension reads all sites and stays silent unless it finds job signals. The unknown-site prompt is dropped, and the card gets "Don't show on this site" instead. Outside the questions, Charles said the extension may replace his Status autofill formula; Undo restores it. No visual was made.

## Terms

- **Entity name:** the legal company name Workday puts in its hidden structured data, like "2100 NVIDIA USA" or "100 Salesforce, Inc."; not what the page shows. Avoid: "org name".
- **Title split:** taking the company out of the browser tab's title, like "Job Application for X at Anthropic" giving Anthropic. Avoid: "parsing".
- **Company career site:** a company's own job site (stripe.com/careers, careers.airbnb.com) that shows jobs from a hiring site like Greenhouse. Avoid: "own domain".

## Why

Three adversaries tried to break the plan with real runs, and seven failures reproduced:
1. Workday's structured data writes entity names as the company.
2. Greenhouse and SmartRecruiters have no structured data block.
3. The Status column holds an autofill formula that a write would overwrite and Undo would erase.
4. HTML codes like `&amp;` would reach the sheet.
5. A form page's weak read would replace the posting's job.
6. Most Greenhouse jobs live on company career sites, which weren't on the approved list.
7. Embedded Greenhouse forms run in a frame.

Findings 3, 4 and 5 had one right answer and were fixed in the plan directly. The questions below settle the rest.

## Locked decisions

### Q1. Workday: what goes in the Company cell

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Fill-in form with a suggestion (code and Inc/Ltd/USA removed), confirmed in one click, remembered for that Workday site (chosen)** | good | good | good | good |
| B. Clean the entity name automatically and write it with no question | good | poor | poor | good |
| C. Fill-in form with an empty company box every time on Workday | poor | good | good | good |
| D. Use a company already in the sheet if its name is inside the entity name, else the form | mixed | mixed | mixed | good |

Chosen: A. Nothing is written without Charles's confirmation, so PRD F2 holds. The cost is one extra click the first time per Workday company; after that it's one click again. Best on every axis.
Rejected:
- B would write "NVIDIA USA", or "General Electric" for a GE Aerospace job: the wrong row the PRD forbids.
- C means typing every time.
- D only helps for companies already logged, and a short name like "Box" could match inside an unrelated entity name.

Evidence: entity names seen were "2100 NVIDIA USA", "CN05 NVIDIA Shanghai WFOE", "100 Salesforce, Inc.", "776 Intel China Ltd.", "100 Intel Corporation" and "Y99000 General Electric Company". Adobe and Capital One gave an empty company. Workday pages show no clean company name in visible text either.

### Q2. Greenhouse: company from the tab title

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. General patterns ("... at C", "C - T", "T @ C", "T \| C"), used only when the other half matches the title found separately; else the fill-in form (chosen)** | good | good | mixed | good |
| B. Read each site's hidden page data (Greenhouse's "company_name"), one reader per site | good | good | poor | good |
| C. No splitting; Greenhouse opens the fill-in form and he types the company | poor | good | good | good |

Chosen: A. It keeps one click on his most-used site, and it writes only text the page shows. The match check stops a cut in the wrong place. Weakest axis is risk: an unusual title format falls back to the fill-in form, which is safe but costs a click. Task 2 measures the patterns on his real pages.
Rejected: B is the per-site reader approach rejected in the first grill; it breaks when a site changes its page code. C costs typing on nearly every Greenhouse job.

### Q3. Site access for company career sites: all sites, silent unless job signals

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| A. Keep the short list; company career sites need Add site (one Chrome prompt per company) | mixed | good | good | good |
| **B. Read all sites, stay silent unless the page has job data or a hiring-site form; card only then (chosen by Charles)** | good | good | mixed | good |
| C. Decide by task 2's count of his postings on the short list (16 or more: A, fewer: B) | good | good | good | good |

Chosen: B, Charles's pick. Claude had recommended C. Weakest axis is risk: Chrome shows its broadest warning ("read and change all your data on all websites"), and a bug could read pages it doesn't need. Nothing ever leaves the laptop except the 5 cells, and the extension asks for no tabs, cookies or network-request permissions.
Rejected: A puts a Chrome prompt in front of most new companies, since 11 of 18 Greenhouse boards checked point to company career sites. C would only have picked between A and B by count. It would not change how reliably job pages are detected.

From the thread:
- Charles asked how Simplify does it. Its store and help pages don't say, so Claude read the manifest of the copy installed in his Chrome (version 3.1.19). It asks for every site (`*://*/*`) and runs a page script on every page. It also takes `tabs`, `cookies`, `webRequest` and `webNavigation`. Its popup appears when it recognizes a supported job page.
- Charles asked how reliable detection is, and whether C would have been better. Site access only decides where the tool may look. Detection depends on the signals it checks, which are the same under A, B or C: structured job data, a hiring-site form or frame, and a resume upload field. It can fire on a listing he's only browsing, or miss a site with no signals. Neither writes anything without a click.

### Q4. Unknown-site prompt replaced by "Don't show on this site"

| Option | User experience | Technical correctness | Risk | Cost |
|---|---|---|---|---|
| **A. Drop the prompt and the site list; the card's menu gets "Don't show on this site", undone in setup (chosen)** | good | good | good | good |
| B. Drop them with nothing in their place (× closes the card for that page) | mixed | good | good | good |
| C. Keep a site list: the card shows automatically only on listed sites; a toolbar badge elsewhere | mixed | good | good | good |

Chosen: A. It removes a step that no longer protects anything, and it gives a one-click way to silence a site where the card is noise. Best on every axis. This rewrites PRD F1 and F3 (unknown-site bullet removed) and design state 5; Charles re-approves the changed lines.
Rejected: B leaves no fix if one site keeps showing the card. C brings back a list to maintain, which is the per-company friction Q3 removed.

## Routine choices

- **Status formula:** the extension writes Status even where Charles's `=IF(A<>"","Applied","")` formula sits, replacing it in that row. Charles: the extension can replace the formulas meant to autofill status and date. Undo writes back exactly what each cell held, formula included.
- Fixed in the plan without a question (one right answer each):
  - HTML codes are decoded.
  - On a form page, an incomplete read never replaces a complete job remembered in the same tab, and the posting's link is logged.
  - The reader runs in frames too, but only the top page draws the card.
  - The sheet diff compares formulas.
  - `extract.js` reads a small page snapshot instead of raw HTML, so the same code runs in Chrome and in Node tests.

## Verified facts

- The sheet copy's Status column holds the formula in 993 of 998 rows. Applied has no formulas. Only column C has formulas.
- Workday structured data (Salesforce, rechecked by Claude): `org: 100 Salesforce, Inc.`
- Greenhouse boards for Anthropic and Discord have no JobPosting data. The Stripe and Airbnb boards point to stripe.com and careers.airbnb.com. Airbnb has no JobPosting data, and Greenhouse's embed script creates an iframe.
- Lever's Palantir posting has structured data with `&amp;` in the title. Its /apply page has none, and no heading.
- A SmartRecruiters posting (ServiceNow) has no JSON block but mentions JobPosting (microdata).
- Node 22 has no built-in HTML reader (`DOMParser undefined`).
- Simplify 3.1.19 (installed): host permissions `*://*/*`; page scripts on every page; permissions include tabs, cookies, webRequest and webNavigation.

## Risks

- Job detection false alarms or misses on all sites: task 2 measures them on ~20 postings and ~20 ordinary pages.
- Broad site access raises the stakes of a bug. Mitigations: the only network calls go to the Sheets API, and the snapshot is small.
- The title split may miss unusual formats; those fall back to the fill-in form.
- The Workday suggestion could be wrong (GE Aerospace vs General Electric), but Charles confirms it before anything is written.

## Deferred

None.

## Open threads

None. Charles re-approved the revised PRD lines and design state 5 with PLAN.md on 2026-12-19.
