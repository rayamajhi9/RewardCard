# Phase 4 plan: plans, subscriptions and billing
Status: approved by the owner on 2026-12-16 (all proposed defaults)

The platform admin area (directory, suspension, audit log, admins) was moved ahead and built as PRs 27 and 28. This plan covers the rest of Phase 4: plans, subscriptions, entitlements, pricing and billing, plus the billing parts of the admin area. It builds on PRs 27, 28 and 30, which must be merged first.

## Goal and gate

A shop can sign up, choose a plan, activate, and work within what its plan allows. The database enforces the limits, not the browser. RewardCard's team can see every subscription, record payments and see revenue.

**Gate** (pgTAP and a browser test):
- A new shop signs up, picks a plan (or a trial), activates, and runs a sale.
- Adding an outlet, a staff member or a member over the plan's limit is refused with a plain sentence, whatever path is used (app, direct API call, import).
- A sale is never refused because of the plan. Customers can always earn and redeem.
- When a trial or paid period ends unpaid, the shop drops to Free after the grace period, without losing data.
- Only a platform owner can record a payment or give a free plan. Each such change writes one audit row.
- A shop owner can't change their own plan or subscription, except through the self-serve functions.

## What exists today

- `merchants.plan` is `free`, `growth` or `plus`. Nobody can change it from the app; the audit finding F2 fix locked it.
- `web/lib/providers/payments.ts` has a `PaymentProvider` interface and no provider.
- No limits are enforced anywhere.
- Shops start as `draft` and the owner activates them in the onboarding wizard.

## Payments in Nepal: what we can and can't do

Stripe doesn't serve businesses registered in Nepal. eSewa and Khalti offer one-off checkouts that send the customer to the wallet and back. Neither offers saved-card autopay for subscriptions ([eSewa merchant API](https://blog.esewa.com.np/esewa-merchant-api-payment-gateway-integration), [Khalti payment gateway](https://khalti.com/payment-gateway/)). So renewals can't be charged automatically. Each period, the shop pays an invoice, and the period is extended when the payment is confirmed.

This phase builds **manual payments**:
- The shop sees what it owes and how to pay (bank transfer, eSewa or Khalti to your account, or cash).
- A platform owner records the payment in `/admin`, which extends the subscription.

A Khalti checkout adapter can be added later behind the same interface, once you have a Khalti merchant account and keys (question 6).

## Questions for the owner (proposed defaults in bold)

1. **Plans and limits.** **Three plans, using the names that already exist. A blank limit means unlimited.**

   | | Free | Growth | Plus |
   |---|---|---|---|
   | Outlets | 1 | 3 | 20 |
   | Staff, including the owner | 2 | 10 | 50 |
   | Members | 300 | 5,000 | unlimited |
   | Bills a month | 500 | 10,000 | unlimited |
   | Full history, charts and CSV export | last 30 days only | yes | yes |
   | API and shared network (later phases) | no | no | yes |

2. **Prices.** **Stored in a table that you edit in `/admin`, so these are only starting values.**
   - Growth: NPR 1,500 a month, or USD 15.
   - Plus: NPR 4,000 a month, or USD 40.
   - Paying yearly costs 10 months' price.
   - Shops in Nepal pay in NPR and everyone else pays in USD, whatever currency the shop uses for its points.
3. **Trial.** **A new shop gets a 14-day Growth trial, with no payment details needed. If it isn't paid by the end, the shop moves to Free.**
4. **Existing shops.** **Every shop created before this phase gets Growth free for 90 days. After that it moves to Free unless it pays.** Nothing that already exists is removed, even if it is over a limit.
5. **Going over a limit.**
   - **Outlets, staff and members:** a hard stop on adding new ones.
   - **Bills a month:** a soft limit. Staff see a warning at 80% and 100%, and you see the shop in `/admin`, but sales are never blocked, so customers are never turned away at the till.
   - Moving down to a smaller plan never deletes anything. It only stops new additions.
6. **Payment method.** **Manual payments recorded by a platform owner, as described above.** A Khalti checkout comes later, when you have a merchant account.
7. **Unpaid renewals.**
   - **After the period ends, 7 days' grace with a "payment due" banner.**
   - **Then the shop moves to Free.** It is not suspended.
   - Suspension stays a manual admin action, for abuse.
8. **Changing plans.**
   - **Upgrade:** starts when the payment is recorded, with a new period from that day. No pro-rata maths.
   - **Downgrade or cancel:** takes effect at the end of the paid period.
   - **No refunds**, except ones a platform owner records by hand.
9. **Promotions.** **Promo codes made in `/admin`: percent or fixed amount off, for the first N periods, with an expiry date and a maximum number of uses.** The shop enters the code when choosing a plan.
10. **Tax and invoices.** **Prices are shown as final amounts. The payment page shows a numbered receipt, not a VAT invoice.** If you are VAT-registered and need tax invoices with your PAN, tell me and I'll add it as a task.
11. **Revenue view.** **Monthly recurring revenue, shown separately for each currency with no conversion, plus payments received, renewals due in the next 14 days, and shops past due.**
12. **Who can manage billing in a shop.** **The owner only. Admins can see the plan and usage but can't change them.**

## Data model changes (all additive)

- **`plans`**: code (`free`/`growth`/`plus`), name, sort order, and limits: `max_outlets`, `max_staff`, `max_members`, `max_bills_month` (null means unlimited), plus `full_history`, `api`, `network` booleans. Seeded with the table above.
- **`plan_prices`**: plan, currency, interval (`month`/`year`), `amount_minor`, active. Uses the existing `currencies` table, so amounts are minor units.
- **`subscriptions`**: one current row per shop.
  - Columns: plan, status (`trialing`, `active`, `past_due`, `free`, `comp`), interval, price currency and amount, `period_start`, `period_end`, `trial_end`, `cancel_at_period_end`, `pending_plan`.
