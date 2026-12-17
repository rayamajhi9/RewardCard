-- Run with: npx supabase test db
-- Phase 5 task 7: a customer downloads their data and deletes their account.
begin;
select plan(40);

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000d7a01', 'dr-owner-a@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000d7a02', 'dr-owner-b@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000d7a03', 'dr-dee@example.test',     'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000d7a04', 'dr-eli@example.test',     'authenticated', 'authenticated', now());

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (a uuid, b uuid, ma uuid, mb uuid, me uuid, dee uuid, outlet_b uuid, bal int, bills int, ledger int, ex jsonb, o1 uuid);
grant select, update on t to authenticated, anon;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000d7a01');
update t set a = create_merchant('Rights Momo', 'dr-momo', 'NPR');
select pg_temp.act_as('00000000-0000-0000-0000-0000000d7a02');
update t set b = create_merchant('Rights Tea', 'dr-tea', 'NPR');
reset role;
update merchants set status = 'active' where id in (select a from t union select b from t);
update merchants set balance_scope = 'outlet' where id = (select b from t);
update t set outlet_b = (select id from outlets where merchant_id = t.b limit 1);
set local role authenticated;

-- Dee has cards at both shops; Eli at the momo shop
select pg_temp.act_as('00000000-0000-0000-0000-0000000d7a03');
select join_merchant('dr-momo', 'Dee');
select join_merchant('dr-tea', 'Dee');
select set_member_prefs((select id from memberships where merchant_id = (select a from t) and customer_id = my_customer_id()), 'Dee', true, true);
select pg_temp.act_as('00000000-0000-0000-0000-0000000d7a04');
select join_merchant('dr-momo', 'Eli');
reset role;
update t set dee = (select id from customers where user_id = '00000000-0000-0000-0000-0000000d7a03');
update t set ma = (select id from memberships where merchant_id = t.a and customer_id = t.dee),
             mb = (select id from memberships where merchant_id = t.b and customer_id = t.dee),
             me = (select m.id from memberships m join customers c on c.id = m.customer_id
                    where m.merchant_id = t.a and c.user_id = '00000000-0000-0000-0000-0000000d7a04');
update customers set phone = '+9779841000077', birthdate = '1990-05-01' where id = (select dee from t);
insert into points_ledger (merchant_id, membership_id, delta, kind, note) select a, ma, 120, 'adjust', 'test' from t;
insert into points_ledger (merchant_id, membership_id, delta, kind, outlet_id, note) select b, mb, 40, 'adjust', outlet_b, 'test' from t;
insert into orders (merchant_id, membership_id, amount_minor, currency, external_ref) select a, ma, 50000, 'NPR', 'dr-o1' from t;
update t set o1 = (select id from orders where external_ref = 'dr-o1' and merchant_id = t.a);
insert into points_ledger (merchant_id, membership_id, delta, kind, order_id) select a, ma, 25, 'earn_order', o1 from t;
insert into consent_events (customer_id, merchant_id, choice, old_value, new_value, actor)
  select dee, a, 'phone_link', null, '+9779841000077', '00000000-0000-0000-0000-0000000d7a01' from t;
insert into redemptions (merchant_id, membership_id, points, discount_minor, status, claim_code)
  select a, ma, 10, 0, 'available', 'DRV0001' from t;
insert into phone_links (merchant_id, created_by, account_id, phone_customer_id, membership_id, phone)
  select a, '00000000-0000-0000-0000-0000000d7a01', dee, gen_random_uuid(), ma, '+9779841000077' from t;
update t set bal = (select points_balance from memberships where id = t.ma),
             bills = (select count(*) from orders where membership_id = t.ma),
             ledger = (select count(*) from points_ledger where membership_id = t.ma);

-- download
set local role anon;
select throws_ok($$ select export_my_data() $$, '42501', null, 'visitors can''t export');
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000d7a03');
update t set ex = export_my_data();
select is((select ex->'account'->>'email' from t), 'dr-dee@example.test', 'the export has her account');
select is((select jsonb_array_length(ex->'cards') from t), 2, 'and both cards');
select is((select (c->>'points_balance')::int from t, jsonb_array_elements(ex->'cards') c where c->>'shop_link' = 'dr-momo'),
          (select bal from t), 'with each balance');
select ok((select jsonb_array_length(c->'points_history') >= 1 and jsonb_array_length(c->'bills') = 1
                  and jsonb_array_length(c->'vouchers') = 1 and jsonb_array_length(c->'inbox') >= 1
             from t, jsonb_array_elements(ex->'cards') c where c->>'shop_link' = 'dr-momo'),
          'history, bills, vouchers and inbox are in it');
select ok((select jsonb_array_length(ex->'consent_log') >= 1 from t), 'the consent log is in it');
select ok((select count(*) >= 2 from my_consent_log()), 'My account lists her choices');
select is((select who from my_consent_log() where choice = 'marketing' and old_value is not null), 'you', 'her own change is marked as hers');
select is((select ex->'phone_links'->0->>'phone' from t), '+9779841000077', 'and her phone links');
select pg_temp.act_as('00000000-0000-0000-0000-0000000d7a04');
select is((select count(*) from jsonb_array_elements(export_my_data()->'cards') c where c->>'shop_link' = 'dr-tea'), 0::bigint,
          'another customer''s export has only their own cards');
