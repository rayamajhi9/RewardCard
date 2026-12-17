-- Run with: npx supabase test db
-- RewardCard owners change what each plan allows.
begin;
select plan(14);

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000b7a01', 'apl-owner@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000b7a02', 'apl-po@example.test',    'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000b7a03', 'apl-ps@example.test',    'authenticated', 'authenticated', now());
insert into platform_admins (user_id, role) values
  ('00000000-0000-0000-0000-0000000b7a02', 'owner'), ('00000000-0000-0000-0000-0000000b7a03', 'support');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (m uuid);
grant select, update on t to authenticated;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000b7a01');
update t set m = create_merchant('Plan Limits Cafe', 'apl-cafe', 'NPR');
reset role;
update merchants set status = 'active' where id = (select m from t);
update subscriptions set plan = 'free', status = 'free', period_end = null where merchant_id = (select m from t);
set local role authenticated;

-- who can change plans
select throws_ok($$ select admin_save_plan('free', 2, 2, 300, 500, false, 'more outlets') $$, '42501', null,
  'a shop owner can''t change plans');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b7a03');
select throws_ok($$ select admin_save_plan('free', 2, 2, 300, 500, false, 'more outlets') $$, '42501', null,
  'RewardCard support can''t change plans');

-- checks
select pg_temp.act_as('00000000-0000-0000-0000-0000000b7a02');
select throws_ok($$ select admin_save_plan('gold', 2, 2, 300, 500, false, 'x') $$, 'That plan doesn''t exist.', 'an unknown plan is refused');
select throws_ok($$ select admin_save_plan('free', 0, 2, 300, 500, false, 'x') $$,
  'Each limit must be at least 1, or empty for no limit.', 'a limit of 0 is refused');
select throws_ok($$ select admin_save_plan('growth', 3, 1, 5000, 10000, true, 'x') $$,
  'A paid plan must allow at least 2 staff members.', 'a paid plan keeps room for the owner and one more');
select throws_ok($$ select admin_save_plan('free', 2, 2, 300, 500, false, ' ') $$,
  'Give a reason. It is kept in the audit log.', 'a reason is required');

-- the shop on Free can't add a second outlet, then can once Free allows 2
select pg_temp.act_as('00000000-0000-0000-0000-0000000b7a01');
select throws_ok($$ insert into outlets (merchant_id, name) select m, 'Second' from t $$, 'P0001', null,
  'Free allows 1 outlet to start with');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b7a02');
select is((admin_save_plan('free', 2, 2, 300, 500, false, 'Dashain offer')->>'max_outlets')::int, 2, 'a RewardCard owner raises Free to 2 outlets');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b7a01');
select is((entitlements((select m from t))->'limits'->>'outlets')::int, 2, 'the shop sees the new limit at once');
select lives_ok($$ insert into outlets (merchant_id, name) select m, 'Second' from t $$, 'and the second outlet now fits');

-- lowering keeps what the shop has; empty means no limit
select pg_temp.act_as('00000000-0000-0000-0000-0000000b7a02');
select lives_ok($$ select admin_save_plan('free', 1, 2, null, 500, true, 'back to 1') $$, 'lowering a limit is allowed');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b7a01');
select is((select count(*)::int from outlets where merchant_id = (select m from t)), 2, 'the shop keeps both outlets');
select is(entitlements((select m from t))->'limits'->'members', 'null'::jsonb, 'an empty limit means no limit');

-- audit
reset role;
select is((select count(*)::int from platform_audit_log where action = 'billing.plan' and reason in ('Dashain offer', 'back to 1')), 2,
  'every change is in the platform audit log');

select * from finish();
rollback;
