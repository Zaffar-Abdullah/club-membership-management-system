-- 06_joins.sql — INNER, LEFT, RIGHT, FULL JOIN
-- INNER JOIN: applicant name + category + status
SELECT p.full_name, mc.category_name, a.status
  FROM public.applications a
  INNER JOIN public.profiles p ON p.id = a.user_id
  INNER JOIN public.membership_categories mc ON mc.category_id = a.category_id
 ORDER BY a.submitted_at;
-- LEFT JOIN: every application, with its certificate number if one exists (NULL for pending/rejected)
SELECT p.full_name, a.status, c.certificate_no, c.issue_date
  FROM public.applications a JOIN public.profiles p ON p.id = a.user_id
  LEFT JOIN public.certificates c ON c.application_id = a.application_id ORDER BY a.application_id;
-- RIGHT JOIN: every category, even categories nobody has applied to (count 0)
SELECT mc.category_name, count(a.application_id) AS applications
  FROM public.applications a RIGHT JOIN public.membership_categories mc ON mc.category_id = a.category_id
 GROUP BY mc.category_name ORDER BY applications DESC, mc.category_name;
-- LEFT JOIN anti-join: registered users who never applied
SELECT p.full_name, p.email FROM public.profiles p
  LEFT JOIN public.applications a ON a.user_id = p.id WHERE a.application_id IS NULL AND p.role = 'member';
-- FULL JOIN: profiles vs applications overview
SELECT p.full_name, a.application_id FROM public.profiles p FULL JOIN public.applications a ON a.user_id = p.id ORDER BY p.full_name;
-- Audit trail with 4-table join
SELECT aa.action_date, adm.full_name AS admin_name, app.full_name AS applicant, aa.action, aa.remarks
  FROM public.admin_actions aa
  JOIN public.profiles adm ON adm.id = aa.admin_user_id
  JOIN public.applications a ON a.application_id = aa.application_id
  JOIN public.profiles app ON app.id = a.user_id ORDER BY aa.action_date;
-- Expected: INNER = 6 rows; LEFT shows certificate_no only for the 3 approved; RIGHT shows 'Associate Member' etc. with its counts and 0 for unused categories.
