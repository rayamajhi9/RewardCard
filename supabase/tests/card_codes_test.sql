-- Run with: npx supabase test db
-- Phase 5 task 3: each card has its own code; staff find it only in their own shop.
begin;
select plan(16);

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000cc001', 'cc-owner-a@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000cc002', 'cc-owner-b@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000cc003', 'cc-asha@example.test',    'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000cc004', 'cc-bina@example.test',    'authenticated', 'authenticated', now());

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (a uuid, b uuid, ma uuid, mb uuid, mc uuid, code_a text, code_b text, fresh text);
grant select, update on t to authenticated;
grant select on t to anon;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000cc001');
update t set a = create_merchant('Codes Momo', 'cc-momo', 'NPR');
select pg_temp.act_as('00000000-0000-0000-0000-0000000cc002');
update t set b = create_merchant('Codes Tea', 'cc-tea', 'NPR');
reset role;
update merchants set status = 'active' where id in (select a from t union select b from t);
set local role authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-0000000cc003');
select join_merchant('cc-momo', 'Asha');
select join_merchant('cc-tea', 'Asha');
select pg_temp.act_as('00000000-0000-0000-0000-0000000cc004');
select join_merchant('cc-momo', 'Bina');
reset role;
update t set ma = (select id from memberships where merchant_id = t.a and customer_id = (select id from customers where email = 'cc-asha@example.test')),
             mb = (select id from memberships where merchant_id = t.b and customer_id = (select id from customers where email = 'cc-asha@example.test')),
             mc = (select id from memberships where merchant_id = t.a and customer_id = (select id from customers where email = 'cc-bina@example.test'));
update t set code_a = (select card_code from memberships where id = t.ma), code_b = (select card_code from memberships where id = t.mb);

-- codes
select ok((select code_a ~ '^[A-HJ-NP-Z2-9]{8}$' from t), 'a new card gets an 8-character code without 0, 1, I or O');
select isnt((select code_a from t), (select code_b from t), 'each card of one person has its own code');
select is((select count(*) from memberships where card_code is null), 0::bigint, 'every card has a code');
select throws_ok($$ update memberships set card_code = (select code_a from t) where id = (select mc from t) $$,
                 '23505', null, 'two cards can''t share a code');

-- the till finds a card by code, only in its own shop
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000cc001');
select is((select id from search_members((select a from t), (select code_a from t))), (select ma from t),
          'the shop finds the card by its code');
select is((select id from search_members((select a from t), lower(substr((select code_a from t), 1, 4) || ' ' || substr((select code_a from t), 5)))),
          (select ma from t), 'typed in lower case with a space works too');
select is((select count(*) from search_members((select a from t), (select code_b from t))), 0::bigint,
          'the tea card''s code finds nothing at the momo shop');
select throws_ok($$ select * from search_members((select b from t), (select code_b from t)) $$, null, null,
                 'a shop can''t search another shop''s members');

-- a new code
select pg_temp.act_as('00000000-0000-0000-0000-0000000cc003');
select throws_ok($$ select new_card_code((select ma from t)) $$, null, 'You just got a new code. Wait a minute before asking again.',
                 'a brand-new card waits a minute before a new code');
reset role;
update memberships set card_code_at = now() - interval '2 minutes' where id in (select ma from t union select mc from t);
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000cc003');
update t set fresh = new_card_code((select ma from t));
select isnt((select fresh from t), (select code_a from t), 'the customer gets a new code');
select is((select card_code from memberships where id = (select ma from t)), (select fresh from t), 'the new code is saved on the card');
select throws_ok($$ select new_card_code((select ma from t)) $$, null, 'You just got a new code. Wait a minute before asking again.',
                 'asking again at once is refused');
select throws_ok($$ select new_card_code((select mc from t)) $$, '42501', null, 'nobody can change another person''s code');
select pg_temp.act_as('00000000-0000-0000-0000-0000000cc001');
select is((select count(*) from search_members((select a from t), (select code_a from t))), 0::bigint, 'the old code stops working');
select throws_ok($$ select new_card_code((select mc from t)) $$, '42501', null, 'staff can''t change a member''s code');
set local role anon;
select throws_ok($$ select new_card_code((select ma from t)) $$, '42501', null, 'visitors can''t call it');

select * from finish();
rollback;
