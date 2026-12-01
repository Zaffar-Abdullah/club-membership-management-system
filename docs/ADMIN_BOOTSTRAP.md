# Creating the first admin (one-time, secure)

The old hard-coded admin email is removed. Nobody can become admin from the browser (column grants + RLS block `role` updates).

1. Supabase Dashboard -> Authentication -> Users -> **Add user** -> enter YOUR team email + a strong password (tick Auto Confirm). Keep the password private, not in Git.
2. SQL Editor -> run (replace the email with the exact one from step 1):
   ```sql
   update public.profiles set role = 'admin' where email = 'YOUR_ADMIN_EMAIL';
   select email, role from public.profiles where role = 'admin';
   ```
3. Log in on the site with that account. Confirm a normal member account cannot open admin actions.
