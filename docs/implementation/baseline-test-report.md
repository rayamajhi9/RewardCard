# Baseline test report

Run 2026-12-16 on `main` 320d4b6, in a cloud container (Node 22, Supabase CLI 3.6.0, Postgres 17 image `supabase/postgres:17.12.0.006`).

## Results

| Check | Command | Result |
|---|---|---|
| Install | `npm ci` (web) | Pass |
| Lint | `npm run lint` | Pass, 0 problems |
| Production build | `npm run build` (dummy Supabase env) | Pass, 21 routes |
| Type check | `npx tsc --noEmit` | Pass **after** a build. Before a build it reports 4 errors `Cannot find name 'PageProps'` because Next generates those types during build/typegen. Not a code defect; documented in the `run-baseline` skill |
| Database tests | `npx supabase test db` | **Pass, 74 of 74** (engine_test 21, engagement_test 20, till_test 33) |
| Till workflow tests | (pgTAP till_test) | Pass: quote, reward + Max, not enough points, bill smaller than reward, same-order unlock, commit with hash, double tap, stale quote, pre-claimed voucher, void ×2 |
| Authentication tests | none | **Missing**. Sign-in is Supabase OTP; no automated test |
| RLS tests | engine_test | 2 cross-tenant assertions (members, orders) + customer can't record orders. **Thin**: no tests for rules, rewards, offers, vouchers, staff roles |
| App tests (unit/e2e) | none | **Missing**: no test runner in `web/` |

Environment notes: `supabase db start` failed pulling unrelated images (Docker Hub 429, ghcr blob host blocked). `supabase start -x <everything but db>` works and is what the tests used.

## Known failures and risks found in the audit

Confirmed by running SQL as the given role against the local database (throwaway transaction), unless marked "by inspection".

| # | Severity | Finding | Evidence | Proposed fix (needs approval) |
|---|---|---|---|---|
| F1 | High, **fixed** (Phase 2 task 1) | **A cashier can delete all of a merchant's earning rules and outlets.** `rules_staff` and `outlets_staff` are `for all` policies whose `USING` allows any staff; `WITH CHECK` (owner/manager) does not apply to DELETE. Deleting outlets cascades to check-ins. Rules already referenced by the ledger are protected by FK, unused ones are not. | Probe: cashier `delete from earning_rules` → 13 rows; `delete from outlets` → 1 row | New migration: split into `select` (staff) and `insert/update/delete` (owner/manager) policies. Phase 2 task 1 |
| F2 | High, **fixed** (Phase 2 task 1) | **An owner can change their own `merchants.plan`** via `merchants_owner_write` (any column). Harmless today, but breaks subscription entitlements later. | Probe: owner `update merchants set plan='plus'` succeeds | Column-level grant or a trigger that blocks `plan` changes outside platform admin. Phase 2 (before Phase 4) |
| F3 | High, **fixed** (Phase 2 task 2) | **Lists silently stop at 1,000 rows.** PostgREST `max_rows = 1000`. The Till's customer picker loads all members (`listMembers`), so a merchant with more than 1,000 members cannot find the rest at the till. Overview totals, the Customers page and exports also truncate without warning; the Orders page shows the latest 500 by design. | By inspection: `supabase/config.jsonc` max_rows, `web/lib/members.ts`, `web/app/dashboard/page.tsx`, export route | Server-side search RPC for the till; SQL aggregates for KPIs; paged export. Phase 2 stabilisation |
| F4 | Medium, **fixed** (PR 9 redesign filters voided bills) | **Overview counts voided bills** in orders, net revenue and discounts. | By inspection: `web/app/dashboard/page.tsx` has no `voided_at` filter | Filter `voided_at is null` (or aggregate in SQL) |
| F5 | Medium, **fixed** (Phase 2 task 1, app-level) | **Any staff, including cashiers, can export** the full customer list (names, emails, phones) and the JSON dump. Import is limited to owner/manager; export is not. | By inspection: export route uses `requireStaffMerchant()` with no role check | Restrict export to owner/manager (server and, where possible, DB) |
| F6 | Medium | **Void fails if the customer already spent the points the bill earned** (balance check `>= 0`), with a raw constraint error. | By inspection: `void_sale` + `memberships.points_balance >= 0` | Business decision needed (see open questions) |
| F7 | Low | **Voucher expiry is never applied.** `expires_at` is honoured if set, but nothing sets it, nothing marks vouchers `expired`, and no points are returned. | By inspection | Business decision on expiry policy |
| F8 | Low | **Import and till round redemptions differently** (`record_order` rounds any points; `commit_sale` uses whole units). | By inspection | Move import to `commit_sale`, or document as intended |
| F9 | Low | One staff login = one merchant (first `staff` row). A person who works for two merchants only sees the first. | By inspection: `getStaffMerchant` `.limit(1)` | Merchant switcher in Phase 2 |
| F10 | Info, **fixed** (Phase 2 tasks 3 and 5: sales record the till's outlet) | Sales record no outlet (`p_outlet = null`), so outlet reporting and outlet-scope balances can't work yet. | By inspection | Phase 2 outlets |

No failing automated tests. The gaps above are behaviours the tests don't cover.

## Gate (Phase 1)

- Critical functionality has a documented baseline: yes (`existing-feature-inventory.md`, this report).
- Known failures identified: yes (F1 to F10). F1 and F3 should be fixed before onboarding more merchants.
