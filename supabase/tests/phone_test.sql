-- Run with: npx supabase test db
-- Phone numbers in international form (E.164), and the review list for old ones.
begin;
select plan(21);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-000000000fa1', 'ph-owner@example.test',   'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000fa2', 'ph-cashier@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000fb1', 'ph-other@example.test',   'authenticated', 'authenticated');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

-- normalise_phone
select is(normalise_phone('9800000201', 'NP'), '+9779800000201', 'a bare Nepali mobile gets +977');
select is(normalise_phone('+977 980-000-0201', 'NP'), '+9779800000201', 'spaces and dashes are dropped');
select is(normalise_phone('00977 9800000201', 'NP'), '+9779800000201', '00 means international');
select is(normalise_phone('9779800000201', 'NP'), '+9779800000201', '977 without + is accepted in Nepal');
select is(normalise_phone('+44 20 7946 0958', 'NP'), '+442079460958', 'a foreign number written with + is kept');
select is(normalise_phone('01-4412345', 'NP'), null, 'a local landline is not guessed');
select is(normalise_phone('9800000201', 'GB'), null, 'a bare number in another country is not guessed');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000000fb1');
create temp table t (m uuid, other uuid, sita uuid, sita_c uuid, shared_c uuid, legacy_c uuid);
grant select, update on t to authenticated;
insert into t default values;
update t set other = create_merchant('Phone Other', 'ph-other', 'NPR');
select pg_temp.act_as('00000000-0000-0000-0000-000000000fa1');
update t set m = create_merchant('Phone Cafe', 'ph-cafe', 'NPR');

-- enrol_member stores the international form and finds the same person again
update t set sita = enrol_member(m, 'Sita', '980-000-0301');
update t set sita_c = (select customer_id from memberships where id = (select sita from t));
reset role;
select is((select phone from customers where id = (select sita_c from t)), '+9779800000301', 'a new member''s phone is stored as +977…');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000000fa1');
select is((select enrol_member(m, 'Sita again', '+977 9800000301') from t), (select sita from t),
  'typing the number another way finds the same member');
select throws_ok($$ select enrol_member(m, 'Nobody', '12345') from t $$,
  'Enter the phone number with its country code, like +977 98XXXXXXXX.', 'a number that can''t be read is refused');

-- old numbers saved before this migration (simulated: seed as superuser with the phone check off)
reset role;
alter table customers disable trigger customers_phone_check;
insert into customers(name, phone) values ('Legacy', '01-4412345'), ('Shared', '061-555555');
alter table customers enable trigger customers_phone_check;
-- a customer with an old number can still be updated otherwise (sign-in, name, language)
select lives_ok($$ update customers set name = 'Shared S', preferred_language = 'en' where name = 'Shared' $$,
  'a customer with an old number can still be updated');
select throws_ok($$ update customers set phone = '061-555556' where name = 'Shared S' $$, '23514', null,
  'but a changed number must be international');
select throws_ok($$ insert into customers(name, phone) values ('New', '9800000777') $$, '23514', null,
  'and a new customer''s number too');
update t set legacy_c = (select id from customers where name = 'Legacy'), shared_c = (select id from customers where name = 'Shared S');
insert into memberships(merchant_id, customer_id) select m, legacy_c from t union all select m, shared_c from t union all select other, shared_c from t;
insert into staff(merchant_id, user_id, role) select m, '00000000-0000-0000-0000-000000000fa2', 'cashier' from t;
set local role authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-000000000fa1');
select is((select count(*)::int from phone_review((select m from t))), 2, 'the review lists this shop''s two old numbers');
select is((select editable from phone_review((select m from t)) where name = 'Shared S'), false,
  'a customer of two shops can''t be edited here');
select throws_ok($$ select set_member_phone(m, shared_c, '+977 9800000999') from t $$, null, 'so changing it is refused');
select is((select set_member_phone(m, legacy_c, '9800000302') from t), '+9779800000302', 'the owner fixes a number');
reset role;
select is((select phone_raw from customers where id = (select legacy_c from t)), '01-4412345', 'the old text is kept');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000000fa1');
select throws_ok($$ select set_member_phone(m, legacy_c, '9800000301') from t $$, 'That number can''t be used for this customer. Check it with them.',
  'two customers can''t share a number');

select pg_temp.act_as('00000000-0000-0000-0000-000000000fa2');
select throws_ok($$ select * from phone_review((select m from t)) $$, 'Only owners and admins can review phone numbers.',
  'a cashier can''t see the review');
select pg_temp.act_as('00000000-0000-0000-0000-000000000fb1');
select throws_ok($$ select set_member_phone(other, legacy_c, '9800000303') from t $$, 'That customer isn''t a member here.',
  'another shop can''t change this shop''s member');

select * from finish();
rollback;
