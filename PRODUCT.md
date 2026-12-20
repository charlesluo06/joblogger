# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Chrome extension (popup plus an options page). Technical choices beyond that are made in Stage 3 (PLAN.md).

## Users

Charles, a CS student applying to Summer 2027 software engineering and AI-engineer internships. He logs 5-20 applications on a busy day, often in batches, moving fast from a job posting to its application form. He is the only user.

## Product Purpose

Job Logger adds a row to Charles's own Google Sheet when he applies: company, job title, today's date, status "Applied" and the link, with one click from the job posting or its application form. It exists because logging by hand is annoying enough that he skips it. Success: for 7 days every application is logged with it and no wrong row is written without his correction (PRD.md).

## Positioning

It writes into the sheet he already keeps, never a separate app, and it refuses to guess: if the company or title can't be read from the posting, it asks instead of writing a wrong row. Accuracy over automation.

## Operating Context

Used in Chrome on his laptop, mid-application, often with many tabs and a fast rhythm. The popup is glanced at for a second to confirm the right job was logged, then closed. Status changes (OA, interview, offer) happen later by hand in the sheet. The sheet has columns for company, role, status, stage dates and an "emailed" checkbox.

## Capabilities and Constraints

- One-click log; shows the logged company and title with Undo for a few seconds.
- Uses the job posting he came from when he clicks on the application form.
- Fill-in form when company or title is missing; never writes a half-empty row.
- Skips duplicates ("Already logged on MM/DD/YY").
- Asks whether an unknown site is a job posting site, without blocking the log.
- One-time setup: pick the sheet, map columns, choose the status wording.
- Plain-language errors when the sheet can't be reached; the job stays ready to retry.
- Access to his sheets only; no email access. $0. Dates as MM/DD/YY.
- Terminology: "log" (one row for one application), "job posting", "application form", "fill-in form".

## Brand Commitments

Name: Job Logger.

## Evidence on Hand

Real company and title examples from his past applications (for prototype copy): Anduril "2027 Software Engineer Intern - Connected Warfare", Rippling "Full Stack Software Engineer Intern - Summer 2027", Datadog "Software Engineering Intern (Winter)", Notion, Amazon, Microsoft. No testimonials or usage numbers exist yet.

## Product Principles

1. A wrong row is worse than no row: ask rather than guess.
2. One click in the normal case; anything extra appears only when it is needed.
3. Always show which job was logged, so a glance confirms it.
4. Touch only the mapped columns of his sheet.
