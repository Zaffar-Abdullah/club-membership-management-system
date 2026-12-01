# Creating the 60 demo accounts (Auth Admin API)

Files live in `local-data/` (git-ignored). They contain real classmates' names/emails/IDs: do not push them to GitHub, do not show the full list publicly.

1. Supabase project ready, `setup_all.sql` + `seed.sql` already run, admin created (`docs/ADMIN_BOOTSTRAP.md`).
2. Terminal on YOUR computer (Node 18+):
   ```
   export SUPABASE_URL="https://YOUR-REF.supabase.co"
   export SUPABASE_SERVICE_ROLE_KEY="<secret key from Dashboard > Settings > API>"
   node scripts/create-demo-auth-users.mjs --sql local-data/ice_batch_242_demo_seed_university_emails.sql   # dry run, no network
   node scripts/create-demo-auth-users.mjs --apply     # creates users; passwords -> local-data/demo_credentials_PRIVATE.csv
   node scripts/create-demo-auth-users.mjs --verify    # expects 60/60
   ```
3. Then run `local-data/ice_batch_242_demo_seed_university_emails.sql` in the SQL Editor.
4. Close the terminal / `unset SUPABASE_SERVICE_ROLE_KEY` afterwards. Never paste the key in chat or Git.
