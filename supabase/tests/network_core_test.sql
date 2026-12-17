-- Run with: npx supabase test db
-- Phase 6 task 1: networks, network admins, shop applications.
begin;
select plan(46);

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000e6a01', 'nc-po@example.test',      'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000e6a02', 'nc-support@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000e6a03', 'nc-netadmin@example.test','authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000e6a04', 'nc-owner-a@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000e6a05', 'nc-owner-b@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000e6a06', 'nc-cashier@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000e6a07', 'nc-owner-c@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000e6a08', 'nc-other-net@example.test','authenticated', 'authenticated', now());
insert into platform_admins (user_id, role) values
  ('00000000-0000-0000-0000-0000000e6a01', 'owner'), ('00000000-0000-0000-0000-0000000e6a02', 'support');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (a uuid, b uuid, c uuid, n uuid, n2 uuid, app uuid, app_b uuid);
grant select, update on t to authenticated, anon;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a04');
update t set a = create_merchant('Net Momo', 'nc-momo', 'NPR');
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a05');
update t set b = create_merchant('Net Tea', 'nc-tea', 'NPR');
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a07');
update t set c = create_merchant('Net Dollar', 'nc-dollar', 'USD');
reset role;
update merchants set status = 'active' where id in (select a from t union select b from t union select c from t);
update subscriptions set plan = 'plus', status = 'comp', period_end = null where merchant_id in (select a from t union select c from t);
update subscriptions set plan = 'growth', status = 'comp', period_end = null where merchant_id = (select b from t);
insert into staff (merchant_id, user_id, role, outlet_id)
  select a, '00000000-0000-0000-0000-0000000e6a06', 'cashier', (select id from outlets where merchant_id = t.a limit 1) from t;
set local role authenticated;

-- creating networks
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a02');
select throws_ok($$ select admin_create_network('Valley', 'nc-valley', 'NPR', 1000) $$, '42501', null,
                 'support admins can''t create networks');
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a04');
select throws_ok($$ select admin_create_network('Valley', 'nc-valley', 'NPR', 1000) $$, '42501', null,
                 'shop owners can''t create networks');
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a01');
select throws_ok($$ select admin_create_network('Valley', 'NC Valley!', 'NPR', 1000) $$, null,
                 'The link name needs 3 to 40 lowercase letters, numbers or dashes.', 'the link name is checked');
select throws_ok($$ select admin_create_network('Valley', 'nc-valley', 'NPR', 0) $$, null, null, 'a point must be worth something');
update t set n = admin_create_network('Valley', 'nc-valley', 'NPR', 1000, 'nc-netadmin@example.test');
update t set n2 = admin_create_network('Other', 'nc-other', 'NPR', 1000, 'nc-other-net@example.test');
select is((select status || '/' || mode from admin_networks() where id = (select n from t)), 'draft/pilot',
          'a new network is a draft, in pilot mode');
select throws_ok($$ select admin_create_network('Valley 2', 'nc-valley', 'NPR', 1000) $$, null, 'That link name is taken.',
                 'link names are unique');
reset role;
select is((select count(*) from platform_audit_log where action in ('network.create', 'network.admin')
            and actor = '00000000-0000-0000-0000-0000000e6a01'), 4::bigint, 'creating networks and appointing admins is audited');
select is((select role from network_admins where network_id = (select n from t) and user_id = '00000000-0000-0000-0000-0000000e6a03'),
          'owner', 'the named person is the network''s owner');
set local role authenticated;

-- no direct access
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a03');
select throws_ok($$ select count(*) from networks $$, '42501', null, 'no one reads networks directly');
select throws_ok($$ insert into network_shops (network_id, merchant_id, status) select n, a, 'approved' from t $$, '42501', null,
                 'no one writes network_shops directly');
select is((select count(*) from my_networks()), 1::bigint, 'the network admin sees their network');

-- a draft network takes no applications
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a04');
select throws_ok($$ select network_apply((select a from t), (select n from t)) $$, null,
                 'This network isn''t open to shops right now.', 'draft networks take no applications');
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a01');
select throws_ok($$ select admin_set_network_status((select n from t), 'active', '') $$, null, 'Give a reason.', 'a reason is needed');
select lives_ok($$ select admin_set_network_status((select n from t), 'active', 'Pilot in Pokhara') $$, 'RewardCard opens the network');
select lives_ok($$ select admin_set_network_status((select n2 from t), 'active', 'Second') $$, 'and another');

-- applying
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a06');
select throws_ok($$ select network_apply((select a from t), (select n from t)) $$, '42501', null, 'cashiers can''t apply');
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a05');
select throws_ok($$ select network_apply((select b from t), (select n from t)) $$, null, 'Networks are part of the Plus plan.',
                 'a shop needs the Plus plan');
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a07');
select throws_ok($$ select network_apply((select c from t), (select n from t)) $$, null, 'This network uses NPR and the shop uses USD.',
                 'a shop needs the network''s currency');
select is((select jsonb_array_length(network_options((select c from t))->'available')), 0,
          'and doesn''t see networks in other currencies');
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a04');
select is((select count(*) from jsonb_array_elements(network_options((select a from t))->'available') x
            where x->>'problem' is null and x->>'slug' like 'nc-%'), 2::bigint, 'an eligible shop sees both open networks');
