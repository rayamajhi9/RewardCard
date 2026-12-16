# Phase 3 plan: internationalisation
Status: approved by the owner on 2026-12-16 (all proposed defaults)

## Goal and gate

Shops outside Nepal can run RewardCard in their own currency, time zone, phone format and language, and nothing in the money or points maths assumes NPR.

**Gate:** two merchants, one in NPR (Asia/Kathmandu) and one in a currency with a different number of decimals (JPY, 0 decimals, Asia/Tokyo; checked also with KWD, 3 decimals), take sales, redeem points and rewards, void and export, without corrupting amounts or timestamps. This is proven by pgTAP tests in SQL and by unit tests for the app's money, date and phone helpers.

## What the code assumes today

- **SQL assumes 2 decimals.**
  - The till maths divides and multiplies by 100: `sale_calc` and `quote_sale` (`20261216090000_till_sale.sql:91,107`), and `quote_order` (`staff_roles.sql:129,134`).
  - The redeem rate means "points per 1 major unit", so a JPY or KWD shop would get discounts 100 times or 10 times off.
- **The app assumes 2 decimals.**
  - `web/lib/money.ts` uses `* 100` and `/ 100`, with a fixed `en` locale and 2 fraction digits.
  - Seven more places divide by 100 directly: the reward form, the rules page, the export route, the member page "worth" and the till presets.
- **Default earning rules** in `create_merchant` are NPR-sized minor amounts. 10,000 minor units means NPR 100, but it would mean ¥10,000.
- **Phones** are free text with a platform-wide unique index. `9800000201` and `+9779800000201` are stored as two different people.
- **Language:** every string is English and hard-coded in about 66 components. SQL error messages (168) are English sentences shown as-is.
- **Dates** already use the shop's and outlet's time zone (Phase 2). A few places still format with a fixed `en` locale.
- **Providers:** the app sends no email or SMS itself. Sign-in email goes through Supabase Auth (Resend SMTP), and staff invites aren't emailed.

## In scope / out of scope

**In scope**
1. Currency table with ISO 4217 exponents. All SQL money maths and app formatting become exponent-aware.
2. Shop locale (number, date and currency formatting), with lakh grouping for NPR and INR.
3. E.164 phone numbers: normalisation in the app, a format check in the database, and a careful fix of existing numbers.
4. Translation framework with English and Nepali dictionaries. Nepali covers the customer pages and sign-in. The dashboard is extracted to keys but stays English this phase.
5. Merchant content (reward names, offers, card name) stays as the shop typed it and is never run through the dictionary.
6. Provider interfaces for email, SMS, notifications and payments, with a working Resend email adapter (used for staff invites) and log-only fallbacks.

**Out of scope:** multi-currency shops, FX and conversion (later), payments and billing (Phase 4), and translating the staff dashboard into Nepali (later; keys are ready).

## Questions for the owner (proposed defaults in bold)

1. **Currencies offered.** **About 20 currencies matching the country list (NPR, INR, BDT, LKR, PKR, AED, QAR, SAR, KWD, OMR, BHD, MYR, SGD, THB, JPY, KRW, HKD, AUD, NZD, GBP, EUR, USD, CAD).** Each carries its ISO exponent (JPY and KRW 0, KWD, BHD and OMR 3, the rest 2).
2. **Meaning of the redeem rate.** **It stays "points for 1 whole unit of the currency"** (1 rupee, 1 yen, 1 dinar). Existing NPR shops don't change.
3. **Default earning rules for a new shop in another currency.** **The same whole-unit numbers as Nepal** (for example, "spend 100" means 100 yen). Owners tune them afterwards. Converting at exchange rates would be meaningless for points.
4. **Number style.** **NPR and INR shops show lakh grouping (1,00,000); others use their locale's grouping. Digits stay Latin (0–9) even on Nepali pages**, because bills and receipts use Latin digits. Devanagari digits could be added as a shop setting later.
5. **Language choice.** **Customer pages pick the language from the customer's choice (a switch on the card), then the browser, then the shop's default language.** Shops choose a default of English or Nepali. Staff pages stay English.
6. **Who writes the Nepali.** **I draft the Nepali strings (about 150 for customer pages and sign-in); you or a native speaker review them before they go live.** They ship behind the shop setting, so nothing changes for a shop until it picks Nepali.
7. **Existing phone numbers.**
   - **A migration rewrites only unambiguous Nepali mobiles** (10 digits starting 97 or 98) to `+977…`.
   - **The original text is kept in `phone_raw`.**
   - **Anything else is left as it is and listed in a report view** for owners to fix.
   - **If rewriting a number would collide with another customer's number, both are left alone and reported.**
   - The format check applies to new and edited numbers only.
8. **Email provider.** **Resend, which you already use for sign-in, sends staff invite emails** once `RESEND_API_KEY` is set in Vercel. Without the key, invites keep working as today (no email).
9. **SMS provider.** **Interface and a log-only fallback only.** A Nepali SMS gateway (for example Sparrow SMS or Aakash SMS) is chosen later; tell me if you already have one.
10. **App unit tests.** **Add Vitest (dev dependency only) for the money, date, phone and i18n helpers.** The repo has no app-level test runner today.

## Data model changes

- `currencies (code char(3) primary key, exponent smallint, name text)`, seeded with the list in question 1. Readable by everyone.
  - `merchants.currency` and `outlets.currency` must exist in it. This is a new foreign key, added `not valid` and then validated, because every existing row is NPR.
