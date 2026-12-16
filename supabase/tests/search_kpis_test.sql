-- Run with: npx supabase test db
-- Member search and Overview totals past the API's 1,000-row limit.
begin;
select plan(14);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000005a1', 'search-owner@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000005b1', 'search-other@example.test', 'authenticated', 'authenticated');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

create temp table t (merchant uuid, last_member uuid);
grant select, insert on t to authenticated;
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000005a1');
insert into t(merchant) select create_merchant('Search Cafe', 'search-cafe', 'NPR');
reset role;

-- 1,205 members (phones are stored in international form since 20261216180000)
insert into customers(name, phone)
  select 'Member ' || i, '+97798' || lpad(i::text, 8, '0') from generate_series(1, 1204) i;
insert into customers(name, phone) values ('Zara Thapa', '+9779805551234');
insert into memberships(merchant_id, customer_id, created_at)
  select (select merchant from t), c.id, now() - make_interval(secs => 2000 - row_number() over (order by c.created_at, c.name))
    from customers c where c.name like 'Member %' or c.name = 'Zara Thapa';
update t set last_member = (select mb.id from memberships mb join customers c on c.id = mb.customer_id where c.name = 'Zara Thapa');
insert into points_ledger(merchant_id, membership_id, delta, kind, note)
  select merchant, last_member, 777, 'adjust', 'test' from t;
-- 1,100 bills of Rs 10 today, 3 of them voided
insert into orders(merchant_id, membership_id, amount_minor, currency, external_ref, voided_at)
  select (select merchant from t), (select last_member from t), 1000, 'NPR', 'S-' || i,
         case when i <= 3 then now() end
    from generate_series(1, 1100) i;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000005a1');
select is((select total_count::int from search_members((select merchant from t)) limit 1), 1205,
  'the total counts all 1,205 members, past the 1,000-row API limit');
select is((select count(*)::int from search_members((select merchant from t), null, 'recent', 500)), 200,
  'one page is at most 200 rows');
select is((select name from search_members((select merchant from t), '5551234') limit 1), 'Zara Thapa',
  'the last digits of a phone number find the member');
select is((select name from search_members((select merchant from t), 'zara') limit 1), 'Zara Thapa',
  'names match without regard to case');
select is((select count(*)::int from search_members((select merchant from t), 'nobody-like-this')), 0, 'no match, no rows');
select is((select name from search_members((select merchant from t), null, 'points') limit 1), 'Zara Thapa',
  'sorting by points puts the biggest balance first');
select is((select count(*)::int from search_members((select merchant from t), null, 'recent', 50, 1200)), 5,
  'the last page has the last 5 members');
select is((select name from search_members((select merchant from t), null, 'recent', 1, 0, (select last_member from t))),
  'Zara Thapa', 'one member can be fetched by id');

select is((select (merchant_kpis(merchant)->>'customers')::int from t), 1205, 'Overview counts all 1,205 customers');
select is((select (merchant_kpis(merchant)->>'orders')::int from t), 1097, 'Overview counts 1,097 live bills');
select is((select (merchant_kpis(merchant)->>'voided')::int from t), 3, 'and reports 3 voided bills separately');
select is((select (merchant_kpis(merchant)->>'net_minor')::bigint from t), 1097000::bigint, 'net revenue leaves voided bills out');
select is((select jsonb_array_length(merchant_kpis(merchant, 14)->'daily') from t), 14, 'the chart has 14 days');

select pg_temp.act_as('00000000-0000-0000-0000-0000000005b1');
select throws_ok($$ select * from search_members((select merchant from t)) $$, null,
  'someone who is not staff of the shop cannot search its members');

select * from finish();
rollback;
