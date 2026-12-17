# Phase 5 plan: unified customer experience
Status: approved by the owner on 2026-12-17 (all proposed defaults)

## Goal and gate

One person has one RewardCard account and can see all their loyalty cards in one place. Each shop's card keeps its own balance and history, and each shop sees only its own relationship with the customer. Customers can find shops, check in with a QR code, show a card code at the till, and control their own data.

**Gate** (pgTAP and a browser test): one customer holds memberships at three shops.
- Each card has its own balance, history and vouchers. A sale, redemption or void at one shop never changes another shop's numbers.
- The customer sees all three cards on one page. Staff of shop A see nothing of the customer's cards at B or C, and can't tell that the customer uses RewardCard elsewhere.
- Data export, account deletion and consent changes work, and each consent change is logged.

## What exists today

- **One `customers` row per person, one `memberships` row per shop.** Each membership has its own `points_balance`, ledger, orders and vouchers. This is already the shape the gate needs.
- **Customers sign in by email code.** `claim_customer` links an existing row by email only. A customer whom staff enrolled by phone gets a second, separate account when they sign in. So "My cards" would miss their phone-enrolled cards.
- **The `customers` row is shared across shops.** Staff of any shop the person joined can read the whole row: name, email, phone, birthdate, account id and language.
  - When shop B enrols a phone number that shop A already has, B links to the same row and sees what A or the customer entered.
  - `set_member_prefs`, from one shop's settings page, renames the customer everywhere.
- **Customer pages exist only under `/m/<slug>`.** There is no cross-shop page, and the home page says "open your shop's link".
- **The till finds members by name, email or phone** (`search_members`). There is no card code or QR.
- **Outlets have a `checkin_code` and there is a `check_in()` function,** but no `/c/<code>` page uses them.
- **Consent:** marketing and leaderboard choices are kept per shop, with no log. There is no data export or deletion for customers.
- **Directory:** anyone can list every shop through the API (including draft and suspended ones), but there is no directory page and no "listed" choice.
- **Network:** nothing yet. The network ledger and network membership are Phase 6.

## In scope

1. Privacy between shops on the shared customer record.
2. "My cards" across shops, for signed-in customers.
3. Linking a phone-enrolled card to the customer's account.
4. Card codes and QR codes for the till; outlet QR check-in.
5. A shop directory, opt-in per shop.
6. Customer privacy controls: consent log, data download, account deletion.

## Out of scope

- Network membership, network points and cross-shop redemption (Phase 6).
- SMS codes. There is no gateway yet, so phone linking is done at the till (question 3).
- Maps and location search. The directory filters by city text only.
- A native app. Everything is the web app.

## Questions for the owner (with proposed defaults)

1. **What can a shop's staff see about a customer?**
   *Default:* name, phone, email and birthdate, but only of their own members, as today. The account id, original phone and language are hidden from staff. Staff can't change the customer's own name. Instead each shop gets its own "name at this shop" for its member, set at enrolment and editable by staff. The customer's own name, from their account, is shown when they have set one.
2. **Enrolling someone who already uses RewardCard elsewhere.**
   *Default:* the till says "Member added" in exactly the same way whether or not the person is new, so staff can't tell. Nothing from other shops is shown.
3. **Linking a card that staff enrolled by phone to the customer's account.** There are no SMS codes yet.
   *Default:* the customer adds their phone number in My account. That marks it "waiting for a shop to confirm". At the till, staff see "This member can link their card to their RewardCard account", and the customer confirms in front of them. Linking moves the phone-only cards into the account.
   - If both the phone-only card and the account have a card at the same shop, linking is refused and RewardCard support merges them by hand.
   - When an SMS gateway exists, a code replaces the till step.
4. **Card code.**
   *Default:* each card (membership) gets its own 8-character code, shown as text and a QR on the customer's card page. Staff type or scan it at the till to open the member.
   - It is per card, not per person, so shops can't match customers across each other.
   - The customer can ask for a new code, which stops the old one working.
5. **Outlet check-in QR.**
   *Default:* each outlet's Outlets page gets a printable QR poster linking to `/c/<code>`.
   - Scanning it asks the customer to sign in, joins the shop if needed, and records one check-in per day, as `check_in()` does now.
   - Check-ins give no points unless the shop has a check-in earning rule, as today.
