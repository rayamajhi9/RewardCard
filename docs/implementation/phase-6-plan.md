# Phase 6 plan: shared loyalty network
Status: approved by the owner on 2026-12-17 (all proposed defaults)

## Goal and gate

Shops can join a **network**: a group of shops run by a network admin, where a customer earns **network points** at any member shop and spends them at any other. A shop's own programme keeps working exactly as today, side by side. Network points live in their own append-only ledger and are never mixed with a shop's points.

**Gate** (pgTAP and a browser test):
- A customer earns shop points and network points on the same bill at shop A, then spends network points at shop B.
- Shop A's and shop B's own balances, ledgers and reports don't change because of network activity. The network balance never appears in, or is added to, a shop balance.
- Every network earn, redemption, reversal and expiry has one network ledger row that says who, where (network, shop, outlet), why (bill, rule, redemption) and its money value. A void at either shop reverses exactly its own rows.
- Idempotency: confirming the same redemption twice gives one redemption. A changed quote is refused.

## What exists today

- `points_ledger` is the shop ledger: append-only, per membership, balances cached on `memberships` by a trigger. Rule 10 in `CLAUDE.md` says the network ledger must be separate.
- The till sells through `quote_sale` (preview) and `commit_sale` (atomic write, quote hash, `external_ref` idempotency). `void_sale` reverses a bill's ledger rows.
- Plans already carry a `network` feature: **Plus** has it, Free and Growth don't (`plans.network`, Phase 4).
- Customers have one account (`customers`) and one membership per shop. The Phase 5 data export, account deletion, consent log and My cards are the places a network card has to appear.
- Platform admins (`/admin`) exist with an append-only audit log. There is no network, network admin, network membership or network ledger yet.

## In scope

1. Networks, created by RewardCard, with network admins.
2. Shops apply to join; network admins approve, reject or suspend them.
3. Customers join a network by choice, and get one network card with one balance.
4. A separate append-only **network ledger**, with balances cached by trigger.
5. Network earning rules, set by the network, applied at every member shop.
6. Cross-shop redemption at the till: quote, confirm, idempotency and void.
7. Expiry and fraud rules: caps, limits, and alerts for the network admin.
8. Network pages for network admins, shops and customers.

## Out of scope

- **Money between shops (Phase 7).** Phase 6 records the money value of every network row, by shop, so Phase 7 can settle. It doesn't move money, make statements or settle (see question 1).
- Currency conversion. A network has one currency, and only shops with that currency can join (question 4).
- Network reward catalogues (items or vouchers). Network points are spent as a bill discount only (question 8).
- SMS, push notifications and a public API.

## Questions for the owner (with proposed defaults)

1. **Live money before Phase 7.** Cross-shop redemption means shop B gives a discount that shop A's customer earned. Who pays shop B is a Phase 7 question.
   *Default:* every network starts in **pilot** mode.
   - Pilot is for testing with shops that know nothing settles yet.
   - The network admin page and the shops' Network settings say so plainly.
   - Only RewardCard can switch a network to **live**, and the switch is refused until Phase 7 exists.
2. **Who creates networks.** *Default:* only RewardCard owners, in `/admin`. They name the network, set its currency and appoint its first network admin (by email; the person signs in as usual).
3. **Which shops can join.** *Default:*
   - only active shops on the **Plus** plan (`plans.network`)
   - in the network's currency
   - with an owner or admin applying
   - in at most **one** network at a time

   If a shop's plan drops below Plus, it stays a member but its till stops earning and redeeming network points until the plan is back.
4. **One currency per network.** *Default:* yes. A network is NPR (or another single currency) and shops in other currencies can't apply. Conversion is a Phase 7 policy.
5. **What a network point is worth.** *Default:*
   - The network sets the value of 1 point in its currency (for example NPR 0.10), and that value is fixed. Changing it later only affects new rows.
   - Every ledger row stores its value in minor units at the time, so history never changes.
6. **How network points are earned.** *Default:*
   - The network sets one rule for every member shop: X points per whole currency unit of the bill after discounts. The default is 1 point per NPR 100.
   - The network can also set a one-time join bonus, default 0.
   - Points are earned on the bill's net amount and are never earned on the network discount itself.
   - Shops can't change the network rule. A shop's own earning rules are untouched.
7. **Same-order pool for network points.** The shop rule says points earned on a bill can pay for that bill (rule 9).
   *Default:* **not** for network points. Network points earned on a bill can be spent from the next bill on. This keeps a shop from funding its own discount with points it is issuing on the same bill. Shop points keep their same-order pool unchanged.
8. **What network points buy.** *Default:*
   - A discount on the bill, at the network's point value.
   - Limits, set by the network:
     - at most 50% of the bill
     - a minimum of 100 points per redemption
     - whole currency units only
   - No reward catalogue in Phase 6.
9. **A bill with both kinds of points.** *Default:*
   - Allowed. The till applies them in this order: the shop reward, then shop points, then network points, each on what is left of the bill.
   - The bill shows three discount lines.
