# Feature: Key event types fit for public phenology
**Date:** 11/12/2026
**Status:** Approved 11/12/2026 with all four recommendations; implemented (see `tasks/key-event-types-review-todo.html`)

> **For the coding agent, once approved.** Follow this plan as approved and finish with the report in section 7.
> Project rules apply as usual: plan in `tasks/`, check in with the owner before starting, use the
> `hivecraic-frontend-design` and `mobile-screen` skills for UI, no builds or tests run by you (ask the owner), no
> `Co-Authored-By` trailer, British English, database changes through the HiveCraic Supabase MCP (project
> `tbhofdmfzwibysnnssnx`) with the migration recorded in `supabase/migrations/`, push only when the owner says so.

## 1. Overview
Shared key events appear on the public research embed on tcbc.ie, each set against the warmth (GDD) built up by its
date (`embed-key-events-plan.md`, `embed-key-events-numbers-plan.md`). That comparison only means something for
events whose **timing the season sets**: what the bees and the weather do. Events whose timing the **beekeeper sets**
(putting supers on, treating, starting queen rearing) say little about the season, yet today they can be shared like
any other.

**Starting point (live database, 11/12/2026):** 17 key event types (`dropdown_values`, category `key_event_type`), 11
in use, 12 events, all from one Galway beekeeper, all shared. Six types share `display_order` 0, so the dropdown order
looks random. Names mix Title Case and sentence case. Admins can already add, rename, reorder and deactivate types in
Settings → Dropdown Management (`src/components/settings/DropdownManagement.tsx`; RLS: admins only).

A good public event is:
- **season-driven**: its date follows weather and forage, not a decision;
- **seen from the entrance where possible**: dated to the day. Inside-hive events (brood, capped cells) are only as
  precise as the inspection interval, often about a week;
- **the same for everyone**: two beekeepers would record it the same way (section 3.4 gives each a definition).

## 2. Review of today's types

| Type (today) | Used | Verdict | Why |
|---|---|---|---|
| First Pollen Collected | 1 | Observation, keep | Season-driven, entrance |
| First drones seen | 1 | Observation, keep | Season-driven, entrance |
| First capped Swarmcell | 1 | Observation, keep | Season-driven (inspection-dated) |
| First Swarm | 2 | Observation, keep | Season-driven, clear |
| First Brood | 1 | Observation, keep | Season-driven (inspection-dated) |
| First capped drone brood | 1 | Observation, keep | Season-driven (inspection-dated) |
| Main Flow End | 1 | Observation, keep | Season-driven |
| Main Flow Start | 0 | Observation, **start using** | The missing half of Main Flow End |
| First Frost | 0 | Observation, **start using** | End-of-season marker; brackets the season with First pollen |
| Honey Supers On | 1 | **Management** | The beekeeper's decision |
| Honey Supers Off | 1 | **Management** | The beekeeper's decision |
| First hatched Virgin Queen from Rearing Batch | 1 | **Management** | Set by the rearing schedule |
| First mated Queen | 1 | **Management** | Set by the rearing schedule (weather plays a part, but the start is chosen) |
| Varroa Treatment Start / End | 0 | **Management** | The beekeeper's decision |
| Queen Caging Start | 0 | **Management** | The beekeeper's decision |
| Turnover Observed | 0 | **Retire** | Ambiguous (supersedure? winter bees replaced?); two beekeepers would record different things |

**Gaps (new observation types):** First cleansing flight; First queen cups with eggs; June gap start; June gap end;
First drone eviction; Ivy flow start; Last brood seen. Plant flowering (hawthorn, bramble, heather, ivy blossom) stays
out of key events: it is already recorded as vegetation in shared GDD records and the embed's phenology chart.

## 3. Scope & Technical Design

### Part A: tidy the types (data only, no code)
One migration `supabase/migrations/<timestamp>_key_event_types_review.sql`, applied through the MCP. The same could be
done by hand in Settings → Dropdown Management; the migration keeps a record.

**A1. Add** the 7 new observation types (category `key_event_type`, `is_active = true`).

**A2. Rename** to sentence case (key events reference types by id, so recorded events keep their type; check first
that no code or data matches these names by text, as for the trailing-space tidy on 07/12/2026):

| Today | New |
|---|---|
| First Pollen Collected | First pollen collected |
| First Brood | First brood |
| First capped Swarmcell | First capped swarm cell |
| First Swarm | First swarm |
| Main Flow Start / End | Main flow start / end |
| First Frost | First frost |
| Honey Supers On / Off | Honey supers on / off |
| First hatched Virgin Queen from Rearing Batch | First virgin queen hatched (rearing batch) |
| First mated Queen | First mated queen |
| Varroa Treatment Start / End | Varroa treatment start / end |
| Queen Caging Start | Queen caging start |

**A3. Order by season** (`display_order`), observations first, then management:

| Order | Type | Order | Type |
|---|---|---|---|
| 10 | First cleansing flight | 100 | Main flow start |
| 20 | First pollen collected | 110 | Main flow end |
| 30 | First brood | 120 | First drone eviction |
| 40 | First capped drone brood | 130 | Ivy flow start |
| 50 | First drones seen | 140 | Last brood seen |
| 60 | First queen cups with eggs | 150 | First frost |
| 70 | First capped swarm cell | 200–260 | Honey supers on, Honey supers off, Queen caging start, Varroa treatment start, Varroa treatment end, First virgin queen hatched (rearing batch), First mated queen |
| 80 | First swarm | | |
| 90 / 95 | June gap start / June gap end | | |

