# Existing feature inventory

Every feature that works today and must keep working through the roadmap. "Critical" features block a release if they break. Test column: where it is covered now.

| # | Feature | Surface | Backed by | Critical | Automated test |
|---|---|---|---|---|---|
| 1 | Email code sign-in (staff and customers) | `/login` | Supabase Auth OTP | Yes | None |
| 2 | Create a business (merchant, Main outlet, owner, default rules) | `/dashboard/setup` | `create_merchant` | Yes | pgTAP engine_test |
| 3 | Overview KPIs (customers, orders, net revenue, discounts, points outstanding) | `/dashboard` | table reads | No | None |
| 4 | Till: customer search, bill entry, live quote | `/dashboard/till` | `quote_sale` | Yes | pgTAP till_test |
| 5 | Till: reward or voucher + points panel (presets, custom, Max) | `/dashboard/till` | `quote_sale`, `sale_calc` | Yes | pgTAP till_test |
| 6 | Till: voucher code lookup | `/dashboard/till` | `till_find_voucher` | Yes | None |
| 7 | Till: atomic commit with idempotency and stale-quote guard | `/dashboard/till` | `commit_sale` | Yes | pgTAP till_test |
| 8 | Till: void a bill (owner/manager) | `/dashboard/till` | `void_sale` | Yes | pgTAP till_test |
| 9 | Same-order pool (earned points pay this bill) | Till | `sale_calc` | Yes | pgTAP till_test, engine_test |
| 10 | Customer directory, next milestone, unlocked rate | `/dashboard/customers` | reads + `lib/engine.ts` | Yes | None |
| 11 | Enrol walk-in by email/phone | `/dashboard/customers` | `enrol_member` | Yes | pgTAP engine_test |
| 12 | Member detail, printable statement, points history | `/dashboard/customers/[id]` | reads | No | None |
| 13 | Staff "Claim for customer" | `/dashboard/customers/[id]` | `redeem_reward` | Yes | pgTAP engagement_test (customer path) |
| 14 | Orders ledger with filters, voided flag | `/dashboard/orders` | reads | No | None |
| 15 | Earning rules: three ladders, versioned edits, welcome bonus | `/dashboard/rules` | `earning_rules` + RLS | Yes | Partly (seeding) |
| 16 | Rewards catalogue (item, % off, amount off, stock, min bill) | `/dashboard/rewards` | `rewards` + RLS | Yes | Indirect |
| 17 | Vouchers list, mark used, cancel | `/dashboard/vouchers` | `use_voucher`, `cancel_voucher` | Yes | pgTAP engagement_test |
| 18 | Offers with inbox fan-out and popup | `/dashboard/offers`, `/m/[slug]` | `offers`, `offer_notify` | No | pgTAP engagement_test |
| 19 | CSV order import (owner/manager) | `/dashboard/data` | `enrol_member`, `record_order` | Yes | engine_test covers `record_order` |
| 20 | CSV/JSON export, sample CSV | `/dashboard/data/export/[kind]` | reads | No | None |
| 21 | Customer join page with name | `/m/[slug]` | `join_merchant` | Yes | pgTAP engine_test |
| 22 | Member card: balance, value, milestone, history, offers | `/m/[slug]` | reads | Yes | Partly (RLS) |
| 23 | Member claims and cancels vouchers | `/m/[slug]/rewards` | `redeem_reward`, `cancel_voucher` | Yes | pgTAP engagement_test |
| 24 | Inbox with unread badge, mark read | `/m/[slug]/inbox` | `notifications`, `mark_inbox_read` | No | pgTAP engagement_test |
| 25 | Monthly leaderboard, opt-out | `/m/[slug]/leaderboard` | `leaderboard()` | No | pgTAP engagement_test |
| 26 | Member settings (name, marketing, leaderboard) | `/m/[slug]/settings` | `set_member_prefs` | No | pgTAP engagement_test |
| 27 | Append-only points ledger | DB | triggers | Yes | pgTAP engine_test |
| 28 | Tenant isolation between merchants (orders, members) | DB | RLS | Yes | pgTAP engine_test (2 assertions) |
| 29 | Design system, sidebar/drawer/dock nav, member tab bar, loading skeletons | all | `globals.css`, `dashboard-nav.tsx`, `member-shell.tsx` | No | None |

## In the database but not in the app

QR check-in (`check_in`), outlets and per-outlet balances, tiers, campaigns/messages, `per_amount` rules, `max_redeem_pct` and `reward_value_loss` settings, voucher expiry dates.

## Prototype features not carried over

History replay on rule edits (deliberately dropped), localStorage backup/restore (replaced by JSON export; no restore), order notes field in the UI.
