# Feature: GDD filter dropdowns stay inside the filter panel
**Date:** 06/12/2026
**Status:** Approved for implementation (handover brief)

> **For the coding agent.** A small, contained layout fix: follow this brief as written and finish with the report in
> section 7. Each deliverable in section 6 will be checked independently on production after deployment.
>
> Project rules apply as usual: plan in `tasks/`, check in with the owner before starting, use the
> `hivecraic-frontend-design` and `mobile-screen` skills (UI work on a phone screen), no builds or tests run by you
> (ask the owner), no `Co-Authored-By` trailer, British English, push only when the owner says so.

## 1. Overview
In the GDD filters (Research → GDD Data, and the public research embed at `/embed/research/<region>`), the
"Vegetation" dropdown is wider than a phone screen. It runs past the right edge of the filter panel, and the whole page
becomes wider than the screen, so it can be dragged sideways. Found while checking the label fix
(`gdd-filter-labels-fix-plan.md`) on production, 06/12/2026.

**Measured on production** (`/embed/research/galway`, Phenology view, 390 px phone emulation):

| | Width / position |
|---|---|
| Filter row (`div.flex.flex-wrap.gap-4`) | 332 px wide |
| Vegetation `<select>` and its wrapper `div.space-y-1.5` | 405 px wide |
| Select's right edge | 434 px, against the panel's right edge at 378 px |
| Page width (`innerWidth`) | 434 px instead of 390 px: the page scrolls sideways |
| Longest option | "Common Honeysuckle (Lonicera periclymenum)" (38 options) |

At 1280 px the same select is also 405 px wide, which fits, so desktop looks fine.

**Root cause:** a `<select>` is as wide as its longest option unless something limits it. Neither the select nor its
wrapper has a maximum width. The wrapper is a flex item, so its minimum width is its content's width
(`min-width: auto`), and it cannot shrink below 405 px to fit the 332 px row. Nothing wraps or clips it, so it pushes
past the panel and widens the page.

Fix it at the root: limit the wrapper and the select to the width of the row.

## 2. Scope & Simplicity
* **In Scope:** the dropdown filters in exactly two files:
  * `src/components/research/GDDDataTab.tsx`: "Vegetation" (~line 968) and "Apiary" (~984). The apiary dropdown has
    the same classes, and a user's apiary or plant names can be just as long.
  * `src/components/embed/PublicGDDTab.tsx`: "Vegetation" (~662)
* **Out of Scope:**
  * The chip groups (Years (compare), Period), which already wrap.
  * Option text (no shortening of plant names), filter behaviour, labels, spacing between filters, colours, the chart.
  * Other screens with selects.
* **Existing Code Impact:** class changes on three wrapper `div`s and three `<select>`s; nothing else.

## 3. Technical Design
### Architecture
For each of the three dropdown filters:
- add `max-w-full` to the wrapper: `<div className="space-y-1.5 max-w-full">`. A definite maximum width caps the flex
  item's automatic minimum width, so the wrapper can be no wider than the filter row;
- add `max-w-full` to the `<select>`'s classes, so the select can be no wider than its wrapper.

Nothing else changes. When the longest option fits (desktop), the select keeps its current width. When it doesn't
(phone), the select is as wide as the row, and the browser shortens the text of the chosen option inside the box. The
open list of options is drawn by the phone itself at full width, so every name can still be read and chosen.

The visible result on a phone: the dropdown ends at the panel's padding on the right, like the chip rows, and the page
no longer scrolls sideways.

### Database Connections (MCP Server)
None.

## 4. Edge Cases & Risks
* **Short lists:** a select whose options are all short keeps its narrower width; `max-w-full` only sets an upper limit.
* **Selected long name:** the box shows as much of the name as fits; the full name is in the open list. Accepted.
* **Desktop:** at 1280 px the row is 1191 px wide, so nothing changes there.
* **Touch target:** `min-h-12` (48 px) is unchanged.
* **Embed:** `/embed/research/galway` is public and may be framed by other sites at any width; the fix makes it fit
  narrow frames too.

## 5. Implementation Phases
1. `GDDDataTab.tsx`: `max-w-full` on the Vegetation and Apiary wrappers and selects.
2. `PublicGDDTab.tsx`: the same for Vegetation.
3. Update `docs/features/gdd-data.md` (filters: dropdowns fit the screen, long names are shortened in the closed box).
4. Owner checks on a phone and desktop (light and dark), runs the build and tests; commit; push when the owner says so.

## 6. Deliverables and acceptance checks
Checked on production after deployment, in a browser at 1280 px and at 390 px wide (phone), with the Phenology chart
selected (where the filters show). Research → GDD Data is checked signed in with the demo account.

| # | Deliverable | Acceptance check |
|---|---|---|
| D1 | Embed `/embed/research/galway`: Vegetation fits | At 390 px the select's right edge is at or left of the filter row's right edge, and `document.documentElement.scrollWidth` equals the viewport width (390): no sideways scrolling. |
| D2 | Research → GDD Data: Vegetation and Apiary fit | Same check as D1 for both selects, at 390 px. |
| D3 | Desktop unchanged | At 1280 px each select has the same width as before the change (embed Vegetation: 405 px with the current options). |
| D4 | Options intact | Every option is still in each select, with its full text, and choosing one filters as before. |
| D5 | Nothing else changes | The commit touches only the two components and the docs (plus this brief and the task file); labels, chips, spacing and the chart are unchanged, and the label fix (labels above, `htmlFor`, `role="group"`) still passes. |
| D6 | Docs | `docs/features/gdd-data.md` says the dropdowns fit the screen and long names are shortened in the closed box. |

## 7. Report back
When done, report:
- the commit hash(es) and the files changed;
- the owner's build and test results, and the phone/desktop (light and dark) check;
- anything that differs from this brief, and why.
