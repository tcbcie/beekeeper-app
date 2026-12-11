-- Spring flow start / end: two new observation key event types, with their definitions
-- (owner request 11/12/2026; see docs/features/key-events.md). Same shape as 20261211100000 and 20261211120000.

INSERT INTO public.dropdown_values (category_id, value, display_order, is_active, key_event_kind, description)
SELECT dc.id, v.value, v.display_order, true, 'observation', v.description
FROM public.dropdown_categories dc,
  (VALUES
    ('Spring flow start', 55, 'Record the date the spring flow, such as dandelion, sycamore or hawthorn, clearly starts adding weight.'),
    ('Spring flow end', 85, 'Record the date the spring flow stops adding weight.')
  ) AS v(value, display_order, description)
WHERE dc.category_key = 'key_event_type'
ON CONFLICT (category_id, value) DO NOTHING;
