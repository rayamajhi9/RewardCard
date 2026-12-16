-- Run with: npx supabase test db
-- Fixes from the Phase 2 security review (20261216160000_phase2_review_fixes.sql).
begin;
select plan(21);

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-000000000da1', 'rf-owner@example.test',   'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-000000000da2', 'rf-owner2@example.test',  'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-000000000da3', 'rf-om@example.test',      'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-000000000da4', 'rf-cashier@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-000000000db1', 'rf-other@example.test',   'authenticated', 'authenticated', now());

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (m uuid, other uuid, main uuid, lake uuid, other_outlet uuid, sita uuid);
grant select, insert, update on t to authenticated, anon;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000000db1');
update t set other = create_merchant('Other RF', 'rf-other', 'NPR');
update t set other_outlet = (select id from outlets where merchant_id = (select other from t));
select pg_temp.act_as('00000000-0000-0000-0000-000000000da1');
update t set m = create_merchant('Review Cafe', 'rf-cafe', 'NPR');
select activate_merchant(m) from t;
update t set main = (select id from outlets where merchant_id = (select m from t));
insert into outlets(merchant_id, name) select m, 'Lakeside' from t;
update t set lake = (select id from outlets where name = 'Lakeside' and merchant_id = (select m from t));
update merchants set contact_email = 'hello@rf.test', legal_name = 'Review Cafe Pvt Ltd' where id = (select m from t);
update t set sita = enrol_member(m, 'Sita', '9800000901');
reset role;
insert into staff(merchant_id, user_id, role, outlet_id)
  select m, '00000000-0000-0000-0000-000000000da2'::uuid, 'owner', null from t union all
  select m, '00000000-0000-0000-0000-000000000da3'::uuid, 'outlet_manager', lake from t union all
  select m, '00000000-0000-0000-0000-000000000da4'::uuid, 'cashier', lake from t;
set local role authenticated;

-- 1. record_order
select throws_ok($$ select record_order(m, sita, 10000, 'RF-1', other_outlet) from t $$,
  'That outlet is not at this shop.', 'record_order refuses another shop''s outlet');
select pg_temp.act_as('00000000-0000-0000-0000-000000000da4');
select throws_ok($$ select record_order(m, sita, 10000, 'RF-2') from t $$,
  'Only owners and admins can import or enter past bills.', 'a cashier can''t use record_order');

-- 2. backdating at the till
select throws_ok($$ select commit_sale(m, sita, 10000, 'RF-3', p_outlet => lake, p_ordered_at => now() - interval '3 days') from t $$,
  'Only owners and admins can record a bill more than a day back.', 'a cashier can''t backdate a bill by days');
select lives_ok($$ select commit_sale(m, sita, 10000, 'RF-4', p_outlet => lake, p_ordered_at => now() - interval '2 hours') from t $$,
  'a cashier can date a bill a few hours back');
select pg_temp.act_as('00000000-0000-0000-0000-000000000da1');
select lives_ok($$ select commit_sale(m, sita, 10000, 'RF-5', p_outlet => main, p_ordered_at => now() - interval '30 days') from t $$,
  'an owner can backdate a bill');

-- 4. outlet managers edit details only
select pg_temp.act_as('00000000-0000-0000-0000-000000000da3');
select lives_ok($$ update outlets set phone = '061-111111' where id = (select lake from t) $$, 'an outlet manager edits their outlet''s phone');
select throws_ok($$ update outlets set status = 'closed' where id = (select lake from t) $$, '42501', null,
  'an outlet manager can''t close their outlet');
select throws_ok($$ update outlets set checkin_code = 'MINE' where id = (select lake from t) $$, '42501', null,
  'an outlet manager can''t change the check-in code');

-- 6. outlet roles always get an outlet
select pg_temp.act_as('00000000-0000-0000-0000-000000000da1');
select throws_ok($$ select invite_staff(m, 'rf-new@example.test', 'cashier') from t $$,
  'Choose an outlet for this role.', 'with two outlets, an outlet role needs an outlet');
select lives_ok($$ select invite_staff(m, 'rf-new@example.test', 'cashier', lake) from t $$, 'with an outlet it works');

-- 5. staff rows only through the functions; owner rows locked
select is((select count(*)::int from staff where merchant_id = (select m from t)), 4, 'an owner still sees the shop''s staff');
-- RLS makes a direct delete affect no rows rather than raise, so check the row count
delete from staff where user_id = '00000000-0000-0000-0000-000000000da1';
select is((select count(*)::int from staff where merchant_id = (select m from t) and role = 'owner'), 2,
  'a direct delete of an owner row does nothing');
select lives_ok($$ select remove_staff((select id from staff where user_id = '00000000-0000-0000-0000-000000000da2')) $$,
  'one owner removes the other through remove_staff');
select throws_ok($$ select remove_staff((select id from staff where user_id = '00000000-0000-0000-0000-000000000da1')) $$,
  'A shop needs at least one owner.', 'but the last owner stays');

-- 7. private shop details
select is((select contact_email from merchant_private((select m from t))), 'hello@rf.test', 'an owner reads the contact email');
select pg_temp.act_as('00000000-0000-0000-0000-000000000da4');
select throws_ok($$ select * from merchant_private((select m from t)) $$, 'Only owners and admins can see these details.',
  'a cashier can''t');
set local role anon;
select throws_ok($$ select contact_email from merchants where slug = 'rf-cafe' $$, '42501', null,
  'the public can''t read a shop''s contact email');
select is((select name from merchants where slug = 'rf-cafe'), 'Review Cafe', 'but can still read its name');

-- 3. suspended shops
reset role;
update merchants set status = 'suspended' where id = (select m from t);
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000000da1');
select throws_ok($$ select record_order(m, sita, 10000, 'RF-9') from t $$,
  'This shop is suspended, so sales can''t be recorded.', 'a suspended shop can''t import bills');
select throws_ok($$ select use_voucher(m, 'NOPE') from t $$,
  'This shop is suspended, so vouchers can''t be used.', 'or use vouchers');
insert into rewards(merchant_id, name, points_cost) select m, 'Tea', 1 from t;
select throws_ok($$ select redeem_reward(sita, (select id from rewards where name = 'Tea')) from t $$,
  'This shop is suspended, so rewards can''t be claimed.', 'or claim rewards');

select * from finish();
rollback;
