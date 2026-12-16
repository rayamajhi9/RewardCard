-- Run with: npx supabase test db
-- The five staff roles and outlet scoping (Phase 2 permission matrix).
begin;
select plan(35);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000007a1', 'r-owner@example.test',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000007a2', 'r-admin@example.test',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000007a3', 'r-om@example.test',      'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000007a4', 'r-cashier@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000007a5', 'r-staff@example.test',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000007b1', 'r-other@example.test',   'authenticated', 'authenticated');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (m uuid, main uuid, north uuid, other uuid, other_outlet uuid, sita uuid, ram uuid,
                     main_bill uuid, north_bill uuid, reward uuid);
grant select, insert, update on t to authenticated;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000007b1');
update t set other = create_merchant('Other Roles', 'roles-other', 'NPR');
update t set other_outlet = (select id from outlets where merchant_id = (select other from t));

select pg_temp.act_as('00000000-0000-0000-0000-0000000007a1');
update t set m = create_merchant('Roles Cafe', 'roles-cafe', 'NPR');
update t set main = (select id from outlets where merchant_id = (select m from t));
update t set sita = enrol_member(m, 'Sita', '9800000101'), ram = enrol_member(m, 'Ram', '9800000102');

-- one outlet: a sale is stamped with it even when the till sends none
update t set main_bill = (select (commit_sale(m, sita, 50000, 'R-1')->>'order_id')::uuid from t);
select is((select outlet_id from orders where id = (select main_bill from t)), (select main from t),
  'with one outlet, a sale records that outlet');

insert into outlets(merchant_id, name) select m, 'North' from t;
update t set north = (select id from outlets where name = 'North' and merchant_id = (select m from t));
-- staff rows are written by the staff functions; tests seed them directly as the superuser
reset role;
insert into staff(merchant_id, user_id, role, outlet_id)
  select m, '00000000-0000-0000-0000-0000000007a2'::uuid, 'admin', null from t union all
  select m, '00000000-0000-0000-0000-0000000007a3'::uuid, 'outlet_manager', north from t union all
  select m, '00000000-0000-0000-0000-0000000007a4'::uuid, 'cashier', north from t union all
  select m, '00000000-0000-0000-0000-0000000007a5'::uuid, 'staff', null from t;
set local role authenticated;
select throws_ok($$ insert into staff(merchant_id, user_id, role, outlet_id)
  select m, '00000000-0000-0000-0000-0000000007b1'::uuid, 'cashier', other_outlet from t $$,
  'That outlet belongs to another shop.', 'staff can''t be tied to another shop''s outlet');
reset role;
select throws_ok($$ insert into staff(merchant_id, user_id, role) select m, '00000000-0000-0000-0000-0000000007b1'::uuid, 'manager' from t $$,
  '23514', null, 'the old "manager" role no longer exists');
set local role authenticated;
select throws_ok($$ select commit_sale(m, ram, 10000, 'R-2') from t $$, 'Choose the outlet for this sale.',
  'with two outlets, the owner must say which outlet');

-- ------------------------------------------------------------ plain staff
select pg_temp.act_as('00000000-0000-0000-0000-0000000007a5');
select is((select count(*)::int from search_members((select m from t))), 2, 'staff can look up customers');
select lives_ok($$ select enrol_member(m, 'Hari', '9800000103') from t $$, 'staff can enrol a customer');
select throws_ok($$ select quote_sale(sita, 10000) from t $$, null, 'staff cannot quote a sale');
select throws_ok($$ select commit_sale(m, sita, 10000, 'R-3', null, null, 0, null, main) from t $$, null, 'staff cannot record a sale');
select is((select count(*)::int from orders), 0, 'staff see no bills');
select throws_ok($$ select merchant_kpis(m) from t $$, null, 'staff cannot see the shop''s totals');

-- ------------------------------------------------------------ cashier tied to North
select pg_temp.act_as('00000000-0000-0000-0000-0000000007a4');
update t set north_bill = (select (commit_sale(m, ram, 20000, 'R-4')->>'order_id')::uuid from t);
select is((select outlet_id from orders where id = (select north_bill from t)), (select north from t),
  'a North cashier''s sale is recorded at North without picking it');
