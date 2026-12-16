# RewardCard: instructions for Claude Code

RewardCard is a loyalty SaaS: shops ("merchants") run points programmes, customers earn points on bills and spend them as discounts or on rewards. Target markets: Nepal first, then international. The long-term model is hybrid: merchant-private programmes plus a separately governed shared loyalty network.

Read these before changing anything:

- `docs/architecture/current-state.md`: how the app is built today.
- `docs/architecture/current-database.md`: tables, functions, RLS, migration order.
- `docs/product/current-business-rules.md`: the points, redemption and voucher rules the code implements.
- `docs/implementation/roadmap.md`: phases, gates and where we are now.
- `web/AGENTS.md`: Next.js 16 notes (this is not the Next.js in your training data; read `web/node_modules/next/dist/docs/` before using an API you are unsure of).

## Layout

- `web/`: Next.js 16 App Router, React 19, TypeScript, Tailwind 4. Staff dashboard at `/dashboard`, customer card at `/m/<slug>`. Deployed on Vercel with root directory `web`.
- `supabase/migrations/`: the whole backend. Points maths, redemption and tenancy checks live in SQL functions, not in TypeScript.
- `supabase/tests/`: pgTAP tests (`npx supabase test db`).
- `index.html`: the original LoyaltyPulse prototype. Reference only; never edit or delete.
- `docs/`: architecture, product rules, design system and implementation plans.

## Commands

Run from `web/` unless noted. The skill `run-baseline` has the full procedure, including container quirks.

- `npm run lint`
- `npm test` (Vitest unit tests for `web/lib` helpers)
- `npm run build` (also generates the `PageProps`/`LayoutProps` types; run `npx tsc --noEmit` only after a build or `npx next typegen`)
- From the repo root: `npx supabase start -x gotrue,realtime,storage-api,imgproxy,kong,mailpit,postgrest,postgres-meta,studio,edge-runtime,logflare,vector,supavisor` then `npx supabase test db`

## Non-negotiable rules

1. Never rewrite the application or replace a working file wholesale. Inspect, then change the smallest thing.
2. Preserve existing routes and workflows: Till, customers, rewards, vouchers, offers, inbox, leaderboard, import/export, customer card.
3. Never touch production data. The hosted Supabase project is migrated by hand by the owner in the SQL Editor; you only add migration files.
4. Migrations are additive and versioned (`YYYYMMDDHHMMSS_name.sql`). Never edit a migration that is already on `main`. Write a new one.
5. Never drop, loosen or bypass an RLS policy without a written, approved security design. Tightening is allowed but goes through the phase plan.
6. Authoritative balances and money are computed only in the database (`quote_sale`, `commit_sale`, ledger triggers). The browser may preview, never decide.
7. `points_ledger` is append-only. Corrections are `reversal` or `adjust` rows, never updates or deletes.
8. Money is integer minor units plus an ISO 4217 code. No floats for stored money. Decimals come from the currency (`currencies` table, mirrored in `web/lib/currencies.ts`): never assume 100; use `toMinor`/`formatMoney`/`minorToDecimal` in `web/lib/money.ts`.
9. The same-order pool (points earned on a bill can pay for that bill) is a confirmed business rule. Do not change it silently.
10. The future network ledger must be separate from `points_ledger`. Never reuse a merchant balance as a network balance.
11. Every financial write must be traceable: who (`created_by`), where (`merchant_id`, `outlet_id`), why (`kind`, `rule_id`, `order_id`, `redemption_id`).
12. Every change ships with tests. Database behaviour gets pgTAP tests in `supabase/tests/`.
13. Never commit secrets, `.env*` files with values, or real customer data.

## How phases run

Each roadmap phase follows the `phase-workflow` skill: plan, list affected tables and files, migration and rollback risks, ask about ambiguous business rules, **wait for the owner's approval**, build in small commits, test, security review (agent `security-reviewer`), update docs, write a completion report, and wait for approval before the next phase.

## Working conventions

- Branches: one branch per PR, named by the session (`claude/...`). PRs are squash-merged to `main`; `main` deploys to Vercel.
- Rollback: revert the squash commit on `main` for app code. For database changes, every migration's PR states its rollback SQL (or why it is forward-only); see `docs/implementation/roadmap.md#rollback-strategy`.
- User-facing copy is plain, short English. Error messages raised in SQL are shown to staff as-is, so write them as sentences.
- UI follows `docs/design-system.md` (tokens, `.btn`, loading skeletons, numeric input rules).
