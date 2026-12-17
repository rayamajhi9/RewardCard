# Current database

Audited 2026-12-16. Postgres 17 on Supabase. Extensions: `citext`, `pgcrypto`.

## Migration sequence

Run in this order (the hosted project is migrated by hand in the SQL Editor):

| File | Adds |
|---|---|
| `20261215000000_init.sql` | All core tables, ledger + triggers, RLS, `create_merchant`, `join_merchant`, `enrol_member`, `check_in`, `quote_order`, `record_order`, `redeem_reward` |
| `20261215140000_join_with_name.sql` | `join_merchant(slug, name)`: refuses staff of that shop, stores the member's name |
| `20261215150000_engagement.sql` | Vouchers (`use_voucher`, `cancel_voucher`), inbox triggers, `mark_inbox_read`, `set_member_prefs`, `leaderboard()` function (replaces the leaky `leaderboard_monthly` view) |
| `20261216090000_till_sale.sql` | `quote_sale`, `commit_sale`, `void_sale`, `till_find_voucher`; reward min bill, merchant `max_redeem_pct`, `reward_value_loss`, voucher `expires_at`, order discount split and `voided_at` |
| `20261216110000_member_search_kpis.sql` | `search_members` (name/email/phone search, sort, paging in SQL), `merchant_kpis` (Overview totals and daily sales, voided bills excluded) |
| `20261216120000_staff_roles.sql` | Five roles (owner, admin, outlet_manager, cashier, staff; `manager` rows become `admin`), `can()` permission matrix, `staff_role()`, `staff_outlet()`, outlet-scoped sales/voids/bill reads, sales stamped with an outlet |
| `20261216130000_merchant_profile.sql` | Merchant `status` (draft/active/suspended), country, legal name, contact, branding (`brand_color`, `logo_url`, `card_name`); owner/admin edit via `can('settings')`; `activate_merchant`; status checks in `commit_sale`, `join_merchant`, `enrol_member`, `check_in` |
| `20261216140000_outlets.sql` | Outlet address, phone, email, time zone, currency (= shop's), status active/paused/closed (keeps `active` in step); outlet managers edit their own outlet; check-ins use the outlet's local day |
| `20261216150000_staff_invites.sql` | `staff_invites` (email, role, outlet, 7-day expiry; read by `can(m,'staff')`, written only by functions); `invite_staff`, `revoke_invite`, `accept_invites` (run at sign-in; email match is case-insensitive), `list_staff`, `set_staff_role`, `remove_staff`. Owners manage anyone, admins anyone but owners, outlet managers cashiers and staff at their own outlet. A shop always keeps one owner |
| `20261216160000_phase2_review_fixes.sql` | Security review fixes: `record_order` owners/admins only with outlet check; staff below admin can't backdate a till bill more than a day; suspended shops refuse import, rewards and vouchers; `outlets_manager_guard` trigger (outlet managers edit details only); `staff` has no direct write policy; owner rows locked before last-owner checks; outlet roles always get an outlet; `legal_name`, `contact_email`, `contact_phone` not selectable by clients, read via `merchant_private(m)` (owner/admin). New `merchants` columns must be granted to `anon, authenticated` explicitly from now on |
| `20261216170000_currencies.sql` | `currencies` (24 ISO 4217 codes with exponent; read-only to clients) and `currency_unit(code)` = 10^exponent. Foreign keys from `merchants`, `outlets`, `orders` currency. `sale_points`, `sale_calc`, `quote_order` use the shop's unit instead of 100; `create_merchant` refuses unknown currencies and seeds the same whole-unit thresholds in any currency. NPR results unchanged |
| `20261216180000_phones.sql` | `customers.phone_raw` (the number as first typed). `normalise_phone(text, country)` gives E.164 or null (Nepali 97/98 mobiles with or without 977; other countries must type +). One-time rewrite of unambiguous Nepali mobiles, skipping duplicates and collisions. Check `customers_phone_e164` (NOT VALID, so old rows stay until fixed). `enrol_member` normalises by the shop's country. `phone_review(m)` and `set_member_phone(m, customer, phone)` for owners and admins (Data page). **Data change**: back up before running |
| `20261216190000_languages.sql` | `merchants.default_language` (`en`/`ne`, default `en`, column-granted to anon and authenticated) and `customers.preferred_language` (null = not chosen). `set_preferred_language(lang)` changes only the caller's own customer row |
| `20261216200000_platform_admin.sql` | Platform super-admin. `platform_admins` (owner/support; no client access; first owner inserted by hand), append-only `platform_audit_log` (ids plus email snapshots, no FKs to users), `is_platform_admin(role)`, `admin_merchants` (paged directory with counts), `admin_merchant` (shop, outlets, staff, audit; no customer data), `admin_set_merchant_status` (owners only, reason required, audited), `admin_audit`, `admin_list_admins`, `admin_grant`/`admin_revoke` (owners only, at least one owner kept), `staff_status_note(m)` (suspension reason for that shop's staff) |
| `20261216210000_phase3_review_fixes.sql` | Replaces the NOT VALID `customers_phone_e164` check (which blocked any update of a customer with an old number, including sign-in) with trigger `customers_phone_check`, which checks only new or changed numbers. `set_member_phone` no longer reveals another customer's number |
| `20261216220000_billing_core.sql` | Phase 4 billing core. Public `plans` (Free/Growth/Plus limits and features) and `plan_prices` (NPR/USD, month/year). Client-locked `subscriptions` (one per shop; stored status free/trialing/active/comp), append-only `subscription_events` and `billing_payments`, `billing_invoices` (one open per shop), `promotions`, `promotion_uses`. `billing_status(m)` works out plan and state (incl. 7-day past-due grace) from dates; `entitlements(m)` returns plan, limits, usage and features to the shop's staff and platform admins. Existing shops backfilled to Growth free for 90 days; new shops get a 14-day Growth trial (trigger `merchants_billing_new`) |
| `20261216230000_plan_limits.sql` | Plan limits enforced by `plan_limit_check()` triggers before insert on `outlets`, `staff`, `staff_invites` (staff rows plus open invites) and `memberships`, for every path; per-shop advisory lock. Accepting an invite is always allowed (it was checked when sent). Customers joining a full shop see a plain message. Bills a month are not blocked |
| `20261216240000_billing_functions.sql` | Billing functions. Shop: `billing_overview` (owner/admin view), `billing_choose_plan` (owner; Free cancels at period end or applies at once, paid plans open one invoice `RC-nnnnnn`; smaller paid plan refused while a paid period runs), `billing_cancel`, `billing_resume`. RewardCard (owner role to change, audited in `platform_audit_log` and `subscription_events`): `admin_record_payment` (pays the open invoice; same plan extends from the current end, other plans start now), `admin_refund_payment` (negative row), `admin_set_plan` (free plan until a date), `admin_set_price`, `admin_save_promotion`; any admin: `admin_billing`, `admin_promotions`, `admin_revenue` (MRR per currency, renewals due, past due, trials ending, open invoices) |
| `20261216250000_billing_audit_amount.sql` | `admin_record_payment` writes the amount in whole units in the audit reason (e.g. "NPR 4000.00 via esewa, ref …"); otherwise unchanged |
| `20261216260000_history_limit.sql` | `history_since(m)`: start of the history a shop's plan shows (null = all; Free = last 30 days, Nepal time). `merchant_kpis` covers the last 30 days on Free (order totals and chart). The orders page and orders export apply it in the app; the full Data backup is not limited |
| `20261217090000_admin_plan_limits.sql` | `admin_save_plan` (RewardCard owners, reason required, audited as `billing.plan`): change a plan's outlets, staff, members, bills a month and full history. Applies at once; lowering never removes anything |
| `20261217100000_payment_notices.sql` | `billing_payment_notices` (one per invoice; RLS on, no client access). `billing_report_payment` ("I've paid", owner only, open invoice, at most 5 a day per shop), `billing_payment_notice`, `admin_payment_notices`, `admin_dismiss_payment_notice` (owner, reason shown to the shop). A notice never changes the plan |
| `20261217110000_billing_page.sql` | `billing_quote(m, promo)` (owner; read-only promo preview for every paid plan and period, a refused code comes back as a sentence in `error`) and `billing_cancel_invoice(m)` (owner; voids the open invoice without touching the plan; refused while an "I've paid" notice is waiting) |
| `20261217120000_customer_privacy.sql` | Privacy between shops. `memberships.shop_name` (staff's own name for the member; `set_member_name`; backfilled from `customers.name`). `enrol_member` no longer writes the staff-typed name to `customers`. Column grants: signed-in users read only `id, name, email, phone, birthdate, created_at, updated_at` of `customers` (RLS limits rows); the customer's own row comes from `my_profile()`. `consent_events` append-only log, written by a trigger on `memberships` marketing/leaderboard changes. `search_members` returns and searches `shop_name` |
| `20261217130000_my_cards.sql` | `my_cards()`: the caller's own cards (one per shop, never summed): balance, redeem rate, vouchers ready, unread messages, rewards affordable and the next one. Nothing for staff or visitors |
| `20261217140000_card_codes.sql` | Card codes: `memberships.card_code` (8 characters, A-Z and 2-9 without I, O, 0, 1; unique; set on insert by trigger, existing cards backfilled), `new_card_code(membership)` for the card's own customer (once a minute), `search_members` also finds a card by its exact code within the caller's shop |
| `20261217150000_checkin_qr.sql` | Outlet check-in QR: every outlet gets a new link-safe 10-character `checkin_code` (default `checkin_code_new()`), `checkin_place(code)` (shop and outlet for a poster, active only; visitors may call), `check_in` refuses the shop's own staff and visitors, `new_checkin_code(outlet)` for owners and admins |
| `20261217170000_phone_link.sql` | Phone linking: `customers.phone_link_pending/_code/_expires/_tries` (not granted to staff), `request_phone_link(phone)` (6-digit code, 30 minutes, same answer for any number), `cancel_phone_link()`, `till_phone_link_offer(m, membership)`, `till_link_phone(m, membership, code)` moves only that active shop's card from a phone-only record (no email) into the waiting account (5 wrong codes end the request); append-only `phone_links` audit; the record is removed once empty; consent rows for that shop follow the card (trigger allows it only inside the link) |
| `20261217160000_directory.sql` | Shop directory: `merchants.listed` (default false, readable by everyone), each change logged in `consent_events` (choice `directory`), `shop_directory(q, city, limit, offset)` for visitors: name, slug, logo, colour and the first outlet's city of active, listed shops |
| `20261217180000_data_rights.sql` | Customer data rights. `export_my_data()` (the caller's own account, cards, points history, bills, check-ins, vouchers, inbox, consent log and phone links as one JSON document), `my_consent_log(limit)` (own choices, newest first), `delete_my_account('DELETE')`: refused for shop staff and RewardCard admins; forfeits each balance with an `expire` ledger row (per outlet in outlet-balance shops), expires unused vouchers, clears the shop's name and choices, empties the inbox, sets `memberships.closed_at`; clears name, email, phone, birthdate and language from `customers`, detaches `user_id`, sets `deleted_at`; blanks the phone in `phone_links` and in `phone_link` consent rows; scrubs the auth user (placeholder email, sessions and identities removed, banned 100 years). Closed cards take no new bills, vouchers, check-ins or points (triggers); `void_sale` voids a closed card's bill without posting points. `claim_customer` refuses a deleted sign-in. `customers` check is now email or phone or deleted |
| `20261217190000_network_core.sql` | Phase 6 network core. `networks` (one currency, fixed `value_per_100_points_minor`, status draft/active/suspended, `mode` pilot only by check constraint until Phase 7), `network_admins` (owner/admin), `network_shops` (applied/approved/rejected/suspended/left; one open network per shop by partial unique index), append-only `network_shop_events`. No client table access. RewardCard owners: `admin_create_network`, `admin_set_network_admin`, `admin_remove_network_admin`, `admin_set_network_status` (draft→active→suspended/draft, suspended→active), audited; any admin: `admin_networks`, `admin_network`. Network admins: `my_networks`, `network_overview(slug)` (shops with city, a generic problem note and any earlier rejection or suspension; no customer data), `network_decide_shop` (approve/reject/suspend/reinstate; reasons required to reject or suspend; nobody decides on a shop they work at; a RewardCard suspension is lifted only by RewardCard, and RewardCard decisions are audited). Shops (owner/admin): `network_options`, `network_apply` (active shop, Plus plan, same currency, active network), `network_leave` |
| `20261216100000_policy_hardening.sql` | Splits the outlets and earning-rules `for all` policies (cashiers can no longer delete); `merchants_guard` trigger stops signed-in users changing `plan` |

## Tables

| Table | Key columns | Notes |
|---|---|---|
| `merchants` | `slug` (unique, citext), `status` draft/active/suspended, `country` ISO alpha-2, `legal_name`, `contact_email`, `contact_phone`, `brand_color`, `logo_url`, `card_name`, `currency` char(3) default NPR (fixed after setup), `timezone` default Asia/Kathmandu, `plan` (free/growth/plus), `balance_scope` (merchant/outlet), `max_redeem_pct`, `reward_value_loss` (warn/block) | The tenant |
| `outlets` | `merchant_id`, `name`, `status` active/paused/closed (`active` mirrors it), `address` jsonb (line1, line2, city, region, postcode), `phone`, `email`, `timezone` (null = shop's), `currency` (must equal shop's), `checkin_code` (unique) | One "Main" outlet created per merchant |
| `staff` | `merchant_id`, `user_id`, `outlet_id` (null = all; ignored for owner/admin), `role` owner/admin/outlet_manager/cashier/staff | unique (merchant, user); outlet must be the same shop's |
| `customers` | `user_id` (unique), `email` (unique citext), `phone` (unique), `name`, `birthdate`, `deleted_at` (account deleted: details cleared) | **Global** person, shared across merchants |
| `tiers` | rank, thresholds, `points_per_currency_unit`, `earn_multiplier_pct` | Unused by code |
| `memberships` | `merchant_id`, `customer_id`, `points_balance` (>= 0, cache of ledger), `lifetime_spend_minor`, `visit_count`, `marketing_opt_in`, `show_on_leaderboard`, `closed_at` (owner deleted their account) | unique (merchant, customer) |
| `earning_rules` | `kind` (per_amount, order_bracket, lifetime_bracket, visit_bracket, checkin, signup), `params` jsonb, `active_from`/`active_to` | Versioned: edits close the old row and insert a new one |
| `rewards` | `kind` item/percent_off/amount_off, `value`, `points_cost`, `stock`, `active`, `min_bill_minor` | |
| `orders` | `amount_minor` (gross), `discount_minor`, `net_minor` (generated), `reward_discount_minor`, `points_discount_minor`, `points_redeemed`, `redeem_rate`, `currency`, `ordered_at`, `external_ref`, `voided_at`, `reward_redemption_id` | unique (merchant, external_ref) |
| `checkins` | `membership_id`, `outlet_id`, `local_date` | unique per member/outlet/local day |
| `redemptions` | `reward_id` (null = points bill discount), `order_id`, `points`, `discount_minor`, `status` (available/pending/fulfilled/cancelled/expired), `claim_code`, `expires_at` | unique (merchant, claim_code). A claimed reward is a "voucher" |
| `points_ledger` | `delta` (<> 0), `kind` (earn_order, earn_checkin, earn_signup, redeem, adjust, reversal, expire), `order_id`, `checkin_id`, `redemption_id`, `rule_id`, `outlet_id`, `reverses_id` (unique), `note`, `created_by` | **Append-only** (trigger raises on update/delete). FKs `on delete restrict` |
| `outlet_balances` | (membership, outlet) → `points_balance` | Only when `balance_scope = 'outlet'` |
| `campaigns`, `messages` | | Unused |
| `offers` | `title`, `body`, `outlet_ids`, `show_popup`, `starts_at`/`ends_at` | Insert fans out to every member's inbox |
| `notifications` | `kind` (welcome, points_earned, reward_unlocked, offer, reward_status), `read_at`, `order_id`, `points` | Written only by triggers / definer functions |

## Ledger integrity

- `ledger_no_update` trigger: any UPDATE or DELETE on `points_ledger` raises.
- `ledger_apply_balance` trigger (after insert): adds `delta` to `memberships.points_balance` (and `outlet_balances` in outlet mode). The `>= 0` check turns an overspend into an error.
- Unique indexes stop double earning: one `earn_signup` per membership, one `earn_order` per (order, rule), one `earn_checkin` per check-in, one reversal per ledger row.
- Checks tie kinds to references: `earn_order` needs `order_id`, `redeem` needs `redemption_id` and a negative delta, `reversal` needs `reverses_id`, `adjust` needs a `note`.

## Triggers

`set_updated_at` on all mutable tables; `ledger_no_update`, `ledger_balance`, `ledger_notify` on `points_ledger`; `redemption_notify` on `redemptions`; `membership_welcome` on `memberships`; `offer_notify` on `offers`.

## Functions (all SECURITY DEFINER, `search_path = public`, granted to `authenticated` only)

| Function | Caller check | Purpose |
|---|---|---|
| `create_merchant(name, slug, currency)` | signed in | Merchant (status draft) + Main outlet + owner staff row + 13 default rules |
| `activate_merchant(merchant)` | owner/admin | Draft → active |
| `claim_customer()` | signed in | Link or create the caller's `customers` row by auth email |
| `join_merchant(slug, name)` | signed in, not staff there | Customer joins; welcome bonus |
| `enrol_member(merchant, name, contact)` | staff | Walk-in by email or phone |
| `ensure_membership` | internal (revoked from all) | Create membership + signup bonus |
| `check_in(code)` | signed in | Daily QR check-in (no UI yet) |
| `quote_order`, `record_order` | staff | Legacy order engine, used by CSV import |
| `quote_sale`, `commit_sale` | staff | Till preview and atomic commit (quote hash, `external_ref` idempotency) |
| `void_sale(order)` | owner/manager | Reverse every ledger row of a bill, restore vouchers/stock, spend and visits |
| `till_find_voucher(merchant, code)` | staff | Find a voucher by code |
| `redeem_reward(membership, reward, outlet)` | the member or staff | Claim a voucher (takes points now) |
| `use_voucher(merchant, code)` | staff | Mark a voucher used outside the till |
| `cancel_voucher(redemption)` | the member or staff | Cancel an unused voucher, reverse points, restore stock |
| `mark_inbox_read`, `set_member_prefs` | the member | Inbox and settings |
| `search_members(merchant, query, sort, limit, offset, membership)` | staff | Customer search for the till and Customers page; max 200 per page |
| `merchant_kpis(merchant, days)` | staff | Overview totals and daily net sales |
| `leaderboard(slug, month)` | member or staff of that shop | Top 10 + caller's own row |
| `sale_rate`, `sale_earn`, `sale_points`, `sale_calc` | revoked from clients | Helpers for `quote_sale` |
| `is_staff(m, roles)`, `my_customer_id()` | helpers used by RLS | |
| `can(m, permission, outlet)` | helper | The permission matrix (settings, outlets, programme, data, staff, sell, void, vouchers_cancel, reports, members). Mirrored for display in `web/lib/permissions.ts` |
| `staff_role(m)`, `staff_outlet(m)` | helpers | The caller's role and outlet at a shop |

## RLS policies

| Table | Read | Write |
|---|---|---|
| merchants | everyone (`true`) | update: `can('settings')` (owner/admin); `merchants_guard` blocks `plan`, `status` and `currency` changes by signed-in users |
| outlets | staff | insert/update/delete: `can('outlets')` (owner/admin); update own outlet: outlet_manager |
| staff | staff of the merchant | owner |
| customers | self; staff of a merchant the customer belongs to | none (functions only) |
| tiers | everyone | `can('programme')` |
| memberships | the member; staff | none |
| earning_rules | everyone | insert/update/delete: `can('programme')` |
| rewards | active ones to everyone; all to staff | `can('programme')` |
| orders | `can('reports', outlet_id)`: owner/admin all, outlet roles their outlet + bills with no outlet, plain staff none; the member's own | none (functions only) |
| checkins, redemptions, points_ledger | staff; the member's own | none (functions only) |
| outlet_balances | the member; staff | none |
| offers | everyone | `can('programme')` |
| campaigns | `can('programme')` | `can('programme')` |
| messages | staff | none |
| notifications | the member; staff | member may update `read_at` only (column grant) |

## Indexes

Per-merchant and per-membership indexes on every activity table (`orders_merchant_idx`, `ledger_membership_idx`, etc.), plus the uniqueness indexes listed under ledger integrity. `memberships(merchant_id, created_at desc)` serves member paging. Search uses `like` on name/email/phone with no trigram index yet; fine to tens of thousands of members per shop, add `pg_trgm` if it gets slow.

## Known database findings

See `docs/implementation/baseline-test-report.md`. F1 (cashier delete) and F2 (owner self-upgrade of `plan`) are fixed by `20261216100000_policy_hardening.sql`; `void_sale` vs spent points and voucher expiry remain open.

Tenant isolation is covered by `supabase/tests/tenant_isolation_test.sql` (two shops, owner/manager/cashier/members, reads, direct writes and every write function).
