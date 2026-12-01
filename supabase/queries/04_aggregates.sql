-- 04_aggregates.sql — COUNT, SUM, AVG, MIN, MAX
-- There is no fee/amount column, so no fake revenue is invented. SUM is applied to a 0/1 flag (meaningful record count).
SELECT count(*) AS total_applications,                                   -- COUNT
       count(reviewed_at) AS reviewed_applications,                      -- COUNT ignores NULL
       sum(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved_count,   -- SUM of a 0/1 flag = number of approved rows
       min(submitted_at) AS first_application,                           -- MIN
       max(submitted_at) AS latest_application                           -- MAX
  FROM public.applications;
-- AVG: average processing time (a real calculated measure) in days
SELECT round(avg(extract(epoch FROM (reviewed_at - submitted_at)) / 86400)::numeric, 2) AS avg_days_to_decision,
       min(reviewed_at - submitted_at) AS fastest, max(reviewed_at - submitted_at) AS slowest
  FROM public.applications WHERE reviewed_at IS NOT NULL;
-- Expected (demo seed): total 6, reviewed 4, approved 3; AVG decision time 2.75 days.
