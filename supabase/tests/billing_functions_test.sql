-- Run with: npx supabase test db
-- Phase 4 task 3: self-serve billing for shop owners and billing tools for RewardCard.
begin;
select plan(52);

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000b1e01', 'bf-owner@example.test',   'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000b1e02', 'bf-admin@example.test',   'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000b1e03', 'bf-cashier@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000b1e04', 'bf-other@example.test',   'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000b1e05', 'bf-po@example.test',      'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000b1e06', 'bf-ps@example.test',      'authenticated', 'authenticated', now());
insert into platform_admins (user_id, role) values
  ('00000000-0000-0000-0000-0000000b1e05', 'owner'), ('00000000-0000-0000-0000-0000000b1e06', 'support');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (m uuid, y uuid, end1 timestamptz, pay uuid);
grant select, update on t to authenticated;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e01');
update t set m = create_merchant('Billing Bistro', 'bf-bistro', 'NPR');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e04');
update t set y = create_merchant('Other Bistro', 'bf-other', 'NPR');
reset role;
insert into staff (merchant_id, user_id, role) select m, '00000000-0000-0000-0000-0000000b1e02', 'admin' from t;
insert into staff (merchant_id, user_id, role, outlet_id)
  select m, '00000000-0000-0000-0000-0000000b1e03', 'cashier', (select id from outlets where merchant_id = t.m limit 1) from t;
set local role authenticated;

-- who can see and change billing
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e03');
select throws_ok($$ select billing_overview(m) from t $$, '42501', null, 'a cashier can''t see billing');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e02');
select is((select (billing_overview(m)->>'can_manage')::boolean from t), false, 'a shop admin can see billing but not manage it');
select throws_ok($$ select billing_choose_plan(m, 'plus', 'month') from t $$, '42501', null, 'a shop admin can''t change the plan');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e04');
select throws_ok($$ select billing_choose_plan(m, 'plus', 'month') from t $$, '42501', null, 'another shop''s owner can''t change the plan');
select throws_ok($$ select admin_billing(m) from t $$, '42501', null, 'a shop owner can''t use the admin billing view');

-- the owner picks a plan: an open invoice, nothing changes until it is paid
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e01');
select is((select billing_overview(m)->>'pay_currency' from t), 'NPR', 'a Nepali shop pays in NPR');
select is((select billing_choose_plan(m, 'growth', 'month')->'open_invoice'->>'amount_minor' from t), '150000',
          'choosing Growth monthly opens an invoice for NPR 1,500');
select matches((select billing_overview(m)->'open_invoice'->>'reference' from t), '^RC-\d{6}$', 'the invoice has an RC- reference');
select is((select entitlements(m)->>'state' from t), 'trialing', 'the trial carries on until the invoice is paid');
select lives_ok($$ select billing_choose_plan(m, 'plus', 'month') from t $$, 'choosing again replaces the invoice');
select is((select count(*)::int from t, jsonb_array_elements(billing_overview(t.m)->'invoices') e where e->>'status' = 'open'), 1,
          'there is only ever one open invoice');
select throws_ok($$ select billing_choose_plan(m, 'plus', 'month', 'NOPE') from t $$, 'That promo code isn''t valid.',
  'an unknown promo code is refused');

-- promo codes are made by RewardCard owners
select throws_ok($$ select admin_save_promotion('LAUNCH50', 'percent', 50, null, 1, null, 1, true, 'launch') $$, '42501', null,
  'a shop owner can''t make promo codes');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e06');
select throws_ok($$ select admin_save_promotion('LAUNCH50', 'percent', 50, null, 1, null, 1, true, 'launch') $$, '42501', null,
  'RewardCard support can''t make promo codes');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e05');
select lives_ok($$ select admin_save_promotion('LAUNCH50', 'percent', 50, null, 1, null, 1, true, 'launch offer') $$,
  'a RewardCard owner makes a promo code');
select throws_ok($$ select admin_save_promotion('LAUNCH50', 'percent', 50, null, 1, null, 1, true, '') $$,
  'Give a reason. It is kept in the audit log.', 'promo changes need a reason');

select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e01');
select is((select billing_choose_plan(m, 'plus', 'year', 'launch50')->'open_invoice'->>'amount_minor' from t), '2000000',
          'LAUNCH50 halves Plus yearly (NPR 40,000 to 20,000); codes ignore case');

-- recording the payment
select throws_ok($$ select admin_record_payment(m, 'esewa', 'E-100') from t $$, '42501', null, 'a shop owner can''t record a payment');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e06');
select throws_ok($$ select admin_record_payment(m, 'esewa', 'E-100') from t $$, '42501', null, 'RewardCard support can''t record a payment');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e05');
select throws_ok($$ select admin_record_payment(m, 'esewa', '  ') from t $$,
  'Enter the payment reference (transaction ID or receipt number).', 'a payment needs a reference');
select lives_ok($$ select admin_record_payment(m, 'esewa', 'E-100', null, 'checked statement') from t $$, 'a RewardCard owner records the payment');
select is((select entitlements(m)->>'plan' || '/' || (entitlements(m)->>'state') from t), 'plus/active', 'the shop is on Plus at once');
select ok((select (entitlements(m)->>'period_end')::timestamptz between now() + interval '365 days' and now() + interval '367 days' from t),
          'a yearly plan runs a year, to local midnight');
