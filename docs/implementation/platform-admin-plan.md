# Plan: platform super-admin (moved ahead from Phase 4)
Status: approved by the owner on 2026-12-16 (all proposed defaults)

The owner asked for the super-admin before the rest of Phase 3 (tasks 6 and 7: email/SMS providers, gate test and report). This plan covers only the **platform administration** part of Phase 4. Plans, subscriptions, billing and entitlements stay in Phase 4.

## Goal and gate

RewardCard's own team can see every shop on the platform, and can suspend or reactivate one, from a separate admin area. Every admin action is recorded and can't be edited.

**Gate:** pgTAP tests prove all of the following:
- A platform admin can list shops and change their status.
- An ordinary user can't call any admin function, read the admin tables, or make themselves an admin.
- A shop owner, admin or staff member gets nothing from the admin area.
- Every status change writes one audit row, and audit rows can't be updated or deleted.

## What exists today

- `merchants.status` is draft, active or suspended. Suspension already blocks sales, enrolment, reward claims and voucher use (Phase 2), but **nobody can set it** except by SQL in the SQL Editor. `merchants_guard` refuses status and plan changes from signed-in users.
- `merchants.plan` exists and is also locked against shop owners.
- Every role today is per shop (`staff`). There is no platform-wide role and no audit table.

## Design

**Database (one migration, additive)**
- `platform_admins (user_id pk → auth.users, role 'owner' | 'support', created_at, created_by)`. RLS is on and there are no client policies: only functions read it.
- `is_platform_admin(p_role text default null)`: security definer, stable.
- `platform_audit_log (id, at, actor, action, merchant_id, reason, before jsonb, after jsonb)`. It is append-only: a trigger refuses update and delete, as for `points_ledger`. Clients can't read or write it directly.
- Admin functions. All are security definer, check `is_platform_admin()` first, and are granted only to `authenticated`:
  - `admin_merchants(search, status, limit, offset)`. The directory: name, slug, status, plan, country, currency, created date, owner email, and counts of members, staff, outlets, and bills in the last 30 days. Paged, so the 1,000-row cap doesn't bite.
  - `admin_merchant(id)`. One shop: the fields above, its outlets and staff (name, email, role), and its last 20 audit entries.
  - `admin_set_merchant_status(id, status, reason)`. Suspend, reactivate, or set back to draft. A reason is required and is logged with before and after.
  - `admin_audit(merchant default null, limit, offset)`. The log, for all shops or one.
  - `admin_grant(email, role)` and `admin_revoke(user)`. Only a platform `owner` can call them. They are logged, and the last owner can't be removed.
- **Bootstrapping the first owner:** you run one line by hand in the SQL Editor (the PR gives the exact line). No code path can create the first admin, so nobody can promote themselves.
- **Rollback:** drop the new functions and tables. No existing table changes. `merchants` is only updated through `admin_set_merchant_status`, and the audit log records before and after.

**App**
- New route group `/admin` with its own layout, outside `/dashboard`.
  - The server checks `is_platform_admin()` on every page and action.
  - Anyone else gets a 404, so the area isn't advertised.
- Pages:
  - **Shops**: searchable, filterable table, with a status badge and counts.
  - **Shop detail**: profile, outlets, staff and recent audit. Suspend and reactivate go through a confirm dialog that requires a reason.
  - **Audit log**.
  - **Admins**: list, add and remove; platform owner only.
- Suspended shops show their reason on the dashboard banner ("Suspended by RewardCard: <reason>"), so the owner knows why.
- **Not included:** browsing customers, ledger rows or contact details of any shop; "log in as" a merchant; billing; and plan changes.

**Tests and review:** a new `platform_admin_test.sql` covering the gate above, a browser check of the admin pages, and a `security-reviewer` pass before the PR.

**Size:** 2 PRs. The first is the migration and tests. The second is the `/admin` app pages and docs.

## Questions for the owner (proposed defaults in bold)

1. **Who is the first platform owner?** **Your own sign-in email. You run the one-line insert in the SQL Editor after the migration.**
2. **Admin roles.** **Two roles. `owner` can do everything, including adding admins. `support` can view shops and the audit log but can't suspend.**
3. **Suspension reason.** **Required. It is shown to the shop's staff on their dashboard, and it is never shown to customers.** Customers already see "This programme is paused".
4. **Customer data.** **Admins see shop-level counts and staff, but not customer names, phones, emails or ledger rows.** A shop's private contact details (legal name, contact email and phone) are visible to admins.
5. **Plan changes.** **Not in this piece.** The plan column stays locked until Phase 4 billing, which will change it with an audit row.
6. **Closing or deleting a shop.** **Not now.** Ledger rows are append-only, so a shop can't be deleted, and suspension is the stop switch. A "closed" status can come with billing.
7. **Extra sign-in protection for admins.** **Not in this piece.** Admins use the same email-code sign-in. Two-factor (Supabase TOTP) for the admin area is listed for Phase 8 (production readiness).
8. **Order.** **Build this now, then return to Phase 3 tasks 6 and 7.**
