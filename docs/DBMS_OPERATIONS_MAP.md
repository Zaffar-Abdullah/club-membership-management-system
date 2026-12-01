# DBMS operations map (Project Declaration §2.5)
All files are in `supabase/queries/` and were run on seeded demo data (PostgreSQL 16, local test). Schema: `supabase/migrations/`.

| Operation | File | Section / example | Tables used |
|---|---|---|---|
| DDL: CREATE, ALTER, DROP | `01_ddl.sql` | CREATE TABLE/INDEX/VIEW, ALTER ADD COLUMN/CONSTRAINT/RENAME, DROP (demo objects only) | demo_member_notes (temporary), profiles |
| DML: INSERT, UPDATE, DELETE | `02_dml.sql` | throw-away category + application remark, inside BEGIN…ROLLBACK | membership_categories, applications |
| SELECT, WHERE, ORDER BY, LIKE | `03_select_where_order_like.sql` | Q1–Q5 (pending list, ILIKE, IN/BETWEEN/DISTINCT/LIMIT, IS NULL) | applications, profiles |
| COUNT, SUM, AVG, MIN, MAX | `04_aggregates.sql` | totals, SUM of 0/1 flag (no fee column exists), AVG decision time | applications |
| GROUP BY, HAVING | `05_group_by_having.sql` | per status, per category, approval rate, admin workload | applications, membership_categories, admin_actions, profiles |
| INNER / LEFT / RIGHT (/FULL) JOIN | `06_joins.sql` | applicant+category, certificates, categories with 0 apps, anti-join, audit trail | all five tables |
| Subqueries / nested | `07_subqueries.sql` | scalar, IN, NOT EXISTS, correlated, derived table | applications, certificates, profiles |
| Advanced (bonus) | `08_advanced_bonus.sql`, `migrations/002_functions_triggers.sql` | view, window function, CTE, functions, trigger, constraints, indexes, RLS | v_application_details + functions |

Where the app itself uses them: apply = INSERT, review = UPDATE via `review_application` (+INSERT audit/certificate), member edit = UPDATE, dashboard = COUNT … FILTER, application list = JOIN view.
Assignment (due 12 Dec 2026): build the DOCX from this map after the schema is frozen; re-run every query against the final schema first.
