-- 03_select_where_order_like.sql — Data Query Language
-- Q1 SELECT + WHERE + ORDER BY: pending applications, oldest first
SELECT application_id, user_id, category_id, submitted_at FROM public.applications
 WHERE status = 'pending' ORDER BY submitted_at ASC;
-- Q2 LIKE / ILIKE: members whose name starts with 'N' (case-insensitive)
SELECT full_name, email FROM public.profiles WHERE full_name ILIKE 'n%' ORDER BY full_name;
-- Q3 LIKE on an email pattern: demo applicant accounts only
SELECT full_name, email FROM public.profiles WHERE email LIKE 'demo.%@example.test' ORDER BY email;
-- Q4 IN + BETWEEN + DISTINCT + LIMIT
SELECT DISTINCT status FROM public.applications WHERE status IN ('approved','rejected') ORDER BY status;
SELECT application_id, submitted_at FROM public.applications
 WHERE submitted_at BETWEEN now() - interval '30 days' AND now() ORDER BY submitted_at DESC LIMIT 5;
-- Q5 IS NULL: applications still waiting (no review time)
SELECT application_id FROM public.applications WHERE reviewed_at IS NULL;
-- Expected: Q1 lists the 2 pending demo applications; Q2 returns Nusrat; Q3 the 6 demo applicants; Q4 two statuses.