6. **Directory.**
   *Default:* a public page at `/shops` lists active shops whose owner turned on "List my shop in the RewardCard directory" in Settings. It is off by default, including for existing shops.
   - It shows the shop name, logo, city (from the main outlet's address) and a Join link.
   - Search is by name and city. Draft and suspended shops never appear.
7. **Data download.**
   *Default:* My account has "Download my data". It gives a JSON file with the account, every card, balances, history, vouchers, inbox and consent log. It is generated on request.
8. **Account deletion.**
   *Default:* "Delete my account" asks the customer to confirm by typing DELETE.
   - Then their name, email, phone and birthdate are removed at once, and sign-in stops working.
   - Their cards are closed and the points are forfeited.
   - Shops keep their order and points records, which they need for their accounts, but without any way to identify the person.
   - It can't be undone.
9. **Consent log.**
   *Default:* every change to marketing, leaderboard or directory-visible choices is kept in an append-only log, recording who made it, when, which shop, and the old and new values. The marketing choice stays per shop, as today.

## Data model changes

- **`memberships`:**
  - `shop_name` (the name staff use for the member, nullable).
  - `card_code` (unique, random 8 characters from the 32 letters and digits left after removing 0, O, 1 and I).
  - `card_code_at` (when the code was created).
  - Existing memberships get a code in the migration.
- **`customers`:**
  - `phone_link_pending` (text, nullable): a phone number the customer has added and that waits for a till confirmation.
  - `deleted_at`.
  - Staff lose read access to `user_id`, `phone_raw` and `preferred_language` through column grants, as was done for `merchants`.
- **`merchants`:** `listed boolean default false`, granted to anon for the directory.
- **New `consent_events` table:** append-only, with customer, merchant (nullable), what changed, old value, new value, actor and time.
- **Functions:**
  - New: `my_cards()`, `till_find_card(m, code)`, `new_card_code(m)`, `request_phone_link(phone)`, `till_link_phone(m, membership)`, `shop_directory(q, city)`, `export_my_data()`, `delete_my_account(confirm)`.
  - Changed: `enrol_member` (sets `shop_name`; same answer for new and existing people), `set_member_prefs` (logs consent; no longer renames for staff), `set_member_name` (staff edit `shop_name` only).
- **Policies:** `merchants` `listed` is readable by anon. There are no new client write policies; all writes go through functions.

## App changes

- **`/me`, "My cards":** every card with the shop logo, balance, money value, next reward, and a link to `/m/<slug>`. It is the default page after a customer signs in without a `next` link.
- **`/me/account`:**
  - name, email and phone (with the link request)
  - language
  - download my data
  - delete my account
  - consent history
- **`/m/<slug>`:** the card shows its card code and QR, a "New code" button, and a link to "All my cards".
- **`/c/<code>`:** outlet check-in page, then the card.
- **`/shops`:** the directory, with search. The home page links to it and to My cards.
- **Till:**
  - The member search also accepts a card code.
  - "Scan card" opens the camera where the browser supports it; otherwise staff type the code.
  - It shows the link prompt from question 3.
- **Settings:** "List my shop in the RewardCard directory".
- **Outlets:** "Print check-in QR" for each outlet.
- **Customers page:** shows the "name at this shop".

## Migrations and rollback

- `2026121712xxxx_customer_privacy.sql`:
  - `shop_name`, column grants, `enrol_member`, `set_member_prefs` and `set_member_name` changes, consent log.
  - Rollback: re-run the earlier function definitions, re-grant the columns, drop the new columns and table.
- `..._card_codes.sql`:
  - Card codes with a backfill. This is a data change, but additive.
  - Rollback: drop the column and functions.
- `..._phone_link.sql`:
  - Phone linking.
  - Forward-only once cards have been linked: unlinking would need a manual split, so this is stated in the PR.
- `..._directory.sql`:
  - The `listed` flag and `shop_directory`.
  - Rollback: drop them.
- `..._customer_data_rights.sql`:
  - Export and deletion.
  - Deletion is irreversible by design. The function itself can be dropped.
- **Hosted database:** the owner runs these in order. Only the card-code backfill touches existing rows. It adds a code to each membership and changes no balance.

## Tests

- **`customer_unified_gate_test.sql`:**
  - One customer at three shops, with sales, redemptions and a void at each; each balance and history stays separate.
  - Staff of shop A can't read B's membership, ledger, orders, vouchers or card code.
  - `my_cards()` returns all three cards.
- **`customer_privacy_test.sql`:**
  - Staff can't read `user_id`, `phone_raw` or `preferred_language`.
  - Enrolling an existing person returns the same answer as a new one.
  - A staff rename changes only `shop_name`.
  - Consent changes are logged; the log is append-only.
- **`card_codes_test.sql`:**
  - Codes are unique.
  - The till finds a member by code only in its own shop.
  - A new code stops the old one.
  - A card code from shop B finds nothing at shop A.
- **`phone_link_test.sql`:**
  - The request and till confirmation move cards into the account.
  - Linking is refused when both have a card at the same shop.
  - Linking is refused without a pending request.
  - Staff of another shop can't confirm a link.
- **`directory_test.sql`:**
  - Only listed, active shops appear.
  - Anon can read the directory but not unlisted shops' details through it.
- **`data_rights_test.sql`:**
  - Export contains only the caller's own data.
  - Deletion removes identifying fields, stops sign-in linking, closes cards and keeps the shops' records.
  - Deletion needs the typed confirmation.
- **Vitest:** card code formatting and QR payload.
- **Browser:** sign in, see three cards, show the QR, staff scan or type it at the till, check in by outlet QR, list the shop and find it in the directory, download data, delete the account.

## Risks

- **Merging accounts can move a lot of history.** Linking only moves whole cards, and is refused when two cards would land at the same shop. Each link is logged and tested.
- **Deletion is irreversible.** It needs a typed confirmation, is logged without personal data, and is tested to keep shops' financial records whole.
- **Card codes could be guessed.** They are 8 characters from 32 symbols (about a trillion combinations), looked up only within the staff member's own shop, with failed lookups rate-limited per staff member.
- **Tighter column grants could break a staff page that reads a hidden column.** Every staff page is checked in the browser, and pgTAP covers the grants.
- **QR scanning support varies by browser.** Typing the code always works.

## Tasks (each one PR, all targeting `main`)

1. Privacy between shops: column grants, "name at this shop", enrolment that reveals nothing, consent log (`customer_privacy`).
2. "My cards" (`/me`) and the customer home after sign-in.
3. Card codes: QR on the card, till lookup and scan, new code.
4. Outlet check-in QR (`/c/<code>`, printable poster).
5. Directory (`listed` flag, Settings toggle, `/shops`).
6. Phone linking (request in My account, confirm at the till).
7. Data rights: download my data, delete my account, consent history in My account.
8. Gate test, `security-reviewer` pass, docs and `phase-5-report.md`.
