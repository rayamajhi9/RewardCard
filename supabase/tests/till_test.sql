-- Run with: npx supabase test db
-- The fast till: quote_sale / commit_sale / void_sale. Simple rules so the
-- numbers can be checked by hand: 1 point per Rs 10 paid, 20 points = Rs 1.
begin;
select plan(33);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a2', 'till-owner@example.test', 'authenticated', 'authenticated');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select create_merchant('Till Cafe', 'till-cafe', 'NPR');
reset role;

create temp table t (merchant uuid, sita uuid, ram uuid, hari uuid, latte uuid, cake uuid, hundred uuid);
insert into t(merchant) select id from merchants where slug = 'till-cafe';
grant select, update on t to authenticated;
delete from earning_rules where merchant_id = (select merchant from t);
insert into earning_rules(merchant_id, kind, params)
  select merchant, 'per_amount', '{"points":1,"per_minor":1000}' from t;
insert into rewards(merchant_id, name, kind, value, points_cost)
  select merchant, 'Free Latte', 'item', 25000, 200 from t union all
  select merchant, 'Free cake', 'item', 18000, 300 from t union all
  select merchant, 'Rs 100 off', 'amount_off', 10000, 500 from t;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
update t set sita = enrol_member(merchant, 'Sita', '9800000001'),
             ram  = enrol_member(merchant, 'Ram', '9800000002'),
             hari = enrol_member(merchant, 'Hari', '9800000003');
reset role;
insert into points_ledger(merchant_id, membership_id, delta, kind, note)
  select merchant, sita, 400, 'adjust', 'opening balance' from t union all
  select merchant, ram, 250, 'adjust', 'opening balance' from t union all
  select merchant, hari, 180, 'adjust', 'opening balance' from t;
update t set latte = (select id from rewards where name = 'Free Latte'),
             cake = (select id from rewards where name = 'Free cake'),
             hundred = (select id from rewards where name = 'Rs 100 off');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');

-- 1. nothing redeemed: Rs 500 earns 50
create temp table q1 as select quote_sale(sita, 50000) q from t;
select is((select (q->>'net_minor')::int from q1), 50000, 'no redemption: pays the full Rs 500');
select is((select (q->>'earned_total')::int from q1), 50, 'and earns 50 points');
select is((select (q->>'points_after')::int from q1), 450, 'balance after is 450');
select is((select r->>'status' from q1, jsonb_array_elements(q->'rewards') r where r->>'name' = 'Free Latte'),
          'available', 'Free Latte is available');
select is((select r->>'status' from q1, jsonb_array_elements(q->'rewards') r where r->>'name' = 'Rs 100 off'),
          'locked', 'Rs 100 off is locked');
select is((select (r->>'needs')::int from q1, jsonb_array_elements(q->'rewards') r where r->>'name' = 'Rs 100 off'),
          60, 'and needs 60 more (400 + 40 earned on Rs 400 - 500)');

-- 2. reward only
select is((select (quote_sale(sita, 50000, latte)->>'net_minor')::int from t), 25000,
          'Free Latte takes its Rs 250 price off');
select is((select (quote_sale(sita, 50000, latte)->>'points_after')::int from t), 225,
          'and leaves 400 + 25 - 200 = 225 points');

-- 3. reward plus Max points: 220 points (Rs 11) is the most the pool allows
create temp table q3 as select quote_sale(sita, 50000, latte, null, 2147483647) q from t;
select is((select (q->>'points_redeemed')::int from q3), 220, 'Max after the reward is 220 points');
select is((select (q->>'points_discount_minor')::int from q3), 1100, 'worth Rs 11');
select is((select (q->>'net_minor')::int from q3), 23900, 'pays Rs 239');
select is((select (q->>'earned_total')::int from q3), 23, 'earns 23 on the Rs 239 paid');
select is((select (q->>'points_after')::int from q3), 3, 'and keeps 3 points');
select is((select (quote_sale(sita, 50000, latte, null, 230)->>'points_redeemed')::int from t), 220,
          'points are spent in whole rupees: 230 becomes 220');

-- 4. not enough points
select throws_ok($$ select quote_sale(sita, 50000, hundred) from t $$, 'Not enough points for this reward.',
                 'a reward the customer cannot afford is refused');

-- 5. a bill smaller than the reward: the discount stops at the bill
select is((select (quote_sale(sita, 8000, latte)->>'net_minor')::int from t), 0, 'Rs 80 bill with Free Latte pays 0');
select is((select (quote_sale(sita, 8000, latte)->>'value_lost_minor')::int from t), 17000,
          'and says Rs 170 of the reward is lost');

-- 6. points earned on this bill can unlock a reward on this bill
select is((select (r->>'unlocked_by_visit')::boolean
             from t, jsonb_array_elements(quote_sale(hari, 50000)->'rewards') r where r->>'name' = 'Free Latte'),
          true, '180 points + 25 earned with the latte = enough for it on this bill');

-- 7. commit, with the hash from the quote staff saw
create temp table c1 as
  select commit_sale(merchant, sita, 50000, 'BILL-1', latte, null, 220, (select q->>'quote_hash' from q3)) c from t;
select is((select points_balance from memberships where id = (select sita from t)), 3, 'commit leaves 3 points');
select is((select net_minor::int from orders where external_ref = 'BILL-1'), 23900, 'the order records Rs 239 paid');
select is((select reward_discount_minor::int + points_discount_minor::int from orders where external_ref = 'BILL-1'),
          26100, 'and both discounts');
select is((select count(*)::int from redemptions where order_id = (select (c->>'order_id')::uuid from c1)), 2,
          'one redemption for the reward and one for the points');

-- 8. a double tap changes nothing
select is((select (commit_sale(merchant, sita, 50000, 'BILL-1', latte, null, 220)->>'duplicate')::boolean from t),
          true, 'the same bill number again is reported as a duplicate');
select is((select count(*)::int from orders where external_ref = 'BILL-1'), 1, 'and not recorded twice');

-- 9. a stale screen is refused
select throws_ok($$ select commit_sale(merchant, sita, 50000, 'BILL-2', null, null, 0, (select q->>'quote_hash' from q1)) from t $$,
                 'stale_quote', 'a quote worked out before the balance changed is refused');

-- 10. a voucher the customer claimed earlier: no points taken again
create temp table v as select redeem_reward(ram, latte) id from t;
create temp table c2 as select commit_sale(merchant, ram, 50000, 'BILL-3', null, (select id from v), 0) c from t;
select is((select points_balance from memberships where id = (select ram from t)), 75,
          'voucher bill: 250 - 200 at claim + 25 earned on Rs 250 = 75');
select is((select status from redemptions where id = (select id from v)), 'fulfilled', 'the voucher is used');

-- 11. void gives everything back
select lives_ok($$ select void_sale((select (c->>'order_id')::uuid from c2)) $$, 'the owner voids the voucher bill');
select is((select status from redemptions where id = (select id from v)), 'available', 'the voucher can be used again');
select is((select points_balance from memberships where id = (select ram from t)), 50, 'the 25 earned are taken back');
select lives_ok($$ select void_sale((select (c->>'order_id')::uuid from c1)) $$, 'the owner voids the first bill');
select is((select points_balance from memberships where id = (select sita from t)), 400, 'Sita is back to 400 points');
select is((select visit_count from memberships where id = (select sita from t)), 0, 'and no visit counted');

select * from finish();
rollback;
