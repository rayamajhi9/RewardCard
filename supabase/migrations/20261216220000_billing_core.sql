-- Phase 4 task 1: plans, prices, subscriptions and billing records
-- (plan: docs/implementation/phase-4-plan.md, approved 2026-12-16).
--
-- plans / plan_prices: what each plan allows and costs. Anyone can read them.
-- subscriptions: one row per shop. Only security definer functions write it.
--   Stored status: free | trialing | active | comp. "past_due" and expiry are
--   worked out from the dates by billing_status(), so nothing needs a scheduled job.
-- subscription_events, billing_payments: append-only, like points_ledger.
-- billing_invoices: what a shop owes; reference RC-<number> is quoted when paying.
-- promotions / promotion_uses: promo codes made by RewardCard owners.
-- entitlements(m): plan, limits, usage and features for that shop's staff.
--
-- Backfill: every existing shop gets Growth free for 90 days (status comp).
-- New shops get a 14-day Growth trial (trigger on merchants insert).
-- merchants.plan is kept equal to subscriptions.plan by the billing functions.
--
-- Rollback (no existing column changes; merchants.plan keeps its last value):
--   drop trigger if exists merchants_billing_new on merchants;
--   drop function if exists merchants_billing_new(), entitlements(uuid), billing_status(uuid),
--     billing_period_end(uuid, timestamptz, text, int), billing_append_only();
--   drop table if exists promotion_uses, promotions, billing_payments, billing_invoices,
--     subscription_events, subscriptions, plan_prices, plans;

create table if not exists plans (
  code            text primary key check (code in ('free', 'growth', 'plus')),
  name            text not null,
  sort            int not null,
  max_outlets     int check (max_outlets > 0),      -- null = unlimited
  max_staff       int check (max_staff > 0),        -- includes the owner and open invites
  max_members     int check (max_members > 0),
  max_bills_month int check (max_bills_month > 0),  -- soft: sales are never blocked
  full_history    boolean not null default false,
  api             boolean not null default false,
  network         boolean not null default false
);
alter table plans enable row level security;
drop policy if exists plans_read on plans;
create policy plans_read on plans for select using (true);
revoke all on plans from anon, authenticated;
grant select on plans to anon, authenticated;

insert into plans (code, name, sort, max_outlets, max_staff, max_members, max_bills_month, full_history, api, network) values
  ('free',   'Free',   1,  1,  2,  300,   500, false, false, false),
  ('growth', 'Growth', 2,  3, 10, 5000, 10000, true,  false, false),
  ('plus',   'Plus',   3, 20, 50, null,  null, true,  true,  true)
on conflict (code) do nothing;

create table if not exists plan_prices (
  plan         text not null references plans(code),
  currency     char(3) not null references currencies(code),
  interval     text not null check (interval in ('month', 'year')),
  amount_minor bigint not null check (amount_minor > 0),
  active       boolean not null default true,
  updated_at   timestamptz not null default now(),
  primary key (plan, currency, interval),
  check (plan <> 'free')
);
alter table plan_prices enable row level security;
drop policy if exists plan_prices_read on plan_prices;
create policy plan_prices_read on plan_prices for select using (true);
revoke all on plan_prices from anon, authenticated;
grant select on plan_prices to anon, authenticated;

-- starting prices; RewardCard owners change them in /admin. A year costs 10 months.
insert into plan_prices (plan, currency, interval, amount_minor) values
  ('growth', 'NPR', 'month',  150000), ('growth', 'NPR', 'year', 1500000),
  ('plus',   'NPR', 'month',  400000), ('plus',   'NPR', 'year', 4000000),
  ('growth', 'USD', 'month',    1500), ('growth', 'USD', 'year',   15000),
  ('plus',   'USD', 'month',    4000), ('plus',   'USD', 'year',   40000)
on conflict do nothing;

create table if not exists subscriptions (
  merchant_id          uuid primary key references merchants(id) on delete cascade,
  plan                 text not null references plans(code),
  status               text not null check (status in ('free', 'trialing', 'active', 'comp')),
  interval             text check (interval in ('month', 'year')),
  price_currency       char(3) references currencies(code),
  price_minor          bigint check (price_minor >= 0),
  period_start         timestamptz,
  period_end           timestamptz,           -- null only for comp with no end, or free
  cancel_at_period_end boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (status = 'free' or plan <> 'free'),
  check (status not in ('trialing', 'active') or period_end is not null)
);
alter table subscriptions enable row level security;
revoke all on subscriptions from anon, authenticated;

create table if not exists subscription_events (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  merchant_id uuid not null references merchants(id) on delete cascade,
  actor       uuid,          -- null = the system (sign-up, migration)
  actor_email text,
  action      text not null,
  reason      text,
  before      jsonb,
  after       jsonb
);
create index if not exists subscription_events_merchant on subscription_events (merchant_id, at desc);
alter table subscription_events enable row level security;
revoke all on subscription_events from anon, authenticated;

