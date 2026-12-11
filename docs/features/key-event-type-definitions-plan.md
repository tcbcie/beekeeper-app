# Feature: Show key event type definitions in the form
**Date:** 11/12/2026
**Status:** Approved 11/12/2026 with all four recommendations; implemented (see `tasks/key-event-type-definitions-todo.html`)

> **For the coding agent, once approved.** Follow this plan as approved and finish with the report in section 7.
> Project rules apply as usual: plan in `tasks/`, check in with the owner before starting, use the
> `hivecraic-frontend-design` and `mobile-screen` skills for UI, no builds or tests run by you (ask the owner), no
> `Co-Authored-By` trailer, British English, database changes through the HiveCraic Supabase MCP (project
> `tbhofdmfzwibysnnssnx`) with the migration recorded in `supabase/migrations/`, push only when the owner says so.

## 1. Overview
Shared key events are only comparable if different beekeepers record the same thing. "First brood" or "June gap
start" can mean different things to different people. `key-event-types-review-plan.md` (implemented 11/12/2026)
wrote a one-line "record the date when…" definition for every observation type. Those definitions are now in
`key-events.md`, where a beekeeper at the hive will never see them. Its decision 8.4 left showing them in the form to
this brief.

**Goal:** when a beekeeper picks an event type, the form shows that type's definition in a single line under the
field, so they know what to record before they save.

**Starting point:**
- Key event types are `dropdown_values` rows in category `key_event_type`: 23 active, plus Turnover Observed, which is
  inactive. Each row has a `key_event_kind` (observation or management). There is no description column yet.
- The only place a type is picked is the quick-add form in `src/components/research/KeyEventsOverlay.tsx`
  (Research → GDD Data → Events → Add). The form is a `flex flex-wrap items-end` row of Date, Event Type and Notes,
  then the full-width share row (or the management note), then Save.
- That form loads the types itself (`id, value, key_event_kind`), in seasonal order.
- Admins edit types in Settings → Dropdown Management (`src/components/settings/DropdownManagement.tsx`). For key event
  types its form has a required Kind select.

## 2. What the beekeeper sees

```
Date        [ 12/04/2026 ]
Event Type  [ First brood              v ]
Notes       [                            ]
Record the date the first eggs or open brood are seen in spring.
[x] Share on public research pages
    The event type and date appear on ...
[ Save ]
```

- **Placement:** the definition sits under the three fields as its own full-width line (`basis-full`), just above the
  share row. Not inside the Event Type wrapper: in a `flex-wrap` row, a long line there would widen that field and make
  the row jump each time the type changes.
- **Wording and style:** one sentence that starts "Record the date…", in 16 px `text-text-secondary`, the same as the
  share help text but one step larger, because the beekeeper is choosing what to record.
- **Accessibility:** the Event Type select gets `aria-describedby` pointing at the line, so a screen reader reads it
  when the type changes.
- **When it shows:** only when a type is chosen and that type has a definition. With no type chosen there is no line,
  so nothing moves until a choice is made.
- **Management types:** they get a definition too, where one helps, e.g. "Honey supers on: record the date the first
  super goes on." It shows above the management note.
- **No motion:** the line simply appears. It is text, not a panel.

## 3. Scope & Technical Design

### 3.1 Database
One migration `supabase/migrations/<timestamp>_key_event_type_definitions.sql`, applied through the MCP:
- `ALTER TABLE public.dropdown_values ADD COLUMN IF NOT EXISTS description text;`
  - A general column, null for any value without one. Other categories can use it later.
  - It is not exposed by any public view: `public_galway_key_events` stays `event_type, year, event_date`.
- Fill `description` for the key event types by **name within the category** (same guard pattern as
  `20261211100000_key_event_types_review.sql`: a temp table, an explicit `DROP`, and `RAISE EXCEPTION` unless all the
  rows match). Texts are in section 3.4.
- RLS is unchanged: only admins can update `dropdown_values`, and authenticated users can read it.

### 3.2 Key event form (`KeyEventsOverlay.tsx`)
- Add `description` to the type query and to `EventTypeOption` (`description: string | null`).
- Find the chosen type's description the same way `selectedKind` is found today.
- Render `<p id={`${fieldId}-type-help`} className="basis-full text-base text-text-secondary">` when the description
  is set, between the Notes field and the share row. Point the select's `aria-describedby` at it only when it renders.
- Nothing else changes: no new state, no effect, no change to save.

### 3.3 Dropdown Management (`DropdownManagement.tsx`)
- Fetch `description`. In the value form, for `key_event_type` only (next to Kind), add an optional
  `TextInput` labelled "Definition", with the hint "Shown under Event Type. Start with 'Record the date…'".
