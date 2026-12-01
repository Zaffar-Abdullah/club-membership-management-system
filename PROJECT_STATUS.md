# PROJECT_STATUS (updated 2026-12-01, Phase 3 frontend added)

## Decisions
Supabase backend (teacher approval still to confirm) · 6 proposal features first · extras later · new Supabase project to be created by the team · new admin account (old email removed).

## Done and tested (local PostgreSQL 16 with a Supabase shim, NOT yet on real Supabase)
- Schema 001, functions/triggers 002, RLS + grants 003 (setup_all.sql = concatenation). Applied twice with no errors (repeat-safe).
- `supabase/tests/01_rls_workflow_test.sql`: 44 checks, all PASS (role escalation, spoofing, cross-user reads, approve flow, duplicate/invalid blocks, anon access).
- `supabase/queries/01..08`: all run without errors on seeded demo data; results match comments.
- reset_DANGEROUS.sql is guarded (does nothing unless edited) — NOT executed.

## Phase 3 — frontend (src/index.html, app.js, style.css, config.js)
- Rewritten for the 6 proposal features: register/login, apply with category, status + remark, admin dashboard (real counts via RPC), review approve/reject with remark, member search/edit, audit log, certificate view/print, public certificate verification.
- Project URL + publishable key are in src/config.js (public by design). Old ClubHub UI kept in legacy/clubhub-frontend/.
- UI smoke test (tests/ui_smoke_test.mjs, headless Chromium, 17 checks PASS) ran against an IN-MEMORY STUB of Supabase (tests/ui_stub_supabase.js). It proves UI logic only; it does NOT prove the real Supabase project works. First real-project test is still pending.

## Real-Supabase manual check (2026-12-01, reported by team, not observed by Claude)
Project lmtshuuxazwrwpamqcvv: setup_all.sql + seed.sql run, admin created, register -> apply -> Pending -> admin approve -> certificate flow reported "all ok".

## Docs added: README.md, GITHUB_DESKTOP_GUIDE_BN.md, LIVE_DEMO_SCRIPT_BN.md, TESTING_CHECKLIST.md, DBMS_OPERATIONS_MAP.md

## Pending
- Run setup_all.sql + seed.sql in project lmtshuuxazwrwpamqcvv (not confirmed done; this environment cannot reach Supabase).
- Create new Supabase project; run setup_all.sql + seed.sql there; re-run RLS test logic against real Supabase.
- Frontend (src/) still the old ClubHub code: needs rewrite for the 6 features, new project URL/anon key.
- Realtime and the public chat bucket from the old SQL are NOT in the new schema (nothing to secure).
- Storage/Auth settings: email confirmation on/off, redirect URL after deploy.
- GitHub repo, branches, README, deploy, demo script, DBMS_OPERATIONS_MAP, assignment DOCX.

## Known issues / limits
- Not tested on a real Supabase instance yet (shim differs slightly, e.g. no GoTrue).
- `verify_certificate` is public and shows member name + category + date.
- Admin deletion is blocked while that admin has audit rows (ON DELETE RESTRICT).

## Next action
Team creates the Supabase project (steps in reply), then Phase 3: frontend rewrite.
