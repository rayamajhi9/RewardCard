-- Run with: npx supabase test db
-- Phase 5 task 6: a phone-enrolled card joins the customer's account after they show a code
-- at that shop's till. Each till moves only its own shop's card.
begin;
select plan(31);

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000f1a01', 'pl-owner-a@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000f1a02', 'pl-owner-b@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000f1a03', 'pl-asha@example.test',    'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000f1a04', 'pl-mallory@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000f1a05', 'pl-owner-c@example.test', 'authenticated', 'authenticated', now());

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (a uuid, b uuid, c uuid, evil uuid, mp uuid, mr uuid, mevil uuid, code text, res text, phone_cust uuid);
grant select, update on t to authenticated, anon;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a01');
update t set a = create_merchant('Link Momo', 'pl-momo', 'NPR');
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a02');
update t set b = create_merchant('Link Tea', 'pl-tea', 'NPR');
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a05');
update t set c = create_merchant('Link Rice', 'pl-rice', 'NPR');
reset role;
update merchants set status = 'active' where id in (select a from t union select b from t union select c from t);
set local role authenticated;

-- the momo and rice shops enrol Asha by phone; she earns points at momo
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a01');
update t set mp = enrol_member((select a from t), 'Asha', '+9779841000001');
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a05');
update t set mr = enrol_member((select c from t), 'Asha R', '+9779841000001');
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
select is(jsonb_array_length(my_cards()), 2, 'Asha''s account now has the tea and momo cards');
select is((select (c->>'points_balance')::int from jsonb_array_elements(my_cards()) c where c->>'slug' = 'pl-momo'), 30,
          'with the momo balance unchanged');
select is((select count(*) from jsonb_array_elements(my_cards()) c where c->>'slug' = 'pl-rice'), 0::bigint,
          'the rice shop''s card stays put until the rice shop links it');
select isnt(my_profile()->'phone_link', 'null'::jsonb, 'the request stays open for her other shops');
reset role;
select is((select count(*) from phone_links where membership_id = (select mp from t) and merchant_id = (select a from t)
           and created_by = '00000000-0000-0000-0000-0000000f1a01' and phone_customer_id = (select phone_cust from t)), 1::bigint,
          'the link is recorded: who, where, which card, from which record');
select is((select count(*) from consent_events where customer_id = (select phone_cust from t)
           and merchant_id = (select a from t)), 0::bigint, 'this shop''s consent history moved with the card');
select is((select count(*) from consent_events where customer_id = (select phone_cust from t)
           and merchant_id = (select c from t)), 2::bigint, 'the rice shop''s stays with the phone record');

-- at the rice till: the last card moves and the phone record goes
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a05');
select is(till_link_phone((select c from t), (select mr from t), (select code from t)), 'linked', 'the rice shop links its card');
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a03');
select is(my_profile()->>'phone', '+9779841000001', 'with no cards left on it, the number becomes her account''s phone');
select is(my_profile()->'phone_link', 'null'::jsonb, 'and the request is done');
reset role;
select is((select count(*) from customers where id = (select phone_cust from t)), 0::bigint, 'the empty phone record is gone');

-- someone sets up their own shop to pull in another person's phone cards: refused
insert into customers (phone) values ('+9779841000003');
insert into memberships (merchant_id, customer_id) select a, (select id from customers where phone = '+9779841000003') from t;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a04');
update t set evil = create_merchant('Mallory Shop', 'pl-evil', 'NPR');
update t set mevil = enrol_member((select evil from t), 'Victim', '+9779841000003');
update t set code = request_phone_link('+9779841000003')->>'code';
select throws_ok($$ select till_link_phone((select evil from t), (select mevil from t), (select code from t)) $$, null,
                 'No one is waiting to link this card. Ask the customer to add this phone number in My cards first.',
                 'a shop that isn''t open can''t link');
reset role;
update merchants set status = 'active' where id = (select evil from t);
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a04');
select is(till_link_phone((select evil from t), (select mevil from t), (select code from t)), 'linked', 'once open, it links only its own card');
reset role;
select is((select customer_id from memberships where merchant_id = (select a from t)
            and customer_id = (select id from customers where phone = '+9779841000003')),
          (select id from customers where phone = '+9779841000003'), 'the victim''s card at another shop is untouched');

-- a phone record that also has an email isn't offered (that person signs in with the email)
insert into customers (phone, email) values ('+9779841000004', 'pl-both@example.test');
insert into memberships (merchant_id, customer_id) select a, (select id from customers where phone = '+9779841000004') from t;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a03');
select request_phone_link('+9779841000004');
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a01');
select is(till_phone_link_offer((select a from t), (select id from memberships where customer_id =
          (select id from customers where phone = '+9779841000004'))), false, 'a record with an email isn''t offered');

-- 5 wrong codes end the request
reset role;
insert into customers (phone) values ('+9779841000005');
insert into memberships (merchant_id, customer_id) select a, (select id from customers where phone = '+9779841000005') from t;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a03');
select request_phone_link('+9779841000005');
select pg_temp.act_as('00000000-0000-0000-0000-0000000f1a01');
select till_link_phone((select a from t), (select id from memberships where customer_id =
       (select id from customers where phone = '+9779841000005')), '000001') from generate_series(1, 5);
select is(till_phone_link_offer((select a from t), (select id from memberships where customer_id =
          (select id from customers where phone = '+9779841000005'))), false, 'after 5 wrong codes the request has ended');

-- the consent log still can't be changed from the API
select throws_ok($$ update consent_events set customer_id = null $$, '42501', null, 'the consent log is still closed to the API');

select * from finish();
rollback;
