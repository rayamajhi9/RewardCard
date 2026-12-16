-- Run with: npx supabase test db
-- Phase 3 gate: an NPR shop in Asia/Kathmandu and a JPY shop in Asia/Tokyo take
-- bills just after and just before local midnight. Amounts keep their own
-- decimals, the same whole-unit bill earns the same points, KPI days and
-- check-in days follow each shop's own clock, and voids undo exactly.
begin;
select plan(16);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000006a1', 'gate-owner@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000006a2', 'gate-member@example.test', 'authenticated', 'authenticated');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

create temp table g (code char(3), tz text, m uuid, member uuid, unit bigint, d date,
                     late_ord uuid, early_ord uuid);
insert into g(code, tz) values ('NPR', 'Asia/Kathmandu'), ('JPY', 'Asia/Tokyo');
grant select, update on g to authenticated;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000006a1');
update g set m = create_merchant('Gate ' || code, 'gate-' || lower(code), code);
reset role;
update merchants set timezone = g.tz, status = 'active' from g where merchants.id = g.m;
-- yesterday in each shop's own calendar, so both bills are in the past
update g set unit = currency_unit(code), d = (now() at time zone tz)::date - 1;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000006a1');
update g set member = enrol_member(m, 'Gate member', 'gate-' || lower(code) || '@example.test');

-- 23:50 the evening before, and 00:10 on day d, local time; 1,500 whole units each
update g set late_ord = (commit_sale(m, member, 1500 * unit, 'GATE-LATE', null, null, 0, null, null,
                           ((d - 1)::timestamp + time '23:50') at time zone tz)->>'order_id')::uuid;
update g set early_ord = (commit_sale(m, member, 1500 * unit, 'GATE-EARLY', null, null, 0, null, null,
                            (d::timestamp + time '00:10') at time zone tz)->>'order_id')::uuid;

-- amounts keep their own decimals
select is((select amount_minor from orders where id = (select early_ord from g where code = 'NPR')), 150000::bigint,
  'NPR: Rs 1,500 is stored as 150,000 paisa');
select is((select amount_minor from orders where id = (select early_ord from g where code = 'JPY')), 1500::bigint,
  'JPY: ¥1,500 is stored as 1,500 yen');
select is((select currency from orders where id = (select early_ord from g where code = 'JPY')), 'JPY',
  'each order records its shop''s currency');

-- the same whole-unit bill earns the same points in both shops
select is((select count(distinct points_balance)::int from memberships where id in (select member from g)), 1,
  'both members have the same points after the same bills');
select ok((select min(points_balance) from memberships where id in (select member from g)) > 0, 'and they earned some');

-- the instants are right: 00:10 Kathmandu is 18:25 UTC the day before, 00:10 Tokyo is 15:10 UTC
select is((select to_char(ordered_at at time zone 'UTC', 'HH24:MI') from orders where id = (select early_ord from g where code = 'NPR')),
  '18:25', 'NPR: 00:10 local is stored as 18:25 UTC');
select is((select to_char(ordered_at at time zone 'UTC', 'HH24:MI') from orders where id = (select early_ord from g where code = 'JPY')),
  '15:10', 'JPY: 00:10 local is stored as 15:10 UTC');

-- KPI days follow the shop's clock: one bill on d - 1 and one on d, not both on the UTC day
create temp table k as select code, d, unit, merchant_kpis(m, 14) j from g;
select is((select (x->>'net_minor')::bigint from k, jsonb_array_elements(j->'daily') x
            where code = 'NPR' and (x->>'day')::date = k.d), 150000::bigint, 'NPR: the 00:10 bill counts on its local day');
select is((select (x->>'net_minor')::bigint from k, jsonb_array_elements(j->'daily') x
            where code = 'NPR' and (x->>'day')::date = k.d - 1), 150000::bigint, 'NPR: the 23:50 bill counts on the day before');
select is((select (x->>'net_minor')::bigint from k, jsonb_array_elements(j->'daily') x
            where code = 'JPY' and (x->>'day')::date = k.d), 1500::bigint, 'JPY: the 00:10 bill counts on its local day');
select is((select (x->>'net_minor')::bigint from k, jsonb_array_elements(j->'daily') x
            where code = 'JPY' and (x->>'day')::date = k.d - 1), 1500::bigint, 'JPY: the 23:50 bill counts on the day before');
select is((select (j->>'net_minor')::bigint from k where code = 'JPY'), 3000::bigint, 'JPY: the shop total is ¥3,000');

-- check-ins are stamped with the shop's local date
reset role;
update outlets set active = true, checkin_code = 'GATE-' || g.code from g where outlets.merchant_id = g.m;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000006a2');
select check_in('GATE-NPR'); select check_in('GATE-JPY');
reset role;
select is((select local_date from checkins c join g on g.m = c.merchant_id where g.code = 'NPR'),
  (now() at time zone 'Asia/Kathmandu')::date, 'NPR: a check-in is dated by Kathmandu''s calendar');
select is((select local_date from checkins c join g on g.m = c.merchant_id where g.code = 'JPY'),
  (now() at time zone 'Asia/Tokyo')::date, 'JPY: a check-in is dated by Tokyo''s calendar');

-- voiding undoes exactly, in both currencies
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000006a1');
select void_sale(late_ord), void_sale(early_ord) from g;
select is((select count(*)::int from memberships where id in (select member from g) and points_balance = 0), 2,
  'after voiding both bills each member is back to 0 points');
select is((select sum((merchant_kpis(m, 14)->>'net_minor')::bigint)::bigint from g), 0::bigint, 'and neither shop counts voided bills');

select * from finish();
rollback;
