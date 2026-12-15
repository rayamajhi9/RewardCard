# RewardCard

Loyalty points for local businesses. Customers earn points on every bill and spend them as a discount; better redemption rates unlock as they spend more and visit more often.

- `index.html`: the original LoyaltyPulse prototype (browser only, localStorage). Kept as the reference for the rules.
- `web/`: the app (Next.js). Staff dashboard at `/dashboard`, customer card at `/m/<shop-link>`.
- `supabase/`: database schema, tests and auth email template.

## What milestone 1 does

- **Sign in** with a 6-digit email code, for staff and customers.
- **Set up a business** with the prototype's default rules.
- **Rules:** the prototype's three bases (total paid, this order, visits), each with points per order and a redemption rate, plus a welcome bonus. Edits apply to new orders only.
- **Till:** pick a customer, enter the bill, redeem points with a live preview. Points earned on a bill can be spent on it, as in the prototype.
- **Customers:** directory with total paid, visits, points, unlocked rate and next milestone; printable statement.
- **Orders:** ledger with filters by customer, bill number and date.
- **Import & export:** the prototype's CSV order import, CSV exports and a full JSON export.
- **Customer card:** points, what they're worth, progress to the next rate, and point history.

The points maths runs in the database (`quote_order`, `record_order`). On the prototype's own sample orders it gives the same results (125, 270, 285 points; a 6.67 discount on the third bill). Points history is append-only: corrections are new entries, never edits.

## Run it on your computer

Needs Node 20+ and Docker.

```bash
npx supabase start            # local database, auth and a test mailbox at http://127.0.0.1:54324
npx supabase test db          # database tests
cd web
cp .env.example .env.local    # paste the publishable key printed by `npx supabase status`
npm install
npm run dev                   # http://localhost:3000
```

Sign-in codes go to the test mailbox at http://127.0.0.1:54324.

## Put it online (free plans)

**Supabase** (database and sign-in):
1. Run the schema once: in the Supabase dashboard open **SQL Editor**, paste each file in `supabase/migrations/` and run them in order, oldest first (when you update, run only the new ones). (Or `npx supabase link --project-ref <ref>` then `npx supabase db push`.)
2. **Authentication > Emails > Templates:** in both **Magic link** and **Confirm signup**, put the code in the email, for example the HTML in `supabase/templates/sign_in_code.html` (it uses `{{ .Token }}`). Without this, emails contain a link instead of a code.
3. **Authentication > Emails > SMTP:** Supabase's built-in email has a very low hourly limit and is meant for testing. For real customers, add an SMTP provider (Resend's free plan works).
4. **Authentication > URL Configuration:** set the Site URL to your Vercel address once you have it.

**Vercel** (the app):
1. Import this GitHub repository, set **Root Directory** to `web`.
2. Add environment variables `NEXT_PUBLIC_SUPABASE_URL` (`https://<ref>.supabase.co`) and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
3. Deploy.

Free-plan limits to know: Vercel Hobby is for non-commercial use, so move to Pro before charging shops; Supabase Free pauses a project after a week without activity.

## Not in milestone 1 yet

QR check-in screens, multiple outlets, order corrections, staff invites, and email copies of inbox messages. The database already has most of the tables for these; see `supabase/migrations`.
