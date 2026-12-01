-- =====================================================================
-- 002_functions_triggers.sql — business logic inside PostgreSQL (the "backend")
-- REPEAT-SAFE: CREATE OR REPLACE / DROP TRIGGER IF EXISTS (no table data touched).
-- =====================================================================

-- ---------- Profile auto-created on sign up (role is ALWAYS 'member') ----------
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_name  text := nullif(btrim(new.raw_user_meta_data ->> 'full_name'), '');
  v_phone text := nullif(btrim(new.raw_user_meta_data ->> 'phone'), '');
begin
  if v_name is null or char_length(v_name) < 2 then
    v_name := coalesce(nullif(split_part(new.email, '@', 1), ''), 'Member');
    if char_length(v_name) < 2 then v_name := v_name || '_'; end if;
  end if;
  if v_phone is not null and v_phone !~ '^[0-9+() -]{7,20}$' then
    v_phone := null;                      -- never block sign-up because of a bad phone
  end if;
  insert into public.profiles (id, full_name, email, phone)
  values (new.id, v_name, new.email, v_phone)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Authorization helper (SECURITY DEFINER avoids RLS recursion) ----------
create or replace function public.is_admin()
returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;

-- ---------- Certificate issuing (internal: NOT callable by browser clients) ----------
create or replace function public.issue_certificate(p_application_id bigint)
returns text
language plpgsql security definer set search_path = public as $$
declare v_no text;
begin
  select certificate_no into v_no from public.certificates where application_id = p_application_id;
  if v_no is not null then
    return v_no;                          -- one certificate per application, never duplicated
  end if;
  if not exists (select 1 from public.applications
                 where application_id = p_application_id and status = 'approved') then
    raise exception 'Certificate can only be issued for an approved application'
      using errcode = '22023';
  end if;
  v_no := 'CMS-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.certificate_no_seq')::text, 5, '0');
  insert into public.certificates (application_id, certificate_no) values (p_application_id, v_no);
  return v_no;
end $$;

-- ---------- Admin: approve / reject (one atomic transaction) ----------
create or replace function public.review_application(
  p_application_id bigint, p_status text, p_remark text default null)
returns text                              -- certificate number when approved, else NULL
language plpgsql security definer set search_path = public as $$
declare
  v_admin  uuid := auth.uid();
  v_old    text;
  v_remark text := nullif(btrim(p_remark), '');
  v_no     text;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can review applications' using errcode = '42501';
  end if;
  if p_status not in ('approved', 'rejected') then
    raise exception 'Status must be approved or rejected' using errcode = '22023';
  end if;
  if p_status = 'rejected' and v_remark is null then
    raise exception 'A remark is required when rejecting an application' using errcode = '22023';
  end if;

  select status into v_old from public.applications
   where application_id = p_application_id for update;
  if not found then
    raise exception 'Application % not found', p_application_id using errcode = 'P0002';
  end if;
  if v_old <> 'pending' then
    raise exception 'Application is already % and cannot be reviewed again', v_old using errcode = '22023';
  end if;

  update public.applications
     set status = p_status, admin_remark = v_remark, reviewed_at = now(), reviewed_by = v_admin
   where application_id = p_application_id;
  insert into public.admin_actions (admin_user_id, application_id, action, remarks)
  values (v_admin, p_application_id, p_status, v_remark);

  if p_status = 'approved' then
    v_no := public.issue_certificate(p_application_id);
    insert into public.admin_actions (admin_user_id, application_id, action, remarks)
    values (v_admin, p_application_id, 'certificate_issued', v_no);
  end if;
  return v_no;
end $$;

-- ---------- Admin: change the remark of an already reviewed application ----------
create or replace function public.update_application_remark(p_application_id bigint, p_remark text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_remark text := nullif(btrim(p_remark), '');
begin
  if not public.is_admin() then
    raise exception 'Only an admin can edit remarks' using errcode = '42501';
  end if;
  update public.applications set admin_remark = v_remark where application_id = p_application_id;
  if not found then
    raise exception 'Application % not found', p_application_id using errcode = 'P0002';
  end if;
  insert into public.admin_actions (admin_user_id, application_id, action, remarks)
  values (auth.uid(), p_application_id, 'remark_updated', v_remark);
end $$;

-- ---------- Admin: update member information ----------
create or replace function public.admin_update_member(p_user_id uuid, p_full_name text, p_phone text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Only an admin can update members' using errcode = '42501';
  end if;
  update public.profiles
     set full_name = btrim(p_full_name), phone = nullif(btrim(p_phone), '')
   where id = p_user_id;
  if not found then
    raise exception 'Member not found' using errcode = 'P0002';
  end if;
end $$;

-- ---------- Admin dashboard numbers (real DB aggregates) ----------
create or replace function public.admin_dashboard_counts()
returns table (pending bigint, approved bigint, rejected bigint, total bigint, certificates bigint)
language plpgsql security definer stable set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Only an admin can view dashboard statistics' using errcode = '42501';
  end if;
  return query
    select count(*) filter (where a.status = 'pending'),
           count(*) filter (where a.status = 'approved'),
           count(*) filter (where a.status = 'rejected'),
           count(*),
           (select count(*) from public.certificates)
      from public.applications a;
end $$;

-- ---------- Public certificate verification (callable without login) ----------
create or replace function public.verify_certificate(p_certificate_no text)
returns table (certificate_no text, issue_date date, member_name text, category_name text, is_valid boolean)
language sql security definer stable set search_path = public as $$
  select c.certificate_no, c.issue_date, p.full_name, mc.category_name, (a.status = 'approved')
    from public.certificates c
    join public.applications a            on a.application_id = c.application_id
    join public.profiles p                on p.id = a.user_id
    join public.membership_categories mc  on mc.category_id = a.category_id
   where c.certificate_no = upper(btrim(p_certificate_no))
$$;

-- ---------- Read model used by both UIs (RLS of the caller still applies) ----------
create or replace view public.v_application_details
with (security_invoker = true) as
select a.application_id, a.user_id, p.full_name, p.email, p.phone,
       mc.category_id, mc.category_name, a.status, a.motivation, a.admin_remark,
       a.submitted_at, a.reviewed_at, c.certificate_no, c.issue_date
  from public.applications a
  join public.profiles p               on p.id = a.user_id
  join public.membership_categories mc on mc.category_id = a.category_id
  left join public.certificates c      on c.application_id = a.application_id;
