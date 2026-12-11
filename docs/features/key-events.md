# Key Events — Chart Overlay + Records Integration

## Overview

Beekeepers can record key seasonal events (first frost, pollen collection start, honey supers on, varroa treatment start, queen caging, turnover observed, etc.). Events are managed via two entry points:

1. **Quick-add on chart pages** — inline form when the Events toggle is active on GDD or Foraging Hours accumulation charts
2. **Full management in Records** — events appear in the unified Records timeline alongside inspections, harvests, etc., with full edit/delete/filter support

## Data Model

### New dropdown category: `key_event_type`

Uses the existing `dropdown_categories` / `dropdown_values` mechanism. Since 11/12/2026 each type also has a
`key_event_kind` (see "Observation and management types" below). Current types, in dropdown (seasonal) order:

| Order | Type | Kind | Record the date when… |
|---|---|---|---|
| 10 | First cleansing flight | Observation | most colonies fly in numbers for the first time after winter (seen at the entrance) |
| 20 | First pollen collected | Observation | foragers are first seen bringing pollen in |
| 30 | First brood | Observation | the first eggs or open brood are seen in spring |
| 40 | First capped drone brood | Observation | the first capped drone cells are seen |
| 50 | First drones seen | Observation | the first adult drones are seen flying or at the entrance |
| 55 | Spring flow start | Observation | the spring flow (e.g. dandelion, sycamore, hawthorn) clearly starts adding weight (added 11/12/2026) |
| 60 | First queen cups with eggs | Observation | an egg or larva is first seen in a queen cup (swarm preparation begins) |
| 70 | First capped swarm cell | Observation | the first capped queen cell made for swarming is seen |
| 80 | First swarm | Observation | the first swarm issues (own colonies or seen nearby) |
| 85 | Spring flow end | Observation | the spring flow stops adding weight (added 11/12/2026, `20261211130000_key_event_types_spring_flow.sql`) |
| 90 / 95 | June gap start / June gap end | Observation | incoming nectar stops (no fresh nectar, weight flat or falling) / resumes |
| 100 / 110 | Main flow start / Main flow end | Observation | the main summer flow (e.g. bramble, clover) clearly starts / stops adding weight |
| 120 | First drone eviction | Observation | workers are first seen dragging drones out |
| 130 | Ivy flow start | Observation | foragers first bring in ivy nectar or pollen |
| 140 | Last brood seen | Observation | the last brood is seen before the broodless winter period |
| 150 | First frost | Observation | the first air frost at the apiary |
| 200–260 | Honey supers on, Honey supers off, Queen caging start, Varroa treatment start, Varroa treatment end, First virgin queen hatched (rearing batch), First mated queen | Management | — |

Turnover Observed is retired (inactive): it was ambiguous and never used. Plant flowering is not a key event type; it
is recorded as vegetation in GDD records.

**Definitions in the form (11/12/2026, `key-event-type-definitions-plan.md`):** each type's definition is stored in
`dropdown_values.description` (migration `20261211120000_key_event_type_definitions.sql`; the management types have
one too, e.g. "Record the date the first super goes on."). Choosing a type in the quick-add form shows its definition
as one full-width 16 px line under the fields, tied to the Event Type select with `aria-describedby`; no type, or a
type without one, shows no line. Admins edit it in Settings → Dropdown Management (optional "Definition" field, key
event types only; empty saves null). Not on the public embed: the view does not expose it.
Review and reasons: `key-event-types-review-plan.md`; migration `20261211100000_key_event_types_review.sql`.

### New table: `key_events`

| Column | Type | Nullable | Notes |
|--------|------|----------|-------|
| id | uuid | NO | PK, gen_random_uuid() |
| user_id | uuid | NO | FK → auth.users |
| apiary_id | uuid | NO | FK → apiaries |
| event_type_id | uuid | NO | FK → dropdown_values |
| event_date | date | NO | When the event occurred |
| year | integer | NO | Extracted from event_date for filtering |
| notes | text | YES | Optional notes (never published) |
| is_shared | boolean | NO | Default `false`. Opt-in, per event: share on the public research pages (since 07/12/2026) |
| created_at | timestamptz | YES | Default now() |
| updated_at | timestamptz | YES | Default now() |

RLS: users can only read/write their own records (`user_id = auth.uid()`).

## Sharing key events on the public research pages (07/12/2026)

A beekeeper can share an **observation** key event, one at a time. The quick-add form under the chart has a checkbox
under Notes, unticked by default, with the whole row as a 48 px tap area:

- **Share on public research pages**
- The event type and date appear on HiveCraic's public pages for your region, such as on tcbc.ie. Your notes, name and apiary are never shown.

Editing an event shows its current setting; save writes `is_shared`. Shared events carry a small "Shared" marker in
the event list. Existing events stayed private (`false`) when the column was added.

Shared events in County Galway reach the public through the anon-only view `public_galway_key_events`
(`event_type, year, event_date`: no notes, ids, apiary or place), which the research embed on tcbc.ie reads. See
`tcbc-wordpress-research-widget.md` (Key events on the embed) and `embed-key-events-plan.md`. Unsharing or deleting an
event removes it from the view at once. The privacy policy (Data Sharing → Key Events) says the same.

