-- RewardCard first migration (Postgres 15+ / Supabase).
-- Multi-merchant loyalty with an append-only points ledger.
-- Money is integer minor units (paisa, cents) plus a currency code.
-- Clients never write points directly: they call the SECURITY DEFINER
-- functions at the bottom, which check the caller's role.
-- Assumes Supabase's auth schema (auth.users, auth.uid()).

create extension if not exists citext;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- helpers
create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

-- ---------------------------------------------------------------- tenants
create table merchants (
  id          uuid primary key default gen_random_uuid(),
  slug        citext not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),
  name        text not null,
  currency    char(3) not null default 'NPR',
  timezone    text not null default 'Asia/Kathmandu',
  plan        text not null default 'free' check (plan in ('free','growth','plus')),
  -- 'merchant': one balance per customer across all outlets (default)
  -- 'outlet':   each outlet keeps its own balance (seen in the reference)
  balance_scope text not null default 'merchant' check (balance_scope in ('merchant','outlet')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table outlets (
  id            uuid primary key default gen_random_uuid(),
  merchant_id   uuid not null references merchants(id) on delete cascade,
  name          text not null,
  -- token printed in the counter QR: https://{slug}.rewardcard.app/c/{checkin_code}
  checkin_code  text not null unique default encode(gen_random_bytes(9), 'base64'),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index outlets_merchant_idx on outlets(merchant_id);

-- staff accounts (owner, manager, cashier) belong to one merchant each row
create table staff (
  id           uuid primary key default gen_random_uuid(),
  merchant_id  uuid not null references merchants(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  outlet_id    uuid references outlets(id) on delete set null, -- null = all outlets
  role         text not null check (role in ('owner','manager','cashier')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (merchant_id, user_id)
);
create index staff_user_idx on staff(user_id);

-- ---------------------------------------------------------------- people
-- one person across all merchants; signs in with an email code
create table customers (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid unique references auth.users(id) on delete set null,
  email       citext unique,
  phone       text unique,
  name        text,
  birthdate   date,                      -- for birthday rewards later
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (email is not null or phone is not null)
);

create table tiers (
  id                         uuid primary key default gen_random_uuid(),
  merchant_id                uuid not null references merchants(id) on delete cascade,
  name                       text not null,
  rank                       int  not null check (rank >= 0),
  min_lifetime_spend_minor   bigint not null default 0 check (min_lifetime_spend_minor >= 0),
  min_visits                 int  not null default 0 check (min_visits >= 0),
  -- points needed for one major currency unit of bill discount
  points_per_currency_unit   int  not null default 1 check (points_per_currency_unit > 0),
  earn_multiplier_pct        int  not null default 100 check (earn_multiplier_pct between 0 and 1000),
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),
  unique (merchant_id, rank)
);

-- a customer's card at one merchant; balance is a cache of the ledger
create table memberships (
  id                    uuid primary key default gen_random_uuid(),
  merchant_id           uuid not null references merchants(id) on delete cascade,
  customer_id           uuid not null references customers(id) on delete cascade,
  tier_id               uuid references tiers(id) on delete set null,
  points_balance        int not null default 0 check (points_balance >= 0),
  lifetime_spend_minor  bigint not null default 0,
  visit_count           int not null default 0,
  marketing_opt_in      boolean not null default false,
  show_on_leaderboard   boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (merchant_id, customer_id)
);
create index memberships_customer_idx on memberships(customer_id);

-- ---------------------------------------------------------------- rules
-- Rules are versioned, never edited in place once used: ledger rows keep
-- the rule_id and the points they were given, so history never changes.
create table earning_rules (
  id           uuid primary key default gen_random_uuid(),
  merchant_id  uuid not null references merchants(id) on delete cascade,
  kind         text not null check (kind in
                 ('per_amount','order_bracket','lifetime_bracket','visit_bracket','checkin','signup')),
  -- per_amount:       {"points":1,"per_minor":10000}   1 pt per NPR 100
  -- The three "bases" from the LoyaltyPulse prototype. On every order the
  -- highest matching bracket of each basis awards its points, and the best
  -- (lowest) redeem_rate among them sets points needed per 1 currency unit.
  -- lifetime_bracket: {"min":250000,"points":30,"redeem_rate":15}   min = net paid to date, minor units
  -- order_bracket:    {"min":7500,"points":20,"redeem_rate":20}     min = this order, minor units
  -- visit_bracket:    {"min":5,"points":15,"redeem_rate":20}        min = visit count incl. this order
  -- checkin:          {"points":10}
  -- signup:           {"points":1}    welcome bonus on joining
  params       jsonb not null,
  active_from  timestamptz not null default now(),
  active_to    timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (active_to is null or active_to > active_from)
);
create index earning_rules_merchant_idx on earning_rules(merchant_id, kind);

create table rewards (
  id           uuid primary key default gen_random_uuid(),
  merchant_id  uuid not null references merchants(id) on delete cascade,
  name         text not null,
  description  text,
  kind         text not null default 'item' check (kind in ('item','percent_off','amount_off')),
  value        int check (value > 0),   -- percent for percent_off, minor units for amount_off
  image_url    text,
  points_cost  int not null check (points_cost > 0),
  stock        int check (stock >= 0),           -- null = unlimited
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index rewards_merchant_idx on rewards(merchant_id) where active;

-- ---------------------------------------------------------------- activity
create table orders (
  id             uuid primary key default gen_random_uuid(),
  merchant_id    uuid not null references merchants(id) on delete cascade,
  outlet_id      uuid references outlets(id) on delete set null,
  membership_id  uuid references memberships(id) on delete set null,
  amount_minor   bigint not null check (amount_minor >= 0),          -- gross bill
  points_redeemed int not null default 0 check (points_redeemed >= 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0 and discount_minor <= amount_minor),
  net_minor      bigint generated always as (amount_minor - discount_minor) stored,
  redeem_rate    int,                 -- rate used on this bill, kept for the statement
  currency       char(3) not null,
  ordered_at     timestamptz not null default now(),  -- bill time; earlier than created_at for imports
  external_ref   text,                -- POS bill number; makes retries safe
  note           text,
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (merchant_id, external_ref)
);
create index orders_membership_idx on orders(membership_id, created_at desc);
create index orders_merchant_idx on orders(merchant_id, ordered_at desc);

-- one check-in per membership per outlet per local day, enforced here
create table checkins (
  id             uuid primary key default gen_random_uuid(),
  merchant_id    uuid not null references merchants(id) on delete cascade,
  outlet_id      uuid not null references outlets(id) on delete cascade,
  membership_id  uuid not null references memberships(id) on delete cascade,
  local_date     date not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (membership_id, outlet_id, local_date)
);
create index checkins_merchant_idx on checkins(merchant_id, created_at desc);

create table redemptions (
  id              uuid primary key default gen_random_uuid(),
  merchant_id     uuid not null references merchants(id) on delete cascade,
  membership_id   uuid not null references memberships(id) on delete cascade,
  reward_id       uuid references rewards(id) on delete set null, -- null = bill discount
  order_id        uuid references orders(id) on delete set null,
  points          int not null check (points > 0),
  discount_minor  bigint not null default 0 check (discount_minor >= 0),
  -- available: unlocked and claimed, not yet shown at the counter
  -- pending:   shown at the counter, waiting for staff
  -- fulfilled: used. cancelled/expired: points returned by a reversal
  status          text not null default 'available'
                    check (status in ('available','pending','fulfilled','cancelled','expired')),
  outlet_id       uuid references outlets(id) on delete set null,
  claim_code      text not null default upper(encode(gen_random_bytes(4), 'hex')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index redemptions_membership_idx on redemptions(membership_id, created_at desc);
create index redemptions_merchant_status_idx on redemptions(merchant_id, status);

-- ---------------------------------------------------------------- ledger
create table points_ledger (
  id             uuid primary key default gen_random_uuid(),
  merchant_id    uuid not null references merchants(id) on delete restrict,
  membership_id  uuid not null references memberships(id) on delete restrict,
  delta          int not null check (delta <> 0),
  kind           text not null check (kind in
                   ('earn_order','earn_checkin','earn_signup','redeem','adjust','reversal','expire')),
  order_id       uuid references orders(id) on delete restrict,
  checkin_id     uuid references checkins(id) on delete restrict,
  redemption_id  uuid references redemptions(id) on delete restrict,
  rule_id        uuid references earning_rules(id) on delete restrict,
  outlet_id      uuid references outlets(id) on delete restrict,  -- where it happened
  reverses_id    uuid unique references points_ledger(id) on delete restrict,
  note           text,
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  -- no updated_at: rows are never updated
  check (kind <> 'earn_order'   or order_id is not null),
  check (kind <> 'earn_checkin' or checkin_id is not null),
  check (kind <> 'redeem'       or (redemption_id is not null and delta < 0)),
  check (kind <> 'reversal'     or reverses_id is not null),
  check (kind <> 'adjust'       or note is not null)
);
create index ledger_membership_idx on points_ledger(membership_id, created_at desc);
create index ledger_merchant_idx on points_ledger(merchant_id, created_at desc);
create unique index ledger_signup_uq on points_ledger(membership_id) where kind = 'earn_signup';
-- the same order can't earn twice from the same rule; a check-in earns once
create unique index ledger_order_rule_uq on points_ledger(order_id, rule_id) where kind = 'earn_order';
create unique index ledger_checkin_uq on points_ledger(checkin_id) where kind = 'earn_checkin';

create or replace function ledger_is_append_only() returns trigger
language plpgsql as $$
begin raise exception 'points_ledger is append-only; insert a reversal instead'; end $$;
create trigger ledger_no_update before update or delete on points_ledger
  for each row execute function ledger_is_append_only();

-- per-outlet balances, used only when merchants.balance_scope = 'outlet'
create table outlet_balances (
  membership_id   uuid not null references memberships(id) on delete cascade,
  outlet_id       uuid not null references outlets(id) on delete cascade,
  points_balance  int not null default 0 check (points_balance >= 0),
  updated_at      timestamptz not null default now(),
  primary key (membership_id, outlet_id)
);
create index outlet_balances_outlet_idx on outlet_balances(outlet_id);

-- keep memberships.points_balance in step; the check (>= 0) on memberships
-- makes an overspend fail, and the row lock serialises concurrent redeems
create or replace function ledger_apply_balance() returns trigger
language plpgsql as $$
begin
  update memberships set points_balance = points_balance + new.delta, updated_at = now()
   where id = new.membership_id and merchant_id = new.merchant_id;
  if not found then raise exception 'membership % not in merchant %', new.membership_id, new.merchant_id; end if;
  if (select balance_scope from merchants where id = new.merchant_id) = 'outlet' then
    if new.outlet_id is null then raise exception 'this merchant keeps balances per outlet: outlet_id required'; end if;
    -- insert 0 first: a negative delta in VALUES would trip the check even on conflict
    insert into outlet_balances(membership_id, outlet_id) values (new.membership_id, new.outlet_id)
      on conflict do nothing;
    update outlet_balances set points_balance = points_balance + new.delta, updated_at = now()
     where membership_id = new.membership_id and outlet_id = new.outlet_id;
  end if;
  return new;
end $$;
create trigger ledger_balance after insert on points_ledger
  for each row execute function ledger_apply_balance();

-- ---------------------------------------------------------------- engagement (milestone 3)
create table campaigns (
  id            uuid primary key default gen_random_uuid(),
  merchant_id   uuid not null references merchants(id) on delete cascade,
  name          text not null,
  channel       text not null check (channel in ('email','sms','whatsapp')),
  segment       jsonb not null default '{}',   -- e.g. {"lapsed_days":30}
  body          text not null,
  status        text not null default 'draft' check (status in ('draft','scheduled','sending','sent','cancelled')),
  scheduled_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index campaigns_merchant_idx on campaigns(merchant_id, status);

create table messages (
  id             uuid primary key default gen_random_uuid(),
  merchant_id    uuid not null references merchants(id) on delete cascade,
  campaign_id    uuid references campaigns(id) on delete set null,
  membership_id  uuid not null references memberships(id) on delete cascade,
  channel        text not null check (channel in ('email','sms','whatsapp')),
  status         text not null default 'queued' check (status in ('queued','sent','delivered','failed')),
  provider_id    text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (campaign_id, membership_id)
);
create index messages_merchant_idx on messages(merchant_id, created_at desc);

-- ---------------------------------------------------------------- offers and inbox
-- time-boxed promotions shown on the card and optionally as a popup
create table offers (
  id           uuid primary key default gen_random_uuid(),
  merchant_id  uuid not null references merchants(id) on delete cascade,
  title        text not null,
  body         text,
  image_url    text,
  outlet_ids   uuid[],                   -- null = all outlets
  show_popup   boolean not null default false,
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index offers_merchant_live_idx on offers(merchant_id, starts_at, ends_at);

-- in-app notification inbox (welcome, points earned, reward unlocked, offers)
create table notifications (
  id             uuid primary key default gen_random_uuid(),
  merchant_id    uuid not null references merchants(id) on delete cascade,
  membership_id  uuid not null references memberships(id) on delete cascade,
  kind           text not null check (kind in ('welcome','points_earned','reward_unlocked','offer','reward_status')),
  title          text not null,
  body           text not null,
  ledger_id      uuid references points_ledger(id) on delete set null,
  read_at        timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index notifications_inbox_idx on notifications(membership_id, created_at desc);
create index notifications_unread_idx on notifications(membership_id) where read_at is null;

-- write an inbox entry for every earn
create or replace function ledger_notify() returns trigger
language plpgsql as $$
begin
  if new.kind = 'earn_signup' then
    insert into notifications(merchant_id, membership_id, kind, title, body, ledger_id)
      values (new.merchant_id, new.membership_id, 'welcome', 'Welcome!',
              format('You received %s points for joining.', new.delta), new.id);
  elsif new.kind in ('earn_order','earn_checkin') then
    insert into notifications(merchant_id, membership_id, kind, title, body, ledger_id)
      values (new.merchant_id, new.membership_id, 'points_earned', 'Points earned',
              format('You earned %s points.', new.delta), new.id);
  end if;
  return new;
end $$;
create trigger ledger_notify after insert on points_ledger
  for each row execute function ledger_notify();

-- monthly leaderboard: points earned (not balance) per calendar month in the
-- merchant's time zone. Shows first name + last initial only.
create or replace view leaderboard_monthly as
with earned as (
  select l.merchant_id,
         date_trunc('month', l.created_at at time zone m.timezone)::date as month,
         l.membership_id,
         sum(l.delta) as points_earned
    from points_ledger l
    join merchants m on m.id = l.merchant_id
   where l.kind in ('earn_order','earn_checkin') and l.delta > 0
   group by 1, 2, 3
)
select e.merchant_id, e.month, e.membership_id,
       coalesce(nullif(trim(split_part(c.name, ' ', 1) || ' ' ||
                coalesce(left(nullif(split_part(c.name, ' ', 2), ''), 1) || '.', '')), ''), 'Member') as display_name,
       e.points_earned,
       rank() over (partition by e.merchant_id, e.month order by e.points_earned desc) as rank
  from earned e
  join memberships mb on mb.id = e.membership_id and mb.show_on_leaderboard
  join customers c on c.id = mb.customer_id;

-- updated_at triggers
do $$ declare t text; begin
  foreach t in array array['merchants','outlets','staff','customers','tiers','memberships',
    'earning_rules','rewards','orders','checkins','redemptions','campaigns','messages',
    'offers','notifications'] loop
    execute format('create trigger %I_updated before update on %I for each row execute function set_updated_at()', t, t);
  end loop; end $$;

-- ---------------------------------------------------------------- access rules (RLS)
create or replace function is_staff(m uuid, roles text[] default array['owner','manager','cashier'])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff where merchant_id = m and user_id = auth.uid() and role = any(roles))
$$;

create or replace function my_customer_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from customers where user_id = auth.uid()
$$;

alter table merchants      enable row level security;
alter table outlets        enable row level security;
alter table staff          enable row level security;
alter table customers      enable row level security;
alter table tiers          enable row level security;
alter table memberships    enable row level security;
alter table earning_rules  enable row level security;
alter table rewards        enable row level security;
alter table orders         enable row level security;
alter table checkins       enable row level security;
alter table redemptions    enable row level security;
alter table points_ledger  enable row level security;
alter table campaigns      enable row level security;
alter table messages       enable row level security;
alter table outlet_balances enable row level security;
alter table offers         enable row level security;
alter table notifications  enable row level security;

-- public: a merchant's name, tiers and active rewards show on its landing page
create policy merchants_read on merchants for select using (true);
create policy merchants_owner_write on merchants for update using (is_staff(id, array['owner']));
create policy tiers_read on tiers for select using (true);
create policy rewards_read on rewards for select using (active or is_staff(merchant_id));

-- staff manage their merchant's setup
create policy outlets_staff on outlets for all using (is_staff(merchant_id)) with check (is_staff(merchant_id, array['owner','manager']));
create policy staff_read on staff for select using (is_staff(merchant_id));
create policy staff_owner_write on staff for all using (is_staff(merchant_id, array['owner'])) with check (is_staff(merchant_id, array['owner']));
create policy tiers_write on tiers for all using (is_staff(merchant_id, array['owner','manager'])) with check (is_staff(merchant_id, array['owner','manager']));
-- program rules are public, like a printed rewards card
create policy rules_read on earning_rules for select using (true);
create policy rules_staff on earning_rules for all using (is_staff(merchant_id)) with check (is_staff(merchant_id, array['owner','manager']));
create policy rewards_write on rewards for all using (is_staff(merchant_id, array['owner','manager'])) with check (is_staff(merchant_id, array['owner','manager']));
create policy campaigns_staff on campaigns for all using (is_staff(merchant_id, array['owner','manager'])) with check (is_staff(merchant_id, array['owner','manager']));
create policy messages_staff on messages for select using (is_staff(merchant_id));

-- customers see only themselves; staff see their merchant's members
create policy customers_self on customers for select using (user_id = auth.uid());
create policy customers_staff on customers for select using (
  exists (select 1 from memberships mb where mb.customer_id = customers.id and is_staff(mb.merchant_id)));
create policy memberships_read on memberships for select using (customer_id = my_customer_id() or is_staff(merchant_id));
create policy orders_read on orders for select using (is_staff(merchant_id)
  or membership_id in (select id from memberships where customer_id = my_customer_id()));
create policy checkins_read on checkins for select using (is_staff(merchant_id)
  or membership_id in (select id from memberships where customer_id = my_customer_id()));
create policy redemptions_read on redemptions for select using (is_staff(merchant_id)
  or membership_id in (select id from memberships where customer_id = my_customer_id()));
create policy ledger_read on points_ledger for select using (is_staff(merchant_id)
  or membership_id in (select id from memberships where customer_id = my_customer_id()));
create policy outlet_balances_read on outlet_balances for select using (
  membership_id in (select id from memberships where customer_id = my_customer_id() or is_staff(merchant_id)));
create policy offers_read on offers for select using (true);
create policy offers_write on offers for all using (is_staff(merchant_id, array['owner','manager'])) with check (is_staff(merchant_id, array['owner','manager']));
create policy notifications_read on notifications for select using (
  membership_id in (select id from memberships where customer_id = my_customer_id()) or is_staff(merchant_id));
-- customers may only mark their own notifications read (column grant below)
create policy notifications_mark_read on notifications for update using (
  membership_id in (select id from memberships where customer_id = my_customer_id()));
-- no insert/update/delete policies on orders, checkins, redemptions, ledger:
-- all writes go through the functions below.

-- ---------------------------------------------------------------- write paths
-- The signed-in user's customer row: links a row staff created with the same
-- email, or creates one.
create or replace function claim_customer() returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid; em text;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  c := my_customer_id();
  if c is not null then return c; end if;
  select email into em from auth.users where id = auth.uid();
  update customers set user_id = auth.uid() where email = em and user_id is null returning id into c;
  if c is null then
    insert into customers(user_id, email) values (auth.uid(), em) returning id into c;
  end if;
  return c;
end $$;

-- Membership for (merchant, customer); a new one gets the welcome bonus.
create or replace function ensure_membership(p_merchant uuid, p_customer uuid, p_outlet uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare mb uuid; r earning_rules;
begin
  insert into memberships(merchant_id, customer_id) values (p_merchant, p_customer)
    on conflict (merchant_id, customer_id) do nothing returning id into mb;
  if mb is null then
    select id into mb from memberships where merchant_id = p_merchant and customer_id = p_customer;
    return mb;
  end if;
  select * into r from earning_rules where merchant_id = p_merchant and kind = 'signup'
    and active_from <= now() and (active_to is null or active_to > now())
    order by active_from desc limit 1;
  if found and (r.params->>'points')::int > 0 then
    insert into points_ledger(merchant_id, membership_id, delta, kind, rule_id, outlet_id, created_by)
      values (p_merchant, mb, (r.params->>'points')::int, 'earn_signup', r.id,
              coalesce(p_outlet, (select id from outlets where merchant_id = p_merchant order by created_at limit 1)),
              auth.uid());
  end if;
  return mb;
end $$;
revoke all on function ensure_membership(uuid, uuid, uuid) from public;

-- Customer joins a merchant's program from its page.
create or replace function join_merchant(p_slug text) returns uuid
language plpgsql security definer set search_path = public as $$
declare m uuid;
begin
  select id into m from merchants where slug = p_slug;
  if m is null then raise exception 'unknown merchant'; end if;
  return ensure_membership(m, claim_customer());
end $$;

-- Staff enrol a walk-in by email or phone (the prototype's "Register New Customer").
create or replace function enrol_member(p_merchant uuid, p_name text, p_contact text)
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid; is_email boolean := position('@' in coalesce(p_contact, '')) > 0;
begin
  if not is_staff(p_merchant) then raise exception 'not staff of this merchant'; end if;
  if coalesce(trim(p_contact), '') = '' then raise exception 'email or phone required'; end if;
  if is_email then
    select id into c from customers where email = lower(trim(p_contact));
  else
    select id into c from customers where phone = trim(p_contact);
  end if;
  if c is null then
    insert into customers(name, email, phone)
      values (nullif(trim(p_name), ''),
              case when is_email then lower(trim(p_contact)) end,
              case when not is_email then trim(p_contact) end)
      returning id into c;
  end if;
  return ensure_membership(p_merchant, c);
end $$;

-- Sign-up for a business: merchant, first outlet, owner, and the prototype's
-- default rules (its dollar thresholds become the same numbers in the merchant's currency).
create or replace function create_merchant(p_name text, p_slug text, p_currency char(3) default 'NPR')
returns uuid language plpgsql security definer set search_path = public as $$
declare m uuid;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  insert into merchants(name, slug, currency) values (trim(p_name), lower(trim(p_slug)), upper(p_currency)) returning id into m;
  insert into outlets(merchant_id, name) values (m, 'Main');
  insert into staff(merchant_id, user_id, role) values (m, auth.uid(), 'owner');
  insert into earning_rules(merchant_id, kind, params)
  select m, k, jsonb_build_object('min', mn, 'points', pt, 'redeem_rate', rr) from (values
    ('lifetime_bracket', 0, 0, 25), ('lifetime_bracket', 10000, 10, 20), ('lifetime_bracket', 50000, 30, 15),
    ('lifetime_bracket', 100000, 60, 12), ('lifetime_bracket', 250000, 120, 10),
    ('order_bracket', 2500, 5, 22), ('order_bracket', 7500, 20, 20), ('order_bracket', 15000, 50, 18),
    ('order_bracket', 30000, 110, 15),
    ('visit_bracket', 1, 5, 25), ('visit_bracket', 5, 15, 20), ('visit_bracket', 10, 35, 15),
    ('visit_bracket', 20, 75, 10)) v(k, mn, pt, rr);
  return m;
end $$;

-- Customer scans the counter QR while signed in.
create or replace function check_in(p_checkin_code text)
returns table (membership_id uuid, points_earned int, already_today boolean)
language plpgsql security definer set search_path = public as $$
declare o outlets; m merchants; c uuid; mb uuid; ci uuid; r earning_rules; pts int := 0; d date;
begin
  select * into o from outlets where checkin_code = p_checkin_code and active;
  if not found then raise exception 'unknown or inactive check-in code'; end if;
  select * into m from merchants where id = o.merchant_id;
  c := claim_customer();
  mb := ensure_membership(m.id, c, o.id);
  d := (now() at time zone m.timezone)::date;
  insert into checkins(merchant_id, outlet_id, membership_id, local_date)
    values (m.id, o.id, mb, d) on conflict do nothing returning id into ci;
  if ci is null then
    return query select mb, 0, true; return;
  end if;
  update memberships set visit_count = visit_count + 1 where id = mb;
  select * into r from earning_rules where merchant_id = m.id and kind = 'checkin'
    and active_from <= now() and (active_to is null or active_to > now())
    order by active_from desc limit 1;
  if found then
    pts := (r.params->>'points')::int;
    if pts > 0 then
      insert into points_ledger(merchant_id, membership_id, delta, kind, checkin_id, rule_id, outlet_id, created_by)
        values (m.id, mb, pts, 'earn_checkin', ci, r.id, o.id, auth.uid());
    end if;
  end if;
  return query select mb, pts, false;
end $$;

-- The prototype's single-order kernel, ported. Read-only: the till calls it
-- for the live preview, and record_order calls it again inside its transaction.
create or replace function best_bracket(p_merchant uuid, p_kind text, p_value bigint)
returns earning_rules language sql stable set search_path = public as $$
  select * from earning_rules
   where merchant_id = p_merchant and kind = p_kind
     and active_from <= now() and (active_to is null or active_to > now())
     and (params->>'min')::bigint <= p_value
   order by (params->>'min')::bigint desc limit 1
$$;

create or replace function quote_order(p_membership uuid, p_gross_minor bigint, p_redeem_points int default 0)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare mb memberships; rl earning_rules; ro earning_rules; rv earning_rules; rp earning_rules;
        rate int := 20;  -- prototype default: 20 pts = 1 currency unit
        max_bill int; pool int; redeem int; disc bigint; net bigint; earned jsonb; total int; i int;
begin
  select * into mb from memberships where id = p_membership;
  if not found then raise exception 'no such membership'; end if;
  if not is_staff(mb.merchant_id) then raise exception 'not staff of this merchant'; end if;
  -- redeem rate: best of the three bases, judged before this order is paid
  rl := best_bracket(mb.merchant_id, 'lifetime_bracket', mb.lifetime_spend_minor);
  ro := best_bracket(mb.merchant_id, 'order_bracket', p_gross_minor);
  rv := best_bracket(mb.merchant_id, 'visit_bracket', mb.visit_count);
  select coalesce(min(x), 20) into rate from unnest(array[
    (rl.params->>'redeem_rate')::int, (ro.params->>'redeem_rate')::int, (rv.params->>'redeem_rate')::int]) x where x > 0;
  max_bill := floor(p_gross_minor * rate / 100.0);
  redeem := greatest(0, coalesce(p_redeem_points, 0));
  -- earn is judged on the net amount, so redeeming can drop a bracket: iterate twice like the prototype
  for i in 1..2 loop
    redeem := least(redeem, max_bill);
    disc := least(p_gross_minor, round(redeem * 100.0 / rate)::bigint);  -- rounds like the prototype
    net := p_gross_minor - disc;
    rl := best_bracket(mb.merchant_id, 'lifetime_bracket', mb.lifetime_spend_minor + net);
    ro := best_bracket(mb.merchant_id, 'order_bracket', net);
    rv := best_bracket(mb.merchant_id, 'visit_bracket', mb.visit_count + 1);
    earned := jsonb_strip_nulls(jsonb_build_object(
      'lifetime', case when rl.id is not null then jsonb_build_object('rule_id', rl.id, 'points', (rl.params->>'points')::int) end,
      'order',    case when ro.id is not null then jsonb_build_object('rule_id', ro.id, 'points', (ro.params->>'points')::int) end,
      'visits',   case when rv.id is not null then jsonb_build_object('rule_id', rv.id, 'points', (rv.params->>'points')::int) end));
    -- optional Samparka-style "N points per X spent" rules add on top
    for rp in select * from earning_rules where merchant_id = mb.merchant_id and kind = 'per_amount'
                and active_from <= now() and (active_to is null or active_to > now()) loop
      earned := earned || jsonb_build_object('per_amount_' || rp.id,
        jsonb_build_object('rule_id', rp.id, 'points', (net / (rp.params->>'per_minor')::bigint * (rp.params->>'points')::int)::int));
    end loop;
    select coalesce(sum((v->>'points')::int), 0) into total from jsonb_each(earned) e(k, v);
    pool := mb.points_balance + total;          -- same-order pool: points earned now can be spent now
    redeem := least(redeem, pool);
  end loop;
  return jsonb_build_object(
    'gross_minor', p_gross_minor, 'redeem_rate', rate, 'max_bill_points', max_bill,
    'prior_points', mb.points_balance, 'earned', earned, 'earned_total', total,
    'points_redeemed', redeem, 'discount_minor', disc, 'net_minor', net,
    'points_after', pool - redeem, 'lifetime_after_minor', mb.lifetime_spend_minor + net,
    'visits_after', mb.visit_count + 1);
end $$;

-- Staff record a bill: earn on all three bases, redeem points as a discount
-- on the same bill. Safe to retry with the same external_ref.
create or replace function record_order(p_merchant uuid, p_membership uuid, p_amount_minor bigint,
                                        p_external_ref text, p_outlet uuid default null,
                                        p_redeem_points int default 0, p_ordered_at timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare m merchants; oid uuid; q jsonb; e record; rid uuid;
begin
  if not is_staff(p_merchant) then raise exception 'not staff of this merchant'; end if;
  select * into m from merchants where id = p_merchant;
  perform 1 from memberships where id = p_membership and merchant_id = p_merchant for update;
  if not found then raise exception 'membership not in this merchant'; end if;
  q := quote_order(p_membership, p_amount_minor, p_redeem_points);
  if nullif(trim(p_external_ref), '') is null then
    p_external_ref := 'AUTO-' || to_char(now(), 'YYYYMMDDHH24MISSMS');
  end if;
  insert into orders(merchant_id, outlet_id, membership_id, amount_minor, points_redeemed, discount_minor,
                     redeem_rate, currency, external_ref, ordered_at, created_by)
    values (p_merchant, p_outlet, p_membership, p_amount_minor, (q->>'points_redeemed')::int,
            (q->>'discount_minor')::bigint, (q->>'redeem_rate')::int, m.currency, p_external_ref,
            coalesce(p_ordered_at, now()), auth.uid())
    on conflict (merchant_id, external_ref) do nothing returning id into oid;
  if oid is null then  -- retry: return the existing order, change nothing
    select id into oid from orders where merchant_id = p_merchant and external_ref = p_external_ref;
    return oid;
  end if;
  update memberships set lifetime_spend_minor = lifetime_spend_minor + (q->>'net_minor')::bigint,
                         visit_count = visit_count + 1
   where id = p_membership;
  -- earn rows first, so points earned on this bill can pay for it
  for e in select v from jsonb_each(q->'earned') x(k, v) loop
    if (e.v->>'points')::int > 0 then
      insert into points_ledger(merchant_id, membership_id, delta, kind, order_id, rule_id, outlet_id, created_by)
        values (p_merchant, p_membership, (e.v->>'points')::int, 'earn_order', oid, (e.v->>'rule_id')::uuid, p_outlet, auth.uid());
    end if;
  end loop;
  if (q->>'points_redeemed')::int > 0 then
    insert into redemptions(merchant_id, membership_id, order_id, points, discount_minor, status, outlet_id)
      values (p_merchant, p_membership, oid, (q->>'points_redeemed')::int, (q->>'discount_minor')::bigint, 'fulfilled', p_outlet)
      returning id into rid;
    insert into points_ledger(merchant_id, membership_id, delta, kind, redemption_id, order_id, outlet_id, created_by)
      values (p_merchant, p_membership, -(q->>'points_redeemed')::int, 'redeem', rid, oid, p_outlet, auth.uid());
  end if;
  return oid;
end $$;

-- p_outlet: which outlet's balance to spend when the merchant keeps
-- per-outlet balances (the reference's "redeem outlet" picker)
create or replace function redeem_reward(p_membership uuid, p_reward uuid, p_outlet uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare mb memberships; rw rewards; rid uuid; avail int;
begin
  select * into mb from memberships where id = p_membership for update;  -- serialise spends
  if not found then raise exception 'no such membership'; end if;
  if mb.customer_id is distinct from my_customer_id() and not is_staff(mb.merchant_id) then
    raise exception 'not allowed';
  end if;
  select * into rw from rewards where id = p_reward and merchant_id = mb.merchant_id and active for update;
  if not found then raise exception 'reward not available'; end if;
  if rw.stock is not null then
    if rw.stock = 0 then raise exception 'out of stock'; end if;
    update rewards set stock = stock - 1 where id = rw.id;
  end if;
  if (select balance_scope from merchants where id = mb.merchant_id) = 'outlet' then
    select points_balance into avail from outlet_balances
      where membership_id = mb.id and outlet_id = p_outlet for update;
  else
    avail := mb.points_balance;
  end if;
  if coalesce(avail, 0) < rw.points_cost then raise exception 'not enough points'; end if;
  insert into redemptions(merchant_id, membership_id, reward_id, points, outlet_id)
    values (mb.merchant_id, mb.id, rw.id, rw.points_cost, p_outlet) returning id into rid;
  insert into points_ledger(merchant_id, membership_id, delta, kind, redemption_id, outlet_id, created_by)
    values (mb.merchant_id, mb.id, -rw.points_cost, 'redeem', rid, p_outlet, auth.uid());
  return rid;
end $$;

-- Supabase grants execute on new functions to anon and authenticated by
-- default; only signed-in users may call the write paths.
do $$ declare f text; begin
  foreach f in array array['check_in(text)','quote_order(uuid,bigint,int)',
    'record_order(uuid,uuid,bigint,text,uuid,int,timestamptz)','redeem_reward(uuid,uuid,uuid)',
    'claim_customer()','join_merchant(text)','enrol_member(uuid,text,text)','create_merchant(text,text,char)',
    'ensure_membership(uuid,uuid,uuid)'] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon', f);
    end if;
    if f <> 'ensure_membership(uuid,uuid,uuid)' then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;
revoke update on notifications from authenticated;
grant update (read_at) on notifications to authenticated;
grant select on leaderboard_monthly to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on leaderboard_monthly from anon;
  end if;
end $$;
