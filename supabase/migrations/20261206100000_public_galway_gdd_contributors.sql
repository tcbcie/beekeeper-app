-- Yearly totals of shared Galway GDD observations for the public tcbc.ie feed. The beekeeper count is
-- withheld (NULL) below 5 so that small groups cannot be singled out. No ids, names or positions.
-- Same bounding box as public_galway_gdd. Not security_invoker: like public_galway_gdd it reads the
-- internal shared_gdd_records_community view as its owner. See docs/features/tcbc-phenology-feed.md.
CREATE OR REPLACE VIEW public.public_galway_gdd_contributors AS
SELECT year,
       count(*)::int AS observations,
       CASE WHEN count(DISTINCT user_id) >= 5 THEN count(DISTINCT user_id)::int END AS beekeepers
FROM public.shared_gdd_records_community
WHERE latitude >= 53.00 AND latitude <= 53.80 AND longitude >= -10.20 AND longitude <= -8.30
GROUP BY year;

-- anon is revoked too, so that it keeps SELECT only (not the default privileges on new objects)
REVOKE ALL ON public.public_galway_gdd_contributors FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_galway_gdd_contributors TO anon;
