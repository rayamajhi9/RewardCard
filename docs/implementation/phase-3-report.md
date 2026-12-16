# Phase 3 report: internationalisation
Status: built 2026-12-16, waiting for the owner's approval. The platform super-admin (Phase 4 admin area, plan `platform-admin-plan.md`) was moved ahead at the owner's request and is reported in its own PRs (#27, #28).

## What shipped (PRs, migrations to run on the hosted DB in this order)

| Task | PR | Migration | Data change |
|---|---|---|---|
| 1. Currencies with ISO exponents in SQL | #20 (merged) | `20261216170000_currencies.sql` | No (NPR results unchanged) |
| 2. App money helpers, Vitest | #21 (merged) | none | No |
| 3. Phone numbers in international form | #22 (merged) | `20261216180000_phones.sql` | **Yes**: rewrites unambiguous Nepali mobiles; original kept in `phone_raw` |
| 4. Language framework, English text | #23 (merged) | `20261216190000_languages.sql` | No |
| 5. Nepali text, shop default language | #24 | none | No |
| 6. Email/SMS/payment provider interfaces, invite emails | #26 | none | No |
| 7. Gate test, security review fixes, this report | this PR | `20261216210000_phase3_review_fixes.sql` | No (constraint swapped for a trigger) |

**Run `20261216210000` soon after `20261216180000`.** Until then, a customer whose phone wasn't rewritten (landline or number without a code) can't sign in to their card, join, or change settings (see the security review below).

To turn on invite emails, set `RESEND_API_KEY` and `SITE_URL` in Vercel (#26).

## Gate result: passed

"Two merchants with different currencies and time zones operate without corrupting money or timestamps." `supabase/tests/i18n_gate_test.sql` (16 checks) uses an NPR shop in Asia/Kathmandu and a JPY shop in Asia/Tokyo. Each takes a 1,500-unit bill at 23:50 and at 00:10 local time.
- Amounts keep their own decimals: Rs 1,500 is 150,000 paisa, and ¥1,500 is 1,500 yen. Each order records its currency.
- The same whole-unit bill earns the same points in both shops.
- 00:10 local is stored as the right instant: 18:25 UTC in Kathmandu and 15:10 UTC in Tokyo, the day before in UTC.
- Daily KPIs put each bill on its local day, not the UTC day. Check-ins are dated by each shop's calendar.
- Voiding both bills returns both members to 0 points, and neither shop's totals count them.
- The earlier `currency_test.sql` also covers KWD (3 decimals). `lib/time.test.ts` checks that the CSV import reads dates in the shop's time zone (Kathmandu, Tokyo, London summer and winter time).

## Test results (this branch)

- pgTAP: 320/320 (14 files). With #27, admin adds 35 more.
- Vitest: 31/31 on this branch. #24 adds 3 Nepali checks and #26 adds 7 provider checks.
- Lint, build and `tsc` pass.
- Browser checks were run for each task and are described in each PR: a JPY till, phone fixing, English and Nepali customer pages, the shop default language, and admin.

## Security review outcome

`security-reviewer` covered tasks 1 to 6.

**High, fixed here.** `customers_phone_e164` was added NOT VALID. Postgres still checks it on every update of an old row, so customers with an unconverted phone were locked out of sign-in (`claim_customer`), joining, and language changes.
- `20261216210000` replaces the check with a trigger that checks only new or changed numbers.
- `phone_test.sql` now proves that such a customer can still be updated.

**Medium, fixed.**
- **Invite emails** (#26) built links from the request Host header and could be sent in bulk by anyone who opens a shop. Now they are sent only when `SITE_URL` is set, at most 20 per shop per 24 hours, and the log stand-in masks addresses.
- **The rollback note in `20261216180000`** listed restoring `phone_raw` before dropping the check. The corrected order is written in `20261216210000`'s header. The merged migration isn't edited.

**Low.**
- Fixed: `set_member_phone` no longer names the number another customer holds.
- Fixed: the phone review notes when it is showing only the first 1,000 rows.
- Carried forward: the one-time phone rewrite assumed every existing shop is in Nepal, which was true when it ran.
- Carried forward: `sale_calc` uses `int` for points, which overflows on single JPY/KRW bills above about ¥100 million at rate 20.

## Deviations from the plan

- **No `merchants.locale` column.** Number grouping comes from the currency (lakh grouping for NPR and INR), which covers the approved behaviour with one less setting.
- **`<html lang>` stays `en`.** The customer pages and sign-in set `lang` on their own wrapper. Reading cookies in the root layout would make every page dynamic.
- **The phone review is a function (`phone_review`), not a view,** so it can check the caller's role.
- **The staff dashboard strings were not moved to dictionary keys.** Staff pages stay English, as planned, and extracting them is left for when a staff translation is wanted.

## Known issues carried forward

- **Nepali text is Claude's draft.** A native speaker should check it before customers are told about it.
- **SQL error messages are English** in every language.
- **No SMS gateway yet.** The interface and a log stand-in are ready.
- **The points `int` overflow** for very large JPY/KRW bills (see the Low findings).
- **The payment provider is an interface only** (Phase 4).
