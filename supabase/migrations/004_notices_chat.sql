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
