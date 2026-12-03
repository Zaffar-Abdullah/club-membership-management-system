-- =====================================================================
-- 001_schema.sql — Club Membership Management System (PostgreSQL / Supabase)
-- REPEAT-SAFE: uses IF NOT EXISTS. It NEVER drops tables or deletes data.
-- Run order: 001_schema.sql -> 002_functions_triggers.sql -> 003_rls_policies.sql -> seed.sql
-- (or run supabase/setup_all.sql, which is these files concatenated)
-- =====================================================================

-- USERS (proposal) = public.profiles, linked 1:1 to Supabase Auth (auth.users).
-- password_hash from the proposal ERD is stored by Supabase Auth (auth.users.encrypted_password),
-- never in a public table.
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null check (char_length(btrim(full_name)) >= 2),
  email       text not null,
  phone       text check (phone is null or phone ~ '^[0-9+() -]{7,20}$'),
  role        text not null default 'member' check (role in ('member', 'admin')),
  created_at  timestamptz not null default now(),
  constraint profiles_email_key unique (email)
);

create table if not exists public.membership_categories (
  category_id    integer generated always as identity primary key,
  category_name  text not null check (char_length(btrim(category_name)) >= 2),
  description    text,
  is_active      boolean not null default true,
  constraint membership_categories_name_key unique (category_name)
);

create table if not exists public.applications (
  application_id  bigint generated always as identity primary key,
  user_id         uuid    not null default auth.uid()
                          references public.profiles (id) on delete cascade,
  category_id     integer not null
                          references public.membership_categories (category_id) on delete restrict,
  motivation      text check (motivation is null or char_length(motivation) <= 1000),
  submitted_at    timestamptz not null default now(),
  status          text not null default 'pending'
                          check (status in ('pending', 'approved', 'rejected')),
  admin_remark    text check (admin_remark is null or char_length(admin_remark) <= 1000),
  reviewed_at     timestamptz,
  reviewed_by     uuid references public.profiles (id) on delete set null,
  -- a decision always has a decision time; a pending application has none
  constraint applications_review_consistency check (
    (status = 'pending' and reviewed_at is null) or
    (status <> 'pending' and reviewed_at is not null)
  )
);

-- A user may have only ONE open (pending/approved) application; a rejected user may re-apply.
create unique index if not exists applications_one_open_per_user
  on public.applications (user_id) where status in ('pending', 'approved');
create index if not exists applications_status_idx   on public.applications (status);
create index if not exists applications_category_idx on public.applications (category_id);

create sequence if not exists public.certificate_no_seq start 1001;

create table if not exists public.certificates (
  certificate_id  bigint generated always as identity primary key,
  application_id  bigint not null unique
                         references public.applications (application_id) on delete cascade,
  certificate_no  text   not null unique check (certificate_no ~ '^CMS-[0-9]{4}-[0-9]{5,}$'),
  issue_date      date   not null default current_date
);

create table if not exists public.admin_actions (
  action_id       bigint generated always as identity primary key,
  admin_user_id   uuid   not null references public.profiles (id) on delete restrict,
  application_id  bigint not null references public.applications (application_id) on delete cascade,
  action          text   not null
                         check (action in ('approved', 'rejected', 'remark_updated', 'certificate_issued')),
  remarks         text,
  action_date     timestamptz not null default now()
);
create index if not exists admin_actions_application_idx on public.admin_actions (application_id);
create index if not exists admin_actions_admin_idx       on public.admin_actions (admin_user_id);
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
-- =====================================================================
-- 004_notices_chat.sql — Club Notices (admin publishes) + Central Club Chat (approved members & admins)
-- REPEAT-SAFE: IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS. It never deletes data.
-- Run AFTER 001_schema.sql, 002_functions_triggers.sql, 003_rls_policies.sql (it uses is_admin()).
--
-- Who can do what (enforced HERE, in the database, not only by hiding buttons):
--   Notices : every logged-in user can READ;  only an admin can publish / edit / pin / delete.
--   Chat    : only APPROVED members and admins can read and send;  a user can delete only their own
--             message;  an admin can delete any message.  Nobody can edit a message or fake a sender.
-- =====================================================================

-- ---------- 1. TABLES ----------
create table if not exists public.notices (
  notice_id   bigint generated always as identity primary key,
  title       text        not null check (char_length(btrim(title)) between 3 and 150),
  body        text        not null check (char_length(btrim(body))  between 1 and 4000),
  is_pinned   boolean     not null default false,
  author_id   uuid        not null default auth.uid()
                          references public.profiles (id) on delete restrict,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz
);
create index if not exists notices_order_idx on public.notices (is_pinned desc, created_at desc);

