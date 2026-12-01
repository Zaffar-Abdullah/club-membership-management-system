# Testing checklist (status is honest: only what was actually run)

| # | Test | How tested | Status | Note |
|---|---|---|---|---|
| 1 | Register / login | Real Supabase, manual by team 2026-12-01 | Pass (team-reported) | |
| 2 | Apply with category | Real Supabase, manual | Pass (team-reported) | |
| 3 | Pending status visible to applicant | Real Supabase, manual | Pass (team-reported) | |
| 4 | Admin review, approve with remark | Real Supabase, manual | Pass (team-reported) | team ran steps; Claude did not observe |
| 5 | Unique certificate number created | Real Supabase, manual | Pass (team-reported) | |
| 6 | Member sees Approved + certificate | Real Supabase, manual | Pass (team-reported) | |
| 7 | Admin member list search | | NOT YET TESTED on real Supabase | |
| 8 | Unauthorized member admin action blocked | PostgreSQL automated test (44 checks) | Pass (local PostgreSQL) | repeat on Supabase: log in as member, run `select public.review_application(1,'approved','x')` in console |
| 9 | Duplicate application / invalid input blocked | PostgreSQL automated test | Pass (local) | |
| 10 | SQL scripts 01–08 | local PostgreSQL with demo data | Pass (local) | re-run in Supabase SQL Editor |
| 11 | UI flow smoke test | headless Chromium + stub client | Pass (17 checks) | UI logic only |
| 12 | Vercel deployment, fresh browser | | NOT YET DONE | |
| 13 | 60 demo accounts + seed SQL | | NOT YET DONE | |
