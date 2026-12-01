-- Automated RLS + workflow test. Runs inside a transaction and ROLLS BACK (no data left behind).
-- Local usage: psql -v ON_ERROR_STOP=1 -f supabase/tests/01_rls_workflow_test.sql
begin;
create or replace function pg_temp.ok(name text, cond boolean) returns void language plpgsql as $$
begin if cond then raise notice 'PASS: %', name; else raise exception 'FAIL: %', name; end if; end $$;
-- expect_err(sql, sqlstate-prefix): the statement must fail with that SQLSTATE
create or replace function pg_temp.denied(name text, stmt text, state text default null) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if state is null or sqlstate = state then raise notice 'PASS: % (blocked: %)', name, sqlstate; return; end if;
    raise exception 'FAIL: % (wrong error %: %)', name, sqlstate, sqlerrm;
  end;
  raise exception 'FAIL: % (was NOT blocked)', name;
end $$;

-- fixtures: 1 admin, 2 applicants (sign-up goes through the real trigger)
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000a1','admin@example.test','{"full_name":"Test Admin","role":"admin"}'),
 ('00000000-0000-0000-0000-0000000000b1','alice@example.test','{"full_name":"Alice Test","phone":"01700000001"}'),
 ('00000000-0000-0000-0000-0000000000b2','bob@example.test','{"full_name":"Bob Test","phone":"bad-phone!!"}');
select pg_temp.ok('sign-up trigger ignores role=admin in metadata',
  (select role from public.profiles where email='admin@example.test') = 'member');
select pg_temp.ok('invalid phone stored as NULL, sign-up not blocked',
  (select phone from public.profiles where email='bob@example.test') is null);
update public.profiles set role='admin' where email='admin@example.test';   -- bootstrap as DB owner
insert into public.membership_categories (category_name) values ('Test Inactive');
update public.membership_categories set is_active=false where category_name='Test Inactive';
insert into public.membership_categories (category_name) values ('Test Active');

-- ===== Alice =====
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1',true);
insert into public.applications (category_id, motivation)
  select category_id, 'I love the club' from public.membership_categories where category_name='Test Active';
select pg_temp.ok('applicant created own pending application',
  (select count(*) from public.applications) = 1 and (select status from public.applications)='pending');
select pg_temp.denied('duplicate open application blocked',
  $$insert into public.applications (category_id) select category_id from public.membership_categories where category_name='Test Active'$$, '23505');
select pg_temp.denied('cannot choose status on insert (column grant)',
  $$insert into public.applications (category_id, status) values (1,'approved')$$, '42501');
select pg_temp.denied('cannot spoof another user_id',
  $$insert into public.applications (user_id, category_id) values ('00000000-0000-0000-0000-0000000000b2',1)$$, '42501');
select pg_temp.denied('cannot update own application status',
  $$update public.applications set status='approved'$$, '42501');
select pg_temp.denied('cannot delete applications',
  $$delete from public.applications$$, '42501');
select pg_temp.denied('cannot promote self to admin',
  $$update public.profiles set role='admin' where id = auth.uid()$$, '42501');
select pg_temp.denied('non-admin cannot call review_application',
  $$select public.review_application(1,'approved','x')$$, '42501');
select pg_temp.denied('non-admin cannot read dashboard counts',
  $$select * from public.admin_dashboard_counts()$$, '42501');
select pg_temp.denied('non-admin cannot call issue_certificate directly',
  $$select public.issue_certificate(1)$$, '42501');
select pg_temp.denied('non-admin cannot insert category',
  $$insert into public.membership_categories (category_name) values ('Hack')$$, '42501');
select pg_temp.ok('applicant sees only own profile', (select count(*) from public.profiles)=1);
select pg_temp.ok('applicant sees no admin_actions', (select count(*) from public.admin_actions)=0);
-- update own profile works
update public.profiles set full_name='Alice Updated' where id=auth.uid();
select pg_temp.ok('applicant can update own name', (select full_name from public.profiles)='Alice Updated');

