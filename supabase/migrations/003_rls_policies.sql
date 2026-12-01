-- =====================================================================
-- 003_rls_policies.sql — Row Level Security + least-privilege grants
-- REPEAT-SAFE (drop policy if exists / re-grant). No table data is touched.
-- Principle: the browser holds only the public anon key, so the DATABASE enforces authorization.
-- Applications / certificates / audit rows can ONLY be changed through the SECURITY DEFINER
-- functions in 002 (review_application, ...). There is no direct client UPDATE/DELETE on them.
-- =====================================================================

alter table public.profiles              enable row level security;
alter table public.membership_categories enable row level security;
alter table public.applications          enable row level security;
alter table public.certificates          enable row level security;
alter table public.admin_actions         enable row level security;

-- Start from zero privileges, then grant exactly what is needed.
revoke all on public.profiles, public.membership_categories, public.applications,
              public.certificates, public.admin_actions, public.v_application_details
  from anon, authenticated, public;

grant select on public.profiles, public.membership_categories, public.applications,
                public.certificates, public.admin_actions, public.v_application_details
  to authenticated;
grant update (full_name, phone)        on public.profiles to authenticated;   -- NOT role/email
grant insert (category_id, motivation) on public.applications to authenticated;
grant insert, update, delete           on public.membership_categories to authenticated; -- admin-only via policy

-- ---------- profiles ----------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- ---------- membership_categories ----------
drop policy if exists categories_select on public.membership_categories;
create policy categories_select on public.membership_categories for select to authenticated
  using (true);
drop policy if exists categories_admin_insert on public.membership_categories;
create policy categories_admin_insert on public.membership_categories for insert to authenticated
  with check (public.is_admin());
drop policy if exists categories_admin_update on public.membership_categories;
create policy categories_admin_update on public.membership_categories for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists categories_admin_delete on public.membership_categories;
create policy categories_admin_delete on public.membership_categories for delete to authenticated
  using (public.is_admin());

-- ---------- applications ----------
drop policy if exists applications_select on public.applications;
create policy applications_select on public.applications for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists applications_insert_own on public.applications;
create policy applications_insert_own on public.applications for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'pending'
    and exists (select 1 from public.membership_categories c
                where c.category_id = applications.category_id and c.is_active)
  );

-- ---------- certificates (read-only for clients) ----------
drop policy if exists certificates_select on public.certificates;
create policy certificates_select on public.certificates for select to authenticated
  using (
    public.is_admin()
    or exists (select 1 from public.applications a
               where a.application_id = certificates.application_id and a.user_id = auth.uid())
  );

-- ---------- admin_actions (admin read-only; rows written only by functions) ----------
drop policy if exists admin_actions_select on public.admin_actions;
create policy admin_actions_select on public.admin_actions for select to authenticated
  using (public.is_admin());

-- ---------- function EXECUTE privileges ----------
revoke execute on function public.handle_new_user()                         from public, anon, authenticated;
revoke execute on function public.issue_certificate(bigint)                 from public, anon, authenticated;
revoke execute on function public.is_admin()                                from public, anon;
revoke execute on function public.review_application(bigint, text, text)   from public, anon;
revoke execute on function public.update_application_remark(bigint, text)  from public, anon;
revoke execute on function public.admin_update_member(uuid, text, text)    from public, anon;
revoke execute on function public.admin_dashboard_counts()                 from public, anon;
revoke execute on function public.verify_certificate(text)                 from public;

grant execute on function public.is_admin()                                 to authenticated;
grant execute on function public.review_application(bigint, text, text)    to authenticated;
grant execute on function public.update_application_remark(bigint, text)   to authenticated;
grant execute on function public.admin_update_member(uuid, text, text)     to authenticated;
grant execute on function public.admin_dashboard_counts()                  to authenticated;
grant execute on function public.verify_certificate(text)                  to anon, authenticated;
