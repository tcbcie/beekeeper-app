# Feature: tcbc.ie feed, phase 2 (contributors, flowering now, sign-up source)
**Date:** 06/12/2026
**Status:** Approved for implementation (handover brief)

> **For the coding agent.** This is a complete brief: follow it as written, keep to the scope, and finish with the
> report described in section 7. The tcbc.ie side (showing the new data on www.tcbc.ie) is done separately in the
> tcbc.ie project and is **not** part of this work. The deliverables in section 6 will be checked independently
> against production after deployment, so match names, shapes and texts exactly.
>
> Project rules apply as usual: plan in `tasks/`, check in with the owner before starting, no builds or tests run by
> you (ask the owner), no `Co-Authored-By` trailer, British English, database changes through the HiveCraic Supabase
> MCP (project `tbhofdmfzwibysnnssnx`) with the migration recorded in `supabase/migrations/`, push only when the
> owner says so.

## 1. Overview
tcbc.ie shows Galway's flowering tables from HiveCraic's public phenology feed (`/api/embed/phenology`, see
`docs/features/tcbc-phenology-feed.md`) and promotes HiveCraic on a page of its own. Phase 2 adds three things:

1. **Contributors** — per year, how many shared observations and how many beekeepers are behind the tables. The
   beekeeper count is published only when it is 5 or more.
2. **Flowering now** — the plants beekeepers have recorded as in flower around Galway at the moment.
3. **Sign-up source** — accounts created from tcbc.ie's "Try HiveCraic" link (`/login?signup=true&ref=tcbc`) are
   marked, so they can be counted.

## 2. Scope & Simplicity
* **In Scope:**
  * A new anon-readable view `public_galway_gdd_contributors` (yearly totals only).
  * Two **additive** keys in the feed's response: `contributors` and `flowering_now`. The response stays
    `version: 1`; every existing key keeps its name, shape and behaviour.
  * `ref` on the login page, stored as `signup_source` in the new user's auth metadata (email and Google sign-up).
  * One line in the privacy policy.
  * Tests and the feed's feature doc updated.
* **Out of Scope:**
  * No change to `public_galway_gdd`, `shared_gdd_records_community`, `gdd_records` or the GDD Tracker.
  * No new region, no new column on `profiles`, no admin screen, no cookies or local storage for `ref`.
  * No change to caching, error handling or parameters of the feed.
* **Existing Code Impact:** `src/app/api/embed/phenology/route.ts`, `src/lib/phenology-feed.ts`,
  `src/lib/embed-regions.ts`, `src/app/login/page.tsx`, `src/app/auth/callback/route.ts`,
  `src/app/(public)/privacy/page.tsx`, `tests/api/embed-phenology.test.ts`, `docs/features/tcbc-phenology-feed.md`,
  one new migration.

## 3. Technical Design

### 3.1 Contributors view (database)
New migration `supabase/migrations/<timestamp>_public_galway_gdd_contributors.sql`, applied through the MCP:

```sql
-- Yearly totals of shared Galway GDD observations for the public tcbc.ie feed. The beekeeper count is
-- withheld (NULL) below 5 so that small groups cannot be singled out. No ids, names or positions.
CREATE OR REPLACE VIEW public.public_galway_gdd_contributors AS
SELECT year,
       count(*)::int AS observations,
       CASE WHEN count(DISTINCT user_id) >= 5 THEN count(DISTINCT user_id)::int END AS beekeepers
FROM public.shared_gdd_records_community
WHERE latitude >= 53.00 AND latitude <= 53.80 AND longitude >= -10.20 AND longitude <= -8.30
GROUP BY year;

REVOKE ALL ON public.public_galway_gdd_contributors FROM PUBLIC, authenticated;
GRANT SELECT ON public.public_galway_gdd_contributors TO anon;
```

- Before applying, read the live definitions of `shared_gdd_records_community` and `public_galway_gdd` through the
  MCP and confirm the bounding box above matches `public_galway_gdd` exactly; if it differs, use the live one.
