-- =====================================================================
-- 03_notices_chat_test.sql — automated test for migration 004 (notices + chat)
-- Runs inside a transaction and ROLLS BACK: no data is left behind.
-- Local usage (after 00_local_shim.sql and setup_all.sql):
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/03_notices_chat_test.sql
-- On Supabase: NOT tested there. It inserts fake rows into auth.users, so run it only on a local
-- PostgreSQL copy, not on the live project.
-- =====================================================================
begin;
create or replace function pg_temp.ok(name text, cond boolean) returns void language plpgsql as $$
begin if cond then raise notice 'PASS: %', name; else raise exception 'FAIL: %', name; end if; end $$;
create or replace function pg_temp.denied(name text, stmt text, state text default null) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if state is null or sqlstate = state then raise notice 'PASS: % (blocked: %)', name, sqlstate; return; end if;
    raise exception 'FAIL: % (wrong error %: %)', name, sqlstate, sqlerrm;
  end;
  raise exception 'FAIL: % (was NOT blocked)', name;
end $$;

-- fixtures: admin, alice (will be approved), bob (never applies), carol (rejected)
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000a1','admin@example.test','{"full_name":"Test Admin"}'),
 ('00000000-0000-0000-0000-0000000000b1','alice@example.test','{"full_name":"Alice Test"}'),
 ('00000000-0000-0000-0000-0000000000b2','bob@example.test','{"full_name":"Bob Test"}'),
 ('00000000-0000-0000-0000-0000000000b3','carol@example.test','{"full_name":"Carol Test"}');
update public.profiles set role = 'admin' where email = 'admin@example.test';
insert into public.membership_categories (category_name) values ('NC Test Category');

-- alice and carol apply, admin approves alice and rejects carol
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1',true);
insert into public.applications (category_id) select category_id from public.membership_categories where category_name='NC Test Category';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b3',true);
insert into public.applications (category_id) select category_id from public.membership_categories where category_name='NC Test Category';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',true);
select public.review_application((select application_id from public.applications a join public.profiles p on p.id=a.user_id where p.email='alice@example.test'),'approved','ok');
select public.review_application((select application_id from public.applications a join public.profiles p on p.id=a.user_id where p.email='carol@example.test'),'rejected','not eligible');

-- ======================= NOTICES =======================
-- ---- admin publishes ----
insert into public.notices (title, body, is_pinned) values ('Welcome to the club', 'First general meeting on Sunday.', false);
insert into public.notices (title, body, is_pinned) values ('Pinned rules', 'Be respectful.', true);
select pg_temp.ok('admin can publish notices', (select count(*) from public.notices) = 2);
select pg_temp.ok('get_notices: pinned notice first, author name shown',
  (select title = 'Pinned rules' and author_name = 'Test Admin' from public.get_notices() limit 1));
select pg_temp.denied('empty/short title blocked by CHECK',
  $$insert into public.notices (title, body) values ('ab', 'x')$$, '23514');
select pg_temp.denied('empty body blocked by CHECK',
  $$insert into public.notices (title, body) values ('Valid title', '   ')$$, '23514');
select pg_temp.denied('admin cannot forge author_id (column privilege)',
  $$insert into public.notices (title, body, author_id) values ('Valid title','x','00000000-0000-0000-0000-0000000000b1')$$, '42501');
update public.notices set title = 'Welcome (edited)' where title = 'Welcome to the club';
select pg_temp.ok('edit sets updated_at (trigger)', (select updated_at is not null from public.notices where title = 'Welcome (edited)'));
select pg_temp.ok('never-edited notice has no updated_at', (select updated_at is null from public.notices where title = 'Pinned rules'));
update public.notices set is_pinned = true where title = 'Welcome (edited)';
select pg_temp.ok('admin can pin', (select is_pinned from public.notices where title = 'Welcome (edited)'));

-- ---- approved member (alice): read only ----
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1',true);
select pg_temp.ok('member can read notices (table)', (select count(*) from public.notices) = 2);
select pg_temp.ok('member can read notices (get_notices with author name)',
  (select count(*) = 2 and bool_and(author_name = 'Test Admin') from public.get_notices()));
select pg_temp.denied('member cannot publish a notice (RLS)',
  $$insert into public.notices (title, body) values ('Fake notice','from member')$$, '42501');
