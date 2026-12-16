-- Phase 3, task 1: currencies with ISO 4217 exponents, and money maths that
-- uses the shop's currency instead of assuming 2 decimals.
--
-- currencies(code, exponent, name); currency_unit(code) = 10^exponent minor
-- units per whole unit. The redeem rate keeps its meaning: points for 1 whole
-- unit of the shop's currency. For NPR (exponent 2) every result is unchanged.
-- create_merchant seeds the same whole-unit thresholds in any currency.
--
-- Rollback:
--   re-run the previous definitions of sale_points, sale_calc (20261216090000),
--   quote_order (20261216120000) and create_merchant (20261215000000);
--   alter table merchants drop constraint if exists merchants_currency_fk;
--   alter table outlets drop constraint if exists outlets_currency_fk;
--   alter table orders drop constraint if exists orders_currency_fk;
--   drop function if exists currency_unit(char);
--   drop table if exists currencies;

create table if not exists currencies (
  code      char(3) primary key check (code ~ '^[A-Z]{3}$'),
  exponent  smallint not null check (exponent between 0 and 4),
  name      text not null
);
insert into currencies(code, exponent, name) values
  ('NPR', 2, 'Nepalese rupee'), ('INR', 2, 'Indian rupee'), ('BDT', 2, 'Bangladeshi taka'),
  ('BTN', 2, 'Bhutanese ngultrum'), ('LKR', 2, 'Sri Lankan rupee'), ('PKR', 2, 'Pakistani rupee'),
  ('AED', 2, 'UAE dirham'), ('QAR', 2, 'Qatari riyal'), ('SAR', 2, 'Saudi riyal'),
  ('KWD', 3, 'Kuwaiti dinar'), ('OMR', 3, 'Omani rial'), ('BHD', 3, 'Bahraini dinar'),
  ('MYR', 2, 'Malaysian ringgit'), ('SGD', 2, 'Singapore dollar'), ('THB', 2, 'Thai baht'),
  ('JPY', 0, 'Japanese yen'), ('KRW', 0, 'South Korean won'), ('HKD', 2, 'Hong Kong dollar'),
  ('AUD', 2, 'Australian dollar'), ('NZD', 2, 'New Zealand dollar'), ('GBP', 2, 'British pound'),
  ('EUR', 2, 'Euro'), ('USD', 2, 'US dollar'), ('CAD', 2, 'Canadian dollar')
on conflict (code) do nothing;
alter table currencies enable row level security;
drop policy if exists currencies_read on currencies;
create policy currencies_read on currencies for select using (true);
-- no write policies: the list changes only by migration

create or replace function currency_unit(p_code char(3)) returns bigint
language sql stable set search_path = public as $$
  select (10::bigint ^ exponent)::bigint from currencies where code = upper(p_code)
$$;

-- every stored currency must be one we know (all existing rows are NPR)
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'merchants_currency_fk') then
    alter table merchants add constraint merchants_currency_fk foreign key (currency) references currencies(code) not valid;
    alter table merchants validate constraint merchants_currency_fk;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'outlets_currency_fk') then
    alter table outlets add constraint outlets_currency_fk foreign key (currency) references currencies(code) not valid;
    alter table outlets validate constraint outlets_currency_fk;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'orders_currency_fk') then
    alter table orders add constraint orders_currency_fk foreign key (currency) references currencies(code) not valid;
    alter table orders validate constraint orders_currency_fk;
  end if;
end $$;

