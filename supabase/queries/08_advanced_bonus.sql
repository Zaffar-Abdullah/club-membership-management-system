-- 08_advanced_bonus.sql — bonus: view, window function, CTE, transaction (read-only demo)
-- VIEW already in the schema: v_application_details (security_invoker). Query it:
SELECT full_name, category_name, status, certificate_no FROM public.v_application_details ORDER BY submitted_at;
-- Window function: rank members by waiting time of pending applications
SELECT application_id, submitted_at, rank() OVER (ORDER BY submitted_at) AS queue_position
  FROM public.applications WHERE status = 'pending';
-- CTE: decisions per month
WITH monthly AS (SELECT date_trunc('month', reviewed_at) AS month, status FROM public.applications WHERE reviewed_at IS NOT NULL)
SELECT month::date, count(*) AS decisions, count(*) FILTER (WHERE status = 'approved') AS approved FROM monthly GROUP BY month ORDER BY month;
-- Stored function (backend logic) + trigger are in migrations/002_functions_triggers.sql:
--   review_application(), issue_certificate(), admin_dashboard_counts(), verify_certificate(), handle_new_user() trigger.
