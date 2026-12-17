-- Run with: npx supabase test db
-- Phase 2 gate: two merchants, every staff role, and their customers.
-- Nobody at Shop A can read or change Shop B's private rows, directly or
-- through a database function, and roles inside a shop are enforced by the
-- database, not only by the app.
begin;
select plan(50);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000aa01', 'a-owner@example.test',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000aa02', 'a-manager@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000aa03', 'a-cashier@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000bb01', 'b-owner@example.test',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000cc01', 'a-member@example.test',  'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000cc02', 'b-member@example.test',  'authenticated', 'authenticated');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

create temp table ids (a uuid, b uuid, a_member uuid, b_member uuid, b_reward uuid, b_order uuid,
                       b_voucher uuid, b_code text, b_outlet uuid, b_rule uuid);
grant select, update on ids to authenticated;
insert into ids default values;

-- ------------------------------------------------------------ setup
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000aa01');
update ids set a = create_merchant('Shop A', 'iso-shop-a', 'NPR');
-- staff rows are written by the staff functions; tests seed them directly as the superuser
reset role;
insert into staff(merchant_id, user_id, role)
  select a, '00000000-0000-0000-0000-00000000aa02'::uuid, 'admin' from ids union all
  select a, '00000000-0000-0000-0000-00000000aa03'::uuid, 'cashier' from ids;
set local role authenticated;
update ids set a_member = enrol_member(a, 'Asha', 'a-member@example.test');

select pg_temp.act_as('00000000-0000-0000-0000-00000000bb01');
update ids set b = create_merchant('Shop B', 'iso-shop-b', 'NPR');
update ids set b_member = enrol_member(b, 'Bina', 'b-member@example.test');
insert into rewards(merchant_id, name, kind, value, points_cost)
  select b, 'B coffee', 'item', 20000, 10 from ids;
update ids set b_reward = (select id from rewards where name = 'B coffee'),
               b_outlet = (select id from outlets where merchant_id = (select b from ids)),
               b_rule = (select id from earning_rules where merchant_id = (select b from ids) limit 1);
update ids set b_order = (select (commit_sale(b, b_member, 50000, 'B-1')->>'order_id')::uuid from ids);
update ids set b_voucher = redeem_reward(b_member, b_reward);
update ids set b_code = (select claim_code from redemptions where id = (select b_voucher from ids));
insert into offers(merchant_id, title, starts_at, ends_at)
  select b, 'B offer', now(), now() + interval '1 day' from ids;

-- every private row of Shop B the current user can see
create function pg_temp.b_private_rows() returns int language sql as $$
  select ((select count(*) from outlets where merchant_id = (select b from ids))
        + (select count(*) from staff where merchant_id = (select b from ids))
        + (select count(*) from memberships where merchant_id = (select b from ids))
        + (select count(*) from customers c where exists
             (select 1 from memberships m where m.customer_id = c.id and m.merchant_id = (select b from ids))
             and c.id is distinct from my_customer_id())
        + (select count(*) from orders where merchant_id = (select b from ids))
        + (select count(*) from redemptions where merchant_id = (select b from ids))
        + (select count(*) from points_ledger where merchant_id = (select b from ids))
        + (select count(*) from notifications where merchant_id = (select b from ids))
        + (select count(*) from checkins where merchant_id = (select b from ids))
        + (select count(*) from campaigns where merchant_id = (select b from ids))
        + (select count(*) from messages where merchant_id = (select b from ids))
        + (select count(*) from outlet_balances ob join memberships m on m.id = ob.membership_id
             where m.merchant_id = (select b from ids)))::int
$$;

-- sanity: Shop B's owner does see its own rows
select ok(pg_temp.b_private_rows() > 5, 'Shop B owner sees Shop B''s own private rows');

