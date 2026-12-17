# Current business rules

What the code does today (2026-12-16), with the function that implements each rule. Where a rule was a decision by the owner, it says so. Anything marked **open** has not been decided.

## Money and points units

- Money is stored as integer minor units (paisa, cents) with the merchant's ISO currency code. Every order copies the merchant's currency.
- Points are integers. A **redeem rate** is "points per 1 major currency unit" (e.g. 20 points = Rs 1). Lower is better for the customer.

## Earning (`sale_earn`, also inside `quote_order`)

On every bill, each of three **bases** awards the points of its highest matching bracket:

| Basis | Judged on | Default ladder (min → points, redeem rate) |
|---|---|---|
| Lifetime spend (`lifetime_bracket`) | Net paid to date **including this bill** | 0→0 @25, 100→10 @20, 500→30 @15, 1,000→60 @12, 2,500→120 @10 |
| This order (`order_bracket`) | This bill's **net** amount (after discounts) | 25→5 @22, 75→20 @20, 150→50 @18, 300→110 @15 |
| Visits (`visit_bracket`) | Visit count **including this bill** | 1→5 @25, 5→15 @20, 10→35 @15, 20→75 @10 |

Default ladder amounts are in major units of whatever currency the merchant picked (they were the prototype's dollars; NPR merchants get the same numbers in rupees). Merchants edit them on `/dashboard/rules`.

- Points are a **flat bonus per bracket**, not per amount spent. Optional `per_amount` rules ("N points per X spent", on net) add on top; none are seeded and there is no UI for them.
- **Welcome bonus** (`signup` rule): once per membership, on joining or enrolment. Default: none seeded; set on the Rules page.
- **Check-in** (`checkin` rule): points and one visit at most once per member per shop per local day (the outlet's time zone, else the shop's), whichever outlet's poster is scanned. Each outlet still records its own check-in for reports. Customers check in at `/c/<code>`.
- Rule edits apply to **new orders only**: the old rule row is closed (`active_to`) and a new one opened. History is never replayed. (Deliberate change from the prototype, which replayed all history.)
- Each ledger earn row keeps its `rule_id`; the same rule can't pay twice for one order.

## Redemption rate (`sale_rate`)

The best (lowest) `redeem_rate` among the three bases, judged **before** this bill is paid: lifetime spend so far, this bill's **gross** amount, visit count so far. Default 20 if none match.

## Points as a bill discount (till, `quote_sale` / `sale_calc`)

- Points are spent in **whole currency units** only (multiples of the redeem rate).
- Maximum points on a bill: what covers the bill left after any reward, optionally capped at `merchants.max_redeem_pct` of the gross bill (no UI to set it yet).
- **Same-order pool (owner decision, 2026-12-16):** points earned on this bill can pay for this bill. Earn is judged on the net amount, so spending points can drop a bracket; the engine iterates until the points fit the pool, then steps up while the next unit still fits.
- Nothing is redeemed unless staff choose it.

## Rewards and vouchers

- A reward has a points cost and is `item` (value = item price, caps the discount; null = rung up at zero), `percent_off` (value = %), or `amount_off` (value = minor units). Optional stock and minimum bill.
- **One reward or voucher per bill.** The reward is applied before points.
- A reward worth more than the bill: the discount stops at the bill; `reward_value_loss` = `warn` (default, staff see the loss) or `block` (refused). No UI to change it yet.
- **Claim ahead** (`redeem_reward`, by the customer or "Claim for customer" by staff): points are taken at claim time; a voucher with an 8-character code is created (`available`).
- **Use**: at the till (`commit_sale` with the voucher; no points taken again) or on the Vouchers page (`use_voucher`, no bill).
- **Cancel** an unused voucher (`cancel_voucher`, member or staff): points come back as a reversal, stock is restored.
- **Expiry**: `redemptions.expires_at` is honoured (an expired voucher is refused at the till), but nothing sets it and nothing moves vouchers to `expired` or refunds points. **Open**: expiry policy.

## Duplicate prevention

- `commit_sale` locks the membership row, so two tills can't spend the same points at once.
- `external_ref` (POS bill number) is unique per merchant; a retry with the same ref returns the first result and changes nothing. With no ref, a unique `AUTO-...` ref is generated (so a double tap without a ref is stopped only by the quote hash, not by idempotency).
- The quote hash covers balance, visits, lifetime spend, gross, reward, voucher, cost and the computed redeem/net/earn. If anything changed since staff saw the screen, the commit is refused as stale.

## Reversal and correction (`void_sale`)

- Owner or manager only. Reverses every earn and redeem ledger row of the bill (redeems first), puts a pre-claimed voucher back to `available`, cancels till-made reward redemptions and restores stock, and takes the bill's net spend and one visit off the membership. The order gets `voided_at`; nothing is deleted.
- If the customer has already spent the points this bill earned, the void fails on the balance check. **Open**: allow a negative balance, partial clawback, or block with a clear message.
- There is no partial refund or bill edit; void and re-ring.

## CSV import (`record_order`, legacy engine)

- Orders are replayed oldest first. Points to redeem may be any number (not whole units), and the discount is rounded with `round()`, whereas the till truncates to whole units. Both keep the same-order pool. Rows whose `ref` already exists are skipped.

## Currencies (migration 20261216170000)

- A shop picks one currency from `currencies` when it is created; it can't change later.
- The redeem rate is points for one whole unit of that currency (1 rupee, 1 yen, 1 dinar), and points are always spent in whole units.
- A new shop's default thresholds are the same whole-unit numbers in every currency (a bill of 25 rupees, 25 yen or 25 dinar).

## Bill dates (migration 20261216160000)

- At the till, owners and admins can date a bill any time in the past. Other staff can date it at most 1 day back, and never in the future.
- `record_order` (CSV import) is for owners and admins only, and refuses a suspended shop.

## Phone numbers (migration 20261216180000)

- Phones are stored in international (E.164) form, like `+9779841234567`. Staff can type a Nepali mobile without the country code (`984…`, `0977…`, `977 98…`); a shop in another country needs the `+` code. The app checks numbers with libphonenumber-js (`web/lib/phone.ts`); the database checks again in `normalise_phone`.
- The migration rewrote only unambiguous Nepali mobiles (97/98 plus 8 digits). It kept the original in `customers.phone_raw` and skipped a number when the result would match another customer.
- Anything left over (landlines, numbers without a code, collisions) shows under "Phone numbers to fix" on the Data page. Owners and admins can fix a number there unless the customer belongs to more than one shop or has their own sign-in.
## Language (migration 20261216190000)

- Customer pages (`/m/<slug>/*`) and sign-in are translated through `web/lib/i18n` (`en.ts` holds every string; other languages must have the same keys and placeholders, checked by Vitest). Staff pages stay English, and so do messages raised in SQL and text the shop writes (offers, inbox, reward names).
- The language is the customer's saved choice (`customers.preferred_language`, or the `rc-lang` cookie), then the browser's Accept-Language, then the shop's `default_language`, then English.
- Languages: English and Nepali (`web/lib/i18n/ne.ts`, drafted by Claude; the owner reviews the wording). Dates and numbers keep Latin digits in every language.
- Customers pick their language on the card's Settings tab. Owners and admins set the shop default under Settings, Card branding ("Customer page language").

## Customers and identity

- A customer is one global person (`customers`) with one membership per merchant; balances never merge across merchants.
- Staff can enrol by email or phone. When that person later signs in with the same email, `claim_customer` links the row. Phone numbers are not verified and are not linked to sign-in.
- Staff of a shop cannot join that shop's programme with the same account.

## Shop status (migration 20261216130000)

- **Draft** (new shops): staff can set up and ring test sales; the customer page says "coming soon" and customers can't join. Owners and admins open the shop in Settings.
- **Active**: normal. Shops that existed before this change are active.
- **Suspended** (platform action, Phase 4): no sales, joins, enrolments or check-ins; members can still see their points.
- Currency can't be changed after setup. Branding colours must give 4.5:1 contrast with white text.

## Staff roles (Phase 2, migration 20261216120000)

| Role | Can do |
|---|---|
| owner | Everything; only owners add or remove owners |
| admin | Everything except managing owners (former "manager") |
| outlet_manager | Sell, void and cancel vouchers at their outlet; see their outlet's bills |
| cashier | Sell and use vouchers at their outlet; see their outlet's bills |
| staff | Look up and enrol customers only |

A person tied to an outlet (`staff.outlet_id`) acts only there; owners and admins are never outlet-limited. A sale records an outlet: the one chosen, else the cashier's own, else the shop's only active outlet; a shop with several outlets must choose.

## Plans and billing (Phase 4, migrations 20261216220000 to 20261216260000)

| Plan | Outlets | Staff (incl. open invites) | Members | Bills a month | History |
|---|---|---|---|---|---|
| Free | 1 | 2 | 300 | 500 (soft) | last 30 days |
| Growth | 3 | 10 | 5,000 | 10,000 (soft) | full |
| Plus | 20 | 50 | no limit | no limit | full |

- **New shops** get a 14-day Growth trial. Shops that existed before Phase 4 got Growth free for 90 days.
- **Prices** live in `plan_prices` and RewardCard owners can change them. Shops in Nepal pay in NPR, others in USD. Yearly is 10 months' price.
- **Choosing a paid plan** opens one invoice (`RC-nnnnnn`); nothing changes until RewardCard records the payment. Paying for the same plan extends from the current end; another plan starts now. A smaller paid plan can't be chosen while a paid period runs; it can be chosen when the period ends.
- **Plan limits** are in the `plans` table; RewardCard owners change them on /admin/plans and every shop on the plan gets them at once.
- **"I've paid"**: the owner tells RewardCard how, when and with which reference they paid the open invoice. RewardCard is emailed (`BILLING_NOTIFY_EMAIL`) and sees it under "Payments to check". It changes nothing until the payment is recorded; if it isn't found, the owner sees the reason and can tell us again.
- **Promo preview and cancelling an invoice**: on the Billing page the owner can check a promo code first; the plan cards show the discounted price using the same checks the invoice will use. The owner can cancel the open invoice (the plan doesn't change) unless they've already told us they paid it; then only RewardCard can change it, and other plans can't be chosen until it's checked.
- **Payments are manual** (bank, eSewa, Khalti), recorded by a RewardCard owner. A reference can't be recorded twice. Refunds are separate negative rows and don't change the plan.
- **Promo codes**: percent or fixed amount, for 1 or more periods, with an end date (Nepal time) and a use limit. A 100% code makes a 0 invoice that can still be recorded.
- **After the period ends**: 7 days' grace (still the paid plan, "payment due"), then Free. Cancelling keeps the plan until the period ends, with no grace. Nothing runs on a schedule; the state is worked out from the dates.
- **Limits** stop new outlets, staff invites and new members only. Existing rows are never removed, existing members can always sign in, and accepting an invite always works. **Bills are never blocked**; owners see a warning from 80% of the monthly bill allowance.
- **Free history**: the dashboard totals and chart, the orders page and the orders export cover the last 30 days (from local midnight). The full backup on the Data page and the customers export are never limited.
- Only owners change billing; admins can see it. Every change is in `subscription_events`, and every RewardCard action also in `platform_audit_log`.

## Visibility

- **Between shops (Phase 5):** a person has one RewardCard account and one card per shop. A shop's staff see only their own card for the person: balance, history, vouchers, and the person's name, email, phone and birthdate. They never see the person's cards, balances or names at other shops, and enrolling a known person looks exactly like enrolling a new one.
- **Names:** the name staff type is "the name at this shop", seen only by that shop's staff. The customer's own name is theirs to set; it is what the leaderboard and their card show.
- **Card codes:** each card (one per shop) has its own 8-character code, shown on the card as text and a QR code. Staff scan it (camera where the browser supports it, or a USB scanner) or type it at the Till; it only finds cards of their own shop. The customer can get a new code at most once a minute, and the old one stops working at once. Like a phone number, the code lets staff open the card, so anyone holding a screenshot of it could be served as that member; "Get a new code" is the fix if a code leaks. A typed code with digits that matches no card opens nobody (Enter never falls back to a phone match).
- **Check-in posters:** each outlet has a printable QR poster linking to `/c/<code>`. A signed-in customer checks in (joining the shop if needed); points and a visit count once per shop per local day, and points only if the shop has a check-in rule. The shop's own staff can't check in. The code is printed, so anyone with a photo of it can check in from anywhere; owners and admins can replace it, which stops old posters working.
- **Phone linking:** a card a shop made from a phone number belongs to no account. The customer adds the number under My cards and gets a 6-digit code (30 minutes). At each of those shops, staff who see the person type the code and **that shop's** card moves into the account, balance and history unchanged; cards at other shops wait for their own shop. There is no SMS yet, so the code proves the account, not the phone: moving one card per shop in person is the safeguard. Only active shops can link. Refused when the account already has a card at that shop (support merges by hand), when two accounts wait for the same number, or when the phone record also has an email (that person signs in with the email). 5 wrong codes end the request. When the phone record has no cards left it is removed and the number becomes the account's phone, if it has none. Every link is kept in `phone_links`.
- **Download my data:** My account gives a JSON file of everything held about the person, made when they ask. Own data only.
- **Delete my account:** the person types DELETE. Their name, email, phone, birthdate and language go at once and their sign-in stops working (signing in again with the same email starts a new, empty account). Every card closes: points are forfeited (an `expire` ledger row) and unused vouchers expire. Shops keep their bills, points ledger, check-ins and vouchers, with nothing naming the person; the phone number is blanked in the link and consent records. Closed cards take no new bills, points, vouchers or check-ins; a shop can still void an old bill of a closed card, and no points move. People who work at a shop must leave it or hand it over first. Not removed: notes staff typed on bills or ledger rows, and phone-enrolled cards never linked to the account. It can't be undone.
- **Directory:** a shop appears at `/shops` only when an owner or admin turns on "List my shop in the RewardCard directory" in Settings (off by default) and the shop is active. It shows the card name, logo and the first outlet's city. Each change of that choice is logged.
- **Consent:** every change to marketing or leaderboard choices is kept in an append-only log.

- Leaderboard: points **earned** (not balance) in the calendar month in the merchant's time zone; first name + last initial; members can opt out and still see their own rank.
- Earning rules, active rewards, offers and merchant names are public (like a printed card).
