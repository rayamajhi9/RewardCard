# RewardCard design system (v2, 2026-12-16)

Tokens live in `web/app/globals.css` as CSS variables mapped to Tailwind roles (`bg-surface`, `text-muted`, `bg-accent`, `bg-points`, `text-points-ink`, `bg-danger-soft`...). Use the roles, never raw hex or Tailwind palette colours. Icons: Lucide.

## Direction
A counter tool for local shops in Nepal, plus a card customers carry on their phone. Two colours carry the identity, each with one job:

| Token | Hex | Job |
|---|---|---|
| carbon (`accent`) | #2b3990 | The blue of carbon-copy receipts. Actions, links, selection, the member card face. |
| marigold (`points`) | #f7b32b | Sayapatri garland colour. Points only: the dot beside a balance, progress bars, the card's figures. Always with ink text, or `points-ink` (#8a5300) for text on white. |
| ink (`ink`) | #1b1f3b | Text. |
| paper (`bg`) | #f2f3f6 | Page background; panels are white. |

Status colours (danger, success, warning) come with a `-soft` background and are always paired with a word, never colour alone.

## Type
One family, Instrument Sans (variable, `wdth` 75 to 100). Body 14px in the dashboard, 15px on the member pages. `.figure` sets money and points in condensed tabular numerals at 80% width, like a printed receipt. Labels are sentence case; no all-caps labels. Voucher codes use the system monospace because staff read them character by character.

## The stub
The single decorative device: a perforated edge (`.stub-top`) or punched notches (`.stub-notch`, set `--stub-bg` to the colour behind). Used only on things that stand for value: the member card, vouchers, and the till's confirm bar. Don't add it elsewhere.

## Contrast (WCAG AA)
| Pair | Ratio |
|---|---|
| ink on surface / paper | 16.1 / 14.6 |
| muted on surface | 7.9 |
| subtle on surface / paper | 5.6 / 5.0 |
| carbon on surface, white on carbon | 10.0 |
| ink on marigold | 8.8 |
| marigold on carbon (card figures) | 5.5 |
| points-ink on surface / points-soft | 6.3 / 5.8 |
| danger on surface | 6.6 |
| input border on surface (3:1 needed) | 3.4 |

## Radius and elevation
Radius follows hierarchy: controls 6px, panels 10px, the member card 16px. Panels use a 1px rule, no shadow. Only things that float (dialogs, menus, toasts, drawer, the sticky till bar) get `--shadow-float`.

## Components (`web/components/ui/`)
- **Buttons**: `.btn` (primary), `.btn-quiet` (secondary), `.btn-ghost`, `.btn-danger`, size modifier `.btn-sm`. 40px tall by default; pressed state nudges 1px; disabled 50%.
- **SubmitButton**: shows a spinner and pending label inside any `<form action>`.
- **ActionButton**: runs a server action from a row, optionally after a confirmation `Dialog`, and reports the result as a toast instead of breaking the page. Use for every destructive or irreversible row action (cancel voucher, end offer, remove rule, mark used, hide reward).
- **Dialog**: native `<dialog>` (focus trap, Escape, backdrop click). Create/edit forms for rewards, offers and rule rows open in one.
- **Toast** (`useToast`): short confirmation after an action; errors stay until dismissed.
- **PageHeader**: breadcrumb (nested or grouped pages), title, description, page actions on the right.
- **Stat / StatGroup**: figures sharing one panel, split by rules.
- **BarChart**: server-rendered daily bars with a screen-reader table.
- **EmptyState**, **FormMessage** (inline result under a form), **Progress**, **Points** (marigold dot + figure + "pts"), **Menu** (dropdown with arrow keys), **CopyButton**.
- **Tables**: `.table`; add `.table-stack` and `data-label` on each `<td>` so rows become labelled stacks below 768px. Wrap in `overflow-x-auto`. `cell-lead` marks the row's title cell, `cell-actions` its buttons.
- **Forms**: `.input` (also `select.input` with its own chevron), `.label` sentence case, `.hint`, `input.check` for checkboxes. Numeric inputs staff type into use text + `inputMode="numeric"`.

## Layout
- Dashboard: fixed 15rem sidebar from 1024px (grouped Counter / Program / Data, "Record an order" on top, account menu at the foot). Below 1024px: top bar with a Menu drawer and a bottom dock (Overview, Till, Customers, Vouchers).
- Member pages: sticky header, 28rem column, bottom tab bar (Card, Rewards, Inbox, Top 10, Settings).
- Every dashboard route has a `loading.tsx` skeleton; dashboard and member routes have an `error.tsx` with Try again.
