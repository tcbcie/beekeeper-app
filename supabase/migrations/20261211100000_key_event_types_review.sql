-- Key event types fit for public phenology (docs/features/key-event-types-review-plan.md)
-- Part A: sentence-case names, 7 new observation types, seasonal order, retire Turnover Observed,
--         unshare events of management types.
-- Part B: key_event_kind (observation | management); only observations reach the public view.

ALTER TABLE public.dropdown_values
  ADD COLUMN IF NOT EXISTS key_event_kind text
  CHECK (key_event_kind IN ('observation', 'management'));

COMMENT ON COLUMN public.dropdown_values.key_event_kind IS
  'Key event types only: observation (season-driven, can be shared publicly) or management (the beekeeper''s decision, always private). Null = not classified, never shared.';

-- Existing types: old name -> new name, seasonal order, kind (key events reference types by id)
CREATE TEMP TABLE _key_event_type_map (old_value text, new_value text, display_order int, kind text, active boolean);
INSERT INTO _key_event_type_map VALUES
  ('First Pollen Collected', 'First pollen collected', 20, 'observation', true),
  ('First Brood', 'First brood', 30, 'observation', true),
  ('First capped drone brood', 'First capped drone brood', 40, 'observation', true),
  ('First drones seen', 'First drones seen', 50, 'observation', true),
  ('First capped Swarmcell', 'First capped swarm cell', 70, 'observation', true),
  ('First Swarm', 'First swarm', 80, 'observation', true),
  ('Main Flow Start', 'Main flow start', 100, 'observation', true),
  ('Main Flow End', 'Main flow end', 110, 'observation', true),
  ('First Frost', 'First frost', 150, 'observation', true),
  ('Honey Supers On', 'Honey supers on', 200, 'management', true),
  ('Honey Supers Off', 'Honey supers off', 210, 'management', true),
  ('Queen Caging Start', 'Queen caging start', 220, 'management', true),
  ('Varroa Treatment Start', 'Varroa treatment start', 230, 'management', true),
  ('Varroa Treatment End', 'Varroa treatment end', 240, 'management', true),
  ('First hatched Virgin Queen from Rearing Batch', 'First virgin queen hatched (rearing batch)', 250, 'management', true),
  ('First mated Queen', 'First mated queen', 260, 'management', true),
  ('Turnover Observed', 'Turnover Observed', 900, NULL, false);

DO $$
DECLARE matched int;
BEGIN
  SELECT count(*) INTO matched
  FROM public.dropdown_values dv
  JOIN public.dropdown_categories dc ON dc.id = dv.category_id AND dc.category_key = 'key_event_type'
  JOIN _key_event_type_map m ON m.old_value = dv.value;
  IF matched <> 17 THEN
    RAISE EXCEPTION 'Expected 17 existing key event types, matched %', matched;
  END IF;
END $$;

UPDATE public.dropdown_values dv
SET value = m.new_value, display_order = m.display_order, key_event_kind = m.kind,
    is_active = m.active, updated_at = now()
FROM _key_event_type_map m, public.dropdown_categories dc
WHERE dc.id = dv.category_id AND dc.category_key = 'key_event_type' AND dv.value = m.old_value;

DROP TABLE _key_event_type_map;

-- New observation types
INSERT INTO public.dropdown_values (category_id, value, display_order, is_active, key_event_kind)
SELECT dc.id, v.value, v.display_order, true, 'observation'
FROM public.dropdown_categories dc,
  (VALUES ('First cleansing flight', 10), ('First queen cups with eggs', 60), ('June gap start', 90),
          ('June gap end', 95), ('First drone eviction', 120), ('Ivy flow start', 130),
          ('Last brood seen', 140)) AS v(value, display_order)
WHERE dc.category_key = 'key_event_type'
ON CONFLICT (category_id, value) DO NOTHING;

-- Events of management types are never shared
UPDATE public.key_events k
SET is_shared = false
FROM public.dropdown_values dv
WHERE dv.id = k.event_type_id AND k.is_shared AND dv.key_event_kind IS DISTINCT FROM 'observation';

-- Public view: observations only (same columns; existing grants are kept)
CREATE OR REPLACE VIEW public.public_galway_key_events AS
SELECT dv.value AS event_type, k.year, k.event_date
FROM public.key_events k
JOIN public.apiaries a ON a.id = k.apiary_id
JOIN public.dropdown_values dv ON dv.id = k.event_type_id
WHERE k.is_shared = true
  AND dv.key_event_kind = 'observation'
  AND a.latitude >= 53.00 AND a.latitude <= 53.80
  AND a.longitude >= -10.20 AND a.longitude <= -8.30;