-- ===== Bob =====
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b2',true);
select pg_temp.ok('other applicant cannot see Alice application', (select count(*) from public.applications)=0);
select pg_temp.denied('inactive category rejected by policy',
  $$insert into public.applications (category_id) select category_id from public.membership_categories where category_name='Test Inactive'$$, '42501');

-- ===== Admin =====
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',true);
select pg_temp.ok('admin sees all applications', (select count(*) from public.applications)=1);
select pg_temp.ok('dashboard: 1 pending', (select pending from public.admin_dashboard_counts())=1);
select pg_temp.denied('reject without remark blocked',
  $$select public.review_application((select application_id from public.applications limit 1),'rejected','  ')$$, '22023');
select pg_temp.denied('invalid status blocked',
  $$select public.review_application((select application_id from public.applications limit 1),'banana','x')$$, '22023');
select public.review_application((select application_id from public.applications limit 1),'approved','Welcome') as cert_no \gset
select pg_temp.ok('approve returned unique certificate number', :'cert_no' ~ '^CMS-[0-9]{4}-[0-9]{5}$');
select pg_temp.ok('audit rows written (approved + certificate_issued)', (select count(*) from public.admin_actions)=2);
select pg_temp.denied('cannot review twice',
  $$select public.review_application((select application_id from public.applications limit 1),'rejected','again')$$, '22023');
select public.update_application_remark((select application_id from public.applications limit 1),'Updated remark');
select pg_temp.ok('remark update logged', (select count(*) from public.admin_actions where action='remark_updated')=1);
select public.admin_update_member('00000000-0000-0000-0000-0000000000b1','Alice Admin-Edited','01800000000');
select pg_temp.ok('admin updated member', (select phone from public.profiles where id='00000000-0000-0000-0000-0000000000b1')='01800000000');
select pg_temp.ok('dashboard: 1 approved, 1 certificate',
  (select approved=1 and certificates=1 from public.admin_dashboard_counts()));
select pg_temp.denied('even admin cannot edit certificates directly',
  $$update public.certificates set certificate_no='CMS-2026-99999'$$, '42501');
insert into public.membership_categories (category_name) values ('Admin Made');
select pg_temp.ok('admin can insert category', true);

-- ===== Alice again: sees approved status + own certificate =====
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1',true);
select pg_temp.ok('applicant sees Approved + remark + certificate in view',
  (select status='approved' and admin_remark='Updated remark' and certificate_no=:'cert_no' from public.v_application_details));
select pg_temp.ok('applicant sees own certificate', (select count(*) from public.certificates)=1);
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b2',true);
select pg_temp.ok('other user cannot see Alice certificate', (select count(*) from public.certificates)=0);

-- ===== Anonymous =====
reset role; set local role anon; select set_config('request.jwt.claim.sub','',true);
select pg_temp.denied('anon cannot read applications', $$select * from public.applications$$, '42501');
select pg_temp.denied('anon cannot call review_application', $$select public.review_application(1,'approved','x')$$, '42501');
select pg_temp.ok('anon can verify a real certificate',
  (select is_valid and member_name='Alice Admin-Edited' from public.verify_certificate(:'cert_no')));
select pg_temp.ok('anon verify of fake number returns nothing',
  (select count(*) from public.verify_certificate('CMS-2026-00000'))=0);

-- ===== Constraints as DB owner =====
reset role;
select pg_temp.denied('duplicate certificate_no blocked',
  $$insert into public.certificates (application_id, certificate_no)
    select a.application_id + 1000, c.certificate_no from public.applications a, public.certificates c limit 1$$);
select pg_temp.denied('bad certificate_no format blocked',
  $$insert into public.certificates (application_id, certificate_no) values (1,'BAD')$$, '23514');
select pg_temp.denied('issue_certificate refuses non-approved application',
  $$select public.issue_certificate(-1)$$, '22023');
rollback;
