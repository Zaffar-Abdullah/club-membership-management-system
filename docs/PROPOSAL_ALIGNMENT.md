# Proposal alignment

Decision (confirmed by the team): Supabase (PostgreSQL + Auth + RLS + functions) is the backend; scope = the 6 proposal features first; existing ClubHub code is reused where it matches the proposal, extras (clubs, chat, events, notices) are parked in `legacy/` / `src/` as optional bonus.

> Still to confirm with the course teacher: that Supabase is acceptable as the "backend" (Declaration section 2.3). Not yet confirmed.

| # | Proposal feature | Database / backend object | Reused ClubHub code | Status |
|---|---|---|---|---|
| 1 | Membership application form | `applications`, RLS `applications_insert_own` | `memberships.insert` pattern | DB done+tested; UI pending |
| 2 | Authentication + roles | Supabase Auth, `profiles.role`, `handle_new_user`, `is_admin` | login/signup/session code | DB done+tested; UI to adapt |
| 3 | Admin dashboard | `admin_dashboard_counts()` | stats cards CSS | DB done+tested; UI pending |
| 4 | Review, approve/reject, remarks | `review_application()`, `update_application_remark()`, `admin_actions` | approve button pattern | DB done+tested; UI pending |
| 5 | Member management / search | `v_application_details`, `admin_update_member()` | member list rendering | DB done+tested; UI pending |
| 6 | Certificate + verification | `certificates`, `issue_certificate()`, `verify_certificate()` | printable card CSS | DB done+tested; UI pending |

ERD mapping: USERS -> `profiles`; MEMBERSHIP_CATEGORIES, APPLICATIONS, CERTIFICATES, ADMIN_ACTIONS keep their names.
Removed from the active schema (legacy only): clubs, memberships, notices, messages, events, event_rsvps. Reason: not in the submitted ERD; the proposal describes one club.
