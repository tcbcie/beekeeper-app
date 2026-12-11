# Feature: Key events over several years on the GDD charts
**Date:** 11/12/2026
**Status:** Approved 11/12/2026 with the four recommendations; implemented, awaiting the owner's build, tests and checks
**Brief:** `/opt/projects/tcbcie/docs/hivecraic-key-events-multi-year-brief.md` (from the TCBC website project). Parts 1–5
are in scope. Part 6, the event-by-year dot chart, is a later, separate change.

## 1. Problem (from the brief)
Every shared key event is drawn as a full-height dashed line with a number badge. With two or more years selected:
- the chart fills with about 24 lines;
- a line does not say which curve it belongs to;
- numbers follow date order across all years, so they change when a year is ticked on or off;
- the list never puts the same event in two years side by side;
- the GDD at the event (the reason to show events on a GDD chart) is never used.

The signed-in GDD Data screen shares the overlay, so it has the same problem. Separately, the accumulation x-axis
shows almost no month labels.

## 2. Findings in the code
- `accumulationData` holds **daily** cumulative GDD per year (`{ date, dayOfYear, gdd }`, rounded to 0.1) in both
  `PublicGDDTab.tsx` and `GDDDataTab.tsx`. The GDD at an event is an exact lookup, with no new query.
- The x-axis is a category axis of 53 weekly ticks (days 1, 8, 15 …). chartjs-plugin-annotation 3.1 passes numeric
  values straight to `getPixelForValue`, so a fractional index `(dayOfYear − 1) / 7` lands on the exact day.
- Label annotations (`type: 'label'`) take `xValue`/`yValue`, so one label annotation is both the marker and its
  number badge.
- Line annotations take free `xMin/yMin/xMax/yMax`, which allows diagonal joining lines (no `scaleID`).
- All options are scriptable. `enter`/`leave`/`click` handlers that return `true` redraw the chart, so a hover guide
  needs no React re-render.
- **The month label bug:** labels are set only when a weekly tick falls on the 1st (`dayOfMonth === 1 || day === 1`).
  The same loop is copied in `PublicGDDTab.tsx`, `GDDDataTab.tsx` and `ForagingHoursTab.tsx`.
- `useKeyEvents` (in `KeyEventsOverlay.tsx`) builds names-mode lines for both `GDDDataTab` and `ForagingHoursTab`.
- Unit tests live in `tests/lib/*.test.ts` (vitest, `@/` alias). There are none yet for `key-event-annotations.ts`.

## 3. Design

### 3.1 `src/lib/key-event-annotations.ts`, the one builder
- **`numberEventTypes(events, selectedYears)`** returns `Map<type, number>`.
  - Types are sorted by their earliest day of the year across the selected years, ties by name
    (`localeCompare('en-GB', { sensitivity: 'base' })`), and numbered from 1.
  - A type has one number on screen in every year.
- **`buildEventAnnotations(events, selectedYears, chartYearOrder, options)`**, with a new `labels: 'markers'` mode
  that needs `curves: Record<year, { dayOfYear, gdd }[]>`. For each event of a selected year:
  - `x = (dayOfYear − 1) / 7`, and `gdd =` that year's point with the same `dayOfYear`. If the year has no curve,
    or the date is after the curve's last point, the event is **not drawn**.
  - **Marker:** a `label` annotation at `(x, gdd)` on scales `x`/`y`, showing the type's number. It uses the year's
    `badge` (-700) colour and white bold 14 px text (at least 5:1), and is round.
  - **Joining line:** for each type in two or more years, a 1 px line from marker to marker in year order,
    `rgba(107,114,128,0.4)`, drawn under the markers.
  - **Hover guide and tooltip:** a thin vertical line at the event, plus a label such as
    "4 · First drones seen · 19 Apr 2026 · 455 GDD". Both are hidden until the marker is hovered (desktop) or tapped
    (phone, `click`). A small closure in the builder holds which marker is active. The tooltip stays inside the chart
    area (scriptable `xAdjust` from `chartArea`).
  - **Duplicates:** markers with the same type and position are drawn once.
- **Names mode (vertical lines)** stays for `ForagingHoursTab`, which has no GDD axis. Its label becomes
  "4 First drones seen", using the same type numbers, so an event looks the same on both tabs.
