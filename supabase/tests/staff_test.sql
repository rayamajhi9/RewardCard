-- Run with: npx supabase test db
-- Staff invitations, role changes and removal.
begin;
select plan(24);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000f0a1', 'st-owner@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000f0a2', 'st-admin@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000f0a3', 'st-om@example.test',    'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000f0a4', 'New.Cashier@Example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000f0a5', 'st-late@example.test',  'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000f0b1', 'st-other@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000f0c1', 'st-unconfirmed@example.test', 'authenticated', 'authenticated');
-- everyone but the last has confirmed their email
update auth.users set email_confirmed_at = now() where id <> '00000000-0000-0000-0000-00000000f0c1';

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (m uuid, other uuid, main uuid, lake uuid);
grant select, insert, update on t to authenticated;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000f0b1');
update t set other = create_merchant('Other Staff Shop', 'staff-other', 'NPR');
select pg_temp.act_as('00000000-0000-0000-0000-00000000f0a1');
update t set m = create_merchant('Staff Cafe', 'staff-cafe', 'NPR');
update t set main = (select id from outlets where merchant_id = (select m from t));
insert into outlets(merchant_id, name) select m, 'Lakeside' from t;
update t set lake = (select id from outlets where name = 'Lakeside');

-- owner invites an admin and an outlet manager
select lives_ok($$ select invite_staff(m, 'st-admin@example.test', 'admin') from t $$, 'the owner invites an admin');
select lives_ok($$ select invite_staff(m, 'st-om@example.test', 'outlet_manager', lake) from t $$, 'the owner invites a Lakeside manager');
select throws_ok($$ select invite_staff(m, 'not-an-email', 'cashier') from t $$, 'Enter a valid email address.', 'emails are checked');
select throws_ok($$ select invite_staff(m, 'st-owner@example.test', 'cashier') from t $$, null, 'someone already on staff can''t be invited');

-- they sign in
select pg_temp.act_as('00000000-0000-0000-0000-00000000f0a2');
select is(accept_invites(), 1, 'the admin''s invite is accepted on sign-in');
select is(staff_role((select m from t)), 'admin', 'and they are now an admin');
select is(accept_invites(), 0, 'an invite is used only once');
select pg_temp.act_as('00000000-0000-0000-0000-00000000f0a3');
select lives_ok($$ select accept_invites() $$, 'the manager signs in');
select is(staff_outlet((select m from t)), (select lake from t), 'the manager is tied to Lakeside');

-- outlet manager invites a cashier: always for their own outlet, any case of email
select lives_ok($$ select invite_staff(m, 'new.cashier@example.test', 'cashier', main) from t $$,
  'an outlet manager invites a cashier');
select is((select outlet_id from staff_invites where email = 'new.cashier@example.test'), (select lake from t),
  'the cashier is placed at the manager''s own outlet, whatever was asked');
select throws_ok($$ select invite_staff(m, 'x@example.test', 'admin') from t $$, null, 'an outlet manager cannot invite an admin');
select pg_temp.act_as('00000000-0000-0000-0000-00000000f0a4');
select is(accept_invites(), 1, 'the cashier''s invite matches their email whatever its case');

-- admin limits
select pg_temp.act_as('00000000-0000-0000-0000-00000000f0a2');
select throws_ok($$ select invite_staff(m, 'x@example.test', 'owner') from t $$, null, 'an admin cannot invite an owner');
select throws_ok($$ select remove_staff((select id from staff where role = 'owner' and merchant_id = (select m from t))) $$, null,
  'an admin cannot remove the owner');
select is((select count(*)::int from list_staff((select m from t))), 4, 'the admin sees all four staff with their emails');

-- expiry and revoking
select lives_ok($$ select invite_staff(m, 'st-late@example.test', 'staff', main) from t $$, 'an invite for a late joiner');
reset role;
update staff_invites set expires_at = now() - interval '1 minute' where email = 'st-late@example.test';
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000f0a5');
select is(accept_invites(), 0, 'an expired invite does nothing');

-- owner changes and removals; the last owner stays
select pg_temp.act_as('00000000-0000-0000-0000-00000000f0a1');
select lives_ok($$ select set_staff_role((select id from staff where user_id = '00000000-0000-0000-0000-00000000f0a4'), 'outlet_manager', (select main from t)) $$,
  'the owner promotes the cashier to manage Main');
select throws_ok($$ select set_staff_role((select id from staff where role = 'owner' and merchant_id = (select m from t)), 'admin') $$,
  'A shop needs at least one owner. Make someone else owner first.', 'the last owner cannot step down');
select lives_ok($$ select remove_staff((select id from staff where user_id = '00000000-0000-0000-0000-00000000f0a3')) $$,
  'the owner removes the Lakeside manager');

-- an unconfirmed account can't take up an invite for that email
select lives_ok($$ select invite_staff(m, 'st-unconfirmed@example.test', 'cashier', main) from t $$, 'the owner invites a cashier');
select pg_temp.act_as('00000000-0000-0000-0000-00000000f0c1');
select is(accept_invites(), 0, 'an unconfirmed email does not join the shop');

-- another shop
select pg_temp.act_as('00000000-0000-0000-0000-00000000f0b1');
select throws_ok($$ select invite_staff(m, 'spy@example.test', 'owner') from t $$, null, 'another shop cannot invite staff here');

select * from finish();
rollback;
