-- 07_subqueries.sql — Subqueries and nested queries
-- Scalar subquery: applications submitted before the average submission time
SELECT application_id, submitted_at FROM public.applications
 WHERE submitted_at <= (SELECT to_timestamp(avg(extract(epoch FROM submitted_at))) FROM public.applications);
-- IN subquery: members who hold a certificate
SELECT full_name, email FROM public.profiles
 WHERE id IN (SELECT a.user_id FROM public.applications a WHERE a.application_id IN (SELECT application_id FROM public.certificates));
-- NOT EXISTS: members with no application at all
SELECT full_name FROM public.profiles p WHERE p.role = 'member'
   AND NOT EXISTS (SELECT 1 FROM public.applications a WHERE a.user_id = p.id);
-- Correlated subquery: each application whose decision took longer than the average for its own category
SELECT a.application_id, a.category_id, a.reviewed_at - a.submitted_at AS decision_time
  FROM public.applications a
 WHERE a.reviewed_at IS NOT NULL
   AND (a.reviewed_at - a.submitted_at) > (SELECT avg(b.reviewed_at - b.submitted_at)
                                             FROM public.applications b
                                            WHERE b.category_id = a.category_id AND b.reviewed_at IS NOT NULL);
-- Derived table (nested in FROM): category with the most applications
SELECT category_name, total FROM (
  SELECT mc.category_name, count(*) AS total FROM public.applications a
    JOIN public.membership_categories mc ON mc.category_id = a.category_id GROUP BY mc.category_name) t
 WHERE total = (SELECT max(x) FROM (SELECT count(*) AS x FROM public.applications GROUP BY category_id) m);
-- Expected: certificate holders = Rahim, Nusrat, Mim; members without application = none in demo seed.
