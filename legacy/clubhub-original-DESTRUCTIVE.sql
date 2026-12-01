-- =====================================================================
--  ClubHub – COMPLETE Supabase setup (re-runnable, single file)
--  Run in Supabase Dashboard > SQL Editor > New query > Run
--  Safe to run again and again. WARNING: each run first deletes all ClubHub tables/data (login accounts are kept).
--  Admin account: rajin0181@gmail.com
-- =====================================================================

-- ---------- 0. CLEAN OLD VERSION ----------
drop trigger if exists on_auth_user_created on auth.users;
drop policy if exists "club members upload chat files" on storage.objects;
drop table if exists event_rsvps, events, messages, notices, memberships, clubs, profiles cascade;
drop function if exists handle_new_user();
drop function if exists is_admin();
drop function if exists owns_club(uuid);
drop function if exists is_approved(uuid);
drop function if exists club_members(uuid);
drop function if exists assign_member_code();
drop sequence if exists membership_seq;

-- ---------- 1. TABLES ----------
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text,
  email text,
  bio text,
  role text not null default 'member' check (role in ('member','admin')),
  created_at timestamptz default now()
);

create table clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  admin_id uuid references profiles(id) default auth.uid(),
  created_at timestamptz default now()
);

create table memberships (
  id uuid primary key default gen_random_uuid(),
  club_id uuid references clubs on delete cascade,
  user_id uuid references profiles(id) on delete cascade default auth.uid(),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  member_code text unique,   -- membership ID, created automatically when admin approves
  approved_at timestamptz,   -- date the admin approved
  created_at timestamptz default now(),
  unique (club_id, user_id)
);

create table notices (
  id uuid primary key default gen_random_uuid(),
  club_id uuid references clubs on delete cascade,
  author_id uuid references profiles(id) default auth.uid(),
  title text not null,
  body text not null,
  pinned boolean not null default false,
  updated_at timestamptz,
  created_at timestamptz default now()
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  club_id uuid references clubs on delete cascade,
  user_id uuid references profiles(id) default auth.uid(),
  user_name text,
  content text not null default '',
  file_url text,
  file_name text,
  created_at timestamptz default now()
);

create table events (
  id uuid primary key default gen_random_uuid(),
  club_id uuid references clubs on delete cascade,
  created_by uuid references profiles(id) default auth.uid(),
  title text not null,
  description text,
  location text,
  starts_at timestamptz not null,
  created_at timestamptz default now()
);

create table event_rsvps (
  event_id uuid references events on delete cascade,
  user_id uuid references profiles(id) on delete cascade default auth.uid(),
  status text not null check (status in ('going','maybe','no')),
  primary key (event_id, user_id)
);

-- ---------- 2. AUTO-CREATE PROFILE ON SIGN UP (always role = member) ----------
create function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email), new.email);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ---------- 2b. MEMBERSHIP ID (auto-generated when admin approves) ----------
create sequence membership_seq start 1001;

create function assign_member_code() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.member_code := null;                      -- nobody can choose their own ID
  elsif old.member_code is not null then
    new.member_code := old.member_code;           -- an issued ID never changes
  end if;
  if new.status = 'approved' and new.member_code is null then
    new.member_code := 'CH-' || to_char(now(),'YY') || '-' || nextval('membership_seq');
  end if;
  if new.status = 'approved' and new.approved_at is null then
    new.approved_at := now();
  end if;
  return new;
end $$;

create trigger membership_code_trg
  before insert or update on memberships
  for each row execute function assign_member_code();

-- ---------- 3. HELPER FUNCTIONS ----------
create function is_admin() returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from profiles where id = auth.uid() and role = 'admin') $$;

create function owns_club(cid uuid) returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from clubs where id = cid and admin_id = auth.uid()) $$;

create function is_approved(cid uuid) returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from memberships
                  where club_id = cid and user_id = auth.uid() and status = 'approved') $$;

-- Member list per club (email shown only to the club admin)
create function club_members(cid uuid)
returns table (user_id uuid, full_name text, email text, bio text, member_code text)
language sql security definer stable set search_path = public as $$
  select p.id, p.full_name, case when owns_club(cid) then p.email end, p.bio, m.member_code
  from memberships m join profiles p on p.id = m.user_id
  where m.club_id = cid and m.status = 'approved' and (owns_club(cid) or is_approved(cid))
  order by p.full_name