select throws_ok($$ select commit_sale(m, sita, 10000, 'R-5', null, null, 0, null, main) from t $$,
  'You can''t record sales at this outlet.', 'a North cashier cannot record a sale at Main');
select is((select count(*)::int from orders), 1, 'a North cashier sees only North''s bills');
select throws_ok($$ select void_sale(north_bill) from t $$, null, 'a cashier cannot void a bill');
select throws_ok($$ insert into rewards(merchant_id, name, points_cost) select m, 'X', 1 from t $$, '42501', null,
  'a cashier cannot add rewards');
select lives_ok($$ select merchant_kpis(m) from t $$, 'a cashier can see the totals');

-- ------------------------------------------------------------ outlet manager of North
select pg_temp.act_as('00000000-0000-0000-0000-0000000007a3');
select throws_ok($$ select void_sale(main_bill) from t $$, null, 'a North manager cannot void a Main bill');
select lives_ok($$ select void_sale(north_bill) from t $$, 'a North manager can void a North bill');
select throws_ok($$ insert into earning_rules(merchant_id, kind, params) select m, 'signup', '{"points":5}' from t $$, '42501', null,
  'an outlet manager cannot change earning rules');
select throws_ok($$ insert into outlets(merchant_id, name) select m, 'South' from t $$, '42501', null,
  'an outlet manager cannot add outlets');

-- ------------------------------------------------------------ admin
select pg_temp.act_as('00000000-0000-0000-0000-0000000007a2');
select lives_ok($$ insert into rewards(merchant_id, name, points_cost) select m, 'Admin coffee', 5 from t $$, 'an admin can add rewards');
update t set reward = (select id from rewards where name = 'Admin coffee');
select lives_ok($$ insert into outlets(merchant_id, name) select m, 'South' from t $$, 'an admin can add outlets');
select is((select count(*)::int from orders), 2, 'an admin sees every outlet''s bills');
select lives_ok($$ select void_sale(main_bill) from t $$, 'an admin can void a Main bill');
select throws_ok($$ insert into staff(merchant_id, user_id, role) select m, '00000000-0000-0000-0000-0000000007b1'::uuid, 'owner' from t $$,
  '42501', null, 'an admin cannot add an owner');
select throws_ok($$ update merchants set plan = 'plus' where id = (select m from t) $$, '42501', null, 'an admin cannot change the plan');
select lives_ok($$ select commit_sale(m, sita, 30000, 'R-6', null, null, 0, null, north) from t $$, 'an admin can sell at any outlet');

-- ------------------------------------------------------------ vouchers
select pg_temp.act_as('00000000-0000-0000-0000-0000000007a4');
select lives_ok($$ select redeem_reward(sita, reward) from t $$, 'a cashier can claim a reward for a customer');
select throws_ok($$ select cancel_voucher((select id from redemptions where reward_id = (select reward from t))) $$, null,
  'a cashier cannot cancel a voucher');
select pg_temp.act_as('00000000-0000-0000-0000-0000000007a3');
select lives_ok($$ select cancel_voucher((select id from redemptions where reward_id = (select reward from t))) $$,
  'an outlet manager can cancel a voucher');
select pg_temp.act_as('00000000-0000-0000-0000-0000000007a5');
select throws_ok($$ select use_voucher(m, 'ABCDEF12') from t $$, null, 'staff cannot use vouchers');

-- ------------------------------------------------------------ helpers
select pg_temp.act_as('00000000-0000-0000-0000-0000000007a4');
select is((select staff_role(m) from t), 'cashier', 'staff_role reports the caller''s role');
select is((select staff_outlet(m) from t), (select north from t), 'staff_outlet reports the caller''s outlet');
select pg_temp.act_as('00000000-0000-0000-0000-0000000007b1');
select is((select can(m, 'members') from t), false, 'someone from another shop has no permissions here');
select is((select count(*)::int from orders where merchant_id = (select m from t)), 0, 'and sees none of its bills');

select * from finish();
rollback;
