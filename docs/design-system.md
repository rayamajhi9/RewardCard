# RewardCard design system (v1, 2026-12-16)

Tokens live in `web/app/globals.css` (CSS variables, mapped to Tailwind as `bg-surface`, `text-muted`, `text-subtle`, `border-line`, `border-line-input`, `bg-accent`, `text-on-accent`, `bg-accent-soft`, `text-danger`...). Accent is a placeholder green until branding is chosen. Icons: Lucide (open licence).

## Contrast (WCAG AA, all pass)
| Pair | Ratio |
|---|---|
| text on bg | 16.7 |
| text-muted on surface / bg | 7.6 / 7.3 |
| text-subtle on surface / bg | 4.8 / 4.6 |
| on-accent on accent (buttons) | 5.5 |
| accent on surface (links, active tab) | 5.5 |
| accent-hover on accent-soft (active nav) | 7.3 |
| danger on surface | 6.5 |
| warning on warning-soft | 6.8 |
| border-input on surface (controls, 3:1 needed) | 3.7 |
Rule: don't put text-subtle on surface-muted (4.4); use text-muted there. Old `stone-400` rows (2.5:1) replaced with text-subtle.

## Components
- **Button (`.btn`)**: primary, accent fill. Min height 40px. States: hover accent-hover, focus-visible 2px accent outline, disabled 50% + not-allowed cursor, loading = label "Saving…".
- **Quiet button (`.btn-quiet`)**: secondary, input-colour border. Same states.
- **Input (`.input`)**: 40px, border-input, focus = accent border + soft ring. Error text below in `text-danger` with `role="alert"`.
- **Number stepper (Till, points to redeem)**: text field with `inputMode="numeric"` so it can be cleared and typed; empty means 0 (placeholder "0"); minus/plus buttons step 10 (100 above 1,000), clamp to the bill's max; selects all on focus; over-max shows an alert and clamps on blur. Browser spin arrows not used.
- **Card (`.card`)**, **Table (`.table`)**, **Label (`.label`)**, **Page title (`.page-title`)**.
- **Dashboard nav**: from 1024px a fixed 15rem left sidebar, grouped Counter / Program / Data, Lucide icons, active item = accent-soft background + `aria-current="page"`, "Record an order" primary button on top, customer page link, email and sign out at the bottom. Below 1024px: sticky top bar with Menu button opening a right drawer (Escape or backdrop closes), plus a bottom dock with Overview, Till, Customers, Vouchers.
- **Member tab bar**: fixed bottom bar, 5 tabs (Card, Rewards, Inbox, Top 10, Settings) with icons, active = accent colour + top indicator, unread count badge on Inbox with screen-reader text. Sticky header with merchant initial and name.

## Not done yet
No Radix/shadcn base and no /design showcase route; primitives are Tailwind classes. Brand colour and logo wait for replica-brand.