create table if not exists billing_invoices (
  id             uuid primary key default gen_random_uuid(),
  number         bigint generated always as identity unique,
  merchant_id    uuid not null references merchants(id) on delete cascade,
  plan           text not null references plans(code) check (plan <> 'free'),
  interval       text not null check (interval in ('month', 'year')),
  currency       char(3) not null references currencies(code),
  list_minor     bigint not null check (list_minor > 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0 and discount_minor <= list_minor),
  amount_minor   bigint generated always as (list_minor - discount_minor) stored,
  promotion      citext,
  status         text not null default 'open' check (status in ('open', 'paid', 'void')),
  created_by     uuid,
  created_at     timestamptz not null default now(),
  closed_at      timestamptz
);
create index if not exists billing_invoices_merchant on billing_invoices (merchant_id, created_at desc);
create unique index if not exists billing_invoices_one_open on billing_invoices (merchant_id) where status = 'open';
alter table billing_invoices enable row level security;
revoke all on billing_invoices from anon, authenticated;

create table if not exists billing_payments (
  id            uuid primary key default gen_random_uuid(),
  merchant_id   uuid not null references merchants(id),
  invoice_id    uuid references billing_invoices(id),
  kind          text not null check (kind in ('payment', 'refund')),
  refund_of     uuid references billing_payments(id),
  amount_minor  bigint not null,
  currency      char(3) not null references currencies(code),
  method        text not null check (method in ('bank', 'esewa', 'khalti', 'cash', 'other')),
  reference     text not null check (char_length(reference) between 1 and 120),
  note          text check (char_length(note) <= 500),
  covers_start  timestamptz,
  covers_end    timestamptz,
  paid_at       timestamptz not null default now(),
  recorded_by   uuid not null,
  recorded_by_email text,
  created_at    timestamptz not null default now(),
  -- a fully discounted invoice is paid with a 0 payment, so it still has a reference
  check ((kind = 'payment' and amount_minor >= 0 and refund_of is null)
      or (kind = 'refund' and amount_minor < 0 and refund_of is not null)),
  unique (method, reference)
);
create index if not exists billing_payments_merchant on billing_payments (merchant_id, paid_at desc);
alter table billing_payments enable row level security;
revoke all on billing_payments from anon, authenticated;

create table if not exists promotions (
  code         citext primary key check (code ~ '^[A-Za-z0-9_-]{3,30}$'),
  kind         text not null check (kind in ('percent', 'amount')),
  value        bigint not null check (value > 0),
  currency     char(3) references currencies(code),
  periods      int not null default 1 check (periods between 1 and 24),
  valid_until  timestamptz,
  max_uses     int check (max_uses > 0),
  active       boolean not null default true,
  created_by   uuid,
  created_at   timestamptz not null default now(),
  check (kind <> 'percent' or value <= 100),
  check ((kind = 'amount') = (currency is not null))
);
alter table promotions enable row level security;
revoke all on promotions from anon, authenticated;

create table if not exists promotion_uses (
  code        citext not null references promotions(code),
  merchant_id uuid not null references merchants(id) on delete cascade,
  invoice_id  uuid references billing_invoices(id),
  at          timestamptz not null default now(),
  primary key (code, merchant_id, at)
);
alter table promotion_uses enable row level security;
revoke all on promotion_uses from anon, authenticated;

create or replace function billing_append_only() returns trigger
language plpgsql as $$
begin
  raise exception 'Billing history can''t be changed. Record a refund or a new entry instead.' using errcode = '42501';
end $$;
revoke all on function billing_append_only() from public, anon, authenticated;
drop trigger if exists subscription_events_append_only on subscription_events;
create trigger subscription_events_append_only before update or delete on subscription_events
  for each row execute function billing_append_only();
drop trigger if exists subscription_events_no_truncate on subscription_events;
create trigger subscription_events_no_truncate before truncate on subscription_events
  for each statement execute function billing_append_only();
drop trigger if exists billing_payments_append_only on billing_payments;
create trigger billing_payments_append_only before update or delete on billing_payments
  for each row execute function billing_append_only();
drop trigger if exists billing_payments_no_truncate on billing_payments;
create trigger billing_payments_no_truncate before truncate on billing_payments
  for each statement execute function billing_append_only();

-- the end of a period: midnight in the shop's time zone, p_count intervals after p_from's local date
create or replace function billing_period_end(p_merchant uuid, p_from timestamptz, p_interval text, p_count int default 1)
returns timestamptz language sql stable security definer set search_path = public, pg_temp as $$
  select ((((p_from at time zone m.timezone)::date
            + case p_interval when 'year' then make_interval(years => p_count)
                              when 'day'  then make_interval(days => p_count)
                              else make_interval(months => p_count) end)::date + 1)::timestamp
          at time zone m.timezone)
    from merchants m where m.id = p_merchant;
$$;
revoke all on function billing_period_end(uuid, timestamptz, text, int) from public, anon, authenticated;

-- today's plan and state, worked out from the stored row and the dates
--   state: free | trialing | active | canceling | past_due | comp
create or replace function billing_status(p_merchant uuid)
returns table (plan text, state text, period_end timestamptz, grace_until timestamptz,
               cancel_at_period_end boolean, stored_plan text, stored_status text)
