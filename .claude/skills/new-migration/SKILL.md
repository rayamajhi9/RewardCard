---
name: new-migration
description: Add a Supabase migration to RewardCard safely (additive, RLS, grants, pgTAP test, rollback note). Use whenever a change needs a table, column, function or policy.
---

# Add a migration

1. **Name**: `supabase/migrations/YYYYMMDDHHMMSS_short_name.sql`, timestamp later than every existing file. Never edit a migration already on `main`.
2. **Additive**: `create table`, `alter table ... add column if not exists`, `create or replace function`. Renames and drops need an approved plan and a two-step path (add new, migrate, drop later).
3. **Every new table**:
   - `merchant_id uuid not null references merchants(id)` unless it is platform-level or network-level (then say so in a comment).
   - `created_at`, and `updated_at` with the `set_updated_at()` trigger unless rows are append-only.
   - `alter table ... enable row level security;` and explicit policies. Separate `for select`, `for insert`, `for update`, `for delete` policies when roles differ; a `for all` policy's `USING` alone decides DELETE.
4. **Every SECURITY DEFINER function**:
   - `set search_path = public`
   - checks the caller first (`is_staff(m, array[...])` or `my_customer_id()`)
   - checks every id argument belongs to that merchant
   - grants: `revoke all on function f(args) from public;` revoke from `anon` (guard with `if exists (select 1 from pg_roles where rolname = 'anon')`), then `grant execute ... to authenticated` only if clients call it.
5. **Money**: `bigint` minor units with a `char(3)` currency. **Points**: `int`, via ledger rows only.
6. **Test**: add or extend a file in `supabase/tests/` (pgTAP, `begin; select plan(n); ... select * from finish(); rollback;`). Cover the happy path, a cross-tenant attempt, and a wrong-role attempt.
7. **Rollback**: put a `-- Rollback:` comment block at the top with the SQL that undoes it, or `-- Forward-only:` and why.
8. **Hosted DB**: the owner runs new migrations by hand in the Supabase SQL Editor, in order. Say in the PR which file(s) to run.
9. Run the `run-baseline` skill, then update `docs/architecture/current-database.md`.