select is((select plan from merchants where id = (select m from t)), 'plus', 'merchants.plan follows the subscription');
reset role;
select is((select amount_minor from billing_payments where reference = 'E-100'), 2000000::bigint, 'the payment is the invoice amount');
select is((select count(*)::int from platform_audit_log where action = 'billing.payment' and merchant_id = (select m from t)), 1,
          'the payment is in the platform audit log');
select is((select reason from platform_audit_log where action = 'billing.payment' and merchant_id = (select m from t)),
          'NPR 20000.00 via esewa, ref E-100', 'the audit line shows the amount in rupees');
set local role authenticated;
select throws_ok($$ select admin_record_payment(m, 'esewa', 'E-101') from t $$,
  'This shop has no open invoice. Ask them to choose a plan first.', 'a payment needs an open invoice');
update t set end1 = (admin_billing(m)->>'period_end')::timestamptz;

-- promo limits
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e01');
select throws_ok($$ select billing_choose_plan(m, 'plus', 'year', 'LAUNCH50') from t $$, 'You''ve already used that promo code.',
  'a one-period code can''t be used twice by a shop');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e04');
select throws_ok($$ select billing_choose_plan(y, 'growth', 'month', 'LAUNCH50') from t $$, 'That promo code has been used up.',
  'a code with one use can''t be used by a second shop');

-- moving down waits for the end of the paid period
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e01');
select throws_ok($$ select billing_choose_plan(m, 'growth', 'month') from t $$, null,
  'moving to a smaller plan is refused while a paid period runs');

-- renewing the same plan continues from the current end
select lives_ok($$ select billing_choose_plan(m, 'plus', 'year') from t $$, 'the owner asks to renew Plus early');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e05');
select throws_ok($$ select admin_record_payment(m, 'esewa', 'E-100') from t $$, 'A esewa payment with reference E-100 is already recorded.',
  'the same reference can''t be recorded twice');
select lives_ok($$ select admin_record_payment(m, 'bank', 'NIC-555') from t $$, 'the renewal is recorded');
select is((select (admin_billing(m)->>'period_end')::timestamptz from t),
          (select ((end1 at time zone 'Asia/Kathmandu') + interval '1 year') at time zone 'Asia/Kathmandu' from t),
          'a renewal adds exactly one year to the current end');

-- cancel and resume
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e01');
select is((select billing_cancel(m)->>'state' from t), 'canceling', 'cancelling keeps Plus until the period ends');
select is((select billing_resume(m)->>'state' from t), 'active', 'the owner can undo the cancellation');
select throws_ok($$ select billing_resume(m) from t $$, 'There''s no cancellation to undo.', 'resume only works when cancelling');

-- refunds are new rows
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e05');
update t set pay = (select (p->>'id')::uuid from t, jsonb_array_elements(admin_billing(t.m)->'payments') p where p->>'reference' = 'NIC-555');
select throws_ok($$ select admin_refund_payment(pay, 99999999, 'NIC-R1', 'goodwill') from t $$,
  'The refund must be more than 0 and at most what is left of the payment.', 'a refund can''t exceed the payment');
select lives_ok($$ select admin_refund_payment(pay, 1000000, 'NIC-R1', 'goodwill') from t $$, 'a part refund is recorded');
select is((select (p->>'amount_minor')::bigint from t, jsonb_array_elements(admin_billing(t.m)->'payments') p where p->>'reference' = 'NIC-R1'),
          -1000000::bigint, 'a refund is a negative row');
select is((select entitlements(m)->>'plan' from t), 'plus', 'a refund doesn''t change the plan');

-- plans given by RewardCard, and prices
select throws_ok($$ select admin_set_plan(y, 'plus', null, '') from t $$, 'Give a reason. It is kept in the audit log.',
  'a free plan needs a reason');
select is((select admin_set_plan(y, 'plus', (current_date + 30), 'partner shop')->>'state' from t), 'comp',
          'a RewardCard owner can give a shop a plan for free');
select lives_ok($$ select admin_set_price('growth', 'NPR', 'month', 200000, true, 'new prices') $$, 'a RewardCard owner changes a price');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e04');
select is((select billing_choose_plan(y, 'growth', 'month')->'open_invoice'->>'amount_minor' from t), '200000',
          'new invoices use the new price');
select is((select billing_choose_plan(y, 'free')->>'plan' from t), 'free', 'choosing Free outside a paid period applies at once');

-- a fully discounted invoice, whose code is switched off before it is recorded
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e05');
select lives_ok($$ select admin_save_promotion('FREE100', 'percent', 100, null, 1, null, null, true, 'partner month') $$, 'a 100% code is made');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e04');
select is((select billing_choose_plan(y, 'growth', 'month', 'FREE100')->'open_invoice'->>'amount_minor' from t), '0',
          'a 100% code makes the invoice free');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e05');
select lives_ok($$ select admin_save_promotion('FREE100', 'percent', 100, null, 1, null, null, false, 'offer over') $$, 'the code is switched off');
select is((select admin_record_payment(y, 'other', 'FREE100-y')->>'state' from t), 'active',
          'the invoice still keeps its discount and can be recorded as a 0 payment');

-- revenue
select pg_temp.act_as('00000000-0000-0000-0000-0000000b1e06');
select ok((select admin_revenue()->'mrr' @> '[{"currency": "NPR"}]'), 'support can see revenue, by currency');

select * from finish();
rollback;
