# Phase 2 report: multi-tenant merchant foundation

Status: approved by the owner on 2026-12-16 ("Approve as built", including the 1-day backdating rule).

## What shipped (PRs, migrations to run on hosted DB)

Merge in this order. After each merge, run that PR's migration in the hosted SQL Editor in the same order.

| Task | PR | Migration |
|---|---|---|
| 1. Policy hardening (F1, F2) | #11 (merged) | `20261216100000_policy_hardening.sql` |
| 2. Member search and KPIs in SQL (F3, F4, F5) | #12 | `20261216110000_member_search_kpis.sql` |
| 3. Five roles, `can()` permissions, outlet-scoped access | #13 | `20261216120000_staff_roles.sql` |
| 4. Shop profile, status (draft/active/suspended), branding, Settings | #14 | `20261216130000_merchant_profile.sql` |
| 5. Outlets (address, contact, time zone, status), till outlet picker | #15 | `20261216140000_outlets.sql` |
| 6. Staff invites, Staff page, shop switcher | #16 | `20261216150000_staff_invites.sql` |
| 7. Onboarding wizard | #17 | none |
| 8. Security review fixes, this report | #18 | `20261216160000_phase2_review_fixes.sql` |

## Gate result

| Criterion | Result | Evidence |
|---|---|---|
| Two independent merchants operate without seeing each other's records | Pass | `tenant_isolation_test.sql` (50 checks): two shops by five roles. For every table, other-shop select, insert, update and delete do nothing or are refused, and every SQL write function refuses the other shop's ids. Also checked by cross-shop cases in `staff_test.sql`, `review_fixes_test.sql` and `outlets_test.sql`. |
| Roles enforced in the database, not only hidden in the UI | Pass | `roles_test.sql` (35), `staff_test.sql` (24), `review_fixes_test.sql` (21) |
| Baseline findings F1 to F5 fixed | Pass | `tenant_isolation_test.sql`, `search_kpis_test.sql`, export route limited to `can(role,'data')` |
| Existing routes and workflows still work | Pass | Playwright runs on a local stack: till sale at a chosen outlet, customers paging over 1,205 members, export, settings and branding, member card, invite and sign-in, shop switcher, onboarding |

## Test results

- pgTAP: **249/249** in 10 files. The baseline was 74.
- `npm run lint`, `npm run build` and `npx tsc --noEmit` pass.
- There are no automated app-level tests in the repo yet. The Playwright scripts used for the checks above ran locally against `next dev` and are not committed.

## Security review outcome

The `security-reviewer` agent reviewed tasks 2 to 7 together. Everything below is fixed in `20261216160000_phase2_review_fixes.sql`, with tests in `review_fixes_test.sql`.

| Severity | Finding | Fix |
|---|---|---|
| High | `record_order` accepted another shop's outlet | The outlet must belong to the shop |
| High | Cashiers could record or backdate bills through `record_order`, and backdate at the till | `record_order` (CSV import) is now owners and admins only. At the till, staff below admin can date a bill at most 1 day back and not in the future |
| Medium | Anyone could read a shop's legal name, contact email and phone | Those columns are no longer readable by `anon` or `authenticated`. Owners and admins read them through `merchant_private()` |
| Medium | Suspended shops could still import bills, claim rewards and use vouchers | All three now refuse a suspended shop |
| Medium | Outlet managers could close their outlet or change its check-in code | A trigger lets them edit details only |
| Medium | An owner could delete staff rows directly, bypassing the last-owner rule, and two owners could remove each other at once | Staff rows are now written only by the staff functions. Owner rows are locked before the last-owner check |
| Low | An outlet role could be given no outlet, which `can()` treats as every outlet | Outlet roles always get one: the only open outlet, or one must be chosen |
| Low | Onboarding stored any 3-letter currency | The currency is checked against the offered list |

Low findings carried forward (see below): the voucher functions and `merchant_kpis` are not limited to an outlet-tied person's outlet; the ledger, redemptions and check-ins are readable by every role in the shop; outlet managers see all staff emails and invites.

## Deviations from the plan

1. Cashiers see all of their outlet's bills, not only today's.
2. The onboarding wizard has 7 steps, not 8. Country and currency are part of step 1, because the currency is fixed once the shop exists. It lives at `/dashboard/onboarding`, and `/dashboard/setup` redirects there.
3. Invites send no email. The person signs in with the invited email and joins. Only a confirmed email can take up an invite.
4. **New rule, please confirm:** staff below admin can't date a till bill more than 1 day back. Owners and admins can.
5. `staff.invited_by`/`status` and `merchants.onboarding_step` were not added. The invite table records who invited whom, and the wizard's step is in the URL.

## Known issues carried forward

- **Outlet-tied scope:** a cashier or outlet manager can use or cancel any outlet's vouchers, sees shop-wide KPIs, and can read the whole shop's ledger, redemptions and check-ins. To be tightened with outlet-scoped policies (Phase 3 or a follow-up).
- **Draft shops:** they can take sales and enrol customers at the till. This is intended so staff can test before opening. Customers can't self-join until the shop is opened.
- **Hosted Auth:** keep "Confirm email" on. If it were off, anyone could sign up with an invited address and take the invite.
- **Existing staff with a new invite:** someone already on staff at one shop picks up an invite from another shop the next time they sign in.
- **Per-outlet balances:** `balance_scope = 'outlet'` is still not exercised by the app.