**A4. Retire** Turnover Observed (`is_active = false`; it has no events, so nothing is lost).

**A5. Unshare management events** (owner decision 8.2): set `is_shared = false` on the 4 shared management events
(Supers on, Supers off, the two queen-rearing events). The embed then shows 7 events.

### Part B: observation vs. management (small feature)
So a management event can never reach the public pages, whatever is ticked:
- **Database:** `dropdown_values.key_event_kind text` with `CHECK (key_event_kind IN ('observation', 'management'))`,
  null for other categories. Set it for every key event type (section 2). `public_galway_key_events` gains
  `AND dv.key_event_kind = 'observation'`, so the rule holds in the database, not only in the form. A new type added
  later with no kind is **not** shared until an admin classifies it.
- **App form (`KeyEventsOverlay`):** fetch the kind with the event types. For a management type, hide the share
  checkbox and save `is_shared = false`; switching an event to a management type unticks it.
- **Settings → Dropdown Management:** for `key_event_type` values, a choice "Observation (can be shared) /
  Management (private)" when adding or editing a value.
- **Docs:** `key-events.md` (kinds and the rule), `tcbc-wordpress-research-widget.md` (the view's extra condition).

### 3.4 Definitions (for consistent recording)
| Type | Record the date when… |
|---|---|
| First cleansing flight | most colonies fly in numbers for the first time after winter (seen at the entrance) |
| First pollen collected | foragers are first seen bringing pollen in |
| First brood | the first eggs or open brood are seen in spring |
| First capped drone brood | the first capped drone cells are seen |
| First drones seen | the first adult drones are seen flying or at the entrance |
| First queen cups with eggs | an egg or larva is first seen in a queen cup (swarm preparation begins) |
| First capped swarm cell | the first capped queen cell made for swarming is seen |
| First swarm | the first swarm issues (own colonies or seen nearby) |
| June gap start / end | incoming nectar stops (no fresh nectar, weight flat or falling) / resumes |
| Main flow start / end | the main summer flow (e.g. bramble, clover) clearly starts / stops adding weight |
| First drone eviction | workers are first seen dragging drones out |
| Ivy flow start | foragers first bring in ivy nectar or pollen (pale yellow loads, the scent) |
| Last brood seen | the last brood is seen before the broodless winter period |
| First frost | the first air frost at the apiary |

Showing these definitions in the form (e.g. under the Event Type field) is **not** in this scope: a later brief
if wanted (8.4).

* **Out of Scope:** plant flowering as key events; regions other than Galway; varroa counts (already their own
  records); the embed's look; definitions in the UI (8.4).

### Database Connections (MCP Server)
Verification after applying: list all `key_event_type` values with `display_order`, `is_active` and (Part B)
`key_event_kind`; count shared events; `select count(*) from public_galway_key_events` (7 after A5); with Part B,
`pg_get_viewdef('public.public_galway_key_events')` shows the kind condition.

## 4. Edge Cases & Risks
* **Renames show at once** in the app, the Records list and the embed (types are joined by id). Expected.
* **A management type with old shared events:** Part B's view condition hides them even if `is_shared` stays true;
  A5 also clears the flag so the app's "Shared" marker is honest.
* **New types with no kind (Part B):** private until classified. Safe by default.
* **Embed numbering:** fewer, observation-only events renumber the list and lines (1–7). Expected.

## 5. Implementation Phases
1. Owner decisions (section 8).
2. Part A: migration via MCP; verification queries.
3. Part B (if approved): migration (column, kinds, view), `KeyEventsOverlay`, `DropdownManagement`, docs.
4. Owner: build and tests (Part B), checks in the app and on the embed (phone and desktop, light and dark); commit;
   push when the owner says so.

## 6. Deliverables and acceptance checks
| # | Deliverable | Acceptance check |
|---|---|---|
| D1 | New types | The 7 new observation types exist and are active. |
| D2 | Names and order | All key event types are sentence case; the dropdown lists them in section A3 order. |
| D3 | Retired | Turnover Observed is inactive and absent from the dropdown. |
| D4 | Management unshared (A5) | The embed lists only observation events (7 today). |
| D5 | Kinds enforced (Part B) | A management type shows no share checkbox; the view returns no management events even if `is_shared` is true. |
| D6 | Docs | `key-events.md` and the embed doc describe the types, kinds and the rule. |

## 7. Report back
- the migration file name(s), commit hash(es) and files changed;
- the verification queries' output;
- the owner's build and test results (Part B) and the app/embed checks;
- anything that differs from this plan, and why.

## 8. Decisions for the owner (recommendations in bold)
1. **Adopt Part A as proposed** (or strike individual new types, renames or the retirement).
2. **Unshare the 4 management events now (A5).** (Alternative: leave them shared until Part B hides them.)
3. **Build Part B** so management events can never be shared. (Alternative: rely on beekeepers not ticking the box.)
4. **Definitions in the form later**, as a separate brief. (Alternative: include them now, e.g. a short help line under
   Event Type for the chosen type, which needs a description column.)