update t set app = network_apply((select a from t), (select n from t));
select is(network_options((select a from t))->'current'->>'status', 'applied', 'the shop sees its application');
select throws_ok($$ select network_apply((select a from t), (select n2 from t)) $$, null,
                 'This shop is already in a network or waiting for one. Leave it first.', 'one network at a time');

-- deciding
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a08');
select throws_ok($$ select network_decide_shop((select app from t), 'approve') $$, '42501', null,
                 'another network''s admin can''t decide');
select throws_ok($$ select network_overview('nc-valley') $$, '42501', null, '... or see this network');
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a04');
select throws_ok($$ select network_decide_shop((select app from t), 'approve') $$, '42501', null, 'a shop can''t approve itself');
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a03');
select is((select jsonb_array_length(network_overview('nc-valley')->'shops')), 1, 'the network admin sees the application');
select throws_ok($$ select network_decide_shop((select app from t), 'suspend', 'x') $$, null,
                 'That can''t be done to a shop that is applied.', 'an application can''t be suspended');
select lives_ok($$ select network_decide_shop((select app from t), 'approve') $$, 'the network admin approves the shop');
select throws_ok($$ select network_decide_shop((select app from t), 'suspend') $$, null, 'Give a reason. The shop sees it.',
                 'suspending needs a reason');
select lives_ok($$ select network_decide_shop((select app from t), 'suspend', 'Too many voids') $$, 'and can suspend it');
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a04');
select is(network_options((select a from t))->'current'->>'reason', 'Too many voids', 'the shop sees why');
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a03');
select lives_ok($$ select network_decide_shop((select app from t), 'reinstate') $$, 'and reinstate it');

-- RewardCard can suspend too; then only RewardCard reinstates, and it is audited
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a01');
select lives_ok($$ select network_decide_shop((select app from t), 'suspend', 'Fraud found by RewardCard') $$, 'RewardCard suspends a shop');
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a03');
select throws_ok($$ select network_decide_shop((select app from t), 'reinstate') $$, '42501',
                 'RewardCard suspended this shop. Only RewardCard can reinstate it.', 'the network admin can''t lift it');
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a01');
select lives_ok($$ select network_decide_shop((select app from t), 'reinstate') $$, 'RewardCard can');
reset role;
select is((select count(*) from platform_audit_log where action = 'network.shop' and merchant_id = (select a from t)), 2::bigint,
          'RewardCard''s decisions are in the audit log');
set local role authenticated;

-- approval rechecks the plan
reset role;
update subscriptions set plan = 'plus', status = 'comp', period_end = null where merchant_id = (select b from t);
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a05');
update t set app_b = network_apply((select b from t), (select n from t));
reset role;
update subscriptions set plan = 'growth' where merchant_id = (select b from t);
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a03');
select throws_ok($$ select network_decide_shop((select app_b from t), 'approve') $$, null, 'Networks are part of the Plus plan.',
                 'approval checks the plan again');
select lives_ok($$ select network_decide_shop((select app_b from t), 'reject', 'Upgrade to Plus first') $$, 'it can be rejected');

-- a network admin who runs a shop can't approve it
reset role;
insert into staff (merchant_id, user_id, role) select c, '00000000-0000-0000-0000-0000000e6a03', 'admin' from t;
update merchants set currency = 'NPR' where id = (select c from t);
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a07');
update t set app_b = network_apply((select c from t), (select n from t));
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a03');
select throws_ok($$ select network_decide_shop((select app_b from t), 'approve') $$, '42501',
                 'You can''t decide on a shop you work at. Ask another admin.', 'nobody approves a shop they work at');
select is((select s->'previous' from jsonb_array_elements(network_overview('nc-valley')->'shops') s where s->>'slug' = 'nc-dollar'),
          'null'::jsonb, 'a first application has no earlier decisions');

-- networks stay in pilot; status moves are checked
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a01');
select lives_ok($$ select admin_set_network_status((select n2 from t), 'suspended', 'Paused') $$, 'a network can be suspended');
select throws_ok($$ select admin_set_network_status((select n2 from t), 'draft', 'x') $$, null,
                 'A suspended network can''t be set to draft.', 'but not sent from suspended back to draft');
reset role;
select throws_ok($$ update networks set mode = 'live' where id = (select n from t) $$, '23514', null,
                 'not even the SQL Editor can make a network live yet');
set local role authenticated;

-- leaving, and history
select pg_temp.act_as('00000000-0000-0000-0000-0000000e6a04');
select lives_ok($$ select network_leave((select a from t)) $$, 'the shop leaves');
reset role;
select is((select string_agg(to_status, ',' order by id) from network_shop_events where network_shop_id = (select app from t)),
          'applied,approved,suspended,approved,suspended,approved,left', 'every step is in the history');
select throws_ok($$ update network_shop_events set reason = 'x' where network_shop_id = (select app from t) $$, '42501', null,
                 'the history can''t be changed');

select * from finish();
rollback;
