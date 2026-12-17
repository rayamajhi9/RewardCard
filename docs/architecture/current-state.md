# Current state of the RewardCard application

Audited 2026-12-16 at `main` 320d4b6 (after PRs 1 to 8). Describes what exists, not what is planned.

## Stack

| Layer | Choice | Where |
|---|---|---|
| Web app | Next.js 16.5 App Router, React 19.3, TypeScript 5, Tailwind 4.3, lucide-react | `web/` |
| Database, auth | Supabase (Postgres 17, Supabase Auth email OTP) | `supabase/` |
| Hosting | Vercel Hobby (root dir `web`), Supabase Free | https://reward-card-virid.vercel.app |
| Email | Supabase Auth via Resend SMTP, sender on the owner's domain | Supabase dashboard |
| Prototype | Single-file `index.html` (LoyaltyPulse), localStorage | repo root, reference only |

No service-role key is used anywhere. Every server and browser call uses the signed-in user's session, so RLS and the SQL functions' own checks are the security boundary.

## Request flow

1. `web/proxy.ts` (Next 16's middleware) refreshes the Supabase session cookie on every request.
2. Server components and server actions build a user-scoped client (`web/lib/supabase/server.ts`).
3. Staff pages call `requireStaffMerchant()` (`web/lib/session.ts`): it reads the user's `staff` rows, picks the shop named by the `rc-merchant` cookie (else the oldest), and redirects to `/dashboard/setup` (which forwards to the onboarding wizard) if there is none.
4. Customer pages call `getMemberContext(slug)` (`web/lib/member.ts`): merchant by slug, the user's `customers` row, their membership, and whether they are staff there.
5. Anything that moves points, money, vouchers or stock calls a SQL function (`rpc`). Configuration (rules, rewards, offers) is written with plain table inserts/updates guarded by RLS.
6. The Till's live preview calls `quote_sale` straight from the browser client for speed; the commit goes through the `commitSale` server action, which calls `commit_sale` with the quote's hash.

## Routes

| Route | Who | Purpose |
|---|---|---|
| `/` | public | Landing page |
| `/login` | public | Email + 6-digit code sign-in (`signInWithOtp`, `verifyOtp`) |
| `/auth/signout` | signed in | Sign out |
| `/dashboard` | staff | Overview KPIs (last 30 days on Free) |
| `/dashboard/setup` | signed in | Redirects to `/dashboard/onboarding` (kept for old links) |
| `/dashboard/onboarding` | signed in, no merchant (step 1); owner/admin after | 7-step setup wizard: shop (name, link, country, time zone, currency), business details, outlets, programme limits, staff invites, customer card, review and open. Steps reuse the Settings, Outlets and Staff forms; `?step=N` picks the step |
| `/dashboard/outlets/[id]/poster` | owner, admin, the outlet's manager | Printable check-in QR poster; owners and admins can replace the code |
| `/dashboard/till` | staff | Record a sale: customer search (Type or Scan QR), phone-link offer with the customer's code, card code (typed, USB scanner or camera) and voucher code lookup, reward + points panel, commit, void (owner/manager) |
| `/dashboard/customers`, `/[id]` | staff | Directory, enrol walk-in, member detail, printable statement, "Claim for customer" |
| `/dashboard/orders` | staff | Order ledger with filters, voided flag. On Free, the last 30 days only (orders export too; the full backup is not limited) |
| `/dashboard/rules` | staff (writes: owner/manager via RLS) | Three bracket ladders + welcome bonus |
| `/dashboard/rewards` | owner/manager | Reward catalogue |
| `/dashboard/outlets` | owner/admin (outlet manager: own outlet) | Outlet details and status |
| `/dashboard/staff` | owner, admin, outlet manager | Staff list, invites by email, role changes, removal. No invite email is sent yet: the person signs in with the invited email and joins |
| `/dashboard/settings` | owner/admin | Business details, card branding, directory listing, network (apply, status, leave), programme limits, open a draft shop |
| `/dashboard/billing` | owner (manage), admin (view) | Top to bottom: "To pay" card only while an invoice is open (status pill, RC- reference and payment-number copy buttons, three payment steps from `BILLING_PAYMENT_DETAILS`, "I've paid" which emails `BILLING_NOTIFY_EMAIL`, change plan, cancel invoice); plan and usage bars (amber from 80%, red at the limit) with renewal date; plan cards (Growth highlighted, monthly/yearly, promo code with Apply that previews discounts, "Payment pending" on the invoiced plan); invoices with Payment pending / Paid / Cancelled and confirmed payments; a help box (`BILLING_HELP_WHATSAPP`, `BILLING_HELP_EMAIL`). Data loads in `page.tsx`, layout in `billing-view.tsx`. Trial, payment-due and 80% bills banners show on every dashboard page for owners and admins; onboarding has a Plan step |
| `/dashboard/vouchers` | staff | Claimed vouchers, mark used, cancel |
| `/dashboard/offers` | owner/manager | Time-boxed offers, optional popup |
| `/dashboard/data`, `/data/export/[kind]` | staff (import: owner/manager) | CSV import of orders, CSV/JSON export |
| `/admin` | platform admin (others get 404) | Shop directory: search, status filter, owner, counts (`admin_merchants`) |
| `/admin/shops/[id]` | platform admin (changes: owner) | Shop details, staff, outlets, recent admin actions; suspend, reactivate or set to draft with a reason (`admin_set_merchant_status`). No customer data | Shop page (`/admin/shops/[id]`) also has the Subscription panel: state, usage, open invoice with "Record payment", "Give a plan or move to Free", payments with refunds, billing history (`admin_billing`).
| `/admin/audit` | platform admin | Append-only admin audit log |
| `/admin/admins` | platform admin (changes: owner) | List, add (owner/support) and remove admins |
| `/admin/revenue` | platform admin | MRR and money received per currency (never converted), shops by plan state, open invoices, payment due, renewals in 14 days, trials ending (`admin_revenue`) |
| `/admin/plans` | platform admin (changes: owner) | Prices per plan, currency and period; promo codes with uses (`admin_set_price`, `admin_save_promotion`, `admin_promotions`) |
| `/m/[slug]` | public / member | Join page or the member's card (balance, value, next milestone, card code with QR and "Get a new code", history, offers) |
| `/me` | signed-in customer | My cards: every card the person holds, one per shop with its own balance, next reward, vouchers and messages; "Cards added with your phone number" gives a code to link phone-enrolled cards at the till. Default page after sign-in; staff with no cards go on to `/dashboard` |
| `/me/account` | signed-in customer | My account: details, Download my data (`/me/export`, a JSON file from `export_my_data()`), Your choices (consent history) and Delete my account (type DELETE; staff are told to leave their shop first). After deletion the person lands on `/me/deleted`, signed out |
| `/network/<slug>` | network admins (404 for others) | The network's shops: applications waiting for a decision, member shops, approve / turn down / suspend / reinstate with a reason. Pilot notice |
| `/admin/networks`, `/admin/networks/<id>` | RewardCard admins (owners change) | Create a network (name, link, currency, what 100 points are worth, first owner), open/suspend it, appoint network admins, decide on shops |
| `/c/[code]` | public / signed-in customer | Outlet check-in from the counter poster: sign in, tap Check in (joins the shop if needed, once a day, check-in points if the shop has that rule) |
| `/shops` | public | Directory of active shops that chose to be listed (Settings), search by name and city, link to each shop's card page |
| `/m/[slug]/rewards` | member | Claim rewards, see and cancel vouchers |
| `/m/[slug]/inbox` | member | Notifications |
| `/m/[slug]/leaderboard` | member | Monthly top 10 (first name + last initial, opt-out) |
| `/m/[slug]/settings` | member | Name, marketing opt-in, leaderboard visibility |

## Code map

- `web/lib/session.ts`: staff tenant resolution. `web/lib/member.ts`: customer context.
- `web/lib/engine.ts`: rule descriptions and "next milestone" hints for display only; authoritative maths is in SQL.
- `web/lib/members.ts`: `searchMembers` (SQL search and paging), `listMembers` and `fetchAll` (page through every row, for exports).
- `web/lib/money.ts`: `toMinor`, `formatMoney` (Intl, locale `en`), `formatPoints`.
- `web/lib/time.ts`: `zonedToUtc` for shop wall-clock input.
- `web/lib/csv.ts`: CSV parse/serialise for import/export.
- `web/app/dashboard/till/till-form.tsx` (752 lines): the till UI, the largest component.
- `web/app/globals.css`: design tokens. See `docs/design-system.md`.

## Outgoing messages (`web/lib/providers/`)

- `email.ts`: `EmailProvider`. Resend (`RESEND_API_KEY`, `EMAIL_FROM`) when the key is set, otherwise a log-only stand-in that records a masked address and the subject only. Sign-in codes still go through Supabase Auth's SMTP, not this.
- `payments.ts`: `manualPaymentDetails()` reads `BILLING_PAYMENT_DETAILS` (RewardCard's bank, eSewa or Khalti details, lines split by `\n`) for the Billing page. Payments are recorded by a RewardCard owner; no checkout provider yet.
- `notifier.ts`: `notifyStaffInvite`, called after `invite_staff` succeeds. The invite is saved either way; the email carries a per-day idempotency key. It is sent only when `SITE_URL` is set (links never use the request Host header) and the shop has made at most 20 invites in 24 hours.
- `sms.ts`: `SmsProvider` interface with a log-only stand-in (no gateway chosen yet).
- `payments.ts`: `PaymentProvider` interface for Phase 4; nothing calls it.

## What is single-tenant or missing today

The schema is multi-merchant (every row has `merchant_id`, RLS is per merchant), but the app is not yet a multi-tenant product:

- One merchant per staff login (first `staff` row wins). No merchant switcher.
- No staff invitations; `staff` rows can only be created by an owner with direct table access. No UI.
- (Fixed in Phase 2 task 5) Outlets have a UI and the till records the outlet. `balance_scope = 'outlet'` is still untested in the app.
- Someone who works at several shops picks one from the account menu ("Switch shop"); the choice is an httpOnly `rc-merchant` cookie, and the server only accepts a shop the person is staff at. Without it the dashboard opens their oldest shop.
- `tiers` table is unused; tiers are effectively the bracket ladders.
- `merchants.plan` exists but nothing enforces it; owners can change it themselves.
- `campaigns` and `messages` tables exist with no code.
- QR check-in (`check_in`) exists in SQL with no screen.
- Currency is chosen at setup but the default rules are seeded with the same numbers whatever the currency. Locale is hard-coded to `en`. Strings are inline English.
- No platform admin, subscriptions, network ledger or settlement.
- No app-level automated tests (no unit, component or e2e tests); only pgTAP database tests.
