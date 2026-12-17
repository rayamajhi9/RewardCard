-- Run with: npx supabase test db
-- Phase 5 gate: one customer holds several memberships with separate balances and histories.
-- find a shop in the directory -> join -> check in at its outlet -> a second shop enrols her by phone
-- and she earns there -> she links that card at its till -> My cards shows both, each with its own
-- balance, code and history -> neither shop sees the other's card -> her data export has both.
begin;
select plan(18);

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000c5a01', 'gate5-owner-a@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000c5a02', 'gate5-owner-b@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000c5a03', 'gate5-sita@example.test',    'authenticated', 'authenticated', now());

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (a uuid, b uuid, ma uuid, mb uuid, code text, link text, cards jsonb, bcode text);
grant select, update on t to authenticated, anon;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000c5a01');
update t set a = create_merchant('Gate5 Momo', 'gate5-momo', 'NPR');
select pg_temp.act_as('00000000-0000-0000-0000-0000000c5a02');
update t set b = create_merchant('Gate5 Tea', 'gate5-tea', 'NPR');
reset role;
update merchants set status = 'active' where id in (select a from t union select b from t);
update merchants set listed = true where id = (select a from t);
insert into earning_rules (merchant_id, kind, params) select a, 'checkin', '{"points": 5}' from t;
update t set code = (select checkin_code from outlets where merchant_id = t.a limit 1);

-- 1. a visitor finds the momo shop in the directory; the unlisted tea shop is not there
set local role anon;
select is((select count(*) from shop_directory('Gate5')), 1::bigint, 'the directory shows only the listed shop');

-- 2. Sita joins the momo shop and checks in at its outlet
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000c5a03');
update t set ma = join_merchant('gate5-momo', 'Sita');
select is((select points_earned from check_in((select code from t))), 5, 'checking in at the outlet earns the shop''s points');

-- 3. the tea shop enrols her by phone at its till, and she earns 40 there
select pg_temp.act_as('00000000-0000-0000-0000-0000000c5a02');
update t set mb = enrol_member((select b from t), 'Sita T', '+9779841555001');
reset role;
insert into points_ledger (merchant_id, membership_id, delta, kind, note) select b, mb, 40, 'adjust', 'gate' from t;
update t set bcode = (select card_code from memberships where id = t.mb);
set local role authenticated;

-- 4. she links that card at the tea till
select pg_temp.act_as('00000000-0000-0000-0000-0000000c5a03');
select is(jsonb_array_length(my_cards()), 1, 'before linking she sees one card');
update t set link = request_phone_link('+9779841555001')->>'code';
select pg_temp.act_as('00000000-0000-0000-0000-0000000c5a02');
select is(till_link_phone((select b from t), (select mb from t), (select link from t)), 'linked', 'the tea till links her card');

-- 5. My cards: two memberships, separate balances, codes and histories
select pg_temp.act_as('00000000-0000-0000-0000-0000000c5a03');
update t set cards = my_cards();
select is((select jsonb_array_length(cards) from t), 2, 'she now holds two cards');
select is((select (c->>'points_balance')::int from t, jsonb_array_elements(cards) c where c->>'slug' = 'gate5-momo'),
          (select points_balance from memberships where id = (select ma from t)), 'the momo card shows its own balance');
select is((select (c->>'points_balance')::int from t, jsonb_array_elements(cards) c where c->>'slug' = 'gate5-tea'), 40,
          'the tea card shows its own 40 points, not a sum');
select isnt((select card_code from memberships where id = (select ma from t)),
            (select card_code from memberships where id = (select mb from t)), 'each card has its own code');
select ok((select bool_and(merchant_id = (select a from t)) from points_ledger where membership_id = (select ma from t))
          and (select bool_and(merchant_id = (select b from t)) from points_ledger where membership_id = (select mb from t)),
          'each history stays with its own shop');
select ok((select count(*) from points_ledger where membership_id = (select mb from t)) >= 1
          and (select count(*) from points_ledger where membership_id = (select ma from t)) >= 1,
          'she can read both histories');

-- 6. each shop sees only its own card
select pg_temp.act_as('00000000-0000-0000-0000-0000000c5a01');
select is((select count(*) from memberships where id = (select mb from t)), 0::bigint, 'the momo shop can''t see her tea card');
select is((select count(*) from points_ledger where membership_id = (select mb from t)), 0::bigint, '... or its history');
select is((select count(*) from search_members((select a from t), (select bcode from t))), 0::bigint,
          'the momo till can''t find the tea card by its code');
select is((select count(*) from search_members((select a from t), 'Sita T')), 0::bigint,
          'or the name the tea shop uses for her');
select pg_temp.act_as('00000000-0000-0000-0000-0000000c5a02');
select is((select count(*) from points_ledger where membership_id = (select ma from t)), 0::bigint, 'the tea shop can''t see the momo history');
select is((select count(*) from checkins where membership_id = (select ma from t)), 0::bigint, '... or her momo check-in');

-- 7. her export holds both cards, each with its own history
select pg_temp.act_as('00000000-0000-0000-0000-0000000c5a03');
select is((select count(*) from jsonb_array_elements(export_my_data()->'cards') c
            where jsonb_array_length(c->'points_history') >= 1), 2::bigint, 'her data download has both cards with their histories');
select ok((select bool_and(e->>'shop' is not null) from jsonb_array_elements(export_my_data()->'consent_log') e
            where e->>'choice' = 'marketing'), 'and each consent choice names its shop');

select * from finish();
rollback;
