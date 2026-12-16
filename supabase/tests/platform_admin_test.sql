-- Run with: npx supabase test db
-- Platform super-admin: who can use it, what it changes, and the audit log.
begin;
select plan(35);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000ad01', 'pa-owner@example.test',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000ad02', 'pa-support@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000ad03', 'pa-shop@example.test',    'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000ad04', 'pa-member@example.test',  'authenticated', 'authenticated');
-- the first owner is inserted by hand, as in the SQL Editor
insert into platform_admins (user_id, role) values ('00000000-0000-0000-0000-00000000ad01', 'owner');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000ad03');
create temp table t (m uuid);
grant select, update on t to authenticated;
insert into t default values;
update t set m = create_merchant('Admin Test Cafe', 'pa-cafe', 'NPR');

-- a shop owner gets nothing
select is(is_platform_admin(), false, 'a shop owner is not a platform admin');
select throws_ok($$ select * from admin_merchants() $$, '42501', null, 'a shop owner can''t list shops');
select throws_ok($$ select admin_merchant((select m from t)) $$, '42501', null, 'a shop owner can''t open the admin view of their shop');
select throws_ok($$ select admin_set_merchant_status((select m from t), 'active', 'self') $$, '42501', null,
  'a shop owner can''t activate their shop through the admin function');
select throws_ok($$ select * from admin_audit() $$, '42501', null, 'a shop owner can''t read the audit log');
select throws_ok($$ select admin_grant('pa-shop@example.test', 'owner') $$, '42501', null, 'nobody can make themselves an admin');
select throws_ok($$ select * from platform_admins $$, '42501', null, 'the admin table can''t be read directly');
select throws_ok($$ insert into platform_admins (user_id, role) values (auth.uid(), 'owner') $$, '42501', null,
  'the admin table can''t be written directly');
select throws_ok($$ select * from platform_audit_log $$, '42501', null, 'the audit log can''t be read directly');

set local role anon;
select throws_ok($$ select is_platform_admin() $$, '42501', null, 'signed-out visitors can''t call admin functions');

-- the platform owner
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000ad01');
select is(is_platform_admin('owner'), true, 'the inserted owner is a platform owner');
select is((select count(*)::int from admin_merchants('Admin Test')), 1, 'the owner finds the shop by name');
select is((select owner_email from admin_merchants('pa-shop@')), 'pa-shop@example.test', 'and by its owner''s email, which is shown');
select is((select status from admin_merchants(null, 'draft') where slug = 'pa-cafe'), 'draft', 'a new shop shows as draft');
select is((admin_merchant((select m from t)) -> 'staff' -> 0 ->> 'role'), 'owner', 'the shop view lists staff');
select ok(not (admin_merchant((select m from t)) ? 'customers'), 'the shop view has no customer details');

select throws_ok($$ select admin_set_merchant_status((select m from t), 'suspended', '  ') $$, 'P0001',
  'Give a reason. It is shown to the shop''s staff.', 'suspending needs a reason');
select lives_ok($$ select admin_set_merchant_status((select m from t), 'suspended', 'Unpaid invoice') $$, 'the owner can suspend a shop');
select is((select status from merchants where id = (select m from t)), 'suspended', 'the shop is suspended');
select is((select count(*)::int from admin_audit((select m from t))), 1, 'one audit row is written');
select is((select reason from admin_audit((select m from t))), 'Unpaid invoice', 'with the reason');

-- the shop's staff see the reason; a customer doesn't
select pg_temp.act_as('00000000-0000-0000-0000-00000000ad03');
select is(staff_status_note((select m from t)), 'Unpaid invoice', 'the shop''s staff see why it was suspended');
select pg_temp.act_as('00000000-0000-0000-0000-00000000ad04');
select is(staff_status_note((select m from t)), null, 'someone outside the shop sees no reason');

-- support can look but not change
select pg_temp.act_as('00000000-0000-0000-0000-00000000ad01');
select lives_ok($$ select admin_grant('pa-support@example.test', 'support') $$, 'the owner can add a support admin');
select pg_temp.act_as('00000000-0000-0000-0000-00000000ad02');
select is((select count(*)::int from admin_merchants('pa-cafe')), 1, 'support can list shops');
select throws_ok($$ select admin_set_merchant_status((select m from t), 'active', 'try') $$, '42501', null,
  'support can''t change a shop''s status');
select throws_ok($$ select admin_revoke('00000000-0000-0000-0000-00000000ad01') $$, '42501', null, 'support can''t remove admins');
select throws_ok($$ select admin_grant('pa-support@example.test', 'owner') $$, '42501', null, 'support can''t promote themselves');

-- the last owner stays; the log can't be edited
select pg_temp.act_as('00000000-0000-0000-0000-00000000ad01');
select throws_ok($$ select admin_revoke('00000000-0000-0000-0000-00000000ad01') $$, 'P0001',
  'RewardCard needs at least one owner.', 'the last owner can''t be removed');
select throws_ok($$ select admin_grant('pa-owner@example.test', 'support') $$, 'P0001',
  'RewardCard needs at least one owner.', 'the last owner can''t be demoted');
select is((select count(*)::int from admin_merchants('%')), 0, 'a % in the search is matched literally, not as a wildcard');
select throws_ok($$ select admin_set_merchant_status((select m from t), null, 'x') $$, 'P0001', 'Choose draft, active or suspended.',
  'a missing status gets a plain message');
reset role;
select throws_ok($$ update platform_audit_log set reason = 'edited' $$, '42501', null, 'audit rows can''t be edited, even by the database owner');
select throws_ok($$ delete from platform_audit_log $$, '42501', null, 'audit rows can''t be deleted');
select throws_ok($$ truncate platform_audit_log $$, '42501', null, 'the audit log can''t be truncated');

select * from finish();
rollback;