-- ------------------------------------------------------------ reads across tenants
select pg_temp.act_as('00000000-0000-0000-0000-00000000aa01');
select is(pg_temp.b_private_rows(), 0, 'Shop A owner sees no private row of Shop B');
select pg_temp.act_as('00000000-0000-0000-0000-00000000aa02');
select is(pg_temp.b_private_rows(), 0, 'Shop A admin sees no private row of Shop B');
select pg_temp.act_as('00000000-0000-0000-0000-00000000aa03');
select is(pg_temp.b_private_rows(), 0, 'Shop A cashier sees no private row of Shop B');
select pg_temp.act_as('00000000-0000-0000-0000-00000000cc01');
select lives_ok($$ select claim_customer() $$, 'Shop A member signs in');
select is(pg_temp.b_private_rows(), 0, 'Shop A member sees no private row of Shop B');
select is((select count(*)::int from memberships), 1, 'Shop A member sees only their own card');
select pg_temp.act_as('00000000-0000-0000-0000-00000000cc02');
select lives_ok($$ select claim_customer() $$, 'Shop B member signs in');
select is((select count(*)::int from points_ledger), (select count(*)::int from points_ledger
  where membership_id = (select b_member from ids)), 'Shop B member sees only their own points history');
select is((select count(*)::int from staff), 0, 'a member sees no staff rows');

-- ------------------------------------------------------------ direct writes across tenants
select pg_temp.act_as('00000000-0000-0000-0000-00000000aa01');
select throws_ok($$ insert into rewards(merchant_id, name, points_cost) select b, 'X', 1 from ids $$,
  '42501', null, 'Shop A owner cannot add a reward to Shop B');
select throws_ok($$ insert into earning_rules(merchant_id, kind, params) select b, 'signup', '{"points":999}' from ids $$,
  '42501', null, 'Shop A owner cannot add a rule to Shop B');
select throws_ok($$ insert into outlets(merchant_id, name) select b, 'X' from ids $$,
  '42501', null, 'Shop A owner cannot add an outlet to Shop B');
select throws_ok($$ insert into staff(merchant_id, user_id, role) select b, '00000000-0000-0000-0000-00000000aa01'::uuid, 'owner' from ids $$,
  '42501', null, 'Shop A owner cannot make themselves staff of Shop B');
select throws_ok($$ insert into offers(merchant_id, title, starts_at, ends_at) select b, 'X', now(), now() + interval '1 day' from ids $$,
  '42501', null, 'Shop A owner cannot post an offer for Shop B');
update rewards set points_cost = 1 where merchant_id = (select b from ids);
update earning_rules set params = '{"points":999}' where merchant_id = (select b from ids);
update merchants set name = 'Hacked' where id = (select b from ids);
update outlets set name = 'Hacked' where merchant_id = (select b from ids);
delete from earning_rules where merchant_id = (select b from ids);
delete from outlets where merchant_id = (select b from ids);
delete from rewards where merchant_id = (select b from ids);
delete from offers where merchant_id = (select b from ids);
delete from staff where merchant_id = (select b from ids);
select pg_temp.act_as('00000000-0000-0000-0000-00000000bb01');
select is((select points_cost from rewards where id = (select b_reward from ids)), 10, 'Shop B''s reward price is unchanged');
select is((select count(*)::int from earning_rules where merchant_id = (select b from ids) and params->>'points' = '999'), 0,
  'Shop B''s rules are unchanged');
select is((select name from merchants where id = (select b from ids)), 'Shop B', 'Shop B''s name is unchanged');
select is((select name from outlets where id = (select b_outlet from ids)), 'Main', 'Shop B''s outlet is unchanged');
select is((select count(*)::int from earning_rules where merchant_id = (select b from ids)), 13, 'Shop B''s rules were not deleted');
select is((select count(*)::int from outlets where merchant_id = (select b from ids)), 1, 'Shop B''s outlet was not deleted');
select is((select count(*)::int from rewards where merchant_id = (select b from ids)), 1, 'Shop B''s reward was not deleted');
select is((select count(*)::int from offers where merchant_id = (select b from ids)), 1, 'Shop B''s offer was not deleted');
select is((select count(*)::int from staff where merchant_id = (select b from ids)), 1, 'Shop B''s staff were not removed');

-- ------------------------------------------------------------ functions across tenants
select pg_temp.act_as('00000000-0000-0000-0000-00000000aa01');
select throws_ok($$ select quote_sale(b_member, 10000) from ids $$, null, 'Shop A cannot quote a sale for a Shop B member');
select throws_ok($$ select commit_sale(b, b_member, 10000, 'X-1') from ids $$, null, 'Shop A cannot record a sale at Shop B');
select throws_ok($$ select commit_sale(a, b_member, 10000, 'X-2') from ids $$, null,
  'Shop A cannot record its own sale against a Shop B member');
