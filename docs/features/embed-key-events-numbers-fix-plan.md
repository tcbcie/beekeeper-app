# Feature: Numbered key event labels all visible and readable
**Date:** 07/12/2026
**Status:** Implemented 07/12/2026 (fix to `embed-key-events-numbers-plan.md`); see `tasks/embed-key-events-numbers-fix-todo.html`

> **For the coding agent.** A small fix in one file: follow this brief as written and finish with the report in
> section 7. Each deliverable in section 6 will be checked independently on production after deployment, the embed
> framed by www.tcbc.ie, Events on, with the 11 key events shared today.
>
> Project rules apply as usual: plan in `tasks/`, check in with the owner before starting, use the
> `hivecraic-frontend-design` and `mobile-screen` skills, no builds or tests run by you (ask the owner), no
> `Co-Authored-By` trailer, British English, push only when the owner says so.

## 1. Overview
`388613c7` implemented `embed-key-events-numbers-plan.md` as written, and verification on production (07/12/2026)
found two faults:

1. **Most numbers are hidden.** Only 1, 3, 7, 9 and 10 show at 1280 px and only 1, 3 and 10 at 390 px. The brief
   (our mistake, not the implementation's) said `position: 'start'` puts a label at the top of the chart; for these
   vertical lines `'start'` is the **bottom** (where the old name labels sat too). Row 0 therefore sits on the x-axis
   and every further row (`yAdjust = row * 22`, downwards) lands below the chart area, where it is not drawn.
2. **The badges' contrast is too low.** White 14 px bold on the year colours: green-600 **3.30:1**, orange-600
   **3.56:1** (today's 2026 colour), pink-600 4.60:1. 14 px bold is not large text, so WCAG AA needs 4.5:1.

The list under the chart is correct (an `<ol>` of 11, badge *n* = line *n*) and stays as it is apart from its badge
colour.

## 2. Scope & Simplicity
* **In Scope:** `src/lib/key-event-annotations.ts` (numbered labels' position and badge colour, the colour helper the
  list uses); docs: the key events section of `docs/features/tcbc-wordpress-research-widget.md`.
* **Out of Scope:** the lines' own colour and dash (they stay the -600 year colours, matching the chart's year lines),
  the name labels (`labels: 'names'`, the app), the row algorithm and the gap measurement, the list's structure.
* **Existing Code Impact:** a few values in the helper; `PublicGDDTab.tsx` only if the list's badge colour call changes.

## 3. Technical Design
### 3.1 Labels at the top, stacking downwards
In `buildNumberedAnnotations`: label `position: 'end'` (the top of the chart area) and keep `yAdjust = row * 22`
(downwards), so row 0 sits just under the top edge and further rows below it, all inside the chart area.
Check in the browser that row 0 is not clipped at the top; if it is, add a small fixed offset (`yAdjust = 4 + row * 22`).

### 3.2 Badge colours with enough contrast
Add a `-700` shade per year colour, used **only** for the numbered badges (chart label `backgroundColor`) and the
list's badges (`eventYearColour`, or a new `eventBadgeColour` if `eventYearColour` is used elsewhere for lines):

| Year colour | Line (unchanged, -600) | Badge (new, -700) | White text contrast |
|---|---|---|---|
| green | rgb(22, 163, 74) | rgb(21, 128, 61) | 5.02:1 |
| orange | rgb(234, 88, 12) | rgb(194, 65, 12) | 5.18:1 |
| blue | rgb(37, 99, 235) | rgb(29, 78, 216) | 6.70:1 |
| purple | rgb(147, 51, 234) | rgb(126, 34, 206) | 6.98:1 |
| pink | rgb(219, 39, 119) | rgb(190, 24, 93) | 6.04:1 |

### Database Connections (MCP Server)
None.

## 4. Edge Cases & Risks
* **Many rows on a phone:** with today's events the spring cluster needs about 5–7 rows at 390 px (accepted in the
  first brief); from the top they now run down into the chart, over the year lines, which is visible and readable.
* **Badge on a dashed line:** the label sits on its own line, as before.
* **Dark mode:** the badges are white on a solid colour, so they read the same.

## 5. Implementation Phases
1. Label position (3.1); check rows stay inside the chart at 390 and 1280 px.
2. Badge colours (3.2) for chart labels and list badges.
3. Docs.
4. Owner checks on a phone and desktop (light and dark) with Events on, runs the build and tests; commit; push when the
   owner says so.

## 6. Deliverables and acceptance checks
Checked on production, embed framed by www.tcbc.ie, Events on, at 1280 px and 390 px wide.

| # | Deliverable | Acceptance check |
|---|---|---|
| D1 | All numbers visible | All 11 numbers (1–11) are drawn inside the chart area at both widths (screenshot of the chart). |
| D2 | No overlap | No two number badges overlap at either width. |
| D3 | Contrast | Chart badges and list badges use the -700 colours; white text on them is at least 4.5:1 (today's 2026 badges: rgb(194, 65, 12), 5.18:1). |
| D4 | Lines unchanged | The dashed lines keep the -600 year colours. |
| D5 | List unchanged otherwise | `<ol>` of 11 in date order, badge *n* = line *n* (6 = First Swarm, 19 April 2026). |
| D6 | Nothing else changes | Only the helper (and `PublicGDDTab.tsx` if needed), docs and `tasks/`; the app's name labels unchanged; no `Co-Authored-By`. |

## 7. Report back
When done, report:
- the commit hash and files changed;
- the owner's build and test results, and the phone/desktop (light and dark) check with Events on;
- anything that differs from this brief, and why.
