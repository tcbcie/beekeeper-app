# Feature: Key events on the public research embed
**Date:** 06/12/2026
**Status:** Implemented 07/12/2026 (approved the same day, owner: all section 8 defaults); see `tasks/embed-key-events-todo.html`

> **For the coding agent.** Follow this brief as written and finish with the report in section 7. Each deliverable in
> section 6 will be checked independently on production after deployment, the embed framed by www.tcbc.ie.
>
> Project rules apply as usual: plan in `tasks/`, check in with the owner before starting, use the
> `hivecraic-frontend-design` and `mobile-screen` skills, no builds or tests run by you (ask the owner), no
> `Co-Authored-By` trailer, British English, database changes through the HiveCraic Supabase MCP (project
> `tbhofdmfzwibysnnssnx`) with the migration recorded in `supabase/migrations/`, push only when the owner says so.

## 1. Overview
The signed-in Research → GDD Data screen has an **Events** button that marks a beekeeper's key events ("First Swarm",
"Honey Supers On", "First drones seen" …) on the GDD accumulation chart, one dashed line per event in the colour of its
year (`src/components/research/KeyEventsOverlay.tsx`, `buildEventAnnotations`). The public research embed on tcbc.ie
(`/embed/research/galway`, `PublicGDDTab`) leaves it out, because key events are private.

The owner wants Events on the embed too, so tcbc.ie visitors can see, for example, when Galway's first swarms came in
2025 and 2026 against the warmth built up by then.

**Starting point (live database, 06/12/2026):**

| | |
|---|---|
| `key_events` rows | 12, all from **one** beekeeper, all in 2026, all in County Galway |
| Types used | 11 (First Swarm ×2, Honey Supers On/Off, Main Flow End, First drones seen, First Brood, …) |
| With notes | 7 (notes must never be published) |
| Sharing | **none**: there is no `is_shared` column; RLS lets each user read only their own rows |

So the embed can only show events that beekeepers choose to share. Until someone shares one, the embed shows no Events
button (section 3.3). That is expected.

## 2. Scope & Simplicity
* **In Scope:**
  1. **Opt-in sharing** of key events: `key_events.is_shared boolean not null default false`, and a share switch on
     the key event form in `KeyEventsOverlay` (new and edit), with wording that says it is public.
  2. **A public view** `public_galway_key_events`: shared events in the Galway bounding box, event type name, year
     and date only.
  3. **The embed:** an **Events** button on the Accumulation chart (as in the app) that draws the shared events, one
     line per event type and year, and lists them under the chart.
  4. Move `buildEventAnnotations` to `src/lib/key-event-annotations.ts` so the app and the embed share it.
  5. Privacy policy: one sentence; docs.
* **Out of Scope:**
  * Changing which existing events are shared (all stay private until their owner ticks the switch).
  * Events on the Phenology chart, the phenology feed (`/api/embed/phenology`) or tcbc.ie's own tables.
  * Any region but Galway; the GDD Tracker's share wording ("Share this data with nearby beekeepers", which does not
    say the data also appears publicly on tcbc.ie) — a separate brief; the unneeded `anon` SELECT grant on
    `key_events` (RLS already returns no rows to anon) — a separate hardening item.
* **Existing Code Impact:** `src/components/research/KeyEventsOverlay.tsx`, `src/components/research/GDDDataTab.tsx`
  (import path only), `src/components/embed/PublicGDDTab.tsx`, new `src/lib/key-event-annotations.ts`,
  `src/app/(public)/privacy/page.tsx`, one migration, docs.

## 3. Technical Design

### 3.1 Database
New migration `supabase/migrations/<timestamp>_public_galway_key_events.sql`, applied through the MCP:

```sql
-- Key events can be shared, opt-in, per event. Shared Galway events are published on the public research embed
-- (tcbc.ie) as event type, year and date only: no notes, ids, apiary or place.
ALTER TABLE public.key_events ADD COLUMN IF NOT EXISTS is_shared boolean NOT NULL DEFAULT false;

CREATE OR REPLACE VIEW public.public_galway_key_events AS
SELECT dv.value AS event_type, k.year, k.event_date
FROM public.key_events k
  JOIN public.apiaries a ON a.id = k.apiary_id
  JOIN public.dropdown_values dv ON dv.id = k.event_type_id
WHERE k.is_shared = true
  AND a.latitude >= 53.00 AND a.latitude <= 53.80 AND a.longitude >= -10.20 AND a.longitude <= -8.30;

REVOKE ALL ON public.public_galway_key_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_galway_key_events TO anon;
```

- Check the bounding box against the live `public_galway_gdd` before applying; use the live one if it differs.
- Not `security_invoker` (like `public_galway_gdd`): it reads `key_events` as its owner, which is what lets anon see
  shared rows while `key_events` itself stays closed.
- The existing RLS policies on `key_events` already cover the new column (owners update their own rows).

### 3.2 Sharing in the app (`KeyEventsOverlay`)
- The add/edit form gets a checkbox under Notes, unticked by default, 48 px tap area:
  **"Share on public research pages"**, with the help text
  **"The event type and date appear on HiveCraic's public pages for your region, such as on tcbc.ie. Your notes, name
  and apiary are never shown."**
- Save writes `is_shared`. Edit shows the current value. The event list shows a small "Shared" marker on shared events.
- Fetch `is_shared` with the other columns; add it to the `KeyEvent` type.

