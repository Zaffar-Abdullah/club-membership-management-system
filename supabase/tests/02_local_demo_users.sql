-- Local-only: fake auth users so seed_demo.sql can be tested on plain PostgreSQL.
insert into auth.users(email,raw_user_meta_data) values
 ('admin@example.test','{"full_name":"Club Admin"}'),
 ('demo.rahim@example.test','{"full_name":"Rahim Uddin"}'),
 ('demo.nusrat@example.test','{"full_name":"Nusrat Jahan"}'),
 ('demo.karim@example.test','{"full_name":"Karim Hossain"}'),
 ('demo.sadia@example.test','{"full_name":"Sadia Akter"}'),
 ('demo.tanvir@example.test','{"full_name":"Tanvir Ahmed"}'),
 ('demo.mim@example.test','{"full_name":"Mim Chowdhury"}')
on conflict do nothing;
update public.profiles set role='admin' where email='admin@example.test';
