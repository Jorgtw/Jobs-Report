# Report access validation

## Test environment inspection

- Supabase project `pquwmzbbmltenwugqdam` is the isolated Jobs-Report-2-Test project.
- The tables `reports`, `rapportini_expenses`, `workers`, and `user_companies` exist and have row security enabled. At inspection time no RLS policies existed on those four tables, and authenticated had no SELECT or INSERT table privileges on them. `save_report_atomic` was absent. This environment therefore cannot yet exercise the application workflow or reproduce production policy interactions.
- The three policies in `scripts/migrations/DRAFT_report_worker_expense_access.sql` were created inside a transaction and rolled back. PostgreSQL accepted their referenced tables, columns and function. A subsequent catalog query confirmed that none of the three remained. This checks compilation only, not behavior under actual authenticated sessions.
- On the test project only, TRUNCATE on `public.user_companies` was revoked from `anon` and `authenticated`; effective privilege checks returned false for both afterwards. TRUNCATE is not protected by row-level security.
- A separate transactional test on the Supabase test project used two fictional users and companies, temporarily granted table access, installed illustrative baseline policies and the three draft policies, and switched to the authenticated role with simulated JWT subject claims. The worker inserted their own report and expense; their report update affected no rows; a worker from another company was denied expense insertion. After rollback, a catalog and data check found zero test policies, zero test companies and no authenticated report INSERT privilege. This is a role/claim simulation, not an actual login, and the illustrative baseline does not reproduce all production policies.

## Remaining work before application

The draft is not an authoritative or complete permission system. Reproduce the current production policies, functions, grants and required schema in the isolated test environment; compare restrictive and permissive policies and dependencies on workers and memberships. Run actual authenticated tests for worker, manager, superadmin, missing membership and cross-company cases, including report creation with expenses and existing report edits. Confirm that existing reports cannot be reassigned to bypass expense checks. Review other report child tables and other commands, including DELETE. Do not apply this draft to production based on compilation or local synthetic tests alone.

