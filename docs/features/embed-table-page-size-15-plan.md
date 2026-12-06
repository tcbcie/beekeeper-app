# Feature: Research embed table in pages of 15
**Date:** 06/12/2026
**Status:** Approved for implementation (handover brief, follow-up to `embed-auto-height-plan.md`)

> **For the coding agent.** A one-constant change plus texts and docs. Follow this brief as written and finish with
> the report in section 7. Each deliverable in section 6 will be checked independently on production after
> deployment, framed by www.tcbc.ie.
>
> Project rules apply as usual: plan in `tasks/`, check in with the owner before starting, use the
> `hivecraic-frontend-design` and `mobile-screen` skills, no builds or tests run by you (ask the owner), no
> `Co-Authored-By` trailer, British English, push only when the owner says so.

## 1. Overview
`embed-auto-height-plan.md` was verified on production (06/12/2026), framed by www.tcbc.ie. Paging works, but with 25
records the Table view is still taller than intended:

| Width of the tcbc.ie page | Reported height, first 25 records | Limit in the brief |
|---|---|---|
| 1280 px | 3,829 px | 2,500 px |
| 390 px (phone) | 4,023 px | 4,000 px |

**Why:** tcbc.ie's text column is 760 px wide, just under the `md` breakpoint (768 px), so inside tcbc.ie the embed
shows the **phone cards** on desktop too, not the table rows; a card is about 150 px tall. The 2,500 px limit
assumed table rows. The owner has decided: **pages of 15** instead of 25.

The second finding of that check, the page count not going back when a view or filter was chosen again, is already
fixed in `b72ada32`; it must stay fixed (D4).

## 2. Scope & Simplicity
* **In Scope:** `src/components/embed/PublicGDDTab.tsx`: `TABLE_PAGE_SIZE = 15` and the button text from the constant
  ("Show 15 more"; no hard-coded number left). Docs: `docs/features/tcbc-wordpress-research-widget.md` (the paging
  section: 15, and its heading), a note in `embed-auto-height-plan.md` that the page size is now 15 (this brief).
* **Out of Scope:** the paging logic and its reset (`b72ada32`), the height message, the layout of cards and rows,
  the breakpoint, the signed-in Research tab, Chart and Phenology views.
* **Existing Code Impact:** one constant and one string.

## 3. Technical Design
- `const TABLE_PAGE_SIZE = 15`.
- Button: `` `Show ${TABLE_PAGE_SIZE} more` `` (so the text follows the constant); when fewer than 15 remain it may
  keep saying "Show 15 more" (it shows the rest), as today.
- Status line unchanged in form: "Showing 15 of M records" / "Showing all M records".

### Database Connections (MCP Server)
None.

## 4. Edge Cases & Risks
* **Between 16 and 25 records** (e.g. one year filtered): now paged where it was not before; expected.
* **Fewer than 16 records:** no status line or button, as before.

## 5. Implementation Phases
1. Constant and button text in `PublicGDDTab.tsx`.
2. Docs as in section 2.
3. Owner checks on a phone and desktop, runs the build and tests; commit; push when the owner says so.

## 6. Deliverables and acceptance checks
Checked on production in a browser at 1280 px and 390 px wide, with the embed framed by www.tcbc.ie (height messages
captured in the parent page).

| # | Deliverable | Acceptance check |
|---|---|---|
| D1 | Pages of 15 | The Table view shows exactly 15 records, "Showing 15 of M records" and a "Show 15 more" button (at least 44 px tall). |
| D2 | Height | The reported height of the Table view with the first 15 records is at most 2,800 px at both widths. (Raised from 2,600 px by the owner, 06/12/2026, before implementation: production at 390 px gives about 137 px a card plus 578 px for the rest, so about 2,633 px for 15.) |
| D3 | Show more | Each tap adds 15 (or the rest); the height reported grows each time; at the end "Showing all M records" and no button. |
| D4 | Reset still works | After expanding: choosing one plant and then "All vegetation" again shows 15; switching Chart → Table shows 15. |
| D5 | Height message unchanged | Messages `{ type: 'hivecraic:embed:resize', height }` from `https://www.hivecraic.com`; Table → Chart reports the smaller height again. |
| D6 | Nothing else changes | The commit touches only `PublicGDDTab.tsx`, docs and `tasks/`; no `Co-Authored-By`. |
| D7 | Docs | `tcbc-wordpress-research-widget.md` says 15 throughout its paging section; no "25" left there. |

## 7. Report back
When done, report:
- the commit hash and files changed;
- the owner's build and test results, and the phone/desktop check;
- anything that differs from this brief, and why.