create or replace function sale_points(mb memberships, p_rest bigint, p_redeem int, p_rate int, p_cost int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare unit bigint := (select currency_unit(currency) from merchants where id = mb.merchant_id); disc bigint; net bigint; earned jsonb; total int;
begin
  disc := least(p_rest, p_redeem::bigint * unit / p_rate);
  net := p_rest - disc;
  earned := sale_earn(mb, net);
  select coalesce(sum((v->>'points')::int), 0) into total from jsonb_each(earned) e(k, v);
  return jsonb_build_object('points_redeemed', p_redeem, 'points_discount_minor', disc, 'net_minor', net,
    'earned', earned, 'earned_total', total, 'pool', mb.points_balance + total - p_cost);
end $$;

create or replace function sale_calc(mb memberships, p_gross bigint, p_reward_disc bigint, p_cost int,
                                     p_req int, p_rate int, p_cap_pct int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare unit bigint := (select currency_unit(currency) from merchants where id = mb.merchant_id); rest bigint := greatest(0, p_gross - p_reward_disc); max_bill int; target int; redeem int;
        cur jsonb; nxt jsonb;
begin
  max_bill := floor(rest * p_rate / unit::numeric)::int;
  if p_cap_pct is not null then
    max_bill := least(max_bill, floor(p_gross * p_cap_pct / 100.0 * p_rate / unit::numeric)::int);
  end if;
  max_bill := (max_bill / p_rate) * p_rate;                -- whole currency units only
  target := (least(greatest(0, coalesce(p_req, 0)), max_bill) / p_rate) * p_rate;
  -- earn depends on the net and the net on the points spent: come down until
  -- the points fit the pool, then step back up while the next unit still fits
  redeem := target;
  for i in 1..4 loop
    cur := sale_points(mb, rest, redeem, p_rate, p_cost);
    exit when redeem <= greatest((cur->>'pool')::int, 0);
    redeem := (greatest((cur->>'pool')::int, 0) / p_rate) * p_rate;
  end loop;
  while redeem + p_rate <= target loop
    nxt := sale_points(mb, rest, redeem + p_rate, p_rate, p_cost);
    exit when redeem + p_rate > (nxt->>'pool')::int;
    redeem := redeem + p_rate;
    cur := nxt;
  end loop;
  return cur || jsonb_build_object('max_bill_points', max_bill);
end $$;

create or replace function quote_order(p_membership uuid, p_gross_minor bigint, p_redeem_points int default 0)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare unit bigint; mb memberships; rl earning_rules; ro earning_rules; rv earning_rules; rp earning_rules;
        rate int := 20;  -- prototype default: 20 pts = 1 currency unit
        max_bill int; pool int; redeem int; disc bigint; net bigint; earned jsonb; total int; i int;
begin
  select * into mb from memberships where id = p_membership;
  if not found then raise exception 'no such membership'; end if;
  select currency_unit(currency) into unit from merchants where id = mb.merchant_id;
  if not can(mb.merchant_id, 'sell') then raise exception 'You can''t record sales at this shop.'; end if;
  -- redeem rate: best of the three bases, judged before this order is paid
  rl := best_bracket(mb.merchant_id, 'lifetime_bracket', mb.lifetime_spend_minor);
  ro := best_bracket(mb.merchant_id, 'order_bracket', p_gross_minor);
  rv := best_bracket(mb.merchant_id, 'visit_bracket', mb.visit_count);
  select coalesce(min(x), 20) into rate from unnest(array[
    (rl.params->>'redeem_rate')::int, (ro.params->>'redeem_rate')::int, (rv.params->>'redeem_rate')::int]) x where x > 0;
  max_bill := floor(p_gross_minor * rate / unit::numeric);
  redeem := greatest(0, coalesce(p_redeem_points, 0));
  -- earn is judged on the net amount, so redeeming can drop a bracket: iterate twice like the prototype
  for i in 1..2 loop
    redeem := least(redeem, max_bill);
    disc := least(p_gross_minor, round(redeem * unit::numeric / rate)::bigint);  -- rounds like the prototype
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

create or replace function create_merchant(p_name text, p_slug text, p_currency char(3) default 'NPR')
returns uuid language plpgsql security definer set search_path = public as $$
declare m uuid; unit bigint;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  select currency_unit(code) into unit from currencies where code = upper(p_currency);
  if unit is null then raise exception 'Choose a currency from the list.'; end if;
  insert into merchants(name, slug, currency) values (trim(p_name), lower(trim(p_slug)), upper(p_currency)) returning id into m;
  insert into outlets(merchant_id, name) values (m, 'Main');
  insert into staff(merchant_id, user_id, role) values (m, auth.uid(), 'owner');
  insert into earning_rules(merchant_id, kind, params)
  select m, k, jsonb_build_object('min', case when k = 'visit_bracket' then mn else mn * unit / 100 end, 'points', pt, 'redeem_rate', rr) from (values
    ('lifetime_bracket', 0, 0, 25), ('lifetime_bracket', 10000, 10, 20), ('lifetime_bracket', 50000, 30, 15),
    ('lifetime_bracket', 100000, 60, 12), ('lifetime_bracket', 250000, 120, 10),
    ('order_bracket', 2500, 5, 22), ('order_bracket', 7500, 20, 20), ('order_bracket', 15000, 50, 18),
    ('order_bracket', 30000, 110, 15),
    ('visit_bracket', 1, 5, 25), ('visit_bracket', 5, 15, 20), ('visit_bracket', 10, 35, 15),
    ('visit_bracket', 20, 75, 10)) v(k, mn, pt, rr);
  return m;
end $$;