select is(jsonb_array_length(export_my_data()->'cards'), 1, 'Eli sees one card');

-- delete: refusals
select pg_temp.act_as('00000000-0000-0000-0000-0000000d7a03');
select throws_ok($$ select delete_my_account('delete') $$, null,
                 'Type DELETE in capital letters to delete your account.', 'the word must be typed exactly');
select pg_temp.act_as('00000000-0000-0000-0000-0000000d7a01');
select throws_ok($$ select delete_my_account('DELETE') $$, null,
                 'You work at a shop on RewardCard. Ask its owner to remove you, or hand the shop over, before deleting your account.',
                 'shop staff can''t delete their account here');
set local role anon;
select throws_ok($$ select delete_my_account('DELETE') $$, '42501', null, 'visitors can''t call it');
set local role authenticated;

-- delete
select pg_temp.act_as('00000000-0000-0000-0000-0000000d7a03');
select lives_ok($$ select delete_my_account('DELETE') $$, 'Dee deletes her account');
select is(my_profile(), null, 'her sign-in no longer reaches the record');
select is(jsonb_array_length(my_cards()), 0, 'and no cards show');
select is(export_my_data()->'account', 'null'::jsonb, 'a new export is empty');
select is((select count(*) from my_consent_log()), 0::bigint, 'and no choices show');
reset role;

select is((select row(name, email, phone, phone_raw, birthdate, user_id)::text from customers where id = (select dee from t)),
          row(null::text, null::text, null::text, null::text, null::date, null::uuid)::text,
          'name, email, phone and birthdate are gone and the record is detached');
select isnt((select deleted_at from customers where id = (select dee from t)), null, 'the record is marked deleted');
select ok((select bool_and(closed_at is not null and points_balance = 0 and not marketing_opt_in and not show_on_leaderboard
                           and shop_name is null)
             from memberships where customer_id = (select dee from t)), 'both cards are closed, empty and opted out');
select is((select -delta from points_ledger where membership_id = (select ma from t) and kind = 'expire'), (select bal from t),
          'the balance is forfeited with one ledger row');
select is((select points_balance from outlet_balances where membership_id = (select mb from t) and outlet_id = (select outlet_b from t)), 0,
          'per-outlet balances are forfeited too');
select is((select status from redemptions where claim_code = 'DRV0001'), 'expired', 'the unused voucher lapses');
select is((select count(*) from notifications where membership_id in (select ma from t union select mb from t)), 0::bigint, 'her inbox is emptied');
select ok((select (select count(*) from orders where membership_id = t.ma) = t.bills
                  and (select count(*) from points_ledger where membership_id = t.ma) = t.ledger + 1 from t),
          'the shop keeps its bills and points records');
select is((select phone from phone_links where account_id = (select dee from t)), null, 'the phone in the link record is blanked');
select is((select count(*) from consent_events where customer_id = (select dee from t) and choice = 'phone_link'
           and (new_value is not null or old_value is not null)), 0::bigint, 'the phone number in the consent log is blanked');
select ok((select email = id::text || '@deleted.invalid' and banned_until > now() + interval '50 years'
                  and banned_until < 'infinity' and phone is null
             from auth.users where id = '00000000-0000-0000-0000-0000000d7a03'), 'the old sign-in is scrubbed and blocked');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000d7a03');
select throws_ok($$ select claim_customer() $$, '42501', 'This account was deleted.',
                 'a still-valid token can''t start a new record');
select throws_ok($$ select join_merchant('dr-tea', 'Dee again') $$, '42501', null, 'or join a shop');

-- the shop voids an old bill of the closed card: no points move
select pg_temp.act_as('00000000-0000-0000-0000-0000000d7a01');
select lives_ok($$ select void_sale((select o1 from t)) $$, 'the shop can still void her old bill');
reset role;
select isnt((select voided_at from orders where id = (select o1 from t)), null, 'the bill is voided');
select is((select count(*) from points_ledger where order_id = (select o1 from t) and kind = 'reversal'), 0::bigint,
          'and no points are posted for it');
select is((select points_balance from memberships where id = (select ma from t)), 0, 'the closed card stays at 0');

-- a closed card takes nothing new
select throws_ok($$ insert into points_ledger (merchant_id, membership_id, delta, kind) select a, ma, 5, 'adjust' from t $$,
                 '42501', 'This card is closed: its owner deleted their RewardCard account.', 'no points go onto a closed card');
select throws_ok($$ insert into orders (merchant_id, membership_id, amount_minor, currency) select a, ma, 100, 'NPR' from t $$,
                 '42501', null, 'and no new bills');
select throws_ok($$ insert into redemptions (merchant_id, membership_id, points, discount_minor, status, claim_code)
                    select a, ma, 1, 0, 'available', 'DRV0002' from t $$, '42501', null, 'or vouchers');
select throws_ok($$ insert into checkins (merchant_id, outlet_id, membership_id, local_date)
                    select a, (select id from outlets where merchant_id = t.a limit 1), ma, current_date from t $$,
                 '42501', null, 'or check-ins');

select * from finish();
rollback;
