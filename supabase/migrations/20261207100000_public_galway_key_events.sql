-- Key events can be shared, opt-in, per event. Shared Galway events are published on the public research embed
-- (tcbc.ie) as event type, year and date only: no notes, ids, apiary or place.
-- Bounding box checked against the live public_galway_gdd on 07/12/2026 (same box).
ALTER TABLE public.key_events ADD COLUMN IF NOT EXISTS is_shared boolean NOT NULL DEFAULT false;

-- Not security_invoker (like public_galway_gdd): it reads key_events as its owner, which is what lets anon see
-- shared rows while key_events itself stays closed by RLS.
CREATE OR REPLACE VIEW public.public_galway_key_events AS
SELECT dv.value AS event_type, k.year, k.event_date
FROM public.key_events k
  JOIN public.apiaries a ON a.id = k.apiary_id
  JOIN public.dropdown_values dv ON dv.id = k.event_type_id
WHERE k.is_shared = true
  AND a.latitude >= 53.00 AND a.latitude <= 53.80 AND a.longitude >= -10.20 AND a.longitude <= -8.30;

REVOKE ALL ON public.public_galway_key_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_galway_key_events TO anon;