create table if not exists public.chat_messages (
  message_id  bigint generated always as identity primary key,
  user_id     uuid        not null default auth.uid()
                          references public.profiles (id) on delete cascade,
  content     text        not null check (char_length(btrim(content)) between 1 and 1000),
  created_at  timestamptz not null default now()
);
create index if not exists chat_messages_created_idx on public.chat_messages (created_at, message_id);
create index if not exists chat_messages_user_idx    on public.chat_messages (user_id);

-- ---------- 2. TRIGGER: remember when a notice was edited ----------
create or replace function public.touch_notice()
returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists notices_touch on public.notices;
create trigger notices_touch
  before update on public.notices
  for each row execute function public.touch_notice();

-- ---------- 3. HELPER: is the caller an approved member (or an admin)? ----------
create or replace function public.is_club_member()
returns boolean
language sql security definer stable set search_path = public as
$$ select public.is_admin()
       or exists (select 1 from public.applications a
                   where a.user_id = auth.uid() and a.status = 'approved') $$;

-- ---------- 4. READ FUNCTIONS (they add the author/sender NAME, which RLS on profiles hides) ----------
create or replace function public.get_notices()
returns table (notice_id bigint, title text, body text, is_pinned boolean,
               author_name text, created_at timestamptz, updated_at timestamptz)
language plpgsql security definer stable set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Please log in to read notices' using errcode = '42501';
  end if;
  return query
    select n.notice_id, n.title, n.body, n.is_pinned, p.full_name, n.created_at, n.updated_at
      from public.notices n
      join public.profiles p on p.id = n.author_id
     order by n.is_pinned desc, n.created_at desc;
end $$;

create or replace function public.get_chat_messages(p_limit integer default 100)
returns table (message_id bigint, user_id uuid, sender_name text, sender_role text,
               content text, created_at timestamptz)
language plpgsql security definer stable set search_path = public as $$
begin
  if not public.is_club_member() then
    raise exception 'Chat is available to approved members only' using errcode = '42501';
  end if;
  return query
    select t.message_id, t.user_id, t.full_name, t.role, t.content, t.created_at
      from (select m.message_id, m.user_id, p.full_name, p.role, m.content, m.created_at
              from public.chat_messages m
              join public.profiles p on p.id = m.user_id
             order by m.message_id desc
             limit least(greatest(coalesce(p_limit, 100), 1), 200)) t
     order by t.message_id;
end $$;

-- ---------- 5. ROW LEVEL SECURITY ----------
alter table public.notices       enable row level security;
alter table public.chat_messages enable row level security;

revoke all on public.notices, public.chat_messages from anon, authenticated, public;

grant select                                   on public.notices to authenticated;
grant insert (title, body, is_pinned)          on public.notices to authenticated;
grant update (title, body, is_pinned)          on public.notices to authenticated;
grant delete                                   on public.notices to authenticated;

grant select                                   on public.chat_messages to authenticated;
grant insert (content)                         on public.chat_messages to authenticated;
grant delete                                   on public.chat_messages to authenticated;

-- notices: everyone logged in reads, only admin writes
drop policy if exists notices_select on public.notices;
create policy notices_select on public.notices for select to authenticated using (true);

drop policy if exists notices_admin_insert on public.notices;
create policy notices_admin_insert on public.notices for insert to authenticated
  with check (public.is_admin() and author_id = auth.uid());

drop policy if exists notices_admin_update on public.notices;
create policy notices_admin_update on public.notices for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists notices_admin_delete on public.notices;
create policy notices_admin_delete on public.notices for delete to authenticated
  using (public.is_admin());

-- chat: approved members + admins only
drop policy if exists chat_select on public.chat_messages;
create policy chat_select on public.chat_messages for select to authenticated
  using (public.is_club_member());

drop policy if exists chat_insert on public.chat_messages;
create policy chat_insert on public.chat_messages for insert to authenticated
  with check (user_id = auth.uid() and public.is_club_member());

drop policy if exists chat_delete on public.chat_messages;
create policy chat_delete on public.chat_messages for delete to authenticated
  using (public.is_club_member() and (user_id = auth.uid() or public.is_admin()));

-- ---------- 6. FUNCTION PRIVILEGES ----------
revoke execute on function public.is_club_member()                   from public, anon;
revoke execute on function public.get_notices()                      from public, anon;
revoke execute on function public.get_chat_messages(integer)         from public, anon;
grant  execute on function public.is_club_member()                   to authenticated;
grant  execute on function public.get_notices()                      to authenticated;
grant  execute on function public.get_chat_messages(integer)         to authenticated;
