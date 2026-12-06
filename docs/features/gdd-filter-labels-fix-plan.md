# Feature: GDD filter labels above their controls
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
"Vegetation" and "Apiary" labels sit **beside** their dropdowns instead of above them, and the dropdown's border and
focus ring run into the end of the label (reported by the owner with a screenshot, 06/12/2026).

**Root cause:** each filter is a `div.space-y-1.5` holding a `<label>` and a control. `<label>` is an inline element.
When the control is a `<select>` (also inline-level), the two share a line, so the label sits to the left of the
select, and `space-y-1.5` adds a top margin to the select that pushes it out of line with the label. "Years
(compare)" and "Period" look right only because their chips are wrapped in a block `<div>`.

Fix it at the root: make the labels block-level, and connect each label to its control so screen readers name it.

## 2. Scope & Simplicity
* **In Scope:** the filter labels in exactly two files:
  * `src/components/research/GDDDataTab.tsx`: "Years (compare)" (~line 948), "Vegetation" (~968), "Apiary" (~983),
    "Period" (~999)
  * `src/components/embed/PublicGDDTab.tsx`: "Years (compare)" (~641), "Vegetation" (~662), "Period" (~678)
* **Out of Scope:**
  * Other screens that use the same label classes (rearing team, batches, nuc reports and inspections, breeder range,
    queen tracking): several of those are deliberately inline ("From:", "Date:") and are not part of this report.
  * Any change to filter behaviour, options, chips, spacing between filters, colours or the chart.
* **Existing Code Impact:** class and attribute changes on the seven labels and the controls they name; nothing else.

## 3. Technical Design
### Architecture
For the two **dropdowns** (Vegetation, Apiary in `GDDDataTab`; Vegetation in `PublicGDDTab`):
- add `block` to the label's classes: `className="block text-sm text-text-secondary"`;
- give each `<select>` an `id` from React's `useId()` (one call per component, suffixed, e.g. `${id}-vegetation`) and
  set `htmlFor` on its label to that id.

For the two **chip groups** (Years (compare), Period), which have no single form control to label:
- replace the `<label>` with `<span id={…} className="block text-sm text-text-secondary">` (same text);
- add `role="group"` and `aria-labelledby={that id}` to the `div` that holds the chips.
  (A `<label>` that names no control is invalid and is read out as nothing.)

The visible result: every filter shows its label on its own line above the control, aligned with the control's left
edge, at the same size and colour as now.

### Database Connections (MCP Server)
None.

## 4. Edge Cases & Risks
* **Ids:** `useId()` returns ids with colons; they are valid for `id`/`htmlFor`/`aria-labelledby` (do not use them in
  CSS selectors). Both components can be on one page without clashing.
* **Dark mode:** classes unchanged apart from `block`, so colours stay as they are.
* **Embed:** `/embed/research/galway` is public and may be framed by other sites; the fix only changes layout inside
  the filter panel.
* **Wrapping:** the `flex flex-wrap gap-4` row is unchanged, so filters still wrap on a phone.

## 5. Implementation Phases
1. `GDDDataTab.tsx`: two dropdown labels (block + `htmlFor`/`id`), two chip-group headings (span + `role="group"`).
2. `PublicGDDTab.tsx`: the same for its dropdown and two chip groups.
3. Update `docs/features/gdd-data.md` (filters: labels above controls, labelled for screen readers) and add a line to
   `docs/features/research-screens-batch42-plan.md` only if it describes the filter markup.
4. Owner checks on a phone and desktop (light and dark), runs the build and tests; commit; push when the owner says so.

## 6. Deliverables and acceptance checks
Checked on production after deployment, in a browser at 1280 px and at 390 px wide (phone), signed in with the demo
account for the Research screen.

| # | Deliverable | Acceptance check |
|---|---|---|
| D1 | Research → GDD Data: "Vegetation" and "Apiary" above their dropdowns | For each: the label's bottom edge is at or above the select's top edge, and their left edges line up (within 2 px), at both widths. No overlap between label and select boxes. |
| D2 | Public embed `/embed/research/galway`: "Vegetation" above its dropdown | Same check as D1, at both widths. |
| D3 | Dropdowns named by their labels | In both places, `getByLabel('Vegetation')` (and `getByLabel('Apiary')` in Research) resolves to the `<select>`. |
| D4 | Chip groups named | In both places, `getByRole('group', { name: 'Years (compare)' })` and, when the Period chips are shown, `getByRole('group', { name: 'Period' })` each resolve to the chip container. No `<label>` element without a control remains in the filter panel. |
| D5 | Nothing else changes | The commit touches only the two components and the docs; filter options, chips, selections and the chart behave as before; labels keep their size and colour. |
| D6 | Docs | `docs/features/gdd-data.md` mentions the labelled filters. |

## 7. Report back
When done, report:
- the commit hash(es) and the files changed;
- the owner's build and test results, and the phone/desktop (light and dark) check;
- anything that differs from this brief, and why.
