-- Run with: npx supabase test db
-- Phase 4 task 6: Free shows the last 30 days of history in charts and exports.
begin;
select plan(9);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000b1f01', 'hl-owner@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000b1f02', 'hl-other@example.test', 'authenticated', 'authenticated');
create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (m uuid);
grant select, update on t to authenticated;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1f01');
update t set m = create_merchant('History Cafe', 'hl-cafe', 'NPR');
reset role;
insert into orders(merchant_id, amount_minor, currency, external_ref, ordered_at)
  select (select m from t), 1000, 'NPR', r, ts
    from (values ('OLD', now() - interval '60 days'), ('NEW', now() - interval '2 days')) v(r, ts);
set local role authenticated;

select is((select history_since(m) from t), null, 'a Growth trial has full history');
select is((select jsonb_array_length(merchant_kpis(m, 90)->'daily') from t), 90, 'Growth can chart 90 days');
select is((select (merchant_kpis(m)->>'orders')::int from t), 2, 'Growth totals count every order');

reset role;
update subscriptions set plan = 'free', status = 'free', period_end = null where merchant_id = (select m from t);
set local role authenticated;
select is((select history_since(m) from t),
          ((now() at time zone 'Asia/Kathmandu')::date - 29)::timestamp at time zone 'Asia/Kathmandu',
          'on Free history starts at local midnight 29 days ago (30 days with today)');
select is((select jsonb_array_length(merchant_kpis(m, 90)->'daily') from t), 30, 'on Free the chart is capped at 30 days');
select is((select jsonb_array_length(merchant_kpis(m, 14)->'daily') from t), 14, 'shorter charts are unchanged');
select is((select (merchant_kpis(m)->>'orders')::int from t), 1, 'on Free the totals cover the last 30 days');

select pg_temp.act_as('00000000-0000-0000-0000-0000000b1f02');
select throws_ok($$ select history_since(m) from t $$, '42501', null, 'another shop''s staff can''t ask');
set local role anon;
select throws_ok($$ select history_since(gen_random_uuid()) $$, '42501', null, 'visitors can''t ask');

select * from finish();
rollback;
