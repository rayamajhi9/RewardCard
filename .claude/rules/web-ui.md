---
paths:
  - "web/app/**/*.tsx"
  - "web/app/globals.css"
---

# Rules for UI code

- Follow `docs/design-system.md`: use token roles (`bg-surface`, `text-muted`, `bg-accent`...), not raw palette colours; `.btn`, `.btn-quiet`, `.input`, `.card`, `.table`.
- Every dashboard route has a `loading.tsx` skeleton. Buttons show pressed and pending states. Live previews keep old numbers dimmed while updating.
- Numeric fields staff type into: `type="text"` with `inputMode="numeric"` and +/- buttons, not `type="number"` with a controlled 0.
- Points shown in the browser are previews from `quote_sale`; never compute a balance client-side and send it back.
- Per-keystroke lookups (Till) call Supabase RPC from the browser client directly, not through a server action.
- Icons: `lucide-react`. Keep copy plain and short.
