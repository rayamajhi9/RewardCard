-- Run with: npx supabase test db
-- Phase 5 task 6: a phone-enrolled card joins the customer's account after they show a code at the till.
begin;
select plan(20);

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000f1a01', 'pl-owner-a@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000f1a02', 'pl-owner-b@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000f1a03', 'pl-asha@example.test',    'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000f1a04', 'pl-other@example.test',   'authenticated', 'authenticated', now());

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (a uuid, b uuid, mp uuid, mb2 uuid, code text, res text, phone_cust uuid);
grant select, update on t to authenticated, anon;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a01');
update t set a = create_merchant('Link Momo', 'pl-momo', 'NPR');
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a02');
update t set b = create_merchant('Link Tea', 'pl-tea', 'NPR');
reset role;
update merchants set status = 'active' where id in (select a from t union select b from t);
set local role authenticated;

-- the momo shop enrols Asha by phone at the till; she earns points there
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a01');
update t set mp = enrol_member((select a from t), 'Asha', '+9779841000001');
reset role;
update t set phone_cust = (select customer_id from memberships where id = t.mp);
insert into points_ledger (merchant_id, membership_id, delta, kind, note) select a, mp, 30, 'adjust', 'test' from t;
set local role authenticated;

-- Asha has an account (signed up by email) with a card at the tea shop
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a03');
select join_merchant('pl-tea', 'Asha');
select is(jsonb_array_length(my_cards()), 1, 'before linking Asha''s account sees only the tea card');

-- no request yet
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a01');
select is(till_phone_link_offer((select a from t), (select mp from t)), false, 'the till offers nothing without a request');
select throws_ok($$ select till_link_phone((select a from t), (select mp from t), '000000') $$, null,
                 'No one is waiting to link this card. Ask the customer to add this phone number in My cards first.',
                 'linking without a request is refused');

-- Asha asks to link her phone
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a03');
select throws_ok($$ select request_phone_link('9841000001') $$, null, 'Enter a valid phone number.', 'the number must be in international form');
update t set code = request_phone_link('+9779841000001')->>'code';
select ok((select code ~ '^[0-9]{6}$' from t), 'she gets a 6-digit code');
select is(my_profile()->'phone_link'->>'code', (select code from t), 'and sees it in her profile');
select is(request_phone_link('+9779841000001')->>'code', (select code from t), 'asking again shows the same code');
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a04');
select lives_ok($$ select request_phone_link('+9779800099999') $$, 'an unknown number gets the same answer (nothing is revealed)');

-- staff of another shop can't see or confirm the link
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a02');
select throws_ok($$ select till_phone_link_offer((select a from t), (select mp from t)) $$, '42501', null, 'another shop can''t check');
select throws_ok($$ select till_link_phone((select a from t), (select mp from t), (select code from t)) $$, '42501', null,
                 'another shop can''t confirm');
select throws_ok($$ select count(*) from customers where phone_link_code is not null $$, '42501', null,
                 'staff can''t read link codes');

-- at the momo till
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a01');
select is(till_phone_link_offer((select a from t), (select mp from t)), true, 'the till offers to link');
select is(till_link_phone((select a from t), (select mp from t), '999999'), 'wrong_code', 'a wrong code links nothing');
update t set res = till_link_phone((select a from t), (select mp from t), (select code from t));
select is((select res from t), 'linked', 'the right code links the card');

select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a03');
select is(jsonb_array_length(my_cards()), 2, 'Asha''s account now has both cards');
select is((select (c->>'points_balance')::int from jsonb_array_elements(my_cards()) c where c->>'slug' = 'pl-momo'), 30,
          'with the momo balance unchanged');
select is(my_profile()->>'phone', '+9779841000001', 'the phone is now on her account');
select is(my_profile()->'phone_link', 'null'::jsonb, 'and the request is done');
reset role;
select is((select count(*) from customers where id = (select phone_cust from t)), 0::bigint, 'the phone-only record is gone');

-- both records with a card at the same shop: refused
insert into customers (phone) values ('+9779841000002');
insert into memberships (merchant_id, customer_id) select b, (select id from customers where phone = '+9779841000002') from t;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a03');
update t set code = request_phone_link('+9779841000002')->>'code';
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a02');
select throws_ok($$ select till_link_phone((select b from t), (select id from memberships where customer_id =
                   (select id from customers where phone = '+9779841000002')), (select code from t)) $$, null,
                 'This customer already has a card here on their account, so the two can''t be joined at the till. Ask them to contact RewardCard support.',
                 'linking is refused when both have a card at the same shop');

select * from finish();
rollback;
