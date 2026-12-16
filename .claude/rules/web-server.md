---
paths:
  - "web/lib/**"
  - "web/proxy.ts"
  - "web/app/**/actions.ts"
  - "web/app/**/route.ts"
---

# Rules for server code

- Resolve the tenant on the server with `requireStaffMerchant()` (staff) or `getMemberContext(slug)` / `myMembership(slug)` (customers). Never trust a merchant id, role or membership id sent from a form without the database re-checking it.
- Use the user-scoped Supabase client from `@/lib/supabase/server` so RLS applies. There is no service-role key in this app; do not add one without an approved design.
- Call database functions (`rpc`) for anything that moves points, money, vouchers or stock. Plain `.insert/.update` is only for configuration tables that RLS already guards (rules, rewards, offers).
- Money: convert with `toMinor` on input and `formatMoney(minor, currency)` on output. Pass the merchant's currency; do not assume NPR.
- Dates typed by staff are shop wall-clock time: convert with `zonedToUtc(date, time, merchant.timezone)`.
- PostgREST returns at most 1000 rows. Totals and exports must page or aggregate in SQL.
- Role checks in TypeScript (e.g. owner/manager for import) are UX; the database must enforce the same rule.