$$;

-- ---------- 4. ROW LEVEL SECURITY ----------
alter table profiles    enable row level security;
alter table clubs       enable row level security;
alter table memberships enable row level security;
alter table notices     enable row level security;
alter table messages    enable row level security;
alter table events      enable row level security;
alter table event_rsvps enable row level security;

-- profiles
create policy "read profiles" on profiles for select to authenticated using (true);
create policy "edit own profile" on profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and role = (select p.role from profiles p where p.id = auth.uid()));

-- clubs
create policy "read clubs" on clubs for select to authenticated using (true);
create policy "admin creates club" on clubs for insert to authenticated
  with check (is_admin() and admin_id = auth.uid());
create policy "owner updates club" on clubs for update to authenticated using (admin_id = auth.uid());
create policy "owner deletes club" on clubs for delete to authenticated using (admin_id = auth.uid());

-- memberships
create policy "read own or managed memberships" on memberships for select to authenticated
  using (user_id = auth.uid() or owns_club(club_id));
create policy "apply to club" on memberships for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending');
create policy "admin reviews applications" on memberships for update to authenticated
  using (owns_club(club_id));

-- notices
create policy "members read notices" on notices for select to authenticated
  using (owns_club(club_id) or is_approved(club_id));
create policy "admin posts notices" on notices for insert to authenticated
  with check (owns_club(club_id) and author_id = auth.uid());
create policy "owner edits notices" on notices for update to authenticated using (owns_club(club_id));
create policy "owner deletes notices" on notices for delete to authenticated using (owns_club(club_id));

-- chat messages
create policy "members read chat" on messages for select to authenticated
  using (owns_club(club_id) or is_approved(club_id));
create policy "members send chat" on messages for insert to authenticated
  with check (user_id = auth.uid() and (owns_club(club_id) or is_approved(club_id)));
create policy "delete own or managed messages" on messages for delete to authenticated
  using (user_id = auth.uid() or owns_club(club_id));

-- events
create policy "members read events" on events for select to authenticated
  using (owns_club(club_id) or is_approved(club_id));
create policy "admin creates events" on events for insert to authenticated with check (owns_club(club_id));
create policy "admin edits events" on events for update to authenticated using (owns_club(club_id));
create policy "admin deletes events" on events for delete to authenticated using (owns_club(club_id));

-- RSVPs
create policy "read rsvps" on event_rsvps for select to authenticated
  using (exists (select 1 from events e where e.id = event_id and (owns_club(e.club_id) or is_approved(e.club_id))));
create policy "rsvp insert" on event_rsvps for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from events e where e.id = event_id and is_approved(e.club_id)));
create policy "rsvp update" on event_rsvps for update to authenticated using (user_id = auth.uid());
create policy "rsvp delete" on event_rsvps for delete to authenticated using (user_id = auth.uid());

-- ---------- 5. REALTIME (live notices, chat, events) ----------
alter publication supabase_realtime add table notices, messages, events, memberships;

-- ---------- 6. FILE STORAGE FOR CHAT ATTACHMENTS ----------
insert into storage.buckets (id, name, public) values ('chat-files', 'chat-files', true)
on conflict do nothing;

create policy "club members upload chat files" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-files' and (
    owns_club(((storage.foldername(name))[1])::uuid) or
    is_approved(((storage.foldername(name))[1])::uuid)));

-- ---------- 7. CREATE PROFILES FOR ACCOUNTS THAT ALREADY EXIST ----------
insert into profiles (id, full_name, email)
select id, coalesce(raw_user_meta_data->>'full_name', email), email
from auth.users
on conflict (id) do nothing;

-- ---------- 8. ADMIN ACCOUNT ----------
-- (Sign up rajin0181@gmail.com on the site first, or it already exists. Re-run this line after signing up if needed.)
update profiles set role = 'admin' where email = 'rajin0181@gmail.com';

-- Check: should show your account with role = admin
select email, role from profiles;