- The **numbers mode** (full-height lines, stacked badges) and the embed's `eventLabelGap` plugin are no longer
  needed and are removed.
- **Shared helpers:** `eventDayOfYear()`, plus a single `eventGddOn(curve, date)` used by both the chart and the table.

### 3.2 `KeyEventsTable` (new, `src/components/research/KeyEventsTable.tsx`), embed and GDD Data
- One row per event type, in number order. One column per selected year, in the chart's year order. Each year
  header has a swatch in the year's colour, with the year in body text: text in the year colour itself would reach
  only about 5:1 for green.
- A cell reads "2 Apr · 410 GDD", or "—" when the type is missing that year. When the curve has no point for the
  date, the cell shows the date only.
- **Difference** appears only with exactly two years: "17 days later · +45 GDD", "3 days earlier · −12 GDD" or
  "Same day". It compares day of the year, and the GDD part shows only when both values exist.
- **Desktop / tablet (≥ 640 px):** a real `<table>`, with `<th scope="col">` for headers and `<th scope="row">` for
  each event name. The number badge is cell text, not only colour.
- **Phone (< 640 px), decision 6.1:** the same rows stacked, with no sideways scrolling:
  ```
  4  First drones seen
     2025   2 Apr · 410 GDD
     2026   19 Apr · 455 GDD
     17 days later · +45 GDD
  ```
- 14 px minimum text, AAA text colours, light and dark themes.

### 3.3 Embed (`PublicGDDTab.tsx`)
- Build the markers from the merged events with `curves` from `accumulationData`, and render `KeyEventsTable` in
  place of the `<ol>`. The heading "Events shared by Galway beekeepers" stays.
- When events are on: "A flat line between the same event in different years means it came at the same warmth
  (GDD), whatever the date."
- No change to the data: the view still gives type, year and date only.

### 3.4 Signed-in screens
- **`GDDDataTab`:** `useKeyEvents` gets an optional `curves` parameter. When it is given, the hook builds markers.
  The tab passes its `accumulationData`, shows `KeyEventsTable` under the chart when Events is on, and shows the
  same sentence. Decision 6.2: numbered markers here too, not names.
- **`ForagingHoursTab`:** keeps its vertical lines, labelled with number and name.
- The quick-add form and the edit/delete list in the hook's panel are unchanged.

### 3.5 Month labels, in all three charts
Label the **first weekly tick of each month**, i.e. the tick whose month differs from the previous tick's.

## 4. Edge cases
- **A deselected or failed year:** no curve, so no markers, joining lines or table column.
- **One year:** markers in place of lines, no joining lines, and the table without Difference.
- **Bad dates:** an event after today (past the current year's last point) is not drawn. It is still listed with
  its date and no GDD.
- **Type numbers:** with one year ticked off, numbers are recomputed from the types present. A type is never given
  two numbers, and no two types share one.
- **Marker overlaps:** two different types on nearly the same day and GDD will overlap. The table and the
  tap/hover tooltip still give each one.

## 5. Tests
`tests/lib/key-event-annotations.test.ts` covers:
- marker placement: x is `(dayOfYear − 1) / 7` and y is the curve's GDD;
- no marker for a missing year or a date past the curve;
- per-type numbering: stable across years, ties by name, no duplicates;
- joining lines: one per pair of consecutive years.

Written by the agent, **run by the owner**.

## 6. Decisions for the owner (recommendations in bold)
1. **On a phone, the table becomes stacked rows (section 3.2).** The `mobile-screen` contract forbids
   sideways-scrolling tables, and the brief's five columns need about 490 px. (Alternative: the brief's
   sideways-scrolling table with the first two columns fixed.)
2. **GDD Data uses numbered markers and the same table.** Names on markers along the curves would collide on any
   phone. (Alternative: name labels beside the markers, with a fallback to numbers on collision, as the brief says.
   That needs measured label widths and is more fragile.)
3. **Foraging Hours lines are labelled "4 First drones seen"**, number plus name, so they match the GDD numbers.
4. **The tooltip format is "4 · First drones seen · 19 Apr 2026 · 455 GDD"**, a plain number rather than the brief's
   ④, because circled digits stop at 20 and render unevenly across system fonts.
