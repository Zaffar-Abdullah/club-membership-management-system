# Data Dictionary (final schema: `supabase/migrations/001_schema.sql`)

| Table | Column | Type | Constraints / meaning |
|---|---|---|---|
| profiles (USERS) | id | uuid | PK, FK -> auth.users(id) ON DELETE CASCADE |
| | full_name | text | NOT NULL, min 2 chars |
| | email | text | NOT NULL, UNIQUE |
| | phone | text | optional, CHECK pattern 7-20 chars |
| | role | text | NOT NULL, `member`/`admin`, default `member` (clients cannot change it) |
| | created_at | timestamptz | default now() |
| membership_categories | category_id | integer identity | PK |
| | category_name | text | NOT NULL, UNIQUE |
| | description / is_active | text / boolean | inactive categories cannot be applied to |
| applications | application_id | bigint identity | PK |
| | user_id | uuid | FK -> profiles, ON DELETE CASCADE, default auth.uid() |
| | category_id | integer | FK -> membership_categories, ON DELETE RESTRICT |
| | motivation | text | optional, max 1000 |
| | submitted_at | timestamptz | default now() |
| | status | text | `pending`/`approved`/`rejected`, default `pending` |
| | admin_remark | text | optional, max 1000 |
| | reviewed_at / reviewed_by | timestamptz / uuid | CHECK: set iff status <> pending; reviewed_by FK -> profiles |
| certificates | certificate_id | bigint identity | PK |
| | application_id | bigint | FK -> applications, **UNIQUE** (max one certificate per application) |
| | certificate_no | text | **UNIQUE**, format `CMS-YYYY-NNNNN`, from sequence `certificate_no_seq` |
| | issue_date | date | default current_date |
| admin_actions | action_id | bigint identity | PK |
| | admin_user_id | uuid | FK -> profiles, ON DELETE RESTRICT |
| | application_id | bigint | FK -> applications, ON DELETE CASCADE |
| | action | text | `approved`/`rejected`/`remark_updated`/`certificate_issued` |
| | remarks / action_date | text / timestamptz | |

Other constraints: partial UNIQUE index `applications_one_open_per_user` (one pending/approved application per user; a rejected user may re-apply). Indexes on applications(status), applications(category_id), admin_actions(application_id, admin_user_id).

Normalization: all tables are in 3NF - user attributes live only in `profiles`, category text only in `membership_categories`, certificate data only in `certificates`.

Deliberate deviations from the submitted ERD (explained in PROPOSAL_ALIGNMENT.md): `users` is named `profiles` and password_hash is kept by Supabase Auth; extra columns `motivation`, `reviewed_at`, `reviewed_by`, `is_active` added; `phone` is optional.

## Notices and chat (migration `supabase/migrations/004_notices_chat.sql`)

| Table | Column | Type | Constraints / meaning |
|---|---|---|---|
| notices | notice_id | bigint identity | PK |
| | title | text | NOT NULL, 3-150 characters (CHECK) |
| | body | text | NOT NULL, 1-4000 characters (CHECK) |
| | is_pinned | boolean | NOT NULL, default false; pinned notices are listed first |
| | author_id | uuid | NOT NULL, FK -> profiles(id) ON DELETE RESTRICT, default auth.uid(); clients cannot set it |
| | created_at / updated_at | timestamptz | updated_at is filled by trigger `notices_touch` on every edit |
| chat_messages | message_id | bigint identity | PK |
| | user_id | uuid | NOT NULL, FK -> profiles(id) ON DELETE CASCADE, default auth.uid(); clients cannot set it |
| | content | text | NOT NULL, 1-1000 characters after trimming (CHECK) |
| | created_at | timestamptz | default now() |

Permissions (enforced by RLS and column privileges, tested in `supabase/tests/03_notices_chat_test.sql`):
notices - every logged-in user reads, only an admin inserts / updates / deletes;
chat_messages - only approved members and admins read and send, a user deletes only their own message, an admin deletes any, nobody edits.
Functions: `is_club_member()`, `get_notices()`, `get_chat_messages(p_limit)` (they add author/sender names, which RLS on `profiles` hides from other users).
