-- Run with: npx supabase test db
-- Phase 5 task 5: the shop directory lists only active shops that chose to be listed.
begin;
select plan(14);

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000d1a01', 'dir-owner-a@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000d1a02', 'dir-owner-b@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000d1a03', 'dir-cashier@example.test', 'authenticated', 'authenticated', now());

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (a uuid, b uuid);
grant select, update on t to authenticated, anon;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000d1a01');
update t set a = create_merchant('Zzdir Momo House', 'dir-momo', 'NPR');
select pg_temp.act_as('00000000-0000-0000-0000-0000000d1a02');
update t set b = create_merchant('Zzdir Tea 100%', 'dir-tea', 'NPR');
reset role;
update merchants set status = 'active' where id in (select a from t union select b from t);
update outlets set address = '{"city": "Pokhara"}' where merchant_id = (select a from t);
insert into staff (merchant_id, user_id, role) select a, '00000000-0000-0000-0000-0000000d1a03', 'cashier' from t;

select is((select listed from merchants where id = (select a from t)), false, 'a shop is not listed until it chooses to be');
set local role anon;
select is((select count(*) from shop_directory('zzdir')), 0::bigint, 'unlisted shops don''t appear');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000d1a03');
update merchants set listed = true where id = (select a from t);
reset role;
select is((select listed from merchants where id = (select a from t)), false, 'a cashier can''t list the shop');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000d1a01');
update merchants set listed = true where id = (select a from t);
select pg_temp.act_as('00000000-0000-0000-0000-0000000d1a02');
update merchants set listed = true where id = (select a from t);
update merchants set listed = true where id = (select b from t);
reset role;
select is((select listed from merchants where id = (select a from t)), true, 'the owner lists the shop');
select is((select count(*) from consent_events where merchant_id = (select a from t) and choice = 'directory'
           and new_value = 'true' and actor = '00000000-0000-0000-0000-0000000d1a01'), 1::bigint, 'the choice is logged with who made it');

set local role anon;
select is((select count(*) from shop_directory('zzdir')), 2::bigint, 'visitors see both listed shops');
select is((select city from shop_directory('zzdir momo')), 'Pokhara', 'with the main outlet''s city');
select is((select count(*) from shop_directory('zzdir', 'pokh')), 1::bigint, 'search by city');
reset role;
insert into outlets (merchant_id, name, address, status, active, created_at)
  select a, 'Old branch', '{"city": "Oldtown"}', 'closed', false, now() - interval '1 year' from t;
set local role anon;
select is((select city from shop_directory('zzdir momo')), 'Pokhara', 'a closed outlet''s city isn''t shown');
select is((select slug from shop_directory('100%')), 'dir-tea', 'a % in the search is matched literally');
select is((select count(*) from shop_directory('zzdir_')), 0::bigint, 'an _ in the search is matched literally');

reset role;
update merchants set status = 'suspended' where id = (select b from t);
set local role anon;
select is((select count(*) from shop_directory('zzdir')), 1::bigint, 'a suspended shop disappears even if listed');

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000d1a01');
update merchants set listed = false where id = (select a from t);
set local role anon;
select is((select count(*) from shop_directory('zzdir')), 0::bigint, 'unlisting takes the shop off at once');
select is((select listed from merchants where slug = 'dir-momo'), false, 'visitors can read the listed flag');

select * from finish();
rollback;
