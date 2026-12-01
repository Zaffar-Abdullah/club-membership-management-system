-- 02_dml.sql — DML: INSERT, UPDATE, DELETE on real project tables, using a throw-away category.
-- Run as the DB owner (SQL Editor). Everything is inside a transaction and ROLLED BACK, so no data changes.
BEGIN;
INSERT INTO public.membership_categories (category_name, description)          -- INSERT
VALUES ('Demo Category', 'Temporary category for DML demonstration');
UPDATE public.membership_categories SET description = 'Updated description', is_active = false   -- UPDATE
 WHERE category_name = 'Demo Category';
SELECT category_id, category_name, description, is_active FROM public.membership_categories
 WHERE category_name = 'Demo Category';                                                           -- shows the updated row
DELETE FROM public.membership_categories WHERE category_name = 'Demo Category';                   -- DELETE
SELECT count(*) AS demo_rows_left FROM public.membership_categories WHERE category_name = 'Demo Category';  -- expect 0
-- UPDATE with a real application (admin remark) — undone by ROLLBACK:
UPDATE public.applications SET admin_remark = 'Remark edited in demo' WHERE status = 'pending';
ROLLBACK;   -- use COMMIT only if you really want to keep changes
-- In the application the same operations happen through the UI: apply (INSERT), review (UPDATE via review_application), category manage (DELETE).
