-- Run with: npx supabase test db
-- Phase 5 task 4: outlet check-in QR (/c/<code>).
begin;
select plan(17);

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000c1a01', 'ci-owner@example.test',   'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000c1a02', 'ci-cashier@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000c1a03', 'ci-asha@example.test',    'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000c1a04', 'ci-owner-b@example.test', 'authenticated', 'authenticated', now());

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (a uuid, b uuid, oa uuid, ob uuid, code text, code_b text, fresh text);
grant select, update on t to authenticated, anon;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000c1a01');
update t set a = create_merchant('Check Momo', 'ci-momo', 'NPR');
select pg_temp.act_as('00000000-0000-0000-0000-0000000c1a04');
update t set b = create_merchant('Check Tea', 'ci-tea', 'NPR');
reset role;
update merchants set status = 'active' where id = (select a from t);
update t set oa = (select id from outlets where merchant_id = t.a limit 1), ob = (select id from outlets where merchant_id = t.b limit 1);
update outlets set active = true, status = 'active' where id in (select oa from t union select ob from t);
update t set code = (select checkin_code from outlets where id = t.oa), code_b = (select checkin_code from outlets where id = t.ob);
insert into staff (merchant_id, user_id, role) select a, '00000000-0000-0000-0000-0000000c1a02', 'cashier' from t;
insert into earning_rules (merchant_id, kind, params) select a, 'checkin', '{"points": 5}' from t;

select ok((select code ~ '^[A-HJ-NP-Z2-9]{10}$' from t), 'a new outlet gets a 10-character code that fits in a link');
select is((select count(*) from outlets where checkin_code !~ '^[A-HJ-NP-Z2-9]{10}$' and checkin_code not like 'GATE-%'), 0::bigint,
          'every outlet has a link-safe code');

-- the page a visitor sees
set local role anon;
select is(checkin_place((select code from t))->>'slug', 'ci-momo', 'a visitor sees which shop the poster is for');
select is(checkin_place(lower((select code from t)))->>'outlet', 'Main',
          'and which outlet, whatever the case');
select is(checkin_place((select code_b from t)), null, 'a shop that isn''t active shows nothing');
select is(checkin_place('NOPE'), null, 'an unknown code shows nothing');
select throws_ok($$ select check_in((select code from t)) $$, '42501', null, 'visitors can''t check in');

-- a customer checks in
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000c1a03');
select is((select points_earned from check_in((select code from t))), 5, 'the first check-in of the day earns the rule''s points');
select is((select count(*) from memberships where merchant_id = (select a from t)), 1::bigint, 'and joins the shop');
select is((select already_today from check_in((select code from t))), true, 'a second check-in the same day is noted');
reset role;
select is((select points_balance from memberships where merchant_id = (select a from t)), 5, 'and earns nothing more');
select is((select count(*) from points_ledger where merchant_id = (select a from t) and kind = 'earn_checkin' and outlet_id = (select oa from t)
           and checkin_id is not null and rule_id is not null), 1::bigint, 'the points are traceable to the outlet, check-in and rule');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000c1a03');
select throws_ok($$ select check_in((select code_b from t)) $$, null, 'This shop isn''t open for check-ins.', 'a shop that isn''t active refuses');

-- staff can't collect points at their own shop
select pg_temp.act_as('00000000-0000-0000-0000-0000000c1a02');
select throws_ok($$ select check_in((select code from t)) $$, null, 'You work at this shop, so you can''t check in here with this account.',
                 'staff can''t check in at their own shop');

-- replacing a poster's code
select throws_ok($$ select new_checkin_code((select oa from t)) $$, '42501', null, 'a cashier can''t replace the code');
select pg_temp.act_as('00000000-0000-0000-0000-0000000c1a04');
select throws_ok($$ select new_checkin_code((select oa from t)) $$, '42501', null, 'another shop''s owner can''t replace it');
select pg_temp.act_as('00000000-0000-0000-0000-0000000c1a01');
update t set fresh = new_checkin_code((select oa from t));
select is(checkin_place((select code from t)), null, 'after the owner replaces it, the old poster stops working');

select * from finish();
rollback;