update public.notices set title = 'HACKED';
select pg_temp.ok('member UPDATE changes 0 rows (RLS)', (select count(*) from public.notices where title = 'HACKED') = 0);
delete from public.notices;
select pg_temp.ok('member DELETE removes 0 rows (RLS)', (select count(*) from public.notices) = 2);

-- ---- user who never applied (bob) and rejected user (carol): read notices, cannot write ----
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b2',true);
select pg_temp.ok('non-member can read notices', (select count(*) from public.get_notices()) = 2);
select pg_temp.denied('non-member cannot publish', $$insert into public.notices (title, body) values ('Nope nope','x')$$, '42501');

-- ======================= CHAT =======================
-- ---- bob (no application): locked out ----
select pg_temp.denied('non-member cannot read chat (function)', $$select * from public.get_chat_messages()$$, '42501');
select pg_temp.ok('non-member sees 0 chat rows via table', (select count(*) from public.chat_messages) = 0);
select pg_temp.denied('non-member cannot send chat', $$insert into public.chat_messages (content) values ('hi')$$, '42501');
-- ---- carol (rejected): locked out ----
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b3',true);
select pg_temp.denied('rejected user cannot send chat', $$insert into public.chat_messages (content) values ('hi')$$, '42501');
select pg_temp.denied('rejected user cannot read chat', $$select * from public.get_chat_messages()$$, '42501');

-- ---- alice (approved): chats ----
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1',true);
insert into public.chat_messages (content) values ('Hello everyone');
insert into public.chat_messages (content) values ('Is the meeting online?');
select pg_temp.ok('approved member can send messages', (select count(*) from public.chat_messages) = 2);
select pg_temp.denied('whitespace-only message blocked', $$insert into public.chat_messages (content) values ('    ')$$, '23514');
select pg_temp.denied('1001-char message blocked', $$insert into public.chat_messages (content) values (repeat('x',1001))$$, '23514');
select pg_temp.denied('cannot spoof sender (user_id column privilege)',
  $$insert into public.chat_messages (user_id, content) values ('00000000-0000-0000-0000-0000000000a1','I am admin')$$, '42501');
select pg_temp.denied('chat messages cannot be edited',
  $$update public.chat_messages set content = 'changed'$$, '42501');
select pg_temp.ok('get_chat_messages: oldest first with sender name and role',
  (select count(*) = 2 and (array_agg(content order by message_id))[1] = 'Hello everyone'
          and bool_and(sender_name = 'Alice Test') and bool_and(sender_role = 'member') from public.get_chat_messages()));
select pg_temp.ok('p_limit returns only the latest N (oldest-first)',
  (select count(*) = 1 and min(content) = 'Is the meeting online?' from public.get_chat_messages(1)));

-- ---- admin chats and moderates ----
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',true);
insert into public.chat_messages (content) values ('Yes, on Google Meet.');
select pg_temp.ok('admin can chat and sees all 3', (select count(*) from public.get_chat_messages()) = 3);
select pg_temp.ok('admin message has role admin', (select sender_role = 'admin' from public.get_chat_messages() where content like 'Yes,%'));

-- ---- alice cannot delete admin message, can delete her own ----
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1',true);
delete from public.chat_messages where content like 'Yes,%';
select pg_temp.ok('member cannot delete someone else''s message', (select count(*) from public.chat_messages) = 3);
delete from public.chat_messages where content = 'Hello everyone';
select pg_temp.ok('member can delete own message', (select count(*) from public.chat_messages) = 2);
-- ---- admin deletes any message ----
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',true);
delete from public.chat_messages where content = 'Is the meeting online?';
select pg_temp.ok('admin can delete any message', (select count(*) from public.chat_messages) = 1);

-- ======================= ANONYMOUS =======================
reset role; set local role anon; select set_config('request.jwt.claim.sub','',true);
select pg_temp.denied('anon cannot read notices table', $$select * from public.notices$$, '42501');
select pg_temp.denied('anon cannot call get_notices', $$select * from public.get_notices()$$, '42501');
select pg_temp.denied('anon cannot read chat table', $$select * from public.chat_messages$$, '42501');
select pg_temp.denied('anon cannot call get_chat_messages', $$select * from public.get_chat_messages()$$, '42501');
select pg_temp.denied('anon cannot send chat', $$insert into public.chat_messages (content) values ('hi')$$, '42501');
rollback;
