# RewardCard implementation roadmap

Goal: turn the working RewardCard app into a production-ready, multi-tenant, international loyalty platform with two coexisting models: **merchant SaaS** (each merchant owns its programme) and a **shared loyalty network** (separately governed, own ledger, rules and settlement). Nothing is rebuilt from scratch; every phase extends what exists.

Each phase follows the `phase-workflow` skill: plan → owner approval → small PRs with tests → security review → docs → completion report → owner approval before the next phase.

## Status

| Phase | Name | Status |
|---|---|---|
| 0 | Claude Code project preparation | Done (this PR) |
| 1 | Existing application audit and stabilisation | Audit done (this PR); fixes F1–F5 proposed in Phase 2 plan |
| 2 | Multi-tenant merchant foundation | Done. Approved by the owner 2026-12-16 (report in `phase-2-report.md`) |
| 3 | Internationalisation and localisation | Done. Approved by the owner 2026-12-16 (report in `phase-3-report.md`) |
| 4 | SaaS subscriptions and platform administration | Done. Approved by the owner 2026-12-17 (report in `phase-4-report.md`) |
| 5 | Unified customer experience | Done. Approved by the owner 2026-12-17 (report in `phase-5-report.md`) |
| 6 | Shared loyalty network | Plan drafted (`phase-6-plan.md`), waiting for the owner's approval |
| 7 | Settlement and reconciliation | Not started |
| 8 | Production readiness and integrations | Not started |

## Phases and gates

**Phase 1: Audit and stabilisation.** Document routes, database, business rules, features and a test baseline. Deliverables: `docs/architecture/current-state.md`, `docs/architecture/current-database.md`, `docs/product/current-business-rules.md`, `existing-feature-inventory.md`, `baseline-test-report.md`. *Gate:* critical features have a baseline and known failures are listed.

**Phase 2: Multi-tenant merchant foundation.** Merchant profile, settings, status and branding; outlets (address, contact, timezone, currency, status); roles owner, admin, outlet manager, cashier, staff, enforced in the database; outlet-scoped access; server-side tenant resolution; staff invitations; first-run onboarding (profile, business, country/currency, outlets, programme, staff, card branding, review and activate). *Gate:* two independent merchants operate without seeing each other's records, proven by automated tests.

**Phase 3: Internationalisation.** ISO 4217 currency in minor units with per-currency exponent (JPY 0, KWD 3), locale formatting, timezones, E.164 phones, translation dictionaries (English, Nepali prepared), merchant content kept apart from UI strings, provider interfaces for email, SMS, payments, notifications. *Gate:* two merchants with different currencies and timezones operate without corrupting money or timestamps.

**Phase 4: SaaS subscriptions and platform admin.** Plans, subscriptions, trials, renewals, cancellation, payment status, plan changes; server-enforced entitlements (outlets, staff, customers, programmes, transactions, analytics, API, network); separate platform admin area (merchant directory, suspension, usage, revenue, support, audit logs); country/currency pricing, monthly/annual, promotions; billing provider interface. *Gate:* a merchant can register, choose a plan, activate and operate within its entitlements.

**Phase 5: Unified customer experience.** Separate customer account, merchant membership and network membership; "My loyalty cards" across merchants; merchant directory and discovery; merchant/outlet QR check-in and till lookup; consent and privacy controls. *Gate:* one customer holds several memberships with separate balances and histories.

**Phase 6: Shared loyalty network.** Networks, network admins, merchant applications/approval/suspension, network membership, a **separate append-only network ledger**, network rewards and earning rules, cross-merchant redemption (quote, confirm, idempotency, reversal), issuance/redemption/expiry/fraud rules. *Gate:* private and network points stay separate; every cross-merchant transaction is traceable.

**Phase 7: Settlement and reconciliation.** Merchant liability ledger, clearing, settlement batches, statements, refund accounting, reconciliation, failures, disputes; explicit currency conversion policy. The settlement model is defined before any real cross-merchant redemption is enabled. *Gate:* every accepted network redemption has traceable financial entries and a settlement status.

**Phase 8: Production readiness.** Security review (auth, RLS, roles, API, validation, rate limiting, audit logs, secrets), reliability (monitoring, DB performance, backups, migration rollback, failed jobs, idempotency), public API, webhooks, POS/accounting/payment/notification integrations, analytics. *Gate:* security, financial correctness, tenant isolation and recovery tests pass.

## Branch and rollback strategy

- **Branches.** One short-lived branch per PR off `main`; PRs are squash-merged, so each PR is one revertable commit on `main`. Phases are delivered as several small PRs, never one long-lived phase branch.
- **App rollback.** Revert the squash commit on `main` (Vercel redeploys), or use Vercel's "Promote to production" on the previous deployment for an instant rollback.
- **Database rollback.** Migrations are additive. Each migration file starts with a `-- Rollback:` block (SQL that undoes it) or `-- Forward-only:` with the reason. Because the hosted DB is migrated by hand, app code that needs a new migration must tolerate the migration being applied **before** the deploy (add columns with defaults, keep old functions until callers move).
- **Two-step changes.** Renames, drops and behaviour changes to money functions go: add the new thing → move callers → remove the old thing in a later PR.
- **Data safety.** Before running a migration on the hosted DB, take a Supabase backup (dashboard → Database → Backups, or `pg_dump`). Never run ad-hoc `update`/`delete` on production tables; corrections go through ledger reversal functions.
- **Feature exposure.** New merchant-facing features can be gated per merchant by a settings flag until accepted.