- **`subscription_events`**: append-only history of every change (who, what, before, after, reason), like `points_ledger`.
- **`billing_payments`**: append-only. Columns: amount, currency, method (`bank`, `esewa`, `khalti`, `cash`, `other`), reference, `recorded_by`, `paid_at`, and the period it covers. Refunds are separate rows with a negative amount. A unique (method, reference) stops the same payment being recorded twice.
- **`promotions`** and **`promotion_uses`**.
- **Functions**:
  - `effective_plan(m)` works out today's plan from the dates. Expiry needs no scheduled job, because it is computed whenever it is read.
  - `entitlements(m)` returns the limits plus current usage, as JSON for the app.
  - Owner self-serve functions:
    - `billing_choose_plan(m, plan, interval, promo)` creates a pending invoice, or starts a trial.
    - `billing_cancel(m)`.
    - `billing_resume(m)`.
  - Platform functions, each writing to `platform_audit_log` with a required reason:
    - `admin_record_payment`
    - `admin_refund_payment`
    - `admin_set_plan` (complimentary plans)
    - `admin_set_price`
    - `admin_promotions`
    - `admin_revenue`
  - `merchants.plan` is kept in step with `subscriptions` by these functions only, so existing code that reads it keeps working.
- **Enforcement**: `before insert` triggers on `outlets`, `staff`, `staff_invites` and `customers` refuse rows over the limit. They run for every path, including imports and direct API calls. The bill cap is soft: `merchant_kpis` and the dashboard read usage from `entitlements(m)`.
- **Grants**: new tables have RLS on and no client write policies. Shop staff read their own subscription, events and payments through functions. `plans` and `plan_prices` are readable by everyone, for a public price list later.

## App changes

- **`/dashboard/billing`**:
  - Who sees it: owner (manage) and admin (view).
  - Shows the current plan and status, and usage bars for each limit.
  - Plan picker with a month/year toggle and a promo code field.
  - "How to pay" instructions with the amount and a reference code.
  - Payment and receipt history.
  - Cancel and resume.
- **Onboarding wizard**: new "Choose a plan" step before activation. It defaults to the Growth trial.
- **Dashboard banners**: trial ends in N days, payment due, moved to Free, and 80% / 100% of bills used.
- **Limit errors**: when an add button would fail, staff see the SQL sentence, for example "Your Free plan allows 1 outlet. Upgrade to add another.", with a link to Billing.
- **History and export on Free**: charts and exports are limited to the last 30 days, enforced in the SQL functions that return them.
- **`/admin` additions**:
  - Subscription panel on the shop page, with "Record payment", "Give plan free" and "Refund" dialogs.
  - **Revenue** page.
  - **Plans and prices** page for owners only.
  - **Promotions** page.
- **`web/lib/providers/payments.ts`**: a `manual` provider that returns payment instructions instead of a checkout URL. The interface is unchanged, so Khalti can be added later.

## Migrations and rollback

Three migrations, all additive. Each states its rollback SQL.
1. `…_billing_core.sql`: tables, seed data, `effective_plan`, `entitlements`, and the backfill of existing shops to a 90-day complimentary Growth plan. **Rollback:** drop the new tables and functions. `merchants.plan` keeps its last value.
2. `…_plan_limits.sql`: the enforcement triggers. **Rollback:** drop the triggers. This is the one risky change, because a wrong limit would stop shops adding members. The tests cover every limit at N−1, N and N+1, and the backfill guarantees no existing shop starts over its limit.
3. `…_billing_functions.sql`: the self-serve and admin functions. **Rollback:** drop the functions.

Before running these on the hosted database, take a backup. Then run them in order, after the PR 27 migration (`20261216200000_platform_admin.sql`).

## Tests

- **`billing_test.sql`**:
  - Effective plan across trial, active, grace, past due and expiry dates.
  - Choose, cancel and resume.
  - Promo codes: valid, expired and used up.
  - Payments: recording, double-recording refused, refunds.
  - Shop staff can't write subscriptions or payments, and can't read another shop's.
  - Only a platform owner can record payments, and every change is audited.
- **`plan_limits_test.sql`**:
  - Each limit at N−1, N and N+1, through direct insert, the RPCs and invites.
  - A downgraded shop keeps its data but can't add more.
  - A sale over the bill cap still succeeds.
  - Free history is limited to 30 days.
- **Vitest**: price formatting and the usage-bar maths.
- **Browser test**: sign up → choose plan → activate → hit the outlet limit → admin records a payment → limit raised.

## Risks

- **A wrong limit blocks real shops.** Mitigation: the 90-day complimentary plan for existing shops, tests at every boundary, and a rollback that drops the triggers.
- **Manual payments depend on someone in your team checking bank and wallet statements.** The admin "renewals due" and "past due" lists make that a daily five-minute job.
- **Time zones for period ends.** Periods end at midnight in the shop's time zone, reusing the Phase 3 date helpers, and the tests pin this.
- **The free Supabase plan pauses after a week without activity.** That doesn't affect billing maths, because nothing depends on a scheduled job.

## Tasks (each one PR, all targeting `main`)

1. Billing core migration, backfill and `billing_test.sql` (first part).
2. Plan limits migration and `plan_limits_test.sql`.
3. Self-serve and admin billing functions, with tests.
4. `/dashboard/billing`, the onboarding plan step, banners and limit messages.
5. `/admin` subscription panel, revenue, plans, prices and promotions.
6. Manual payment provider wiring, Free-plan 30-day history limit in charts and exports.
7. Gate test, `security-reviewer` pass, docs (`current-database.md`, `current-business-rules.md`, `current-state.md`) and `phase-4-report.md`.
