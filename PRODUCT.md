# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Charles, one user (v1), a CS student applying to Summer 2027 SWE and AI-engineer internships. He keeps his own Google Sheet tracker and uses the tool from a laptop browser. Source: PRD.md.

## Product Purpose

Fills his own Google Sheet automatically from Gmail (confirmation, rejection, OA invite, interview invite emails) so he never logs by hand.

## Operating Context

The tool has no table view; the user's sheet is the view. The only UI of its own is the HUD (PRD F9): a laptop-only browser popup with a toolbar badge, plus a Status tab inside the sheet that shows the same information and also opens on a phone.

## Capabilities and Constraints

- HUD shows: on or stopped, last check, emails processed, counts of things needing the user (unmatched, skipped hand-edits, tags to confirm), and Gmail, Sheet and local model connection state.
- The HUD never edits applications and never shows email text.
- All mocks use synthetic data.
- Tech stack is not decided (Stage 3).

## Product Principles

1. Things needing Charles are visually stronger than everything else; when nothing needs him, the HUD stays quiet.
2. Color always comes with words.
3. A quiet failure must be visible (stale last-check time, red stopped state).
4. Nothing is silently changed or dropped.

## Evidence on Hand

Approved mockups: Claude Design canvas "Email tracker HUD" (https://claude.ai/artifact/Es9x3PDDRJSaZssTYogSHk): popup in three states, Status tab in two.
