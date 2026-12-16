-- Run with: npx supabase test db
-- Merchant status (draft / active / suspended), profile edits and branding.
begin;
select plan(17);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000008a1', 'p-owner@example.test',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000008a2', 'p-admin@example.test',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000008a3', 'p-cashier@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000008c1', 'p-member@example.test',  'authenticated', 'authenticated');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (m uuid, sita uuid);
grant select, insert, update on t to authenticated;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000008a1');
update t set m = create_merchant('Profile Cafe', 'profile-cafe', 'NPR');
-- staff rows are written by the staff functions; tests seed them directly as the superuser
reset role;
insert into staff(merchant_id, user_id, role)
  select m, '00000000-0000-0000-0000-0000000008a2'::uuid, 'admin' from t union all
  select m, '00000000-0000-0000-0000-0000000008a3'::uuid, 'cashier' from t;
set local role authenticated;
select is((select status from merchants where id = (select m from t)), 'draft', 'a new shop starts as a draft');
select is((select country from merchants where id = (select m from t)), 'NP', 'country defaults to Nepal');

-- draft: staff can test the till, customers can't join yet
update t set sita = enrol_member(m, 'Sita', '9800000201');
select lives_ok($$ select commit_sale(m, sita, 10000, 'P-1') from t $$, 'staff can ring up a test sale in a draft shop');
select pg_temp.act_as('00000000-0000-0000-0000-0000000008c1');
select throws_ok($$ select join_merchant('profile-cafe', 'Mina') $$, 'This shop isn''t taking new members yet.',
  'customers cannot join a draft shop');

-- profile edits
select pg_temp.act_as('00000000-0000-0000-0000-0000000008a2');
select lives_ok($$ update merchants set legal_name = 'Profile Cafe Pvt Ltd', contact_email = 'hi@profile.test',
  brand_color = '#7a1f5c', card_name = 'Profile Club', logo_url = 'https://example.test/logo.png'
  where id = (select m from t) $$, 'an admin can edit the profile and branding');
select is((select card_name from merchants where id = (select m from t)), 'Profile Club', 'the card name is saved');
select throws_ok($$ update merchants set brand_color = 'red' where id = (select m from t) $$, '23514', null,
  'a brand colour must be a hex code');
select throws_ok($$ update merchants set logo_url = 'http://example.test/x.png' where id = (select m from t) $$, '23514', null,
  'a logo must be an https link');
select throws_ok($$ update merchants set status = 'active' where id = (select m from t) $$, '42501', null,
  'status can''t be set directly');
select throws_ok($$ update merchants set currency = 'USD' where id = (select m from t) $$, '42501', null,
  'currency can''t be changed after setup');
select pg_temp.act_as('00000000-0000-0000-0000-0000000008a3');
update merchants set name = 'Hacked' where id = (select m from t);
select is((select name from merchants where id = (select m from t)), 'Profile Cafe', 'a cashier cannot edit the profile');
select throws_ok($$ select activate_merchant(m) from t $$, null, 'a cashier cannot open the shop');

-- activate
select pg_temp.act_as('00000000-0000-0000-0000-0000000008a2');
select lives_ok($$ select activate_merchant(m) from t $$, 'an admin opens the shop');
select pg_temp.act_as('00000000-0000-0000-0000-0000000008c1');
select lives_ok($$ select join_merchant('profile-cafe', 'Mina') $$, 'customers can join an active shop');

-- suspended (a platform action; done here as the database owner)
reset role;
update merchants set status = 'suspended' where id = (select m from t);
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000008a3');
select throws_ok($$ select commit_sale(m, sita, 10000, 'P-2') from t $$, 'This shop is suspended, so sales can''t be recorded.',
  'a suspended shop cannot record sales');
select throws_ok($$ select enrol_member(m, 'Ram', '9800000202') from t $$, null, 'a suspended shop cannot enrol members');
select is((select count(*)::int from orders where merchant_id = (select m from t)), 1, 'a suspended shop''s data stays readable');

select * from finish();
rollback;
