-- Run with: npx supabase test db
-- Checks the points engine against the LoyaltyPulse prototype's own numbers,
-- plus retries, tenant isolation and the append-only ledger.
begin;
select plan(22);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'other-owner@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', 'elena@example.test', 'authenticated', 'authenticated');

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
$$;

-- owner sets up a business with the prototype's default rules
set local role authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$ select create_merchant('Proto Cafe', 'proto-cafe', 'USD') $$, 'owner creates a merchant');
select activate_merchant(id) from merchants where slug = 'proto-cafe';
select throws_ok($$ select join_merchant('proto-cafe') $$, null, 'the owner cannot join their own program');
select is((select count(*)::int from memberships), 0, 'so no "Unnamed" member is created for the owner');
select is((select count(*)::int from earning_rules where merchant_id = (select id from merchants where slug = 'proto-cafe')), 13, 'default rules from the prototype are seeded');

create temp table ids as
select (select id from merchants where slug = 'proto-cafe') as merchant,
       enrol_member((select id from merchants where slug = 'proto-cafe'), 'Elena', 'Elena@Example.test') as member;
grant select on ids to authenticated;

-- the prototype's seed orders for Elena: 320, 410, then 280 with 100 points redeemed
select record_order(merchant, member, 32000, 'ORD-0940', null, 0, '2026-10-12 11:30+00') from ids;
select is((select points_balance from memberships), 125, 'order 1 earns 125 points, as in the prototype');
select record_order(merchant, member, 41000, 'ORD-0975', null, 0, '2026-11-05 18:45+00') from ids;
select is((select points_balance from memberships), 270, 'order 2 brings the balance to 270');
select is(
  (select (q->>'discount_minor')::int from ids, quote_order(member, 28000, 100) q),
  667, 'quote: 100 points at 15 pts per unit is 6.67 off');
select record_order(merchant, member, 28000, 'ORD-1001', null, 100, '2026-12-01 14:20+00') from ids;
select is((select points_balance from memberships), 285, 'order 3 leaves 285 points, as in the prototype');
select is((select net_minor::int from orders where external_ref = 'ORD-1001'), 27333, 'order 3 net paid is 273.33');
select is((select lifetime_spend_minor::int from memberships), 100333, 'total paid counts net amounts');

-- same bill again changes nothing
select record_order(merchant, member, 28000, 'ORD-1001', null, 100) from ids;
select is((select count(*)::int from orders), 3, 'a retried bill is not recorded twice');
select is((select points_balance from memberships), 285, 'a retried bill earns nothing');

-- the ledger can't be rewritten
update points_ledger set delta = 999;
select is((select sum(delta)::int from points_ledger), 285, 'staff cannot edit the points history');
reset role;
select throws_ok($$ update points_ledger set delta = 999 $$, null, 'even the database owner cannot edit the points history');
set local role authenticated;

-- the customer signs in and sees only their own card
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select is((select count(*)::int from memberships), 0, 'before linking, the customer sees no card');
select is(join_merchant('proto-cafe', 'Someone Else'), (select member from ids), 'joining links the card staff created for this email');
select is((select my_profile()->>'name'), 'Someone Else', 'the customer''s own name is the one they typed');
select is((select shop_name from memberships), 'Elena', 'the shop keeps the name its staff entered');
select is((select points_balance from memberships), 285, 'the customer sees their balance');
select throws_ok($$ select record_order((select merchant from ids), (select member from ids), 100000, 'HACK') $$,
  null, 'a customer cannot record orders');

-- another business sees none of it
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select create_merchant('Other Shop', 'other-shop', 'NPR');
select is((select count(*)::int from memberships), 0, 'another merchant sees no members');
select is((select count(*)::int from orders), 0, 'another merchant sees no orders');

select * from finish();
rollback;
