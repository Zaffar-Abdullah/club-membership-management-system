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
