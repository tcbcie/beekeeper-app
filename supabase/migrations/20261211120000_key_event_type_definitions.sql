-- Key event type definitions shown in the form (docs/features/key-event-type-definitions-plan.md)
-- A general, optional description per dropdown value; filled for the 23 active key event types.
-- Not exposed by any public view (public_galway_key_events stays event_type, year, event_date).

ALTER TABLE public.dropdown_values ADD COLUMN IF NOT EXISTS description text;

COMMENT ON COLUMN public.dropdown_values.description IS
  'Optional help text for a value. Key event types: the definition shown under Event Type ("Record the date ...").';

CREATE TEMP TABLE _key_event_type_definitions (value text, description text);
INSERT INTO _key_event_type_definitions VALUES
  ('First cleansing flight', 'Record the date most colonies fly in numbers for the first time after winter.'),
  ('First pollen collected', 'Record the date foragers are first seen bringing pollen in.'),
  ('First brood', 'Record the date the first eggs or open brood are seen in spring.'),
  ('First capped drone brood', 'Record the date the first capped drone cells are seen.'),
  ('First drones seen', 'Record the date the first adult drones are seen flying or at the entrance.'),
  ('First queen cups with eggs', 'Record the date an egg or larva is first seen in a queen cup.'),
  ('First capped swarm cell', 'Record the date the first capped queen cell made for swarming is seen.'),
  ('First swarm', 'Record the date the first swarm issues, from your colonies or seen nearby.'),
  ('June gap start', 'Record the date fresh nectar stops coming in and weight stays flat or falls.'),
  ('June gap end', 'Record the date fresh nectar comes in again after the June gap.'),
  ('Main flow start', 'Record the date the main summer flow, such as bramble or clover, clearly starts adding weight.'),
  ('Main flow end', 'Record the date the main summer flow stops adding weight.'),
  ('First drone eviction', 'Record the date workers are first seen dragging drones out.'),
  ('Ivy flow start', 'Record the date foragers first bring in ivy nectar or pollen.'),
  ('Last brood seen', 'Record the date of the last brood seen before the broodless winter period.'),
  ('First frost', 'Record the date of the first air frost at the apiary.'),
  ('Honey supers on', 'Record the date the first super goes on.'),
  ('Honey supers off', 'Record the date the last super comes off.'),
  ('Queen caging start', 'Record the date the queen is caged.'),
  ('Varroa treatment start', 'Record the date the treatment goes in.'),
  ('Varroa treatment end', 'Record the date the treatment comes out or ends.'),
  ('First virgin queen hatched (rearing batch)', 'Record the date the first virgin queen of a rearing batch emerges.'),
  ('First mated queen', 'Record the date the first queen from a rearing batch is seen laying.');

DO $$
DECLARE matched int;
BEGIN
  SELECT count(*) INTO matched
  FROM public.dropdown_values dv
  JOIN public.dropdown_categories dc ON dc.id = dv.category_id AND dc.category_key = 'key_event_type'
  JOIN _key_event_type_definitions d ON d.value = dv.value
  WHERE dv.is_active;
  IF matched <> 23 THEN
    RAISE EXCEPTION 'Expected 23 active key event types, matched %', matched;
  END IF;
END $$;

UPDATE public.dropdown_values dv
SET description = d.description, updated_at = now()
FROM _key_event_type_definitions d, public.dropdown_categories dc
WHERE dc.id = dv.category_id AND dc.category_key = 'key_event_type' AND dv.value = d.value;

DROP TABLE _key_event_type_definitions;
