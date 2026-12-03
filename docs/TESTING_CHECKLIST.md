# TESTING_CHECKLIST (status is honest: only what was actually run, and by whom)

"Local" = run by the assistant on a throw-away PostgreSQL 16 / headless Chromium. "Team-reported" = run by the team on the real Supabase project and reported, not observed by the assistant. "NOT YET" = nobody has run it.

| # | Test | How it was tested | Status | Note |
|---|---|---|---|---|
| 1 | Register / login | Real Supabase, manual | Pass (team-reported, 2026-12-01) | |
| 2 | Apply with category | Real Supabase, manual | Pass (team-reported, 2026-12-01) | |
| 3 | Pending status visible to applicant | Real Supabase, manual | Pass (team-reported, 2026-12-01) | |
| 4 | Admin review, approve with remark | Real Supabase, manual | Pass (team-reported, 2026-12-01) | |
| 5 | Unique certificate number created | Real Supabase, manual | Pass (team-reported, 2026-12-01) | |
| 6 | Member sees Approved + certificate | Real Supabase, manual | Pass (team-reported, 2026-12-01) | |
| 7 | Admin member list search and edit | | NOT YET on real Supabase | |
| 8 | Database rules: applications, certificates, RLS (40 checks) | `supabase/tests/01_rls_workflow_test.sql`, local PostgreSQL | Pass (local) | run it again in the Supabase SQL Editor (it rolls back) |
| 9 | Database rules: notices and chat (37 checks) | `supabase/tests/03_notices_chat_test.sql`, local PostgreSQL | Pass (local) | run migration `004_notices_chat.sql` on Supabase first |
| 10 | SQL scripts `supabase/queries/01..09` | local PostgreSQL with demo data | Pass (local) for 01-08; 09 see QUERY_RESULTS | Abdulla ran 01-08 on Supabase (docs/QUERY_RESULTS) |
| 11 | Core screens: register, apply, approve, certificate, verify | `tests/ui_smoke_test.mjs` (16 checks), stand-in Supabase | Pass (local) | proves the screens only |
| 12 | Notices and chat screens | `tests/ui_notices_chat_test.mjs` (28 checks), stand-in Supabase | Pass (local) | proves the screens only |
| 13 | One section at a time, light/dark theme, responsive | `tests/ui_theme_responsive_test.mjs` (26 checks), stand-in Supabase | Pass (local) | |
| 14 | Notices and chat on the REAL site (Vercel + Supabase) | | NOT YET | use docs/FINAL_TEST_REPORT.md |
| 15 | Vercel deployment, fresh browser | Real site, manual | Pass (team-reported); re-check after the latest merge | |
| 16 | 60 demo accounts + seed SQL | | NOT YET (optional; real student data needs permission) | |
