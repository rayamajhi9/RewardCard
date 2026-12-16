# Phase 2 plan: multi-tenant merchant foundation
Status: **approved 2026-12-16, all proposed defaults accepted**

## Goal and gate

Several independent merchants can sign up, set up outlets and staff, and run their programmes without any access to each other's data, with permissions enforced in the database.

Gate: an automated pgTAP suite with two merchants (each with owner, admin, outlet manager, cashier and staff users, outlets and members) proves that no role of merchant A can read or write any row of merchant B, and that each role inside a merchant can do only what the permission matrix allows.

## Starting point (what already exists)

`merchants`, `outlets` (one "Main" each), `staff` with `outlet_id` and roles owner/manager/cashier, `is_staff()` used by every policy, and SQL write paths that check the caller. Missing: settings UI, outlet UI, invitations, onboarding, outlet-scoped access, merchant status, and the fixes from the baseline report.

## In scope

1. Stabilisation fixes from the baseline report: F1 (cashier delete), F2 (owner can set `plan`), F3 (1,000-row cap at the till and in totals/exports), F4 (voided bills in KPIs), F5 (cashier export).
2. Merchant profile, settings, status and branding.
3. Outlets: address, contact, timezone, currency, status; outlet chosen at the till and stamped on sales.
4. Roles and permissions enforced in SQL; outlet-scoped access for outlet roles.
5. Staff invitations and a merchant switcher for people who work at more than one merchant.
6. First-run onboarding wizard (8 steps).
7. Tenant isolation test suite.

## Out of scope (later phases)

Subscriptions and entitlements (4), locale/translations and currency exponents (3), platform admin (4), network anything (6–7).

## Questions for the owner (proposed defaults in bold)

1. **Roles.** Today: owner, manager, cashier. Proposed: owner, admin, outlet_manager, cashier, staff. **Existing `manager` rows become `admin` (same powers).** OK?
2. **What can the plain "staff" role do?** **Look up and enrol customers and see their balance; no sales, no voids, no settings.**
3. **Outlet currency.** The roadmap lists per-outlet currency, but one merchant's points and redeem rates assume one currency. **Outlets must use the merchant's currency for now (stored, but checked equal); multi-currency merchants wait for Phase 3.**
4. **Outlet timezone.** **Stored per outlet and used for that outlet's check-in day and receipts; the merchant timezone stays the default and drives the monthly leaderboard.**
5. **Merchant status** draft / active / suspended. **New merchants start as draft and their customer page says "coming soon" until activated in the wizard; existing merchants are set to active.** Suspended (platform action, Phase 4) blocks sales and joins but keeps data readable.
6. **Invitations.** **Owner/admin invites by email and role (and outlet for outlet roles); the person signs in with that email and the invite attaches automatically. Invites expire after 7 days.**
7. **One person, several merchants.** **Allowed, with a merchant switcher in the dashboard (remembered in a cookie, re-checked on every request).**
8. **Branding.** **Logo URL, accent colour (checked for contrast), card display name. Image upload waits for storage setup.**

## Permission matrix (proposed)

| Action | owner | admin | outlet_manager | cashier | staff |
|---|---|---|---|---|---|
| Merchant profile, settings, branding, activate | ✓ | ✓ | | | |
| Manage outlets | ✓ | ✓ | own outlet: edit details | | |
| Invite / remove staff | ✓ | ✓ (not owners) | cashier/staff at own outlet | | |
| Earning rules, rewards, offers | ✓ | ✓ | | | |
| Till sale | ✓ | ✓ | own outlet | own outlet | |
| Void a bill | ✓ | ✓ | own outlet | | |
| Enrol / look up customers | ✓ | ✓ | ✓ | ✓ | ✓ |
| Vouchers: use / cancel | ✓ | ✓ | ✓ | use only | |
| Import / export | ✓ | ✓ | | | |
| Orders and reports | all outlets | all outlets | own outlet | own outlet, today | |

