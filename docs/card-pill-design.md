# Card design: pill first, grow on hover

The Job Logger card no longer opens full size when a job page loads. It appears as a small **pill** in the top-left corner, for example **Log · Palantir**, which shows that it found the job and can log it. It **grows** into the **full card** when the pointer rests on it, using a morph animation, and shrinks back when the pointer leaves. If one click won't be enough, the pill shows an amber dot. Other states also stay as pills: after logging (with Undo in the pill), on a job already in the sheet, and when a save failed. Prototype: [card-pill-visual.html](card-pill-visual.html). Decided in a grill-with-ui session on 2026-12-20. The same day Charles also dropped the 7-day trial (PLAN task 9): the extension will keep improving over time instead.

## Terms

- **pill**: the small rounded card shape, the logo plus a few words, about 40px tall. *Avoid:* badge, chip, bubble.
- **full card**: the card as it is today, with the row preview and the Log this job button (or the fill-in form). *Avoid:* panel, popup.
- **grow**: the animated change from pill to full card. **Shrink** is the reverse. *Avoid:* expand, open.
- **needs-input pill**: the pill with an amber dot, shown when one click won't be enough (a missing field, or a company to check). *Avoid:* warning pill, error pill.

## Why

In Charles's words: "it still gets in the way once a job page loads up". He wants it to "just shrink and have it visible that we are able to log it and it grows when we hover, better UX animations tho on this." Today the full card opens on every job posting and form, and it only shrinks to a pill after a log.

## Locked decisions

### Q3. When the card needs input: a needs-input pill, not the full card

When a page is missing the title or company, or a Workday company needs confirming once, the card stays a pill. The pill gets an amber dot and says what is needed: **Add title · Palantir**, **Add company**, **Add company and title**, **Check company · NVIDIA**. Hovering grows it straight into the fill-in form with the missing field highlighted.

| Option | UX | Correctness | Risk | Cost |
|---|---|---|---|---|
| A. Same pill as always; you find out on hover | poor | good | mixed | good |
| **B. Needs-input pill with amber dot and words** | **good** | **good** | **good** | **good** |
| C. Opens full size only in those cases | mixed | good | good | good |

- **A lost** because you'd only find out that one click isn't enough after hovering, which is a surprise.
- **C lost** because the pages that need input (Workday forms) are exactly where a big card in the way hurts most.
- **B's trade-off:** an amber dot is easier to overlook than a full card when moving fast. That's acceptable because nothing is ever written without a click either way.

### Q5. Undo lives in the pill after logging

After you click Log the pointer is still on the card, so the full card stays while you're there. Once you leave, it shrinks right away even if the Undo time isn't over. The pill then reads **Logged · Undo 5s**, with the countdown. Undo is its own clearly separated button inside the pill, and clicking it undoes the log. When the 10 seconds are over (raised from 7 on 2026-12-20, once the card shrank out of the way), the pill settles to **Logged · row 49** with a green check.

| Option | UX | Correctness | Risk | Cost |
|---|---|---|---|---|
| A. Full card stays until Undo time is over, then shrinks | mixed | good | good | good |
| **B. Shrinks on leave; pill shows Logged · Undo Ns** | **good** | **good** | **mixed** | **good** |

- **A lost** because it keeps a big card on screen for 7 seconds after you're done, the exact problem this change fixes.
- **B's weakest axis is risk:** a small Undo target near the page's own menu could be clicked by accident. To reduce that, Undo is a separate button inside the pill, with its own focus ring and spacing, and the existing safety stays: Undo refuses if you edited the row afterwards.

## Routine choices

- **Q1. What the pill says before logging:** logo + **Log · <Company>**. The company is cut with an ellipsis at about 22 characters. The title is left out so the pill stays narrow; you can check it on hover.
- **Q2. When it grows and shrinks:** it grows after the pointer rests on it for about 150 ms, and also on click or keyboard focus (Tab). It shrinks about 400 ms after the pointer leaves. It never shrinks while a field in the fill-in form has focus or while a log or Undo is in progress. Escape shrinks it.
- **Q4. Animation, a morph:** the pill's box stretches into the full card in about 220 ms with an ease-out. The card's content fades in once the shape has settled. Shrinking is the reverse and a bit faster (about 160 ms). Frame mechanics: to grow, the frame on the page first takes the full card's size (invisible to you), then the card animates inside it. To shrink, the card animates first and the frame shrinks after the animation ends, so the page underneath is clickable again. The full card's height is measured before animating to it. With "reduce motion" turned on in the system settings, it switches instantly.
- **Q6. Job already in the sheet:** a calm grey pill **Already in row 31**. Hovering shows the old row (today's "You already logged this one" card).
- **Q7. Save failed:** a red-dot pill **Not saved · Retry** that stays until the job is saved. Retry works from the pill, and hovering shows the full reason (signed out, offline, sheet access lost).
- **Q8. While the page is still being read:** nothing shows. The pill appears once the job is found, with its entry animation. No "Reading…" placeholder on the page. If no job is found, nothing appears, as today.

## Unchanged (not asked)

- The toolbar popup is still the full card. It has no pill state.
- The card's menu (move to the other side, Don't show on this site) is in the grown card.
- The card still sits top-left by default and can be moved to the right. The pill grows from the corner it sits in.

## Verified facts

- Today the card opens full size on postings and forms and shrinks to a pill only when it's done: `pillText()` in `extension/card.js` covers only logged, duplicate and undone.
- The page frame is resized by messages from the card (`size` with height and width in `extension/reader.js`), and the width is limited to 60–372 px. Growing and shrinking must order the frame resize and the animation as described in Q4.
- The existing slide-in animation already respects `prefers-reduced-motion` (`extension/card.css`).

## Risks

- **Hover over a pill near the page's own menu** could grow it by accident. The 150 ms rest delay is the guard; if it still happens, the delay can be raised.
- **Frame and animation out of step:** if the frame shrinks before the card's shrink animation ends, the card gets clipped. If it stays big, it blocks clicks on the page. Shrink the frame only after `transitionend`, with a timeout fallback.
- **The amber dot can be overlooked.** Nothing is written without a click, so the worst case is a job not logged, never a wrong row.

## Deferred

None.

## Open threads

None. The 7-day trial is dropped: PLAN task 9, the README's trial section and `docs/trial.md` need updating to match. The counters stay as plain usage counts.