- The view must **not** be `security_invoker` (same as `public_galway_gdd`: it reads the internal view as its owner).
- Add `contributorsViewName: 'public_galway_gdd_contributors'` to the Galway entry in `EMBED_REGIONS`
  (and the field to the `EmbedRegion` type).

### 3.2 Feed: `contributors`
- The route reads `year, observations, beekeepers` from the region's contributors view for the requested years
  (anon client, in parallel with the existing queries).
- Response key, one entry **per requested year**, keys are the year as a string:
  ```json
  "contributors": {
    "2025": { "observations": 87, "beekeepers": 7 },
    "2026": { "observations": 55, "beekeepers": null }
  }
  ```
  A requested year with no row in the view: `{ "observations": 0, "beekeepers": null }`.
- If the contributors query fails, **omit the `contributors` key** and answer as usual (no 502 for this).

### 3.3 Feed: `flowering_now`
A new pure function in `src/lib/phenology-feed.ts`, e.g.
`buildFloweringNow(rows: PublicGddRow[], today: string): FloweringNow[]`, called by the route with the rows it already
loads and `todayInDublin()`. No SQL change.

Rule (all dates are `YYYY-MM-DD` in Europe/Dublin):
1. Consider only rows with `year === current year` (the year of `today`), a non-empty `vegetation_name`, and a
   name that is **not** a colony event (`/^(brood|pollen)\b/i`, the same test as `buildEvents`).
2. A row is **in flower** when `start_date <= today` and either
   - `end_date` is set and `end_date >= today`, or
   - `end_date` is null and `start_date >= today − 42 days` (inclusive: a start exactly 42 days ago counts).
3. Group by `eventKey(vegetation_name)`. A plant is listed when at least one of its rows is in flower; `since` is the
   earliest `start_date` of its in-flower rows; `name` is the name as `buildEvents` would show it.
4. Sort by `since` ascending, then `name`; keep at most 12.

Response key — **always present**, an empty array when nothing qualifies (including when the current year is not
among the requested years):
```json
"flowering_now": [
  { "key": "gorse", "name": "Gorse", "since": "2026-11-20" },
  { "key": "ivy", "name": "Ivy", "since": "2026-09-02" }
]
```
`key` must equal the `key` of the matching entry in `events`, so tcbc.ie can link the two.

### 3.4 Sign-up source
- **Login page** (`src/app/login/page.tsx`): read `ref` from the query string; accept it only if it matches
  `^[a-z0-9_-]{1,32}$` after lower-casing, otherwise ignore it. Keep the existing `signup=true` behaviour.
  - Email sign-up: add `signup_source: ref` to `options.data` in `supabase.auth.signUp` (next to `full_name`).
  - Google: append `&ref=<ref>` (URL-encoded) to the `redirectTo` callback URL in `signInWithOAuth`.
  - No ref → no change in behaviour at all.
- **Auth callback** (`src/app/auth/callback/route.ts`): after a successful `exchangeCodeForSession`, if `ref` is
  present and valid (same pattern), the user was created less than 10 minutes ago (`user.created_at`), and
  `user.user_metadata.signup_source` is not set, call `supabase.auth.updateUser({ data: { signup_source: ref } })`.
  Any failure here is ignored: it must never block or delay sign-in beyond that one call.
- **Privacy policy** (`src/app/(public)/privacy/page.tsx`): add this sentence where account information is
  described (wording exactly, it is checked):
  > When you sign up from a link on another site (for example tcbc.ie), we record which site it was, to understand how people find HiveCraic.

  and change "Last updated: November 2026" to "Last updated: December 2026".

### Database Connections (MCP Server)
- Apply the migration in 3.1 through the HiveCraic Supabase MCP; record the same SQL in `supabase/migrations/`.
- Verification queries to run through the MCP after applying (results go in the report, section 7):
  ```sql
  select * from public.public_galway_gdd_contributors order by year;
  select has_table_privilege('anon', 'public.public_galway_gdd_contributors', 'SELECT') as anon_select,
         has_table_privilege('authenticated', 'public.public_galway_gdd_contributors', 'SELECT') as auth_select;
  select column_name from information_schema.columns
   where table_schema = 'public' and table_name = 'public_galway_gdd_contributors' order by ordinal_position;
  ```