### Observation and management types (11/12/2026)

Shared events are set against the warmth built up by their date, so only events whose timing the season sets are
shared. `dropdown_values.key_event_kind` is `observation` (season-driven, can be shared) or `management` (the
beekeeper's decision, always private); null means not classified and is never shared.

- **Database:** the view requires `key_event_kind = 'observation'`, so the rule holds even if `is_shared` is true.
  When the column was added, the 4 shared management events were unshared.
- **Form (`KeyEventsOverlay`):** the share row shows until a type is chosen, then only for observation types. Choosing
  a management type unticks the box, and the row is replaced by "Management events, such as supers on or varroa
  treatment, stay private." Save writes `is_shared` only for an observation type.
- **Settings → Dropdown Management:** an admin adding or editing a key event type must choose its Kind:
  "Observation (can be shared)" or "Management (private)". Other categories save `key_event_kind` as null.

## UI — Entry Point 1: Chart Overlay (Quick-Add)

### Toggle

Both the GDD Data and Foraging Hours tabs gain a small "Events" toggle button (same style as existing Nearby Data toggle). When active:

- Events for the selected apiary and years render as **vertical dashed lines** on the accumulation chart via `chartjs-plugin-annotation`
- Line colour matches the year's colour from `YEAR_COLORS`
- Small label at the top showing the event type name
- A compact inline form appears below the chart: date picker, event type dropdown, optional notes, save button
- Quick list of events for the current apiary/years with edit and delete actions
- Clicking the pencil icon on an event pre-fills the form in edit mode; "Update" saves changes via Supabase `update`
- The form's Date, Event Type and Notes (optional) labels sit above their fields and are tied to them (`htmlFor`/`id`
  from `useId()`), so screen readers name each field; every field is capped at the form's width (`max-w-full`), so a
  long event type no longer pushes the Event Type select off a phone screen (07/12/2026,
  `key-event-form-fields-fix-plan.md`)

### Annotation rendering

Since 11/12/2026 (`key-events-multi-year-plan.md`), each event type has **one number in every year**
(`numberEventTypes`: earliest day of the year across the selected years, ties by name).
- **GDD Data accumulation chart (markers):** each event is a numbered badge on its own year's curve, at the exact
  day `(dayOfYear − 1) / 7` and that year's GDD on the date, in the year's -700 colour. A faint grey line joins the
  same type across years: flat means the same warmth. Hover or tap shows a guide line and a tooltip
  ("4 · First drones seen · 19 Apr 2026 · 455 GDD"). Events with no curve, or dated past it, are not drawn.
  `KeyEventsTable` under the chart lists them by type and year (a table from 640 px, stacked rows on a phone), with
  the difference when exactly two years are selected.
- **Foraging Hours (no GDD axis):** dashed full-height lines as before, labelled "4 First drones seen".
- Every month has an x-axis label (the first weekly tick of the month).

## UI — Entry Point 2: Records Page (Full Management)

### Integration with existing Records

- Add `'key_event'` to the `RecordType` union
- Fetch key events in `useRecordsData` alongside inspections, harvests, etc.
- Events appear in the unified timeline sorted by date
- Record card shows: event type badge, date, apiary name, notes
- Filter by record type includes "Key Event" option
- Edit opens inline form (same fields: date, type, apiary, notes)
- Delete with confirmation

## Components

| File | Purpose |
|------|---------|
| `src/components/research/KeyEventsOverlay.tsx` | New: shared overlay — toggle, inline quick-add form (with the share checkbox), event list |
| `src/lib/key-event-annotations.ts` | `buildEventAnnotations` (moved here 07/12/2026 so the public embed draws the same lines) |
| `src/components/research/GDDDataTab.tsx` | Modify: integrate events toggle + pass annotations to chart |
| `src/components/research/ForagingHoursTab.tsx` | Modify: integrate events toggle + pass annotations to chart |
| `src/hooks/useRecordsData.ts` | Modify: fetch key_events alongside other records |
| `src/types/records.ts` | Modify: add KeyEvent interface, extend RecordType |
| `src/app/dashboard/records/page.tsx` | Modify: render key event cards, support edit/delete |
| Database migration | New table `key_events` + seed `key_event_type` dropdown category |

## Implementation Order

1. Database: create table + seed dropdown category
2. `KeyEventsOverlay.tsx`: shared component (fetch, annotations, quick-add)
3. Integrate into Foraging Hours tab (simpler, good test bed)
4. Integrate into GDD Data tab
5. Records page integration (RecordType, fetch, card rendering)

## Implementation Notes

- Chart.js annotation plugin is already registered in both tabs
- The overlay component exports a `useKeyEventAnnotations()` hook that returns annotation config objects ready to merge into chart options
- Events are fetched once per toggle activation, filtered client-side by selected years
- No new API routes — direct Supabase queries with RLS
- Apiary is inherited from the chart's current apiary selection
