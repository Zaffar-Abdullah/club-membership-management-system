-- seed_demo.sql — FICTIONAL demo applications for the live demo / SQL query examples.
-- Prerequisite: create these fictional accounts first (Supabase Dashboard > Authentication > Users >
-- Add user, tick "Auto Confirm"). Choose passwords yourself; NEVER commit them.
--   demo.rahim@example.test   demo.nusrat@example.test   demo.karim@example.test
--   demo.sadia@example.test   demo.tanvir@example.test   demo.mim@example.test
-- And an admin (see docs/ADMIN_BOOTSTRAP.md) must exist so approved rows can name a reviewer.
-- Repeat-safe: skips users that do not exist and applications that already exist.
-- Run in the SQL Editor (runs as the postgres owner, so RLS/grants do not block the seed).
do $$
declare
  v_admin uuid := (select id from public.profiles where role = 'admin' order by created_at limit 1);
  r record; v_app bigint;
begin
  if v_admin is null then
    raise exception 'Create the admin account first (docs/ADMIN_BOOTSTRAP.md)';
  end if;
  for r in
    select * from (values
      ('demo.rahim@example.test',  'Regular Member',   'approved', 'Welcome aboard.',            2.0, 14),
      ('demo.nusrat@example.test', 'Student Member',   'approved', 'Student ID verified.',       1.0, 13),
      ('demo.karim@example.test',  'Regular Member',   'rejected', 'Incomplete information.',    3.0, 12),
      ('demo.sadia@example.test',  'Associate Member', 'pending',  null,                         null, 4),
      ('demo.tanvir@example.test', 'Student Member',   'pending',  null,                         null, 2),
      ('demo.mim@example.test',    'Honorary Member',  'approved', 'Approved by the committee.', 5.0, 11)
    ) as t(email, cat, status, remark, days_to_review, days_ago)
  loop
    continue when not exists (select 1 from public.profiles where email = r.email);
    continue when exists (select 1 from public.applications a join public.profiles p on p.id = a.user_id
                          where p.email = r.email);
    insert into public.applications (user_id, category_id, motivation, submitted_at, status,
                                     admin_remark, reviewed_at, reviewed_by)
    select p.id, c.category_id, 'Demo application (fictional data).',
           now() - (r.days_ago || ' days')::interval,
           r.status, r.remark,
           case when r.status = 'pending' then null else now() - (r.days_ago || ' days')::interval + (r.days_to_review || ' days')::interval end,
           case when r.status = 'pending' then null else v_admin end
      from public.profiles p, public.membership_categories c
     where p.email = r.email and c.category_name = r.cat
    returning application_id into v_app;
    if r.status <> 'pending' then
      insert into public.admin_actions (admin_user_id, application_id, action, remarks, action_date)
      values (v_admin, v_app, r.status, r.remark, now() - (r.days_ago || ' days')::interval + (r.days_to_review || ' days')::interval);
    end if;
    if r.status = 'approved' then
      perform public.issue_certificate(v_app);
    end if;
  end loop;
end $$;
