# Feature: Key event form fields fit a phone, labels above their fields
**Date:** 07/12/2026
**Status:** Implemented 07/12/2026; see `tasks/key-event-form-fields-fix-todo.html`

> **For the coding agent.** A small, contained layout fix: follow this brief as written and finish with the report in
> section 7. Each deliverable in section 6 will be checked independently on production after deployment.
>
> Project rules apply as usual: plan in `tasks/`, check in with the owner before starting, use the
> `hivecraic-frontend-design` and `mobile-screen` skills, no builds or tests run by you (ask the owner), no
> `Co-Authored-By` trailer, British English, push only when the owner says so.

## 1. Overview
The key event form (Research → GDD Data → **Events** → **Add**, `src/components/research/KeyEventsOverlay.tsx`, the
inline add/edit form) has the same two faults the GDD filters had (`gdd-filter-labels-fix-plan.md`,
`gdd-filter-dropdown-overflow-fix-plan.md`). Found while verifying the key events release, 07/12/2026.

**Measured on production** (demo account, 390 px phone emulation):

| | |
|---|---|
| Form's right edge | 361 px |
| **Event Type** `<select>` | 389 px wide, right edge at **431 px**: runs 70 px past the form and is cut off by the page |
| Longest option | "First hatched Virgin Queen from Rearing Batch" (18 options) |
| "Date" label | sits **beside** its date field, not above it |
| Date, Event Type, Notes labels | none is tied to its field (no `htmlFor`/`id`), so screen readers don't name the fields |

**Root causes:**
1. A `<select>` is as wide as its longest option unless something limits it; neither it nor its wrapper has a
   maximum width, so it overflows the `flex flex-wrap` form on a phone.
2. Each field is a `div.space-y-1` with a `<label>` (inline) and a control (inline-level); a narrow control (the date
   field) shares the line with its label.

## 2. Scope & Simplicity
* **In Scope:** the three label + field pairs of the key event form in `KeyEventsOverlay.tsx` (Date, Event Type,
  Notes (optional)).
* **Out of Scope:** the share checkbox row (already correct), the Save/Cancel buttons, the event list, the chart, any
  behaviour; other forms.
* **Existing Code Impact:** class names and `id`/`htmlFor` attributes on three wrappers, three labels and three
  controls.

## 3. Technical Design
For each of Date, Event Type and Notes (optional):
- wrapper: `className="space-y-1 max-w-full"`;
- label: `className="block text-sm text-text-secondary"` and `htmlFor` set to the control's id;
- control: add `max-w-full` to its classes and an `id` from the component's existing `useId()` (`shareId` is already
  one; add e.g. `const fieldId = useId()` and use `${fieldId}-date`, `${fieldId}-type`, `${fieldId}-notes`).

A long chosen event type is then shortened in the closed select on a phone; the open list still shows every name in
full (native behaviour). Desktop is unchanged (the select fits there).

### Database Connections (MCP Server)
None.

## 4. Edge Cases & Risks
* **Edit mode** uses the same form: the fix applies to both.
* **Dark mode:** colours unchanged (classes added only for width and display).
* **Very narrow screens (320 px):** `max-w-full` keeps every field inside the form.

## 5. Implementation Phases
1. The three wrappers, labels and controls in `KeyEventsOverlay.tsx`.
2. Docs: a line in `docs/features/key-events.md` (form fields labelled and kept inside the form on a phone).
3. Owner checks on a phone and desktop (light and dark), runs the build and tests; commit; push when the owner says so.

## 6. Deliverables and acceptance checks
Checked on production with the demo account, Research → GDD Data → Events → Add, at 390 px and 1280 px wide.

| # | Deliverable | Acceptance check |
|---|---|---|
| D1 | Event Type fits | At 390 px the select's right edge is at or inside the form's right edge; the page is not wider than 390 px. |
| D2 | Labels above | For Date, Event Type and Notes: the label's bottom edge is at or above its field's top edge, left edges aligned (within 2 px), at both widths. |
| D3 | Labels named | `getByLabel('Date')`, `getByLabel('Event Type')` and `getByLabel('Notes (optional)')` each resolve to their control. |
| D4 | Nothing else changes | Only `KeyEventsOverlay.tsx`, docs and `tasks/`; the share checkbox, Save, Cancel and the event list behave as before; no `Co-Authored-By`. |
| D5 | Docs | `docs/features/key-events.md` mentions the labelled fields. |

## 7. Report back
When done, report:
- the commit hash and files changed;
- the owner's build and test results, and the phone/desktop (light and dark) check;
- anything that differs from this brief, and why.
