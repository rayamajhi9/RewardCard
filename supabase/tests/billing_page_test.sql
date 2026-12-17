-- Run with: npx supabase test db
-- Billing page helpers: promo preview (billing_quote) and cancelling the open invoice.
begin;
select plan(24);

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000b9a01', 'bp-owner@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000b9a02', 'bp-admin@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000b9a03', 'bp-other@example.test', 'authenticated', 'authenticated', now());
insert into promotions (code, kind, value, currency, periods, valid_until, max_uses, active) values
  ('BPHALF', 'percent', 50, null, 1, null, null, true),
  ('BPOFF', 'percent', 50, null, 1, null, null, false),
  ('BPUSD', 'amount', 500, 'USD', 1, null, null, true);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (m uuid, y uuid, plan_before text);
grant select, update on t to authenticated;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000b9a01');
update t set m = create_merchant('Page Cafe', 'bp-cafe', 'NPR');
reset role;
insert into staff (merchant_id, user_id, role) select m, '00000000-0000-0000-0000-0000000b9a02', 'admin' from t;
set local role authenticated;

-- promo preview
select pg_temp.act_as('00000000-0000-0000-0000-0000000b9a01');
select is((select jsonb_array_length(billing_quote(m, 'bphalf')->'quotes') from t), 4, 'a quote for each paid plan and period');
select is((select q->>'amount_minor' from t, jsonb_array_elements(billing_quote(m, 'BPHALF')->'quotes') q
            where q->>'plan' = 'growth' and q->>'interval' = 'month'), '75000', 'Growth monthly at half price');
select is((select billing_quote(m, ' bphalf ')->>'code' from t), 'BPHALF', 'the code comes back tidied');
select is((select billing_quote(m, 'NOPE')->>'error' from t), 'That promo code isn''t valid.', 'an unknown code is explained');
select is((select billing_quote(m, 'BPOFF')->>'error' from t), 'That promo code isn''t valid.', 'a switched-off code is explained');
select is((select billing_quote(m, 'BPUSD')->>'error' from t), 'That promo code is for prices in USD.', 'a code in another currency is explained');
select is((select billing_quote(m, '')->>'error' from t), 'Enter a promo code.', 'an empty code asks for one');
select is((select billing_overview(m)->'invoices' from t), '[]'::jsonb, 'a quote makes no invoice');

select is((select count(*)::int from generate_series(1, 14) g, t where billing_quote(t.m, 'BPHALF' || left(g::text, 0)) ? 'quotes'), 14,
  'up to 20 checks an hour');
select is((select billing_quote(m, 'BPHALF')->>'error' from t), 'You''ve checked a lot of promo codes. Try again in an hour.',
  'the 21st check in an hour is refused');

select pg_temp.act_as('00000000-0000-0000-0000-0000000b9a02');
select throws_ok($$ select billing_quote(m, 'BPHALF') from t $$, '42501', null, 'a shop admin can''t quote');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b9a03');
select throws_ok($$ select billing_quote(m, 'BPHALF') from t $$, '42501', null, 'another shop''s owner can''t quote');

-- cancelling the open invoice
select pg_temp.act_as('00000000-0000-0000-0000-0000000b9a01');
select throws_ok($$ select billing_cancel_invoice(m) from t $$, 'There''s no invoice to cancel.', 'nothing to cancel yet');
select lives_ok($$ select billing_choose_plan(m, 'growth', 'month') from t $$, 'the owner opens an invoice');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b9a02');
select throws_ok($$ select billing_cancel_invoice(m) from t $$, '42501', null, 'a shop admin can''t cancel it');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b9a03');
select throws_ok($$ select billing_cancel_invoice(m) from t $$, '42501', null, 'another shop''s owner can''t cancel it');

select pg_temp.act_as('00000000-0000-0000-0000-0000000b9a01');
select lives_ok($$ select billing_report_payment(m, 'esewa', 'E-9', current_date) from t $$, 'the owner says they paid');
select throws_ok($$ select billing_cancel_invoice(m) from t $$,
  'You''ve told us you paid this invoice, so it can''t be cancelled. Contact RewardCard to change it.',
  'an invoice the owner says they paid can''t be cancelled');

select throws_ok($$ select billing_choose_plan(m, 'plus', 'month') from t $$,
  'You''ve told us you paid invoice ' || (select billing_overview(m)->'open_invoice'->>'reference' from t)
  || ', so it can''t be cancelled or replaced until RewardCard checks it. Contact RewardCard to change it.',
  'a reported invoice can''t be replaced by another plan');
select throws_ok($$ select billing_choose_plan(m, 'free') from t $$, 'P0001', null, 'or voided by moving to Free');
select throws_ok($$ select billing_cancel(m) from t $$, 'P0001', null, 'or by cancelling the plan');
select is((select billing_payment_notice(m)->>'reference' from t), 'E-9', 'the notice is still waiting');

-- a fresh invoice with no notice can be cancelled, and the plan is untouched
select pg_temp.act_as('00000000-0000-0000-0000-0000000b9a03');
update t set y = create_merchant('Other Page Cafe', 'bp-other', 'NPR');
select billing_choose_plan(y, 'plus', 'month') from t;
update t set plan_before = entitlements(y)->>'plan' || '/' || (entitlements(y)->>'state');
select is((select billing_cancel_invoice(y)->'open_invoice' from t), 'null'::jsonb, 'cancelling voids the open invoice');
select is((select entitlements(y)->>'plan' || '/' || (entitlements(y)->>'state') from t), (select plan_before from t),
  'cancelling the invoice leaves the plan alone');

select * from finish();
rollback;
