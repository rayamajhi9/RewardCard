-- Run with: npx supabase test db
-- Phase 4 gate: a new shop's whole billing journey, end to end.
-- sign up -> trial -> trial ends (Free, data kept, limits apply) -> choose Plus -> RewardCard records payment
-- -> limit raised -> every change audited.
begin;
select plan(16);

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000b9a01', 'gate-owner@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000b9a02', 'gate-po@example.test',    'authenticated', 'authenticated', now());
insert into platform_admins (user_id, role) values ('00000000-0000-0000-0000-0000000b9a02', 'owner');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (m uuid);
grant select, update on t to authenticated;
insert into t default values;

-- 1. sign up: a new shop starts on a 14-day Growth trial
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000b9a01');
update t set m = create_merchant('Gate Momo', 'gate-momo', 'NPR');
select is((select entitlements(m)->>'plan' from t), 'growth', 'a new shop gets Growth');
select is((select entitlements(m)->>'state' from t), 'trialing', '... on a trial');
select lives_ok($$ insert into outlets (merchant_id, name) select m, 'Second' from t $$, 'the trial allows a second outlet');

-- 2. the trial ends without payment: Free, the extra outlet is kept, but no new ones
reset role;
update merchants set status = 'active' where id = (select m from t);
update subscriptions set period_end = now() - interval '1 minute' where merchant_id = (select m from t);
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000b9a01');
select is((select entitlements(m)->>'plan' from t), 'free', 'after the trial the shop is on Free');
select is((select count(*)::int from outlets where merchant_id = (select m from t)), 2, 'both outlets are kept');
select throws_ok($$ insert into outlets (merchant_id, name) select m, 'Third' from t $$, 'P0001',
  'Your Free plan allows 1 outlet. Upgrade on the Billing page to add more.', 'a new outlet is refused on Free');
select isnt((select history_since(m) from t), null, 'Free shows limited history');

-- 3. the owner chooses Plus monthly: an invoice, no change until it is paid
select is((select billing_choose_plan(m, 'plus', 'month')->'open_invoice'->>'amount_minor' from t), '400000',
          'Plus monthly is NPR 4,000');
select is((select entitlements(m)->>'plan' from t), 'free', 'still Free until paid');

-- 4. RewardCard records the eSewa payment
select pg_temp.act_as('00000000-0000-0000-0000-0000000b9a02');
select lives_ok($$ select admin_record_payment(m, 'esewa', 'GATE-1') from t $$, 'a platform owner records the payment');
select throws_ok($$ select admin_record_payment(m, 'esewa', 'GATE-1') from t $$, null, null, 'the same payment can''t be recorded twice');

-- 5. the shop is on Plus and the limit is raised
select pg_temp.act_as('00000000-0000-0000-0000-0000000b9a01');
select is((select entitlements(m)->>'plan' || '/' || (entitlements(m)->>'state') from t), 'plus/active', 'the shop is on Plus');
select lives_ok($$ insert into outlets (merchant_id, name) select m, 'Third' from t $$, 'the third outlet now fits');
select is((select history_since(m) from t), null, 'Plus has full history');

-- 6. the trail: subscription events and the platform audit log
reset role;
select ok((select count(*) from subscription_events where merchant_id = (select m from t)) >= 3,
          'trial, plan choice and payment are in the subscription history');
select is((select reason from platform_audit_log where action = 'billing.payment' and merchant_id = (select m from t)
            order by at desc limit 1), 'NPR 4000.00 via esewa, ref GATE-1', 'the payment is in the platform audit log');

select * from finish();
rollback;