- `currency_unit(code) returns bigint`, equal to 10^exponent. It is immutable and used wherever SQL uses 100 today.
- **New migration re-creates** `sale_calc`, `quote_sale`, `quote_order`, `commit_sale`, `record_order` and `create_merchant` with `currency_unit(m.currency)` in place of `100`.
  - The bodies are otherwise copied unchanged (rule 4: no edits to merged migrations).
  - For NPR the result is identical; pgTAP proves this against the existing engine tests.
- `merchants.locale text default 'en-NP'` and `merchants.default_language text default 'en' check in ('en','ne')`.
- `customers.preferred_language text null`.
- `customers.phone_raw text`, plus a check that `phone` is E.164 (`^\+[1-9][0-9]{6,14}$`), added `not valid` so old rows don't block the migration.
- `phone_review` view: customers whose phone isn't E.164. Owners and admins see only their own shop's members.
- `enrol_member` and `join_merchant` accept a normalised phone. The app normalises before calling. SQL also accepts a bare 10-digit Nepali mobile and adds `+977`, which keeps old clients working.

## App changes

- **`lib/money.ts`:**
  - `toMinor(major, currency)` and `formatMoney(minor, currency, locale)` read the exponent from a small currency table (mirrored from SQL and tested to match).
  - All eight direct `/100` or `*100` sites move to these helpers.
- **`lib/format.ts`:** a locale-aware number, date and points formatter, with lakh grouping for NPR and INR.
- **`lib/phone.ts`:** `normalisePhone(input, country)` using `libphonenumber-js` (one dependency, about 145 KB min, server and form side).
- **`lib/i18n/`:**
  - `en.ts` and `ne.ts` dictionaries with typed keys.
  - `t(key, vars)`, with `Intl.PluralRules` for plurals.
  - `getLanguage()` reads the customer's choice, then `Accept-Language`, then the shop default.
  - No routing change: URLs stay `/m/<slug>`. `<html lang>` follows the language.
- **Customer pages** (`/m/[slug]/*`, join form, member shell) and `/login` move to `t()`. A language switch goes in the card's settings page.
- **Dashboard:** strings move to the `en` dictionary in the same pass where cheap. No Nepali yet.
- **Settings:** shop locale and default language. The onboarding currency list comes from `currencies`.
- **Providers, under `lib/providers/`:**
  - `EmailProvider` with Resend and log adapters.
  - `SmsProvider` with a log adapter.
  - `Notifier` for the inbox.
  - `PaymentProvider`, an interface stub for Phase 4.
  - Staff invites call `EmailProvider`.

## Migrations and rollback

1. `…_currencies.sql`
   - Adds the table, seed, `currency_unit()`, foreign keys, the re-created money functions, and the locale and language columns.
   - Rollback: re-run the previous function definitions (`20261216160000` and earlier), then drop the foreign keys, the columns, `currency_unit` and the table.
   - Risk: low for NPR shops, since the maths is identical, as the tests show.
2. `…_phones.sql`
   - Adds `phone_raw`, the `not valid` check, the normalisation update for unambiguous Nepali mobiles, and the `phone_review` view.
   - Rollback: `update customers set phone = phone_raw where phone_raw is not null`, then drop the check, the view and the column.
   - **This is the only data change in Phase 3.** Run it after taking a backup (Supabase Dashboard, Database, Backups).

## Tests

- **pgTAP `currency_test.sql`:**
  - NPR results unchanged against the seed numbers.
  - JPY shop: 1,000-yen bill, rate 20 gives the right points and a whole-yen discount.
  - KWD shop: 3-decimal amounts round correctly.
  - A void reverses exactly.
  - An unknown currency is refused.
  - Each shop's currency can't be changed.
- **pgTAP `phone_test.sql`:**
  - Normalisation cases (`9800000201`, `+977 980-000-0201`, a foreign number).
  - The collision case is left alone.
  - The format check refuses new junk.
  - `phone_review` is shop-scoped.
- **Gate test `i18n_gate_test.sql`:** NPR, Asia/Kathmandu and JPY, Asia/Tokyo shops each record sales near midnight local time. Check-in days, KPI daily buckets and exports land on the right local day. Neither shop's amounts change.
- **Vitest:** money round-trips for exponents 0, 2 and 3; lakh grouping; phone normalisation; every `ne` key exists in `en` (and the other way round); `t()` plurals.
- Lint, build and `tsc`; Playwright run of a JPY shop sale and a Nepali customer card.

## Risks

- **Re-creating the money functions** risks drifting from the merged bodies. Mitigation: generate them from the latest definitions, change only the `100` sites, and diff-check in review. The existing engine and till tests must still pass unchanged.
- **Phone rewrite on live data.** Mitigation: only unambiguous numbers change, the raw value is kept, collisions are skipped, there is a review view, and the rollback is one statement.
- **Nepali copy quality.** Mitigation: owner review before any shop switches to Nepali.
- **Bundle size** from `libphonenumber-js`. Mitigation: use the `min` metadata build. Phone parsing runs only in forms and server actions.

## Tasks (ordered, each PR-sized)

1. Currencies table, `currency_unit()`, exponent-aware SQL money functions, `currency_test.sql`.
2. App money and format helpers (`lib/money.ts`, `lib/format.ts`), every `/100` site moved, locale setting, Vitest added.
3. Phones: `lib/phone.ts`, the SQL normalisation migration, the `phone_review` view and a small page under Customers, `phone_test.sql`.
4. i18n framework and English dictionary for the customer pages and login, with a language switch.
5. Nepali dictionary for the customer pages and login (draft for owner review), with the shop default-language setting.
6. Provider interfaces, the Resend email adapter, and staff invite emails.
7. Gate run (`i18n_gate_test.sql`), security review, docs and the Phase 3 report.
