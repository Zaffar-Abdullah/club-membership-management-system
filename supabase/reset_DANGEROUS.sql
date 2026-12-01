-- =====================================================================
-- !!! DESTRUCTIVE — DEMO RESET ONLY. NEVER RUN ON A DATABASE WITH DATA YOU NEED. !!!
-- Deletes ALL project tables, functions and their data in the public schema.
-- Login accounts in auth.users are kept (profiles are re-created by the 001-003 migrations + backfill below).
-- Take a backup / export first. After this, re-run setup_all.sql and seed.sql.
-- To arm the script, change the next line from 'NO' to 'YES-DELETE-EVERYTHING'.
-- =====================================================================
do $$
declare v_confirm text := 'NO';
begin
  if v_confirm <> 'YES-DELETE-EVERYTHING' then
    raise exception 'Reset not armed. Edit v_confirm only if you really want to delete all project data.';
  end if;
  drop trigger if exists on_auth_user_created on auth.users;
  drop view  if exists public.v_application_details;
  drop table if exists public.admin_actions, public.certificates, public.applications,
                       public.membership_categories, public.profiles cascade;
  drop function if exists public.handle_new_user();
  drop function if exists public.is_admin();
  drop function if exists public.issue_certificate(bigint);
  drop function if exists public.review_application(bigint, text, text);
  drop function if exists public.update_application_remark(bigint, text);
  drop function if exists public.admin_update_member(uuid, text, text);
  drop function if exists public.admin_dashboard_counts();
  drop function if exists public.verify_certificate(text);
  drop sequence if exists public.certificate_no_seq;
end $$;
