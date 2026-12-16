---
paths:
  - "supabase/**"
---

# Rules for the database

- Follow the `new-migration` skill for any schema change. Never edit a migration that is on `main`.
- All points movement goes through `points_ledger` inserts. The `ledger_apply_balance` trigger maintains `memberships.points_balance`; never update balances directly.
- `commit_sale` is the till's write path and `quote_sale` its preview. `record_order`/`quote_order` remain for CSV import; keep both working until import moves to `commit_sale` (rounding differs, see `docs/product/current-business-rules.md`).
- Lock the membership row (`select ... for update`) before any spend.
- New policies: avoid `for all` when roles differ between read, write and delete.
- Use the merchant's `timezone` for "local day" and "month" logic, never the server's.
- Add pgTAP coverage for every new function: success, wrong merchant, wrong role.
