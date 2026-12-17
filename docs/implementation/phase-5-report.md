# Phase 5 report: unified customer experience

Status: built 2026-12-17, waiting for the owner's approval. Plan: `phase-5-plan.md` (approved with defaults).

## What shipped (PRs, migrations to run on the hosted DB in this order)

| Task | PR | Migration | Data change |
|---|---|---|---|
| 1. Privacy between shops, consent log | #43 (merged) | `20261217120000_customer_privacy.sql` | **Yes**: staff-typed names move from `customers.name` to the shop's own `memberships.shop_name` |
| 2. My cards (`/me`) | #44 (merged) | `20261217130000_my_cards.sql` | No |
| 3. Card codes and QR, till lookup by code; camera fallback; Type / Scan QR choice | #45, #46, #48 (merged) | `20261217140000_card_codes.sql` | **Yes**: every existing card gets a code |
| 4. Outlet check-in QR and poster | #47 (merged) | `20261217150000_checkin_qr.sql` | **Yes**: every outlet gets a new check-in code (old codes stop working). Set `SITE_URL` in Vercel |
| 5. Shop directory (`/shops`) | #49 (merged) | `20261217160000_directory.sql` | No (every shop starts unlisted) |
| 6. Phone linking at the till | #50 (merged) | `20261217170000_phone_link.sql` | No |
| 7. Download my data, delete my account, consent history | #51 | `20261217180000_data_rights.sql` | No |
| 8. Gate test, docs, this report | this PR | none | No |

## Gate result: passed

"One customer holds several memberships with separate balances and histories." `supabase/tests/customer_unified_gate_test.sql` (18 checks) follows one customer:
- A visitor finds the listed shop in the directory; the unlisted one is not there.
- She joins it and checks in at its outlet (5 points).
- A second shop enrols her by phone at its till and she earns 40 points there.
- She asks to link the phone, and that shop's till confirms her code.
- My cards shows two cards, each with its own balance (no sum), its own card code and its own history.
- Neither shop can see, search or find by code the other shop's card, history or check-ins, or the name the other shop uses for her.
- Her data download has both cards with their histories, and every consent choice names its shop.

Every task was also checked in the browser: My cards, the card's code and QR, the till code lookup and fake-camera scan (BarcodeDetector and jsQR paths), check-in and poster, directory search, the phone link at the till, and the My account page (download, wrong word refused, delete, signed out).

## Test results

- pgTAP: 733/733 (31 files), including the new `customer_privacy`, `my_cards`, `card_codes`, `checkin_qr`, `directory`, `phone_link`, `data_rights` (40) and `customer_unified_gate` (18) tests.
- Vitest: 60/60.
- Lint and `tsc` pass.

## Security review outcome

`security-reviewer` ran on each task before its PR. Every High and Medium finding was fixed before the PR opened:
- **Card codes:** a mistyped code could open another customer through a phone-digit match. Now a code that misses never falls back to another match.
- **Check-in:** points were once per outlet, now once per shop per day. Other fixes:
  - visit counts can no longer be inflated
  - the poster link no longer trusts the Host header
  - codes can't be set by hand
  - `ensure_membership` is no longer callable by signed-in users (an older hole)
- **Phone linking:** several problems were found and fixed:
  - a self-made shop could pull in other shops' cards (see the deviation below)
  - an email could be lost when a record was removed
  - state was not re-checked after taking locks
  - the account's own phone was overwritten
  - there was no audit trail
  - the consent log could be changed by any server role
- **Data rights:** several problems were found and fixed:
  - a ban value of 'infinity' broke the sign-in service's user list
  - voiding a closed card's bills re-credited points or failed
  - the phone number stayed in the consent log
  - a still-valid token could start a new record after deletion
  - some sign-in leftovers were not cleared

## Deviations from the plan

- **Phone linking moves one shop's card at a time, at that shop's till.** The plan said all cards with that phone would move at once. Without SMS the code proves the account, not the phone, so a shop someone set up for themselves could have taken other shops' customers. Each till now links only its own card, after its staff see the person.
- **Deleting an account doesn't delete the sign-in user.** The points ledger is append-only and refers to it. Instead, the user's email is replaced, sessions and identities are removed, and the user is banned for 100 years. Signing in again with the same email starts a new, empty account.
- **People who work at a shop, and RewardCard admins, can't delete their account from My account.** Deleting it would lock them out of the business. They leave or hand over the shop first.
- **The account page is `/me/account`** as planned. The phone link panel stays on My cards, where people look for their cards.

## Known issues carried forward

- **No SMS.** Phone linking needs a visit to each shop; an SMS provider would let a customer prove the phone once.
- **Kept after deletion:**
  - notes staff typed on bills and ledger rows
  - the card code, which still finds the closed card
  - phone-enrolled cards that were never linked to the account
- **A shop that switched from shop-wide to per-outlet balances** (no UI does this today) could leave old points on a closed card unforfeited. They can't be spent.
- **The camera scan has been tested with a fake camera, not on a real phone.**
- **The Nepali text for this phase is Claude's draft** and needs checking by a Nepali speaker.