- Save it trimmed, or null when empty. Other categories keep saving `description` as null, exactly as for Kind.

### 3.4 Definitions (from `key-events.md`, observation wording unchanged)
| Type | Description |
|---|---|
| First cleansing flight | Record the date most colonies fly in numbers for the first time after winter. |
| First pollen collected | Record the date foragers are first seen bringing pollen in. |
| First brood | Record the date the first eggs or open brood are seen in spring. |
| First capped drone brood | Record the date the first capped drone cells are seen. |
| First drones seen | Record the date the first adult drones are seen flying or at the entrance. |
| First queen cups with eggs | Record the date an egg or larva is first seen in a queen cup. |
| First capped swarm cell | Record the date the first capped queen cell made for swarming is seen. |
| First swarm | Record the date the first swarm issues, from your colonies or seen nearby. |
| June gap start | Record the date fresh nectar stops coming in and weight stays flat or falls. |
| June gap end | Record the date fresh nectar comes in again after the June gap. |
| Main flow start | Record the date the main summer flow, such as bramble or clover, clearly starts adding weight. |
| Main flow end | Record the date the main summer flow stops adding weight. |
| First drone eviction | Record the date workers are first seen dragging drones out. |
| Ivy flow start | Record the date foragers first bring in ivy nectar or pollen. |
| Last brood seen | Record the date of the last brood seen before the broodless winter period. |
| First frost | Record the date of the first air frost at the apiary. |
| Honey supers on | Record the date the first super goes on. |
| Honey supers off | Record the date the last super comes off. |
| Queen caging start | Record the date the queen is caged. |
| Varroa treatment start | Record the date the treatment goes in. |
| Varroa treatment end | Record the date the treatment comes out or ends. |
| First virgin queen hatched (rearing batch) | Record the date the first virgin queen of a rearing batch emerges. |
| First mated queen | Record the date the first queen from a rearing batch is seen laying. |

Turnover Observed is inactive and gets no description.

* **Out of Scope:** definitions on the public embed (8.3); a help page or glossary; changing any type's name, order
  or kind; other dropdown categories' descriptions.

### Database Connections (MCP Server)
Verification after applying: list the `key_event_type` values with `value, key_event_kind, is_active, description`,
expecting 23 active rows with a description and Turnover Observed null. Then check
`pg_get_viewdef('public.public_galway_key_events')` is unchanged, with no description column.

## 4. Edge Cases & Risks
* **A type without a description**, e.g. one added later with Definition left empty: no line shows. That is the same
  as today, not an error.
* **A long description on a phone:** it wraps within the full-width line. No truncation; the texts are written to
  fit in two lines at 375 px.
* **Editing an existing event:** the line shows for its type as soon as the form opens, which is correct.
* **Renames:** the description follows the row (by id), so later renames keep it.

## 5. Implementation Phases
1. Owner decisions (section 8).
2. Migration via MCP; verification queries.
3. `KeyEventsOverlay` definition line; `DropdownManagement` Definition field; docs (`key-events.md`: where the
   definitions now live, and that the form shows them).
4. Owner: build and tests; checks on phone and desktop, light and dark; commit; push when the owner says so.

## 6. Deliverables and acceptance checks
| # | Deliverable | Acceptance check |
|---|---|---|
| D1 | Column and texts | `dropdown_values.description` exists; the 23 active key event types have the section 3.4 texts. |
| D2 | Form line | Choosing a type shows its definition under the fields; changing type changes it; no type means no line; the row does not jump. |
| D3 | Accessible | The select's `aria-describedby` names the line when it shows; the text is at least 16 px and passes AAA in both themes. |
| D4 | Admin | Settings → Dropdown Management shows Definition for key event types only, and saves it (empty → null). |
| D5 | Not public | The public view is unchanged. |
| D6 | Docs | `key-events.md` says the definitions are stored on the type and shown in the form. |

## 7. Report back
- the migration file name, commit hash(es) and files changed;
- the verification queries' output;
- the owner's build and test results and phone/desktop checks;
- anything that differs from this plan, and why.

## 8. Decisions for the owner (recommendations in bold)
1. **A general `description` column on `dropdown_values`**, editable in Dropdown Management. (Alternative: keep the
   texts in code, in a map keyed by type name. Simpler, but a rename or a new type then needs a code change.)
2. **Definitions for management types too**, as in section 3.4. (Alternative: observation types only, since those are
   the ones shared.)
3. **Not on the public embed for now.** (Alternative: show each definition under its entry in the embed's event list.
   That would need the view to expose it, and it lengthens a list that is read at a glance.)
4. **Approve the section 3.4 texts as written**, or edit any before the migration.
