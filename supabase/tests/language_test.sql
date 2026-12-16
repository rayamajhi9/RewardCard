-- Run with: npx supabase test db
-- Language preferences: shop default and the customer's own choice.
begin;
select plan(9);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-000000000ea1', 'lang-owner@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000ea2', 'lang-member@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000ea3', 'lang-other@example.test', 'authenticated', 'authenticated');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000000ea1');
select create_merchant('Lang Cafe', 'lang-cafe', 'NPR');
reset role;
update merchants set status = 'active' where slug = 'lang-cafe'; -- new shops start as draft

-- anyone can read a shop's default language (customer pages are public)
set local role anon;
select is((select default_language from merchants where slug = 'lang-cafe'), 'en', 'a new shop defaults to English, readable by anyone');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-000000000ea2');
select join_merchant('lang-cafe', 'Mina');
select is((select preferred_language from customers where user_id = '00000000-0000-0000-0000-000000000ea2'), null,
  'a new customer has no language chosen');

select lives_ok($$ select set_preferred_language('ne') $$, 'a customer can choose Nepali');
select is((select preferred_language from customers where user_id = '00000000-0000-0000-0000-000000000ea2'), 'ne',
  'the choice is saved on their own row');
select throws_ok($$ select set_preferred_language('fr') $$, 'P0001', 'Choose English or Nepali.', 'unknown languages are refused');
select lives_ok($$ select set_preferred_language(null) $$, 'a customer can clear their choice');
select is((select preferred_language from customers where user_id = '00000000-0000-0000-0000-000000000ea2'), null,
  'clearing goes back to not chosen');

-- another account changes only its own row (it has none here)
select pg_temp.act_as('00000000-0000-0000-0000-000000000ea2');
select set_preferred_language('ne');
select pg_temp.act_as('00000000-0000-0000-0000-000000000ea3');
select set_preferred_language('en');
reset role;
select is((select preferred_language from customers c where c.user_id = '00000000-0000-0000-0000-000000000ea2'), 'ne',
  'one account can''t change another customer''s language');

set local role anon;
select pg_temp.act_as(null);
select throws_ok($$ select set_preferred_language('en') $$, '42501', null, 'signed-out visitors can''t call it');

select * from finish();
rollback;
