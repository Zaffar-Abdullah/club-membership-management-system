# Club Membership Management System

ICE 3324 — Database Management Lab · Course teacher: Adnan Ibney Faruq (AIF)
Team: Zaffar Abdullah (242-50-059, repository owner), Md. Abdulla Hasan (242-50-058), Mahmuda Anjum Shamme (242-50-056)

**GitHub:** `<add final repository URL here>` · **Live demo:** `https://club-membership-management-system-s.vercel.app` · **Video:** `<add link here>`

## Problem
Paper-based or informal club membership handling causes incomplete applications, slow approvals, scattered records and hard-to-track certificates. This web application centralizes the workflow in a relational database: applicants apply online, admins review, approved members are searchable, and a digital certificate with a unique number is issued and verifiable.

## Features (the 6 proposed features)
1. Membership application form (category + motivation)
2. Registration/login with role-based access (member / admin) enforced by the database
3. Admin dashboard (pending / approved / rejected counts from real SQL aggregates)
4. Application review: approve/reject with admin remarks, every decision stored in `admin_actions`
5. Member management: search, view, update approved members
6. Digital certificate: unique number `CMS-YYYY-NNNNN`, view/print/save as PDF, public verification by number

## Architecture
`Browser (HTML/CSS/JS) → Supabase Auth + REST API → PostgreSQL (tables, constraints, triggers, functions, RLS) → response → UI`
Backend logic lives in PostgreSQL functions (`review_application`, `issue_certificate`, `admin_dashboard_counts`, `verify_certificate`) and the `handle_new_user` trigger. Authorization = Row Level Security + column-level grants; hiding a button is never the only protection.

## Tech stack
Frontend: HTML5, CSS3, vanilla JavaScript · Backend/Auth/API: Supabase · Database: PostgreSQL (SQL relational DB) · Hosting: Vercel (static) · Tools: Git, GitHub, GitHub Desktop, VS Code.
Note: the proposal slide listed PHP/MySQL as a *proposed* stack; the team switched to PostgreSQL/Supabase for time and reliability (see `docs/PROPOSAL_ALIGNMENT.md`).

## Database
ERD: `docs/ERD/erd.png` · Dictionary: `docs/DATA_DICTIONARY.md`
Tables: `profiles`, `membership_categories`, `applications`, `certificates`, `admin_actions` (+ view `v_application_details`).

## Setup
1. Create a Supabase project. SQL Editor → run `supabase/setup_all.sql`, then `supabase/seed.sql`. (Safe to re-run; it never deletes data.)
2. Create the first admin: `docs/ADMIN_BOOTSTRAP.md`.
3. Authentication → Providers → Email: turn "Confirm email" off for the demo.
4. Put your project URL and publishable key in `src/config.js` (publishable keys are public by design; **never** put a `service_role`/secret key or database password anywhere in this repo).
5. Optional demo data: `docs/DEMO_USERS.md` (60 accounts via Auth Admin API) and `supabase/seed_demo.sql`. Real student data stays in git-ignored `local-data/`.

## Run locally
Open `src/index.html` in a browser, or `npx serve src` and open the shown address.

## Deploy (Vercel Hobby)
Import the GitHub repo, set **Root Directory = `src`**, no build command. Then Supabase → Authentication → URL Configuration: set Site URL to the Vercel URL. Free plans have usage limits and Supabase free projects can pause after inactivity — open the app before the demo; this is not an uptime guarantee.

## SQL (Section 2.5)
`supabase/queries/01_ddl.sql … 08_advanced_bonus.sql` — see `docs/DBMS_OPERATIONS_MAP.md`.
Automated database tests: `supabase/tests/01_rls_workflow_test.sql` (RLS and workflow, run on PostgreSQL). UI smoke test: `tests/ui_smoke_test.mjs`.

## Team workflow
`docs/GITHUB_DESKTOP_GUIDE_BN.md`, `docs/TEAM_CONTRIBUTIONS.md`

## Troubleshooting
- *Invalid login credentials*: wrong email/password, or the account is in another Supabase project.
- *Menu shows no admin tabs*: the account's `role` is `member`; run the admin SQL in `docs/ADMIN_BOOTSTRAP.md`.
- *Could not load data / permission denied*: `setup_all.sql` was not run, or you are not logged in.
- *Old ClubHub code*: kept only for reference in `legacy/`.