language sql stable security definer set search_path = public, pg_temp as $$
  select
    case when s.status = 'free' then 'free'
         when s.status = 'comp' and (s.period_end is null or now() < s.period_end) then s.plan
         when s.status = 'trialing' and now() < s.period_end then s.plan
         when s.status = 'active' and now() < s.period_end then s.plan
         when s.status = 'active' and not s.cancel_at_period_end and now() < s.period_end + interval '7 days' then s.plan
         else 'free' end,
    case when s.status = 'free' then 'free'
         when s.status = 'comp' and (s.period_end is null or now() < s.period_end) then 'comp'
         when s.status = 'trialing' and now() < s.period_end then 'trialing'
         when s.status = 'active' and now() < s.period_end then
           case when s.cancel_at_period_end then 'canceling' else 'active' end
         when s.status = 'active' and not s.cancel_at_period_end and now() < s.period_end + interval '7 days' then 'past_due'
         else 'free' end,
    s.period_end,
    case when s.status = 'active' and not s.cancel_at_period_end then s.period_end + interval '7 days' end,
    s.cancel_at_period_end, s.plan, s.status
  from (select * from subscriptions where merchant_id = p_merchant
        union all
        -- a shop with no row (should not happen) is on Free
        select p_merchant, 'free', 'free', null, null, null, null, null, false, now(), now()
         where not exists (select 1 from subscriptions where merchant_id = p_merchant)) s;
$$;
revoke all on function billing_status(uuid) from public, anon, authenticated;

-- plan, limits, usage and features, for the shop's own staff or RewardCard admins
create or replace function entitlements(p_merchant uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare b record; p plans; tz text; month_start timestamptz;
begin
  if not (is_staff(p_merchant) or is_platform_admin()) then
    raise exception 'You don''t work at this shop.' using errcode = '42501';
  end if;
  select timezone into tz from merchants where id = p_merchant;
  if tz is null then raise exception 'That shop doesn''t exist.'; end if;
  select * into b from billing_status(p_merchant);
  select * into p from plans where code = b.plan;
  month_start := date_trunc('month', now() at time zone tz) at time zone tz;
  return jsonb_build_object(
    'plan', b.plan, 'plan_name', p.name, 'state', b.state,
    'period_end', b.period_end, 'grace_until', b.grace_until, 'cancel_at_period_end', b.cancel_at_period_end,
    'subscribed_plan', b.stored_plan,
    'limits', jsonb_build_object('outlets', p.max_outlets, 'staff', p.max_staff,
                                 'members', p.max_members, 'bills_month', p.max_bills_month),
    'usage', jsonb_build_object(
      'outlets', (select count(*) from outlets where merchant_id = p_merchant),
      'staff', (select count(*) from staff where merchant_id = p_merchant)
             + (select count(*) from staff_invites where merchant_id = p_merchant
                  and accepted_at is null and revoked_at is null and expires_at > now()),
      'members', (select count(*) from memberships where merchant_id = p_merchant),
      'bills_month', (select count(*) from orders where merchant_id = p_merchant
                        and voided_at is null and ordered_at >= month_start)),
    'features', jsonb_build_object('full_history', p.full_history, 'api', p.api, 'network', p.network));
end $$;
revoke all on function entitlements(uuid) from public, anon;
grant execute on function entitlements(uuid) to authenticated;

-- backfill: shops that exist today get Growth free for 90 days
with ins as (
  insert into subscriptions (merchant_id, plan, status, period_start, period_end)
  select m.id, 'growth', 'comp', now(), billing_period_end(m.id, now(), 'day', 90)
    from merchants m
   where not exists (select 1 from subscriptions s where s.merchant_id = m.id)
  returning merchant_id, plan, status, period_end
)
insert into subscription_events (merchant_id, action, reason, before, after)
select merchant_id, 'subscription.backfill', 'Existing shop: Growth free for 90 days',
       null, jsonb_build_object('plan', plan, 'status', status, 'period_end', period_end)
  from ins;
update merchants m set plan = s.plan from subscriptions s
 where s.merchant_id = m.id and m.plan is distinct from s.plan;

-- new shops: a 14-day Growth trial
create or replace function merchants_billing_new() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare ends timestamptz := billing_period_end(new.id, now(), 'day', 14);
begin
  insert into subscriptions (merchant_id, plan, status, period_start, period_end)
  values (new.id, 'growth', 'trialing', now(), ends)
  on conflict (merchant_id) do nothing;
  insert into subscription_events (merchant_id, actor, action, reason, after)
  values (new.id, auth.uid(), 'subscription.trial', 'New shop: 14-day Growth trial',
          jsonb_build_object('plan', 'growth', 'status', 'trialing', 'period_end', ends));
  update merchants set plan = 'growth' where id = new.id and plan <> 'growth';
  return null;
end $$;
revoke all on function merchants_billing_new() from public, anon, authenticated;
drop trigger if exists merchants_billing_new on merchants;
create trigger merchants_billing_new after insert on merchants
  for each row execute function merchants_billing_new();
