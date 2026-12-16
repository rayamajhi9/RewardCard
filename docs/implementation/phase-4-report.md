# Phase 4 report: SaaS subscriptions and platform administration

Status: built 2026-12-16, waiting for the owner's approval. Plan: `phase-4-plan.md` (approved with defaults). The platform admin area itself shipped earlier (`platform-admin-plan.md`, PRs #25, #27, #28); this phase added billing to it.

## What shipped (PRs, migrations to run on the hosted DB in this order)

| Task | PR | Migration | Data change |
|---|---|---|---|
| 1. Plans, prices, subscriptions, invoices, payments, promotions; backfill | #32 (merged) | `20261216220000_billing_core.sql` | **Yes**: every existing shop gets Growth free for 90 days |
| 2. Plan limits on outlets, staff, invites and members | #33 (merged) | `20261216230000_plan_limits.sql` | No |
| 3. Billing functions for shops and RewardCard | #34 (merged) | `20261216240000_billing_functions.sql` | No |
| 4. Billing page, banners, onboarding Plan step | #35 (merged) | none | No |
| 5. Billing in the platform admin area | #36 (merged) | `20261216250000_billing_audit_amount.sql` | No |
| 6. Free plan shows the last 30 days; security review fixes | #37 | `20261216260000_history_limit.sql` | No |
| 7. Gate test, docs, this report | this PR | none | No |

Set `BILLING_PAYMENT_DETAILS` in Vercel (your bank, eSewa or Khalti details; `\n` between lines) so the Billing page tells owners how to pay.

## Gate result: passed

"A merchant can register, choose a plan, activate and operate within its entitlements." `supabase/tests/billing_gate_test.sql` (16 checks) follows one new shop:
- It signs up and gets a 14-day Growth trial, and adds a second outlet.
- The trial ends unpaid: the shop is on Free, keeps both outlets, can't add a third, and sees 30 days of history.
- The owner chooses Plus monthly (NPR 4,000 invoice); the shop stays on Free until it is paid.
- A RewardCard owner records the eSewa payment; recording the same reference again is refused.
- The shop is on Plus (active), the third outlet fits, and it has full history.
- The subscription history and the platform audit log ("NPR 4000.00 via esewa, ref GATE-1") show every step.

The same journey was run in the browser across tasks 4 and 5 (Billing page, invoice, bad promo, outlet limit message, admin "Record payment", refund, revenue, plans and prices, promo code), and for task 6 (an order 60 days old hidden on Free in the page and the CSV, present in the full backup).

## Test results

- pgTAP: 493/493 (20 files), including `billing_core_test` (34), `plan_limits_test` (24), `billing_functions_test` (52), `history_limit_test` (9) and `billing_gate_test` (16).
- Vitest: 47/47.
- Lint, build and `tsc` pass.

## Security review outcome

`security-reviewer` ran twice: over tasks 1 to 3, and over tasks 4 to 6.

**High, fixed (tasks 1-3).** The member limit fired before `ON CONFLICT`, so existing members of a full shop couldn't sign in or join again. Existing rows now always pass, with tests.

**Medium, fixed (tasks 1-3).**
- A 100% promo made an invoice that couldn't be paid; 0 payments are now allowed.
- A promo could expire or be used up between choosing and paying; the invoice keeps its discount and the use limit is checked under a lock.

**Low, fixed.**
- Promo end dates are in Nepal time. The unlimited case returns early. MRR uses the price after discount. Staff counts include open invites.
- Tasks 4-6: the Free totals on the dashboard now also cover 30 days (the chart already did); the orders page and export stop if the history lookup fails, instead of showing everything; refunds take the currency from the stored payment, not the form; promo percent and use limits must be whole numbers.

**Low, carried forward.** A monthly period that starts on the 29th, 30th or 31st can move to an earlier day of the month after a short month.

No High or Medium findings in tasks 4 to 6.

## Deviations from the plan

- **A smaller paid plan can't be chosen while a paid period runs** (Plus to Growth). The owner can choose it when the period ends, or RewardCard can change it with "Give a plan". This avoids part-period refunds.
- **The history limit on the orders page and orders export is applied in the app**, using `history_since()` from the database. The dashboard totals and chart are limited in SQL as planned. The full JSON backup and the customers export are deliberately not limited, so a Free shop can always take all its data.
- **The audit line amount** (whole units, e.g. "NPR 4000.00") was fixed in a new migration (`20261216250000`) because `20261216240000` was already on `main`.

## Known issues carried forward

- **Payments are recorded by hand.** There is no checkout; a Khalti or eSewa adapter can plug into `web/lib/providers/payments.ts` later.
- **Receipts are not VAT invoices.**
- **Month-end renewal drift** (see the Low findings).
- **No reminder emails** for trial ending or payment due; owners see banners on the dashboard, and RewardCard sees the lists on the Revenue page.