### 3.3 The embed (`PublicGDDTab`)
- Load `event_type, year, event_date` from `public_galway_key_events` for the selected accumulation years, with the
  anon client already used by the embed. A failed load hides Events (no error shown; the rest of the embed works).
- **Merge:** one entry per event type and year, the **earliest** shared date (the same community rule as the
  phenology events). Several sharers therefore add no extra lines.
- **Button:** an **Events** toggle next to **Temp** on the Accumulation chart, styled like Temp, off by default, shown
  only when the selected years have at least one shared event.
- **Chart:** when on, draw the merged events with `buildEventAnnotations` from `src/lib/key-event-annotations.ts`
  (same lines, colours and 14 px labels as the app; colours follow the chart's year order).
- **List under the chart** (read-only), so the dates can be read on a phone where rotated labels are small:
  heading "Events shared by Galway beekeepers", one line per entry: event type, date (e.g. "12 May 2026"), year colour
  dot. No edit or delete controls.
- `buildEventAnnotations` moves unchanged in behaviour to `src/lib/key-event-annotations.ts`, taking only the fields
  it uses (`event_date`, `year`, the type name); `KeyEventsOverlay` re-exports or imports it, so the app's chart is
  unchanged.

### 3.4 Privacy policy
Add under the section that describes sharing with consent (wording exactly, it is checked):
> If you choose to share a key event, its type and date are shown on HiveCraic's public research pages for your region, such as on tcbc.ie, without your notes, name or apiary.

and set "Last updated" to the month of release.

### Database Connections (MCP Server)
Verification queries after applying (results go in the report):
```sql
select column_name, data_type, column_default from information_schema.columns
 where table_schema = 'public' and table_name = 'key_events' and column_name = 'is_shared';
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'public_galway_key_events' order by ordinal_position;
select has_table_privilege('anon', 'public.public_galway_key_events', 'SELECT') as anon_select,
       has_table_privilege('authenticated', 'public.public_galway_key_events', 'SELECT') as auth_select;
select count(*) as shared_now from public.public_galway_key_events;   -- 0 until someone shares
```

## 4. Edge Cases & Risks
* **Nothing shared yet:** no Events button on the embed; correct, not a bug.
* **One sharer:** their shared events appear (type and date only, region-level). They chose to share; no beekeeper
  count is shown, so nobody is named or counted.
* **Notes:** never selected by the view; check the view's columns (D2).
* **Unsharing or deleting** an event removes it from the view at once; the embed may show it until its next load.
* **An apiary outside Galway:** its shared events are not in this view.
* **Many events on one week:** labels are offset as in the app; the list under the chart keeps them readable.
* **Height on tcbc.ie:** the list adds height only while Events is on; the height message reports it as usual.

## 5. Implementation Phases
1. Migration (3.1): check the live bounding box, apply via MCP, run the verification queries.
2. `src/lib/key-event-annotations.ts`; app imports it (no visible change).
3. Share switch in `KeyEventsOverlay` (3.2).
4. Events on the embed (3.3).
5. Privacy sentence (3.4); docs: `docs/features/tcbc-wordpress-research-widget.md` (Events on the embed, the view),
   the key events feature doc if one exists (sharing), `docs/features/gdd-data.md`.
6. Owner: shares one test event, checks app and embed on a phone and desktop (light and dark), runs the build and
   tests; commit (logical commits); push when the owner says so.

## 6. Deliverables and acceptance checks
| # | Deliverable | Acceptance check |
|---|---|---|
| D1 | Sharing column | `key_events.is_shared` exists, `boolean`, default `false`; every existing row is `false` after the migration. |
| D2 | Public view | Anon REST `GET /rest/v1/public_galway_key_events?select=*` returns exactly the columns `event_type, year, event_date`; no notes, ids, apiary or place; `authenticated` has no SELECT. Migration file in `supabase/migrations/`. |
| D3 | Share switch | In the app, the key event form has the checkbox and help text in 3.2 word for word, unticked for a new event; saving with it ticked makes the event appear in the view, unticking removes it. |
| D4 | Embed button | With no shared events for the selected years, the embed shows no Events button. With one shared event, an Events button appears next to Temp on the Accumulation chart, off by default. |
| D5 | Embed chart and list | With Events on: one dashed line per event type and year at the earliest shared date, in the year's colour, and the list "Events shared by Galway beekeepers" under the chart with type and date. No notes anywhere in the page or its network responses. |
| D6 | App unchanged | Research → GDD Data's Events button, lines, colours and panel work as before (now with the share switch). |
| D7 | Privacy | `/privacy` contains the sentence in 3.4 word for word. |
| D8 | Docs | The embed doc describes Events and the view; `gdd-data.md` mentions sharing key events. |

## 7. Report back
When done, report:
- the commit hashes and the migration file name;
- the output of the verification queries;
- the owner's build and test results, and the phone/desktop check (with the test event);
- anything that differs from this brief, and why.

## 8. Decisions for the owner (approved 07/12/2026: all four defaults, in bold)
1. **Opt-in per event, default off.** (Alternative: one "share all my key events" setting in Profile.)
2. **One line per event type and year, earliest shared date.** (Alternative: every shared event as its own line,
   which gets busy as sharers grow.)
3. **No minimum number of sharers** before an event type shows, as for shared GDD records. (Alternative: show a type
   only once 2 or more beekeepers have shared it, which hides everything at today's numbers.)
4. **Events only on the Accumulation chart**, as in the app.