"Own outlet" = `staff.outlet_id`; a null `outlet_id` means all outlets.

## Data model changes (one migration per task below)

- `merchants`: `status` (draft/active/suspended, existing rows → active), `country` (ISO 3166-1 alpha-2), `legal_name`, `contact_email`, `contact_phone`, `brand_color`, `logo_url`, `card_name`, `onboarding_step`. Block client updates to `plan` and `status` other than draft→active by the owner.
- `outlets`: `address` jsonb, `phone`, `email`, `timezone`, `currency` (check = merchant currency), `status` (active/paused/closed) replacing `active` usage (keep `active` in sync).
- `staff`: widen role check to the five roles, migrate `manager` → `admin`; add `invited_by`, `status`.
- `staff_invites`: merchant, email (citext), role, outlet, token hash, expires_at, accepted_at, invited_by. RLS: owner/admin of the merchant.
- Helper `staff_role(m)` and `can(m, permission, outlet default null)` in SQL; policies and functions move to `can()`.
- Policies: split every `for all` policy into per-command policies (fixes F1).
- Functions: `accept_invites()` (on sign-in), `invite_staff`, `remove_staff`, `set_outlet`, `activate_merchant`, `search_members(merchant, q, limit)` (fixes F3 at the till), `merchant_kpis(merchant)` (fixes F3/F4). `commit_sale`/`void_sale` gain outlet checks; `p_outlet` becomes required when the merchant has more than one outlet.

## App changes

- `lib/session.ts`: resolve merchant from the switcher cookie, verified against `staff`; expose role and outlet.
- New routes: `/dashboard/settings` (profile, branding, programme settings incl. `max_redeem_pct`, `reward_value_loss`), `/dashboard/outlets`, `/dashboard/staff`, `/onboarding` (8-step wizard; `/dashboard/setup` redirects there).
- Till: outlet picker (remembered per device), server-side customer search.
- Overview, exports: SQL aggregates and paging; export limited to owner/admin.
- Navigation hides what the role can't do (the database still enforces it).

## Migrations and rollback

Every migration is additive and carries a `-- Rollback:` block. The role rename (`manager` → `admin`) is the only data change; rollback maps `admin` back to `manager`. Policies are replaced in the same transaction as the helper that replaces them, so there is no window without RLS. Order of hosted runs is listed in each PR.

## Tests

- `supabase/tests/tenant_isolation_test.sql`: two merchants × five roles × every table: select/insert/update/delete counts across tenants are 0; every SQL write function refuses the other merchant's ids.
- `supabase/tests/permissions_test.sql`: the matrix above, one assertion per cell.
- `supabase/tests/onboarding_test.sql`: draft → active, invites accept/expire, switcher can't pick a merchant you don't belong to.
- Existing 74 tests keep passing (role rename updated where tests name `manager`).
- App: add a minimal Playwright smoke test (sign in via Mailpit code, create merchant, record a sale) if the local stack can run gotrue in CI; otherwise documented manual checks.

## Risks

- **Policy rewrite** is the riskiest change: a typo can open data. Mitigation: isolation suite written first (fails on F1 today), policies changed only after it exists.
- **Hosted migration order**: app deploys before the owner runs SQL. Mitigation: new columns have defaults; the app tolerates missing columns for one release where practical.
- **Outlet required at till** could block cashiers at merchants with several outlets until they pick one; the picker defaults to the staff member's own outlet.

## Tasks (each a PR)

1. Isolation and permissions test suites against today's schema (expected to fail on F1); fix F1, F2 with split policies. Fix F4, F5.
2. Server-side member search and SQL KPI/export aggregates (F3).
3. Roles: five-role model, `can()` helper, migrate policies and functions; outlet-scoped checks in till functions.
4. Merchant profile, status, branding and settings page.
5. Outlets: schema, page, till outlet picker, outlet stamped on sales.
6. Staff invitations, staff page, merchant switcher.
7. Onboarding wizard and activation; existing setup page redirects.
8. Phase 2 report and gate run.
