-- Run with: npx supabase test db
-- Phase 5 task 2: "My cards" lists every card of the caller, each with its own balance.
begin;
select plan(8);

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000c6a01', 'mc-owner-a@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000c6a02', 'mc-owner-b@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000c6a03', 'mc-asha@example.test',    'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000c6a04', 'mc-bina@example.test',    'authenticated', 'authenticated', now());

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (a uuid, b uuid, ma uuid, mb uuid);
grant select, update on t to authenticated;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000c6a01');
update t set a = create_merchant('Cards Momo', 'mc-momo', 'NPR');
select pg_temp.act_as('00000000-0000-0000-0000-0000000c6a02');
update t set b = create_merchant('Cards Tea', 'mc-tea', 'NPR');
reset role;
update merchants set status = 'active' where id in (select a from t union select b from t);
insert into rewards (merchant_id, name, points_cost, active) select a, 'Free momo', 100, true from t;
set local role authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-0000000c6a03');
select join_merchant('mc-momo', 'Asha');
select join_merchant('mc-tea', 'Asha');
reset role;
update t set ma = (select id from memberships where merchant_id = t.a and customer_id = (select id from customers where email = 'mc-asha@example.test')),
             mb = (select id from memberships where merchant_id = t.b and customer_id = (select id from customers where email = 'mc-asha@example.test'));
insert into points_ledger (merchant_id, membership_id, delta, kind, note) select a, ma, 40, 'adjust', 'test' from t;
insert into points_ledger (merchant_id, membership_id, delta, kind, note) select b, mb, 7, 'adjust', 'test' from t;
set local role authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-0000000c6a03');
select is(jsonb_array_length(my_cards()), 2, 'Asha sees her two cards');
select is((select (c->>'points_balance')::int from jsonb_array_elements(my_cards()) c where c->>'slug' = 'mc-momo'),
          (select points_balance from memberships where id = (select ma from t)), 'the momo card has its own balance');
select is((select (c->>'points_balance')::int from jsonb_array_elements(my_cards()) c where c->>'slug' = 'mc-tea'),
          (select points_balance from memberships where id = (select mb from t)), 'the tea card has its own balance');
select isnt((select c->>'points_balance' from jsonb_array_elements(my_cards()) c where c->>'slug' = 'mc-momo'),
            (select c->>'points_balance' from jsonb_array_elements(my_cards()) c where c->>'slug' = 'mc-tea'), 'balances are not shared');
select is((select c->'next_reward'->>'name' from jsonb_array_elements(my_cards()) c where c->>'slug' = 'mc-momo'), 'Free momo',
          'the next reward is shown');

select pg_temp.act_as('00000000-0000-0000-0000-0000000c6a04');
select is(jsonb_array_length(my_cards()), 0, 'another customer sees none of Asha''s cards');
select pg_temp.act_as('00000000-0000-0000-0000-0000000c6a01');
select is(jsonb_array_length(my_cards()), 0, 'a shop owner sees no customer''s cards here');
set local role anon;
select throws_ok($$ select my_cards() $$, '42501', null, 'visitors can''t call it');

select * from finish();
rollback;
