-- Run with: npx supabase test db
-- Outlet details, status, currency and the outlet chosen for a sale.
begin;
select plan(14);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000009a1', 'o-owner@example.test',  'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000009a3', 'o-om@example.test',     'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000009a4', 'o-cashier@example.test','authenticated', 'authenticated');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (m uuid, main uuid, lake uuid, sita uuid);
grant select, insert, update on t to authenticated;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000009a1');
update t set m = create_merchant('Outlet Cafe', 'outlet-cafe', 'NPR');
update t set main = (select id from outlets where merchant_id = (select m from t));
select is((select status from outlets where id = (select main from t)), 'active', 'the first outlet is active');
select is((select currency from outlets where id = (select main from t)), 'NPR', 'an outlet takes the shop''s currency');

select lives_ok($$ insert into outlets(merchant_id, name, address, phone, timezone)
  select m, 'Lakeside', '{"line1":"Lakeside Rd 6","city":"Pokhara"}', '061-000000', 'Asia/Kathmandu' from t $$,
  'the owner adds an outlet with an address');
update t set lake = (select id from outlets where name = 'Lakeside');
select throws_ok($$ insert into outlets(merchant_id, name, currency) select m, 'Dollar shop', 'USD' from t $$,
  'An outlet uses the shop''s currency (NPR).', 'an outlet can''t use another currency');
select throws_ok($$ insert into outlets(merchant_id, name, timezone) select m, 'Nowhere', 'Mars/Olympus' from t $$,
  'Unknown time zone Mars/Olympus.', 'an outlet''s time zone must be real');

-- staff rows are written by the staff functions; tests seed them directly as the superuser
reset role;
insert into staff(merchant_id, user_id, role, outlet_id)
  select m, '00000000-0000-0000-0000-0000000009a3'::uuid, 'outlet_manager', lake from t union all
  select m, '00000000-0000-0000-0000-0000000009a4'::uuid, 'cashier', null from t;
set local role authenticated;
update t set sita = enrol_member(m, 'Sita', '9800000301');

-- the sale's outlet
select throws_ok($$ select commit_sale(m, sita, 10000, 'O-1') from t $$, 'Choose the outlet for this sale.',
  'with two open outlets, a sale must name one');
select commit_sale(m, sita, 10000, 'O-2', null, null, 0, null, lake) from t;
select is((select outlet_id from orders where external_ref = 'O-2'), (select lake from t),
  'a sale at Lakeside is recorded at Lakeside');

-- pausing
update outlets set status = 'paused' where id = (select lake from t);
select is((select active from outlets where id = (select lake from t)), false, 'pausing clears the old active flag');
select throws_ok($$ select commit_sale(m, sita, 10000, 'O-3', null, null, 0, null, lake) from t $$,
  'That outlet is not open at this shop.', 'a paused outlet takes no sales');
select lives_ok($$ select commit_sale(m, sita, 10000, 'O-4') from t $$,
  'with one open outlet left, a sale goes there without choosing');
update outlets set status = 'active' where id = (select lake from t);

-- outlet manager edits their own outlet only
select pg_temp.act_as('00000000-0000-0000-0000-0000000009a3');
update outlets set phone = '061-111111' where id = (select lake from t);
update outlets set phone = '01-999999' where id = (select main from t);
select pg_temp.act_as('00000000-0000-0000-0000-0000000009a1');
select is((select phone from outlets where id = (select lake from t)), '061-111111', 'an outlet manager edits their own outlet');
select is((select phone from outlets where id = (select main from t)), null, 'but not another outlet');

-- cashier
select pg_temp.act_as('00000000-0000-0000-0000-0000000009a4');
update outlets set name = 'Hacked' where id = (select main from t);
select is((select name from outlets where id = (select main from t)), 'Main', 'a cashier cannot edit outlets');
select is((select count(*)::int from outlets where merchant_id = (select m from t)), 2, 'a cashier can see the outlets (for the till picker)');

select * from finish();
rollback;