10. **Customer joining.** *Default:*
    - The customer joins from My cards or from a member shop's card page with a clear "Join <network>" choice. This is logged in the consent log as `network`.
    - Staff can't join a customer to a network, and a customer who never joins earns no network points.
    - Leaving keeps the balance for 30 days and then forfeits it (expiry row). Rejoining within 30 days keeps it.
11. **Expiry.** *Default:*
    - A network balance expires after 12 months with no network earn or redemption. The number of months is a network setting.
    - Expiry is posted by a function the network admin can run ("Expire inactive balances"), and Phase 8 will schedule it.
    - The customer's card shows the date points will expire.
12. **Fraud rules.** *Default.* Hard limits, which refuse with a sentence (network settings):
    - at most 5,000 points earned per customer per day in the network
    - at most 3 network redemptions per customer per day
    - staff can't earn or redeem network points at their own shop

    Alerts the network admin sees (they don't block):
    - a customer redeeming at a shop within 10 minutes of earning there
    - a shop issuing more than 3× its 30-day average in a day
    - a void after a network redemption

    The network admin can suspend a shop (its till stops network earning and redeeming at once) or a customer's network card.
13. **Account deletion and export** (Phase 5 rules). *Default:*
    - Deleting an account forfeits the network balance with an expiry row and closes the network card.
    - The data download includes the network card, its history and its consent rows.
14. **Who sees what.** *Default:*
    - Network admins see:
      - their network's shops, applications and settings
      - totals per shop (points and value issued and redeemed)
      - alerts
      - each network card's balance and history by card code, without the customer's name, email or phone
    - A shop sees only the network rows made at its own tills.
    - RewardCard admins see everything in `/admin` and audit every change.

## Data model changes

New tables. All have RLS on, no client write policies, and writes only through functions.

- **`networks`:**
  - `slug`, `name`, `currency` (fixed), `status` draft/active/suspended, `mode` pilot/live
  - `value_per_100_points_minor` (integer: what 100 points are worth in minor units, so a point worth less than one minor unit, like JPY 0.1, is still exact)
  - `earn_per_unit_points`, `earn_unit_minor`, `join_bonus`
  - `max_redeem_pct`, `min_redeem_points`, `daily_earn_cap`, `daily_redeem_count`, `expiry_months`
  - `created_by`, timestamps
- **`network_admins`:** `network_id`, `user_id`, `role` owner/admin.
- **`network_shops`:**
  - `network_id`, `merchant_id` (unique per shop while active)
  - `status` applied/approved/rejected/suspended/left
  - `applied_by`, `decided_by`, `reason`, timestamps
  - a history table `network_shop_events` (append-only)
- **`network_members`:**
  - `network_id`, `customer_id`, `card_code` (same format as shop cards, own namespace)
  - `points_balance` (>= 0, cache), `status` active/left/closed/suspended
  - `joined_at`, `left_at`, `last_activity_at`
  - unique (network, customer)
- **`network_ledger`**, append-only (update and delete raise):
  - `network_id`, `network_member_id`, `delta` (<> 0)
  - `kind` (earn, join_bonus, redeem, reversal, expire, adjust)
  - `value_minor` (delta × point value, signed), `currency`
  - `merchant_id`, `outlet_id`, `order_id`, `network_redemption_id`, `rule_snapshot` (rate used)
  - `reverses_id` (unique), `note`, `created_by`, `created_at`
  - Balance trigger like `ledger_apply_balance`, on `network_members` only. It never touches `memberships` or `points_ledger`.
- **`network_redemptions`:** `network_id`, `network_member_id`, `merchant_id`, `outlet_id`, `order_id`, `points`, `discount_minor`, `status` (confirmed/reversed), `quote_hash`, `external_ref`, `created_by`, unique (merchant, external_ref).
- **`network_alerts`:** `network_id`, `kind`, `merchant_id`, `network_member_id`, `details` jsonb, `seen_at`.
- **`orders`:** `network_points_redeemed` and `network_discount_minor`, both default 0. `net_minor` is generated today, so it gets an additive change: a new `net_after_network_minor`, generated; `net_minor` keeps its meaning (bill after shop discounts).
- **Functions:**
  - RewardCard: `admin_create_network`, `admin_set_network_admin`, `admin_set_network_status`, `admin_set_network_mode` (refuses `live` in Phase 6). All are audited.
  - Network admin: `network_overview`, `network_decide_shop` (approve/reject/suspend/reinstate with a reason), `network_save_settings`, `network_card(code)` (no customer details), `network_expire_inactive`, `network_alerts_list`, `network_suspend_member`.
  - Shop: `network_apply(m, network)`, `network_leave(m)`, `network_shop_status(m)`.
  - Customer: `network_join(network)`, `network_leave_card(network)`, `my_network_cards()`; `export_my_data` and `delete_my_account` get network parts.
  - Till:
    - `quote_sale` and `commit_sale` get an optional `p_network_points` (new overloads; the old signatures stay until the app has moved).
    - `void_sale` reverses network rows too.
    - Network earning is posted inside `commit_sale`, after the shop rows, so a bill and its network points commit or fail together.
    - `till_network_card(m, membership)` shows the member's network balance at a member shop.
- **Consent log:** new choices `network_join` and `network_leave`.

## App changes

- `/admin/networks`: create a network, appoint admins, status, mode (live disabled until Phase 7).
- `/network/[slug]` (network admins only, 404 for others):
  - overview (shops, members, points and value issued and redeemed per shop)
  - applications
  - settings
  - alerts
  - card lookup by code
  - "Expire inactive balances"
- Dashboard **Settings → Network** (owner/admin): see networks the shop can join (same currency, Plus plan), apply, status and reason, leave. The pilot notice is shown here.
- **Till:**
  - When the member is in the shop's network, the redemption panel gets a "Network points" row with presets (None/25%/50%/Max), and the read-back sentence includes it.
  - The receipt and bill page show the network discount and network points earned.
- **Orders/Overview:** network discount shown as its own column and total; shop KPIs keep shop-only numbers, with network totals beside them.
- **Customer:**
  - My cards shows each network card as its own card: balance, value, expiry date, where to use it. It is never summed with shop cards.
  - A member shop's card page offers "Join <network>".
  - My account's download and delete include the network.
- i18n keys in English and Nepali (Nepali drafted by Claude for review).

## Migrations and rollback

One migration per task, all additive.

**Rollback.** Each migration's header has rollback SQL that drops the new functions and tables when no network rows exist yet. Once network rows exist, it is forward-only: the network ledger is a financial record.

**`commit_sale` change.** This is the money function. It is handled as a two-step change:
1. Add the overload with `p_network_points` and move the till.
2. Keep the old signature until a later PR.

The overload calls the same shop-points code, so shop-only bills give identical results. A pgTAP test compares old and new for the same inputs.

**Data change.** None. Nothing is backfilled: no shop is in a network and no customer is a network member until they choose.

## Tests (pgTAP unless noted)

- `network_core_test`:
  - only RewardCard owners create networks; network admins see only their network
  - shops apply: wrong currency, plan or role refused; one network at a time
  - approve/reject/suspend with a reason and a history row
  - `live` refused
- `network_ledger_test`:
  - append-only
  - balance cache equals the ledger sum
  - every row carries its network, shop, value and reason
  - no function writes `points_ledger` and `network_ledger` in a way that mixes balances
  - a shop's balance is unchanged by any network operation
- `network_earn_test`:
  - earn on net bill at member shops only, for joined customers only
  - rule snapshot stored
  - join bonus once
  - daily cap
  - staff at own shop refused
  - plan below Plus stops earning
  - void reverses exactly
- `network_redeem_test`:
  - quote and commit
  - quote hash mismatch refused
  - same `external_ref` gives one redemption
  - max % and minimum points
  - whole units
  - not same-bill earned
  - suspended shop or card refused
  - void restores points
  - the order of reward, shop points and network points
  - the old `commit_sale` signature gives identical results
- `network_expiry_fraud_test`:
  - inactivity expiry
  - leave plus 30 days
  - redemption count cap
  - alerts written
  - member suspension
- `network_privacy_test`:
  - shop A can't see network rows made at shop B
  - network admins see no names, emails or phones
  - export includes network data
  - deletion forfeits and closes
- `network_gate_test`: the gate above.
- Vitest: money helpers for point value (minor-unit maths, rounding down).
- Browser: admin creates a network; a shop applies and is approved; a customer joins, earns at A and redeems at B; void at B; the network admin sees totals and an alert.

## Risks

- **Changing `commit_sale`.** Mitigated by the new overload, the same-result test, and a security review before the PR.
- **Money without settlement.** Mitigated by pilot mode and the refusal to go live (question 1).
- **Rounding.** A point value below one minor unit (NPR 0.10). Every conversion rounds **down** in the customer's disfavour by at most one minor unit per row, stored per row so totals reconcile exactly.
- **Concurrency.** Two tills spending the same network balance. Lock the `network_members` row before any spend, as for memberships.
- **Plan changes and suspensions** in the middle of a day: checked at quote and again at commit.
- **Scope.** This is the largest phase so far. The tasks below are ordered so the network can be reviewed before any money-like flow exists.

## Tasks (ordered, each PR-sized)

1. **Network core:** `networks`, `network_admins`, `network_shops` (+ events), admin create/appoint/status/mode, shop apply/leave, network admin decide. Pages: `/admin/networks`, `/network/[slug]` (shops and applications), Settings → Network.
2. **Network cards and ledger:** `network_members`, `network_ledger` (append-only, balance trigger, value per row), customer join/leave with consent, `my_network_cards`, My cards network card, card page "Join". Export and delete integration.
3. **Network earning:** network rules and settings page; earning inside a new `commit_sale` overload; void reversal; join bonus; daily cap; staff refusal; plan check.
4. **Cross-shop redemption:** `quote_sale` and `commit_sale` with `p_network_points`, `network_redemptions`, idempotency, limits, till UI, receipt, order columns, void.
5. **Expiry and fraud:** inactivity and leave expiry, redemption cap, alerts, suspensions, network admin alerts page and card lookup.
6. **Reports:** shop orders and overview network columns; network overview totals per shop (issued and redeemed points and value), the input Phase 7 settles.
7. **Gate test, security review, docs, report.**
