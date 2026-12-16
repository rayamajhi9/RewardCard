-- Run with: npx supabase test db
-- Phase 4 task 2: plan limits are enforced in the database, for every path.
begin;
select plan(24);

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000b1d01', 'pl-owner@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000b1d02', 'pl-cashier@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000b1d03', 'pl-late@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000b1d04', 'pl-customer@example.test', 'authenticated', 'authenticated', now());

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (m uuid, a uuid, b uuid, c uuid, d uuid);
grant select, update on t to authenticated;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1d01');
update t set m = create_merchant('Limits Cafe', 'pl-cafe', 'NPR');

-- put the shop on Free, open it, and shrink the member limit so the test stays small
reset role;
update merchants set status = 'active' where id = (select m from t);
update subscriptions set plan = 'free', status = 'free', period_end = null where merchant_id = (select m from t);
update plans set max_members = 3 where code = 'free';
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1d01');

-- outlets: Free allows 1, and create_merchant made it
select is((entitlements((select m from t))->>'plan'), 'free', 'the shop is on Free');
select throws_ok($$ insert into outlets (merchant_id, name) select m, 'Lakeside' from t $$, 'P0001',
  'Your Free plan allows 1 outlet. Upgrade on the Billing page to add more.', 'a second outlet is refused on Free');

-- staff: owner + 1 = 2
select lives_ok($$ select invite_staff(m, 'pl-cashier@example.test', 'cashier') from t $$, 'the first invite fits');
select is((entitlements((select m from t))->'usage'->>'staff')::int, 2, 'an open invite counts as staff');
select throws_ok($$ select invite_staff(m, 'pl-late@example.test', 'cashier') from t $$, 'P0001',
  'Your Free plan allows 2 staff members. Upgrade on the Billing page to add more.', 'a third staff invite is refused');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1d02');
select is(accept_invites(), 1, 'the invited cashier can still join');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1d01');
reset role;
select throws_ok($$ insert into staff (merchant_id, user_id, role) select m, '00000000-0000-0000-0000-0000000b1d03', 'cashier' from t $$,
  'P0001', null, 'the limit holds even for direct database inserts');
set local role authenticated;

-- members: N-1, N, N+1
select lives_ok($$ select enrol_member(m, 'One', '9800000711') from t $$, 'member 1 fits');
select lives_ok($$ select enrol_member(m, 'Two', '9800000712') from t $$, 'member 2 fits');
update t set a = enrol_member(m, 'Three', '9800000713');
select is((entitlements((select m from t))->'usage'->>'members')::int, 3, 'member 3 fits: the shop is at its limit');
select throws_ok($$ select enrol_member(m, 'Four', '9800000714') from t $$, 'P0001',
  'Your Free plan allows 3 members. Upgrade on the Billing page to add more.', 'member 4 is refused for staff');
select lives_ok($$ select enrol_member(m, 'Three', '9800000713') from t $$,
  'at the limit, an existing member can still be looked up and re-enrolled (import, customers page)');
reset role;
update customers set user_id = '00000000-0000-0000-0000-0000000b1d03' where phone = '+9779800000713';
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1d03');
select lives_ok($$ select join_merchant('pl-cafe', 'Three') $$, 'at the limit, an existing member can still open their card');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1d04');
select throws_ok($$ select join_merchant('pl-cafe', 'Late Joiner') $$, 'P0001',
  'This shop can''t take new members right now. Please ask the staff.', 'a customer joining sees a plain message');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1d01');

-- sales are never blocked by the plan
reset role;
update plans set max_bills_month = 1 where code = 'free';
set local role authenticated;
select lives_ok($$ select commit_sale(m, a, 50000, 'PL-1', null, null, 0) from t $$, 'the first bill is fine');
select lives_ok($$ select commit_sale(m, a, 50000, 'PL-2', null, null, 0) from t $$, 'a bill over the monthly limit still goes through');
select is((entitlements((select m from t))->'usage'->>'bills_month')::int, 2, 'bills this month are counted for the warning');

-- an upgrade lifts the limits at once
reset role;
update subscriptions set plan = 'growth', status = 'comp', period_end = now() + interval '30 days' where merchant_id = (select m from t);
set local role authenticated;
select lives_ok($$ insert into outlets (merchant_id, name) select m, 'Lakeside' from t $$, 'on Growth a second outlet fits');
select lives_ok($$ select enrol_member(m, 'Four', '9800000714') from t $$, 'on Growth member 4 fits');
select lives_ok($$ select invite_staff(m, 'pl-late@example.test', 'cashier', (select id from outlets o where o.merchant_id = t.m order by created_at limit 1)) from t $$, 'on Growth a third staff invite fits');

-- a downgrade keeps everything but stops new additions
reset role;
update subscriptions set plan = 'free', status = 'free', period_end = null where merchant_id = (select m from t);
set local role authenticated;
select is((select count(*)::int from outlets where merchant_id = (select m from t)), 2, 'after a downgrade both outlets are kept');
select is((select count(*)::int from memberships where merchant_id = (select m from t)), 4, 'after a downgrade all members are kept');
select throws_ok($$ insert into outlets (merchant_id, name) select m, 'Third' from t $$, 'P0001', null,
  'after a downgrade no new outlet can be added');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1d03');
select is(accept_invites(), 1, 'an invite sent before the downgrade can still be accepted');

select * from finish();
rollback;