- Counting sign-ups later (for the owner, no code needed):
  ```sql
  select count(*) from auth.users where raw_user_meta_data->>'signup_source' = 'tcbc';
  ```

## 4. Edge Cases & Risks
* **Fewer than 5 beekeepers:** `beekeepers` is null — enforced in SQL, never in the route alone.
* **Missing end dates:** the 42-day cap stops an open record from staying "in flower" for the rest of the year.
* **Future end dates** (the tracker allows them): the plant stays listed until that date — accepted.
* **December starts** filed under next year's season: only `year === current year` counts — accepted.
* **Contributors view unavailable:** `contributors` omitted, rest of the feed unaffected.
* **Hostile `ref`:** pattern-checked, stored as metadata only, never rendered.
* **Returning Google users:** not marked (10-minute rule).
* **Backward compatibility:** tcbc.ie's current parser drops unknown keys, so this can go live before tcbc.ie uses it.

## 5. Implementation Phases
1. Migration (3.1): write, check live definitions, apply via MCP, run the verification queries.
2. Feed (3.2, 3.3): `EMBED_REGIONS`, `buildFloweringNow`, route.
3. Tests (section 6, D4) and docs (D5).
4. Sign-up source and privacy line (3.4).
5. Owner runs the build and tests; commit (logical commits, no `Co-Authored-By`); push when the owner says so.

## 6. Deliverables and acceptance checks
Each deliverable will be verified after deployment with the checks listed (from outside, against production, plus
reading the commits).

| # | Deliverable | Acceptance check |
|---|---|---|
| D1 | View `public_galway_gdd_contributors` live | Anon REST `GET /rest/v1/public_galway_gdd_contributors?select=*` returns rows with exactly the columns `year, observations, beekeepers`; every `beekeepers` is null or ≥ 5; `observations` per year equals the number of rows in `public_galway_gdd` for that year. Migration file present in `supabase/migrations/`. |
| D2 | Feed `contributors` | `GET https://www.hivecraic.com/api/embed/phenology?region=galway&years=2025,2026` has `contributors` with keys `"2025"` and `"2026"`, each `{observations: integer ≥ 0, beekeepers: integer ≥ 5 or null}`, matching D1. |
| D3 | Feed `flowering_now` | Same response has `flowering_now` (array, ≤ 12, sorted by `since`), each `{key, name, since}`; every `key` exists in `events`; every entry satisfies the rule in 3.3 when checked against `public_galway_gdd` for today. With `years=2024,2025` it is `[]`. |
| D4 | Tests | `tests/api/embed-phenology.test.ts` covers: contributors present and shaped as above; contributors omitted when that query fails (feed still 200); `flowering_now` — start today with no end (in), start 42 days ago with no end (in), 43 days ago with no end (out), end yesterday (out), end today (in), future end with an old start (in), start tomorrow (out), brood/pollen (out), previous year's row (out), more than 12 plants (12 kept), empty when the current year is not requested; existing tests unchanged and passing (run by the owner). |
| D5 | Docs | `docs/features/tcbc-phenology-feed.md` documents both keys under "Response (version 1)", the 42-day rule under "Rules", and the ≥ 5 rule under "Data path and privacy". |
| D6 | Unchanged contract | `version` is still 1; `region`, `years`, `events`, `gdd_sums`, `source` unchanged in shape; status codes and `Cache-Control` unchanged. |
| D7 | Sign-up source | In the commits: `ref` validation as in 3.4, `signup_source` in `signUp` `options.data`, `ref` on the Google `redirectTo`, the callback rule (valid ref, created < 10 min, not already set, errors ignored). Without `ref`, the login page and callback behave exactly as before. |
| D8 | Privacy policy | `https://www.hivecraic.com/privacy` contains the sentence in 3.4 word for word and "Last updated: December 2026". |

## 7. Report back
When done, report:
- the commit hashes and the migration file name;
- the output of the three verification queries in "Database Connections";
- the owner's build and test results;
- anything that differs from this brief, and why.
