# Feature: Research embed sized to its content on tcbc.ie
**Date:** 06/12/2026
**Status:** Approved for implementation (handover brief)

> **Update (06/12/2026):** the page size is now **15**, not 25 (`embed-table-page-size-15-plan.md`). Inside tcbc.ie's
> 760 px column the embed shows the phone cards on desktop too, so 25 records were still about 3,800–4,000 px tall.
> Where this brief says 25 below, read 15; the paging logic and its reset (`b72ada32`) are unchanged.

> **For the coding agent.** A small, contained change to the public research embed. Follow this brief as written and
> finish with the report in section 7. Each deliverable in section 6 will be checked independently on production
> after deployment.
>
> Project rules apply as usual: plan in `tasks/`, check in with the owner before starting, use the
> `hivecraic-frontend-design` and `mobile-screen` skills, no builds or tests run by you (ask the owner), no
> `Co-Authored-By` trailer, British English, push only when the owner says so.

## 1. Overview
tcbc.ie shows the public research embed (`https://www.hivecraic.com/embed/research/galway`) on its page
"Phenological clock and growing degree days" and is moving it to the top of that page. Today tcbc.ie gives the
iframe a fixed height of 600 px, so on a phone the embed scrolls inside the page.

tcbc.ie will now size the iframe to the height the embed already reports. `IframeHeightReporter` (embed layout) posts
`{ type: 'hivecraic:embed:resize', height }` to the parent on load and on every size change; this was confirmed on
production (06/12/2026, from www.tcbc.ie):

| View | 1280 px wide | 390 px wide (phone) |
|---|---|---|
| Chart (default) | 630 px | 922 px |
| **Table** | **10,735 px** | **10,897 px** |

**The problem to solve here:** the embed's Table view lists every record at once (all rows on desktop, all cards on a
phone). Once the iframe follows the reported height, one tap on "Table" would make the tcbc.ie page more than 10,000
px longer, and it grows with every new shared record.

**The fix:** the embed's Table view shows records in pages of 25, with a "Show more" button, so its height stays
reasonable however many records exist. The height message itself does not change.

## 2. Scope & Simplicity
* **In Scope:**
  * `src/components/embed/PublicGDDTab.tsx`, Table view only: show the first 25 of `filteredRecords` (desktop table
    and phone cards alike), a "Showing N of M records" line, and a "Show 25 more" button while records remain. Any
    change to the filters (years, vegetation, period) or switching view goes back to the first 25.
  * The height message (`IframeHeightReporter`): **unchanged** in shape and timing; documented as a contract that
    tcbc.ie relies on.
  * Docs: `docs/features/tcbc-wordpress-research-widget.md`.
* **Out of Scope:**
  * The signed-in Research → GDD Data tab (`GDDDataTab.tsx`): unchanged.
  * Chart and Phenology views, the filters, the data, the framing rules in `next.config.ts`.
  * The message's `targetOrigin` stays `'*'` (the height is not sensitive; tcbc.ie checks the sender's origin).
* **Existing Code Impact:** one state value and a slice in the Table view of `PublicGDDTab`; docs.

## 3. Technical Design
### Architecture
- In `PublicGDDTab`: `const PAGE_SIZE = 25`; `const [visible, setVisible] = useState(PAGE_SIZE)`.
  Render `filteredRecords.slice(0, visible)` in both the desktop table and the phone cards.
  Reset `visible` to `PAGE_SIZE` when the selected years, vegetation, period or view mode change (in the handlers
  that change them, or in an effect keyed on them).
- Under the records, while `visible < filteredRecords.length`:
  - a line "Showing {visible} of {filteredRecords.length} records";
  - a button **"Show 25 more"** (`setVisible(v => v + PAGE_SIZE)`), styled like the embed's other secondary buttons,
    at least 44 px tall (most users are 50+ and on a phone).
  When everything is shown, show "Showing all {n} records" (or nothing) and no button.
- The reporter already observes the wrapper with `ResizeObserver`, so each "Show 25 more" reports the new height
  without further work.

**Height contract (document it; do not change it):**
- message: `{ type: 'hivecraic:embed:resize', height: <integer px> }`, posted with `window.parent.postMessage(…, '*')`;
- sent on mount, on `load`, and whenever the content wrapper's height changes (up **or down**: switching from Table
  back to Chart must report the smaller height);
- `height` is the content wrapper's height, never the viewport's, so it can shrink.

### Database Connections (MCP Server)
None.

## 4. Edge Cases & Risks
* **Fewer than 25 records** (e.g. one plant filtered): no button, no "Showing …" line needed.
* **Filters change while expanded:** back to 25, so the frame shrinks instead of staying very tall.
* **Feedback loop:** none: the reported height is the content's, independent of the iframe's own height.
* **Other hosts:** the old WordPress snippet used a fixed height; paging only makes the embed shorter there too.

## 5. Implementation Phases
1. Table paging in `PublicGDDTab` (desktop table and phone cards), reset on filter or view change.
2. Docs: in `tcbc-wordpress-research-widget.md`, replace "The iframe is intentionally fixed-height (no
   auto-resize) …" with the height contract above and a note that tcbc.ie sizes the frame from it (since December
   2026); mention the 25-record pages.
3. Owner checks on a phone and desktop (light and dark), runs the build and tests; commit; push when the owner says so.

## 6. Deliverables and acceptance checks
Checked on production after deployment, in a browser at 1280 px and 390 px wide, with the embed framed by
www.tcbc.ie (messages captured in the parent page) and opened directly.

| # | Deliverable | Acceptance check |
|---|---|---|
| D1 | Height message unchanged | The parent receives `{ type: 'hivecraic:embed:resize', height }` from origin `https://www.hivecraic.com` on load; switching Chart → Table → Chart reports a larger, then a **smaller** height. |
| D2 | Table view paged | With all records, the Table view shows exactly 25 (rows on desktop, cards on a phone), "Showing 25 of M records" and a "Show 25 more" button at least 44 px tall. |
| D3 | Reasonable height | The reported height of the Table view with the first 25 records is at most 4,200 px at 390 px wide and at most 2,500 px at 1280 px. (Raised from 4,000 px by the owner, 06/12/2026: production measured 4,003 px with 76 records, against 10,930 px unpaged.) |
| D4 | Show more works | Each tap adds 25 (or the rest); the button disappears when all are shown; a larger height is reported each time. |
| D5 | Reset | Changing a filter or switching view returns to the first 25 records. |
| D6 | Nothing else changes | The commit touches only `PublicGDDTab.tsx` and docs (and `tasks/`); the signed-in Research tab, Chart and Phenology views are unchanged. |
| D7 | Docs | `tcbc-wordpress-research-widget.md` documents the height contract and the paging; the "intentionally fixed-height" sentence is gone. |

## 7. Report back
When done, report:
- the commit hash(es) and files changed;
- the owner's build and test results, and the phone/desktop (light and dark) check;
- anything that differs from this brief, and why.
