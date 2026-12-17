-- Run with: npx supabase test db
-- "I've paid": shop owners tell RewardCard about a payment; RewardCard checks it.
begin;
select plan(29);

insert into auth.users (id, email, aud, role, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000b8a01', 'pn-owner@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000b8a02', 'pn-admin@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000b8a03', 'pn-other@example.test', 'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000b8a04', 'pn-po@example.test',    'authenticated', 'authenticated', now()),
  ('00000000-0000-0000-0000-0000000b8a05', 'pn-ps@example.test',    'authenticated', 'authenticated', now());
insert into platform_admins (user_id, role) values
  ('00000000-0000-0000-0000-0000000b8a04', 'owner'), ('00000000-0000-0000-0000-0000000b8a05', 'support');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table t (m uuid, y uuid, notice uuid);
grant select, update on t to authenticated;
insert into t default values;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000b8a01');
update t set m = create_merchant('Notice Cafe', 'pn-cafe', 'NPR');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b8a03');
update t set y = create_merchant('Other Cafe', 'pn-other', 'NPR');
reset role;
insert into staff (merchant_id, user_id, role) select m, '00000000-0000-0000-0000-0000000b8a02', 'admin' from t;
set local role authenticated;

-- nothing to pay yet
select pg_temp.act_as('00000000-0000-0000-0000-0000000b8a01');
select throws_ok($$ select billing_report_payment(m, 'esewa', 'E-1', current_date) from t $$,
  'There''s nothing to pay right now.', 'no notice without an open invoice');
select lives_ok($$ select billing_choose_plan(m, 'growth', 'month') from t $$, 'the owner opens an invoice');

-- who can tell us
select pg_temp.act_as('00000000-0000-0000-0000-0000000b8a02');
select throws_ok($$ select billing_report_payment(m, 'esewa', 'E-1', current_date) from t $$, '42501', null,
  'a shop admin can''t send a notice');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b8a03');
select throws_ok($$ select billing_report_payment(m, 'esewa', 'E-1', current_date) from t $$, '42501', null,
  'another shop''s owner can''t send a notice');
select throws_ok($$ select billing_payment_notice(m) from t $$, '42501', null, 'another shop''s owner can''t read it');
select throws_ok($$ select admin_payment_notices() $$, '42501', null, 'a shop owner can''t list notices');

-- checks
select pg_temp.act_as('00000000-0000-0000-0000-0000000b8a01');
select throws_ok($$ select billing_report_payment(m, 'paypal', 'E-1', current_date) from t $$, 'Choose how you paid.', 'unknown method refused');
select throws_ok($$ select billing_report_payment(m, 'esewa', ' ', current_date) from t $$,
  'Enter the transaction ID or reference from your bank or wallet.', 'a reference is required');
select throws_ok($$ select billing_report_payment(m, 'esewa', 'E-1', current_date + 2) from t $$,
  'The payment date can''t be in the future.', 'a future date is refused');

-- the owner tells us
select is((select billing_payment_notice(m) from t), null, 'no notice yet');
select is((select billing_report_payment(m, 'esewa', 'E-77', current_date - 1, 'paid from my phone')->>'invoice' from t),
          (select billing_overview(m)->'open_invoice'->>'reference' from t),
          'the notice names the open invoice');
select is((select entitlements(m)->>'state' from t), 'trialing', 'a notice doesn''t change the plan');
select is((select billing_report_payment(m, 'esewa', 'E-77b', current_date)->>'notify' from t), 'false',
  'changing a waiting notice doesn''t email again');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b8a02');
select is((select billing_payment_notice(m)->>'reference' from t), 'E-77b', 'the shop admin sees the latest notice');

-- RewardCard sees it
select pg_temp.act_as('00000000-0000-0000-0000-0000000b8a05');
select is((select jsonb_array_length(admin_payment_notices())), 1, 'support sees one notice waiting');
update t set notice = (admin_payment_notices()->0->>'id')::uuid;
select throws_ok($$ select admin_dismiss_payment_notice(notice, 'not found') from t $$, '42501', null, 'support can''t dismiss');

-- RewardCard owner can't find it: dismissed with a reason the shop sees
select pg_temp.act_as('00000000-0000-0000-0000-0000000b8a04');
select throws_ok($$ select admin_dismiss_payment_notice(notice, ' ') from t $$, 'Give a reason. The shop sees it.', 'a reason is required');
select lives_ok($$ select admin_dismiss_payment_notice(notice, 'No eSewa payment with that ID yet') from t $$, 'the owner dismisses it');
select is((select jsonb_array_length(admin_payment_notices())), 0, 'a dismissed notice leaves the list');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b8a01');
select is((select billing_payment_notice(m)->>'dismiss_reason' from t), 'No eSewa payment with that ID yet', 'the shop sees why');

-- telling us again re-opens it; recording the payment clears it
select is((select (billing_report_payment(m, 'esewa', 'E-78', current_date)->>'reports')::int from t), 3, 'telling us again updates the same notice');
select pg_temp.act_as('00000000-0000-0000-0000-0000000b8a04');
select lives_ok($$ select admin_record_payment(m, 'esewa', 'E-78') from t $$, 'RewardCard records the payment');
select is((select jsonb_array_length(admin_payment_notices())), 0, 'a paid invoice''s notice leaves the list');
select throws_ok($$ select admin_dismiss_payment_notice(notice, 'late') from t $$, 'That notice isn''t waiting any more.',
  'a paid invoice''s notice can''t be dismissed');

-- at most 5 notices a day per shop
select pg_temp.act_as('00000000-0000-0000-0000-0000000b8a01');
select lives_ok($$ select billing_choose_plan(m, 'plus', 'month') from t $$, 'a new invoice');
select lives_ok($$ select billing_report_payment(m, 'bank', 'B-1', current_date) from t $$, 'the fourth notice today is fine');
select lives_ok($$ select billing_report_payment(m, 'bank', 'B-2', current_date) from t $$, 'and the fifth');
select throws_ok($$ select billing_report_payment(m, 'bank', 'B-3', current_date) from t $$,
  'You''ve told us about a payment 5 times today. RewardCard will contact you.', 'the sixth is refused');

-- trail
reset role;
select is((select count(*)::int from subscription_events where merchant_id = (select m from t)
            and action in ('billing.payment_reported', 'billing.payment_not_found')), 6, 'notices and dismissals are in the history');

select * from finish();
rollback;
