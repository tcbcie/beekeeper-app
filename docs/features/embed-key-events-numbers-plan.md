# Feature: Numbered key event lines on the public research embed
**Date:** 07/12/2026
**Status:** Implemented 07/12/2026 (follow-up to `embed-key-events-plan.md`); see `tasks/embed-key-events-numbers-todo.html`

> **For the coding agent.** Follow this brief as written and finish with the report in section 7. Each deliverable in
> section 6 will be checked independently on production after deployment, the embed framed by www.tcbc.ie, with the
> 11 key events shared today.
>
> Project rules apply as usual: plan in `tasks/`, check in with the owner before starting, use the
> `hivecraic-frontend-design` and `mobile-screen` skills, no builds or tests run by you (ask the owner), no
> `Co-Authored-By` trailer, British English, push only when the owner says so.

## 1. Overview
Key events on the embed work (verified 07/12/2026), but the chart's labels are hard to read. Each event line carries
its full name as a rotated label, and seven of today's 11 events fall between 31 March and 30 May:

- at 1280 px (tcbc.ie's 760 px column) the spring labels overlap, and "First hatched Virgin Queen from Rearing Batch"
  is cut off at the top of the chart;
- at 390 px a week of the x-axis is about 4 px wide, so most labels are unreadable.

The list under the chart ("Events shared by Galway beekeepers") already gives every name and date. **The owner has
decided:** on the embed, the lines carry **numbers** instead of names, and the list carries the same numbers.

## 2. Scope & Simplicity
* **In Scope:**
  * `src/lib/key-event-annotations.ts`: an option for numbered labels (names stay the default).
  * `src/components/embed/PublicGDDTab.tsx`: use numbered labels; number the list to match.
  * Docs: `docs/features/tcbc-wordpress-research-widget.md` (the key events section).
* **Out of Scope:**
  * The signed-in Research → GDD Data chart (`KeyEventsOverlay`): keeps its name labels, unchanged.
  * Which events are shown and how they are merged (earliest per type and year), colours, the Events button, the
    view, the phenology chart.
* **Existing Code Impact:** one option in the shared helper; the embed's call and its list.

## 3. Technical Design

### 3.1 Numbering
- Number the embed's visible events **1, 2, 3 … in the order of the list**, which is by date (`event_date`
  ascending; with several years, earlier years first, as the list is sorted today). The list and the chart must use
  the same number for the same event.

### 3.2 Helper (`buildEventAnnotations`)
Add a fourth parameter `options?: { labels?: 'names' | 'numbers'; minLabelGapTicks?: number }`.
- `labels: 'names'` (default): exactly today's behaviour (the app calls it without options).
- `labels: 'numbers'`:
  - every event gets its own dashed line (no `borderWidth: 0` for a second event on the same week), in its year's
    colour;
  - label `content` = its number as a string, `rotation: 0`, `position: 'start'` (top of the chart), bold 13 px
    white text on the year colour, padding about 3 px × 5 px, rounded (`borderRadius: 4`);
  - **stacking, so no two numbers overlap:** walk the events in number order and give each label the lowest row
    whose previous label is at least `minLabelGapTicks` ticks to its left (rows 0, 1, 2 …); `yAdjust = row * 22`
    (px, downwards); no `xAdjust`. `minLabelGapTicks` defaults to 3.
- Ticks are weeks (index = day 1, 8, 15 … as today).

### 3.3 Embed (`PublicGDDTab`)
- Call `buildEventAnnotations(visibleEvents, …, { labels: 'numbers', minLabelGapTicks })`.
- `minLabelGapTicks` = the number of weekly ticks a 26 px badge needs at the chart's current width:
  `Math.max(1, Math.ceil(26 / pxPerTick))`, where `pxPerTick` = the chart area's width ÷ the number of x ticks
  (read from the Chart.js instance's `chartArea.width` and the label count, or from the canvas width minus the two
  y-axes; recompute on resize). At 390 px this is about 7 ticks, at the 760 px column about 3.
- **List:** change the `<ul>` to an `<ol>`; replace each item's colour dot with a badge holding the event's number
  (same year colour and white bold text as the chart's label, at least 24 px wide, `aria-hidden="true"`, since the
  `<ol>` already gives screen readers the number). Name and date unchanged.
- The heading and the rest of the list stay as they are.

### Database Connections (MCP Server)
None.

## 4. Edge Cases & Risks
* **Two events on the same day** (today: First drones seen and First Swarm, 19 April): two lines on the same week and
  two numbers, stacked in different rows.
* **Many events in a short time:** more rows; the chart's height does not change, the badges stack downwards inside it.
  With today's 11 events the spring cluster needs about 5–7 rows at 390 px; that is accepted.
* **One event:** one line, number 1.
* **Year colours:** unchanged, from the chart's year order.

## 5. Implementation Phases
1. Helper option (3.2), default unchanged; check the app's chart still shows names.
2. Embed: numbered labels with the computed gap; numbered list (3.3).
3. Docs.
4. Owner checks on a phone and desktop (light and dark) with Events on, runs the build and tests; commit; push when the
   owner says so.

## 6. Deliverables and acceptance checks
Checked on production, embed framed by www.tcbc.ie, Events on, at 1280 px and 390 px wide, with today's shared events.

| # | Deliverable | Acceptance check |
|---|---|---|
| D1 | Numbered lines | 11 dashed lines (one per list entry), each with a number label; no event names on the chart. |
| D2 | No overlap | No two number labels overlap, at both widths (label boxes from Chart.js, or visually in a screenshot). |
| D3 | Numbered list | The list is an `<ol>` of 11 items in date order; each shows a number badge (≥ 24 px wide, year colour), name and date; badge *n* matches line *n* (e.g. 6 = First Swarm, 19 April 2026). |
| D4 | App unchanged | Research → GDD Data with Events on still shows name labels as before. |
| D5 | Nothing else changes | The commit touches only the helper, `PublicGDDTab.tsx`, docs and `tasks/`; no `Co-Authored-By`. |
| D6 | Docs | The embed doc describes numbered lines and the numbered list. |

## 7. Report back
When done, report:
- the commit hash and files changed;
- the owner's build and test results, and the phone/desktop (light and dark) check with Events on;
- anything that differs from this brief, and why.
