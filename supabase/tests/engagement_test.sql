-- Vouchers, inbox, offers and leaderboard.
begin;
select plan(20);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', 'elena@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d1', 'stranger@example.test', 'authenticated', 'authenticated');
create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;
create temp table ids (merchant uuid, member uuid, coffee uuid, cake uuid);
grant all on ids to authenticated;

set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
insert into ids(merchant) select create_merchant('Voucher Cafe', 'voucher-cafe', 'NPR');
select activate_merchant(merchant) from ids;
update ids set member = enrol_member(merchant, 'Elena Vance', 'elena@example.test');
insert into rewards(merchant_id, name, kind, points_cost, stock) select merchant, 'Free coffee', 'item', 100, 1 from ids;
insert into rewards(merchant_id, name, kind, value, points_cost) select merchant, '5% off', 'percent_off', 5, 20 from ids;
update ids set coffee = (select id from rewards where name = 'Free coffee'), cake = (select id from rewards where name = '5% off');
select record_order(merchant, member, 32000, 'B-1') from ids;
select is((select points_balance from memberships), 125, 'a 320 bill earns 125 points');
select is((select count(*)::int from notifications where kind = 'points_earned'), 1, 'one "points added" message per bill');
select is((select points from notifications where kind = 'points_earned'), 125, 'the message has the bill''s total points');

-- customer claims a voucher
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select join_merchant('voucher-cafe', 'Elena');
select lives_ok($$ select redeem_reward((select member from ids), (select coffee from ids)) $$, 'customer claims a free coffee');
select is((select points_balance from memberships), 25, 'claiming takes the points');
select is((select status from redemptions where reward_id = (select coffee from ids)), 'available', 'voucher is ready to use');
select throws_ok($$ select redeem_reward((select member from ids), (select coffee from ids)) $$, null, 'out of stock after one claim');
select throws_ok($$ select use_voucher((select merchant from ids), (select claim_code from redemptions limit 1)) $$,
  null, 'a customer cannot mark their own voucher used');

-- cancel gives points and stock back
select redeem_reward(member, cake) from ids;
select is((select points_balance from memberships), 5, 'second voucher takes 20 points');
select lives_ok($$ select cancel_voucher((select id from redemptions where reward_id = (select cake from ids))) $$, 'customer cancels an unused voucher');
select is((select points_balance from memberships), 25, 'cancelling gives the points back');

-- staff use the coffee voucher at the counter
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$ select use_voucher((select merchant from ids), lower((select claim_code from redemptions where reward_id = (select coffee from ids)))) $$,
  'staff mark the voucher used by its code (any case)');
select throws_ok($$ select use_voucher((select merchant from ids), (select claim_code from redemptions where reward_id = (select coffee from ids))) $$,
  null, 'a voucher cannot be used twice');

-- offers reach the inbox
insert into offers(merchant_id, title, body, starts_at, ends_at, show_popup)
  select merchant, 'Winter special', 'Half price hot chocolate', now() - interval '1 day', now() + interval '7 days', true from ids;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select is((select count(*)::int from notifications where kind = 'offer'), 1, 'a new offer lands in the inbox');
select ok((select count(*) from notifications where read_at is null) >= 5, 'welcome, points, vouchers and offer are unread');
select mark_inbox_read(member) from ids;
select is((select count(*)::int from notifications where read_at is null), 0, 'opening the inbox marks it read');

-- leaderboard
select results_eq($$ select display_name, points_earned::int, is_me from leaderboard('voucher-cafe') $$,
  $$ values ('Elena'::text, 125, true) $$, 'leaderboard shows the customer''s own name, not the one staff typed');
select set_member_prefs(member, null, false, false) from ids;
select is((select count(*)::int from leaderboard('voucher-cafe') where not is_me), 0, 'hidden members only see their own row');
select is((select marketing_opt_in from memberships), false, 'member can turn marketing email off');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select throws_ok($$ select * from leaderboard('voucher-cafe') $$, null, 'non-members cannot see a shop''s leaderboard');

select * from finish();
rollback;
