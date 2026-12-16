-- Run with: npx supabase test db
-- Currencies with 0, 2 and 3 decimals (JPY, NPR, KWD) give the same results in
-- whole units: 1 point per 10 units paid, 20 points = 1 unit off.
begin;
select plan(25);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-000000000ec1', 'cur-owner@example.test', 'authenticated', 'authenticated');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

select is(currency_unit('NPR'), 100::bigint, 'NPR has 100 paisa to the rupee');
select is(currency_unit('JPY'), 1::bigint, 'JPY has no minor unit');
select is(currency_unit('KWD'), 1000::bigint, 'KWD has 1000 fils to the dinar');
select is(currency_unit('XXX'), null::bigint, 'an unknown currency has no unit');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000000ec1');
select throws_ok($$ select create_merchant('Nowhere', 'cur-nowhere', 'XXX') $$, 'Choose a currency from the list.',
  'a shop can''t use an unknown currency');
create temp table s (code char(3), m uuid, member uuid, unit bigint, ord uuid);
insert into s(code) values ('NPR'), ('JPY'), ('KWD');
update s set m = create_merchant('Cur ' || code, 'cur-' || lower(code), code);
select activate_merchant(m) from s;
reset role;
grant select, update on s to authenticated;
update s set unit = currency_unit(code);

-- default thresholds are the same whole-unit numbers in every currency
select is((select (params->>'min')::bigint from earning_rules r join s on s.m = r.merchant_id
            where s.code = 'JPY' and kind = 'order_bracket' order by (params->>'min')::bigint limit 1), 25::bigint,
  'a JPY shop''s first bill bracket starts at 25 yen');
select is((select (params->>'min')::bigint from earning_rules r join s on s.m = r.merchant_id
            where s.code = 'KWD' and kind = 'order_bracket' order by (params->>'min')::bigint limit 1), 25000::bigint,
  'a KWD shop''s starts at 25 dinar (25,000 fils)');
select is((select (params->>'min')::bigint from earning_rules r join s on s.m = r.merchant_id
            where s.code = 'NPR' and kind = 'order_bracket' order by (params->>'min')::bigint limit 1), 2500::bigint,
  'an NPR shop''s is unchanged at Rs 25');

-- simple rules: 1 point per 10 whole units, redeem rate 20 (no brackets)
delete from earning_rules where merchant_id in (select m from s);
insert into earning_rules(merchant_id, kind, params)
  select m, 'per_amount', jsonb_build_object('points', 1, 'per_minor', 10 * unit) from s;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000000ec1');
update s set member = enrol_member(m, 'Asha ' || code, case code when 'NPR' then '9800000951' when 'JPY' then '9800000952' else '9800000953' end);
reset role;
insert into points_ledger(merchant_id, membership_id, delta, kind, note)
  select m, member, 400, 'adjust', 'opening balance' from s;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000000ec1');

-- a bill of 1,000 whole units, redeeming 200 points = 10 units off
create temp table q as select code, unit, quote_sale(member, 1000 * unit, null, null, 200) q from s;
select is((select (q->>'points_discount_minor')::bigint from q where code = 'NPR'), 1000::bigint, 'NPR: 200 points take Rs 10 off');
select is((select (q->>'points_discount_minor')::bigint from q where code = 'JPY'), 10::bigint, 'JPY: 200 points take 10 yen off');
select is((select (q->>'points_discount_minor')::bigint from q where code = 'KWD'), 10000::bigint, 'KWD: 200 points take 10 dinar off');
select is((select count(distinct (q->>'earned_total')::int)::int from q), 1, 'every currency earns the same points');
select is((select (q->>'earned_total')::int from q where code = 'JPY'), 99, 'which is 99 (1 per 10 units of the 990 paid)');
select is((select count(distinct (q->>'max_points')::int)::int from q), 1, 'and allows the same most points on the bill');

-- partial whole units are never taken off: 30 points at 20 per unit is 1 unit
select is((select (quote_sale(member, 1000 * unit, null, null, 30)->>'points_redeemed')::int from s where code = 'JPY'), 20,
  'JPY: points are spent in steps of a whole yen');
select is((select (quote_sale(member, 1000 * unit, null, null, 30)->>'points_redeemed')::int from s where code = 'KWD'), 20,
  'KWD: points are spent in steps of a whole dinar');

-- commit and void
update s set ord = (commit_sale(m, member, 1000 * unit, 'CUR-1', null, null, 200)->>'order_id')::uuid;
select is((select net_minor from orders where id = (select ord from s where code = 'JPY')), 990::bigint, 'JPY: the bill nets 990 yen');
select is((select net_minor from orders where id = (select ord from s where code = 'KWD')), 990000::bigint, 'KWD: the bill nets 990,000 fils');
select is((select currency from orders where id = (select ord from s where code = 'KWD')), 'KWD', 'the order records its currency');
select is((select points_balance from memberships where id = (select member from s where code = 'JPY')), 299,
  'JPY: 400 - 200 + 99 = 299 points');
select lives_ok($$ select void_sale(ord) from s $$, 'each sale can be voided');
select is((select count(*)::int from memberships where id in (select member from s) and points_balance = 400), 3,
  'a void puts every balance back exactly');

-- the old CSV/back-office path uses the same units
select is((select (quote_order(member, 1000 * unit, 200)->>'discount_minor')::bigint from s where code = 'JPY'), 10::bigint,
  'quote_order: 200 points take 10 yen off');
select is((select (quote_order(member, 1000 * unit, 200)->>'discount_minor')::bigint from s where code = 'KWD'), 10000::bigint,
  'quote_order: and 10 dinar off');

-- the currency can't change afterwards
select throws_ok($$ update merchants set currency = 'USD' where id = (select m from s where code = 'JPY') $$, '42501', null,
  'a shop''s currency is fixed');

select * from finish();
rollback;
