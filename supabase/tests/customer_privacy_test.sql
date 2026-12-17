-- Run with: npx supabase test db
-- Phase 5 task 1: one customer, two shops; each shop sees only its own relationship.
begin;
select plan(21);

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000c5a01', 'cp-owner-a@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000c5a02', 'cp-owner-b@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000c5a03', 'cp-ram@example.test',     'authenticated', 'authenticated', now());

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (a uuid, b uuid, ma uuid, mb uuid);
grant select, update on t to authenticated;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000c5a01');
update t set a = create_merchant('Privacy Momo', 'cp-momo', 'NPR');
select pg_temp.act_as('00000000-0000-0000-0000-0000000c5a02');
update t set b = create_merchant('Privacy Tea', 'cp-tea', 'NPR');
reset role;
update merchants set status = 'active' where id in (select a from t union select b from t);
set local role authenticated;

-- both shops enrol the same email under different names
select pg_temp.act_as('00000000-0000-0000-0000-0000000c5a01');
update t set ma = enrol_member(a, 'Ram Bahadur', 'cp-ram@example.test');
select pg_temp.act_as('00000000-0000-0000-0000-0000000c5a02');
update t set mb = enrol_member(b, 'Ram from the tea shop', 'cp-ram@example.test');
reset role;
select is((select count(distinct customer_id)::int from memberships where id in (select ma from t union select mb from t)), 1,
  'one person, one customer record, two cards');
select is((select name from customers where email = 'cp-ram@example.test'), null, 'a name typed by staff is not the person''s own name');
set local role authenticated;

-- each shop sees its own name for the member
select pg_temp.act_as('00000000-0000-0000-0000-0000000c5a02');
select is((select name from search_members((select b from t))), 'Ram from the tea shop', 'shop B sees its own name');
select is((select count(*)::int from memberships where id = (select ma from t)), 0, 'shop B can''t see shop A''s card');
select throws_ok($$ select user_id from customers $$, '42501', null, 'staff can''t read the account id');
select throws_ok($$ select phone_raw from customers $$, '42501', null, 'staff can''t read the original phone');
select throws_ok($$ select preferred_language from customers $$, '42501', null, 'staff can''t read the language');
select is((select email::text from customers), 'cp-ram@example.test', 'staff still see their member''s email');
select throws_ok($$ select created_at from customers $$, '42501', null, 'staff can''t see when the person first joined RewardCard');
select throws_ok($$ select set_member_name(ma, 'Hacked') from t $$, '42501', null, 'shop B can''t rename shop A''s member');
select lives_ok($$ select set_member_name(mb, 'Ram (tea)') from t $$, 'shop B renames its own member');
select pg_temp.act_as('00000000-0000-0000-0000-0000000c5a01');
select is((select name from search_members((select a from t))), 'Ram Bahadur', 'shop A still sees its own name');
select is((select count(*)::int from search_members((select a from t), 'tea')), 0, 'shop A can''t find the member by shop B''s name');

-- enrolling a known person looks the same as a new one
select is(pg_typeof(enrol_member((select a from t), 'Sita', 'cp-new@example.test'))::text, 'uuid', 'a new person: a card id');
select is((select enrol_member(a, 'Ram again', 'cp-ram@example.test') from t), (select ma from t), 'a known person: the same card, nothing more');

-- the customer signs in: their own profile, their own choices, logged
select pg_temp.act_as('00000000-0000-0000-0000-0000000c5a03');
select join_merchant('cp-momo', 'Ram');
select is((select my_profile()->>'name'), 'Ram', 'the customer''s own name is theirs');
select lives_ok($$ select set_member_prefs(ma, null, true, false) from t $$, 'the customer turns on offers and hides from the leaderboard');
reset role;
select is((select string_agg(choice || ':' || coalesce(old_value, '-') || '>' || new_value, ',' order by id)
             from consent_events where merchant_id = (select a from t) and old_value is not null),
          'marketing:false>true,leaderboard:true>false', 'both changes are in the consent log');
select throws_ok($$ delete from consent_events $$, '42501', null, 'the consent log can''t be changed');
select throws_ok($$ update consent_events set new_value = 'true' $$, '42501', null, 'nor edited');
delete from customers where email = 'cp-new@example.test';
select ok((select count(*) from consent_events where customer_id is null) >= 2, 'removing a customer keeps the log, without the link');

select * from finish();
rollback;