select throws_ok($$ select void_sale(b_order) from ids $$, null, 'Shop A cannot void a Shop B bill');
select throws_ok($$ select record_order(b, b_member, 10000, 'X-3') from ids $$, null, 'Shop A cannot import an order into Shop B');
select throws_ok($$ select use_voucher(b, b_code) from ids $$, null, 'Shop A cannot use a Shop B voucher');
select throws_ok($$ select use_voucher(a, b_code) from ids $$, 'No voucher with that code.',
  'a Shop B voucher code is not found at Shop A');
select is((select till_find_voucher(a, b_code) from ids), null::jsonb, 'Shop A till cannot look up a Shop B voucher');
select throws_ok($$ select till_find_voucher(b, b_code) from ids $$, null, 'Shop A cannot search Shop B''s vouchers');
select throws_ok($$ select cancel_voucher(b_voucher) from ids $$, null, 'Shop A cannot cancel a Shop B voucher');
select throws_ok($$ select redeem_reward(b_member, b_reward) from ids $$, null, 'Shop A cannot spend a Shop B member''s points');
select throws_ok($$ select enrol_member(b, 'X', 'x@example.test') from ids $$, null, 'Shop A cannot enrol members into Shop B');
select throws_ok($$ select quote_order(b_member, 10000) from ids $$, null, 'Shop A cannot use the legacy quote on Shop B');
select pg_temp.act_as('00000000-0000-0000-0000-00000000cc01');
select throws_ok($$ select redeem_reward(b_member, b_reward) from ids $$, null, 'a Shop A member cannot spend a Shop B member''s points');
select throws_ok($$ select cancel_voucher(b_voucher) from ids $$, null, 'a Shop A member cannot cancel a Shop B member''s voucher');
select throws_ok($$ select * from leaderboard('iso-shop-b') $$, null, 'a Shop A member cannot see Shop B''s leaderboard');
select pg_temp.act_as('00000000-0000-0000-0000-00000000bb01');
select is((select status from redemptions where id = (select b_voucher from ids)), 'available', 'Shop B''s voucher is still unused');
select is((select count(*)::int from orders where merchant_id = (select b from ids)), 1, 'Shop B still has exactly its one bill');

-- ------------------------------------------------------------ roles inside one shop
select pg_temp.act_as('00000000-0000-0000-0000-00000000aa03');
with d as (delete from earning_rules where merchant_id = (select a from ids) returning 1)
  select is((select count(*)::int from d), 0, 'a cashier cannot delete earning rules');
with d as (delete from outlets where merchant_id = (select a from ids) returning 1)
  select is((select count(*)::int from d), 0, 'a cashier cannot delete outlets');
select throws_ok($$ insert into earning_rules(merchant_id, kind, params) select a, 'signup', '{"points":5}' from ids $$,
  '42501', null, 'a cashier cannot add earning rules');
select throws_ok($$ insert into rewards(merchant_id, name, points_cost) select a, 'X', 1 from ids $$,
  '42501', null, 'a cashier cannot add rewards');
select throws_ok($$ insert into staff(merchant_id, user_id, role) select a, '00000000-0000-0000-0000-00000000cc01'::uuid, 'owner' from ids $$,
  '42501', null, 'a cashier cannot add staff');
select pg_temp.act_as('00000000-0000-0000-0000-00000000aa02');
select lives_ok($$ insert into earning_rules(merchant_id, kind, params) select a, 'signup', '{"points":5}' from ids $$,
  'an admin can add earning rules');
select pg_temp.act_as('00000000-0000-0000-0000-00000000aa01');
select throws_ok($$ update merchants set plan = 'plus' where id = (select a from ids) $$, null,
  'an owner cannot change their own subscription plan');
select lives_ok($$ update merchants set name = 'Shop A Cafe' where id = (select a from ids) $$, 'an owner can rename their shop');

select * from finish();
rollback;
