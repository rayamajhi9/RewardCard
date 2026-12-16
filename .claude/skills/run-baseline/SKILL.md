---
name: run-baseline
description: Run RewardCard's checks (lint, build, type check, pgTAP database tests) and report results. Use after any meaningful change and before opening a PR.
---

# Run the RewardCard baseline

From the repo root unless noted.

## App checks (in `web/`)

```bash
cd web
npm ci                       # only if node_modules is missing or package-lock changed
npm run lint
npm test                     # Vitest unit tests for lib/ helpers (money, currencies, ...)
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy npm run build
npx tsc --noEmit             # after the build: it needs the generated PageProps/LayoutProps types
```

Running `tsc` before a build fails with `Cannot find name 'PageProps'`. That is not a real error; build first (or `npx next typegen`).

## Database tests

```bash
# cloud containers: start Docker first if `docker info` fails
(dockerd > /tmp/dockerd.log 2>&1 &) ; sleep 8
# start only Postgres; the other images may be rate-limited (Docker Hub 429) or blocked
npx supabase start -x gotrue,realtime,storage-api,imgproxy,kong,mailpit,postgrest,postgres-meta,studio,edge-runtime,logflare,vector,supavisor
npx supabase test db
```

`supabase db start` tries to pre-pull every image and can fail on a 429; the `start -x ...` form above avoids that. For a full app run (sign-in needs gotrue and mailpit) use `npx supabase start -x studio,realtime,storage-api,imgproxy,edge-runtime,logflare,vector,supavisor,postgres-meta`; sign-in codes appear in Mailpit at http://127.0.0.1:54324.

To reset after editing migrations: `npx supabase db reset`.

## Ad-hoc probes

Throwaway SQL to check a policy, always inside `begin; ... rollback;`:

```bash
DB=$(docker ps --format '{{.Names}}' | grep supabase_db)
docker cp probe.sql $DB:/tmp/probe.sql && docker exec $DB psql -U postgres -f /tmp/probe.sql
```

Act as a user with `set local role authenticated;` and
`select set_config('request.jwt.claims', json_build_object('sub', '<uuid>', 'role', 'authenticated')::text, true);`

## Report

State each check as pass or fail with counts (e.g. "pgTAP: 74 of 74 pass"). If something failed, quote the first error. If a check could not run, say why; don't call it passed.
