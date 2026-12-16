-- Run with: npx supabase test db
-- Phase 4 task 1: plans, prices, subscriptions, billing status and entitlements.
begin;
select plan(34);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000b1c01', 'bc-owner@example.test',  'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000b1c02', 'bc-other@example.test',  'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000b1c03', 'bc-admin@example.test',  'authenticated', 'authenticated');
insert into platform_admins (user_id, role) values ('00000000-0000-0000-0000-0000000b1c03', 'support');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (m uuid, other uuid);
grant select, update on t to authenticated;
insert into t default values;

-- the price list is public
set local role anon;
select is((select count(*)::int from plans), 3, 'anyone can read the three plans');
select is((select max_outlets from plans where code = 'free'), 1, 'Free allows 1 outlet');
select is((select max_members from plans where code = 'plus'), null, 'Plus has no member limit');
select is((select amount_minor from plan_prices where plan = 'growth' and currency = 'NPR' and interval = 'month'),
          150000::bigint, 'Growth costs NPR 1,500 a month');
select is((select count(*)::int from plan_prices p
            where interval = 'year'
              and amount_minor <> 10 * (select amount_minor from plan_prices q
                                         where q.plan = p.plan and q.currency = p.currency and q.interval = 'month')),
          0, 'a year costs 10 months everywhere');
select throws_ok($$ insert into plans (code, name, sort) values ('free', 'x', 9) $$, '42501', null, 'visitors can''t change plans');
select throws_ok($$ select entitlements(gen_random_uuid()) $$, '42501', null, 'visitors can''t call entitlements');

-- a new shop starts a 14-day Growth trial
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1c01');
update t set m = create_merchant('Billing Cafe', 'bc-cafe', 'NPR');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1c02');
update t set other = create_merchant('Other Cafe', 'bc-other', 'NPR');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1c01');

select is(entitlements((select m from t))->>'plan', 'growth', 'a new shop is on Growth');
select is(entitlements((select m from t))->>'state', 'trialing', 'a new shop is on a trial');
select ok((entitlements((select m from t))->>'period_end')::timestamptz between now() + interval '14 days'
                                                                        and now() + interval '16 days',
          'the trial ends after 14 days, at local midnight');
select is((select plan from merchants where id = (select m from t)), 'growth', 'merchants.plan matches the subscription');
select is((entitlements((select m from t))->'limits'->>'outlets')::int, 3, 'Growth limits are returned');
select is((entitlements((select m from t))->'usage'->>'staff')::int, 1, 'the owner counts as one staff member');
select is((entitlements((select m from t))->'features'->>'full_history')::boolean, true, 'Growth has full history');
select throws_ok($$ select entitlements((select other from t)) $$, '42501', null, 'staff can''t see another shop''s plan');

-- no direct access to billing tables
select throws_ok($$ select * from subscriptions $$, '42501', null, 'subscriptions can''t be read directly');
select throws_ok($$ update subscriptions set plan = 'plus' $$, '42501', null, 'subscriptions can''t be changed directly');
select throws_ok($$ select * from billing_payments $$, '42501', null, 'payments can''t be read directly');
select throws_ok($$ select * from billing_invoices $$, '42501', null, 'invoices can''t be read directly');
select throws_ok($$ select * from promotions $$, '42501', null, 'promotions can''t be read directly');
select throws_ok($$ select * from subscription_events $$, '42501', null, 'billing history can''t be read directly');
select throws_ok($$ select billing_status((select m from t)) $$, '42501', null, 'billing_status is internal');
select throws_ok($$ update merchants set plan = 'plus' where id = (select m from t) $$, '42501', null,
  'the owner still can''t change merchants.plan');

-- a RewardCard admin can read any shop's entitlements
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1c03');
select is(entitlements((select m from t))->>'plan', 'growth', 'platform admins can read entitlements');

-- states worked out from the dates (rows set as superuser, as the billing functions will)
reset role;
create function pg_temp.st(p_status text, p_end interval, p_cancel boolean default false) returns text language plpgsql as $$
begin
  update subscriptions set status = p_status, plan = 'growth', period_end = now() + p_end, cancel_at_period_end = p_cancel
   where merchant_id = (select m from t);
  return (select plan || '/' || state from billing_status((select m from t)));
end $$;
select is(pg_temp.st('trialing', '-1 minute'), 'free/free', 'an unpaid trial ends on Free');
select is(pg_temp.st('active', '10 days'), 'growth/active', 'a paid period is active');
select is(pg_temp.st('active', '-3 days'), 'growth/past_due', 'an unpaid renewal has 7 days'' grace');
select is(pg_temp.st('active', '-8 days'), 'free/free', 'after the grace the shop is on Free');
select is(pg_temp.st('active', '3 days', true), 'growth/canceling', 'a cancelled plan runs to the end of the period');
select is(pg_temp.st('active', '-1 minute', true), 'free/free', 'a cancelled plan has no grace');
select is(pg_temp.st('comp', '-1 minute'), 'free/free', 'a free plan from RewardCard ends on its date');

-- billing history is append-only
insert into subscription_events (merchant_id, action) values ((select m from t), 'test');
select throws_ok($$ update subscription_events set action = 'x' where merchant_id = (select m from t) $$, '42501', null,
  'billing history can''t be edited, even by the database owner');
insert into billing_payments (merchant_id, kind, amount_minor, currency, method, reference, recorded_by)
values ((select m from t), 'payment', 150000, 'NPR', 'bank', 'BC-REF-1', '00000000-0000-0000-0000-0000000b1c03');
select throws_ok($$ delete from billing_payments where reference = 'BC-REF-1' $$, '42501', null, 'payments can''t be deleted');
select throws_ok($$ insert into billing_payments (merchant_id, kind, amount_minor, currency, method, reference, recorded_by)
                    values ((select m from t), 'payment', 150000, 'NPR', 'bank', 'BC-REF-1', '00000000-0000-0000-0000-0000000b1c03') $$,
  '23505', null, 'the same payment reference can''t be recorded twice');

select * from finish();
rollback;
