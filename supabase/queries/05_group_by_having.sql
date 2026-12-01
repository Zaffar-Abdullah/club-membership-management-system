-- 05_group_by_having.sql — GROUP BY and HAVING
-- Applications per status
SELECT status, count(*) AS total FROM public.applications GROUP BY status ORDER BY total DESC;
-- Applications per category, only categories with at least 2 applications (HAVING filters GROUPS, WHERE filters ROWS)
SELECT mc.category_name, count(*) AS total
  FROM public.applications a JOIN public.membership_categories mc ON mc.category_id = a.category_id
 GROUP BY mc.category_name HAVING count(*) >= 2 ORDER BY total DESC;
-- Approval rate per category (percentage of decided applications that were approved)
SELECT mc.category_name,
       count(*) FILTER (WHERE a.status <> 'pending') AS decided,
       round(100.0 * count(*) FILTER (WHERE a.status = 'approved')
             / NULLIF(count(*) FILTER (WHERE a.status <> 'pending'), 0), 1) AS approval_pct
  FROM public.applications a JOIN public.membership_categories mc USING (category_id)
 GROUP BY mc.category_name HAVING count(*) FILTER (WHERE a.status <> 'pending') > 0 ORDER BY approval_pct DESC;
-- Admin workload: actions per admin
SELECT p.full_name AS admin_name, count(*) AS actions FROM public.admin_actions aa
  JOIN public.profiles p ON p.id = aa.admin_user_id GROUP BY p.full_name HAVING count(*) > 0;
-- Expected: status groups approved=3, pending=2, rejected=1; Regular Member and Student Member have 2 applications each.
