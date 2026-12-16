-- Phase 2, task 8: fixes from the Phase 2 security review.
--
-- 1. record_order (CSV import, back-office entry) is owners and admins only, checks
--    the outlet belongs to the shop, and refuses suspended shops.
-- 2. commit_sale: staff below admin can't date a bill more than a day back or in the future.
-- 3. redeem_reward and use_voucher refuse suspended shops.
-- 4. Outlet managers edit their outlet's details only: status, check-in code,
--    currency and shop are frozen for them (trigger).
-- 5. staff rows change only through the staff functions: the owner "for all" policy
--    becomes read-only, and owner rows are locked before the last-owner check.
-- 6. Outlet roles always get an outlet (the only open one, or one must be chosen).
-- 7. Shop contact details and legal name are readable by the shop's staff only,
--    not by anyone who can read the public shop row.
--
-- Rollback: re-run the previous definitions of record_order, commit_sale,
-- redeem_reward, use_voucher, set_staff_role, remove_staff, staff_outlet_for
-- (20261216120000/20261216130000/20261216150000); drop trigger outlets_manager_guard;
-- recreate policy staff_owner_write for all (init.sql); grant select on merchants
-- to anon, authenticated.

create or replace function record_order(p_merchant uuid, p_membership uuid, p_amount_minor bigint,
                                        p_external_ref text, p_outlet uuid default null,
                                        p_redeem_points int default 0, p_ordered_at timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare m merchants; oid uuid; q jsonb; e record; rid uuid;
begin
  -- record_order serves the CSV import and back-office entry: owners and admins only
  if not can(p_merchant, 'data') then raise exception 'Only owners and admins can import or enter past bills.'; end if;
  if p_outlet is not null and not exists (select 1 from outlets where id = p_outlet and merchant_id = p_merchant) then
    raise exception 'That outlet is not at this shop.';
  end if;
  select * into m from merchants where id = p_merchant;
  if m.status = 'suspended' then raise exception 'This shop is suspended, so sales can''t be recorded.'; end if;
  perform 1 from memberships where id = p_membership and merchant_id = p_merchant for update;
  if not found then raise exception 'membership not in this merchant'; end if;
  q := quote_order(p_membership, p_amount_minor, p_redeem_points);
  if nullif(trim(p_external_ref), '') is null then
    p_external_ref := 'AUTO-' || to_char(now(), 'YYYYMMDDHH24MISSMS');
  end if;
  insert into orders(merchant_id, outlet_id, membership_id, amount_minor, points_redeemed, discount_minor,
                     redeem_rate, currency, external_ref, ordered_at, created_by)
    values (p_merchant, p_outlet, p_membership, p_amount_minor, (q->>'points_redeemed')::int,
            (q->>'discount_minor')::bigint, (q->>'redeem_rate')::int, m.currency, p_external_ref,
            coalesce(p_ordered_at, now()), auth.uid())
    on conflict (merchant_id, external_ref) do nothing returning id into oid;
  if oid is null then  -- retry: return the existing order, change nothing
    select id into oid from orders where merchant_id = p_merchant and external_ref = p_external_ref;
    return oid;
  end if;
  update memberships set lifetime_spend_minor = lifetime_spend_minor + (q->>'net_minor')::bigint,
                         visit_count = visit_count + 1
   where id = p_membership;
  -- earn rows first, so points earned on this bill can pay for it
  for e in select v from jsonb_each(q->'earned') x(k, v) loop
    if (e.v->>'points')::int > 0 then
      insert into points_ledger(merchant_id, membership_id, delta, kind, order_id, rule_id, outlet_id, created_by)
        values (p_merchant, p_membership, (e.v->>'points')::int, 'earn_order', oid, (e.v->>'rule_id')::uuid, p_outlet, auth.uid());
    end if;
  end loop;
  if (q->>'points_redeemed')::int > 0 then
    insert into redemptions(merchant_id, membership_id, order_id, points, discount_minor, status, outlet_id)
      values (p_merchant, p_membership, oid, (q->>'points_redeemed')::int, (q->>'discount_minor')::bigint, 'fulfilled', p_outlet)
      returning id into rid;
    insert into points_ledger(merchant_id, membership_id, delta, kind, redemption_id, order_id, outlet_id, created_by)
      values (p_merchant, p_membership, -(q->>'points_redeemed')::int, 'redeem', rid, oid, p_outlet, auth.uid());
  end if;
  return oid;
end $$;

create or replace function commit_sale(p_merchant uuid, p_membership uuid, p_gross_minor bigint,
                                       p_external_ref text default null, p_reward uuid default null,
                                       p_voucher uuid default null, p_redeem_points int default 0,
                                       p_quote_hash text default null, p_outlet uuid default null,
                                       p_ordered_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m merchants; q jsonb; ex orders; oid uuid; e record; rid uuid; pid uuid; rw rewards; ref text;
begin
  -- the sale's outlet: the one asked for, else the cashier's own, else the
  -- shop's only active outlet. Shops with several outlets must say which.
  p_outlet := coalesce(p_outlet, staff_outlet(p_merchant));
  if p_outlet is null and (select count(*) from outlets where merchant_id = p_merchant and active) = 1 then
    select id into p_outlet from outlets where merchant_id = p_merchant and active;
  end if;
  if p_outlet is not null and not exists (select 1 from outlets where id = p_outlet and merchant_id = p_merchant and active) then
    raise exception 'That outlet is not open at this shop.';
  end if;
  if not can(p_merchant, 'sell', p_outlet) then raise exception 'You can''t record sales at this outlet.'; end if;
  if p_outlet is null and exists (select 1 from outlets where merchant_id = p_merchant and active) then
    raise exception 'Choose the outlet for this sale.';
  end if;
  select * into m from merchants where id = p_merchant;
  if m.status = 'suspended' then raise exception 'This shop is suspended, so sales can''t be recorded.'; end if;
  -- only owners and admins may date a bill more than a day back (or in the future)
  if p_ordered_at is not null and not can(p_merchant, 'data')
     and (p_ordered_at < now() - interval '1 day' or p_ordered_at > now() + interval '5 minutes') then
    raise exception 'Only owners and admins can record a bill more than a day back.';
  end if;
  -- one till at a time per customer: two tills can't spend the same points
  perform 1 from memberships where id = p_membership and merchant_id = p_merchant for update;
  if not found then raise exception 'membership not in this merchant'; end if;

  ref := nullif(trim(p_external_ref), '');
  if ref is not null then
    select * into ex from orders where merchant_id = p_merchant and external_ref = ref;
    if found then  -- a retry or a double tap: report the first result, change nothing
      return jsonb_build_object('order_id', ex.id, 'external_ref', ex.external_ref, 'duplicate', true,
        'net_minor', ex.net_minor, 'points_redeemed', ex.points_redeemed,
        'earned_total', (select coalesce(sum(delta), 0) from points_ledger where order_id = ex.id and kind = 'earn_order'),
        'points_after', (select points_balance from memberships where id = ex.membership_id));
    end if;
  else
    ref := 'AUTO-' || to_char(now(), 'YYYYMMDDHH24MISSMS') || '-' || substr(md5(random()::text), 1, 4);
  end if;

  q := quote_sale(p_membership, p_gross_minor, p_reward, p_voucher, p_redeem_points);
  if p_quote_hash is not null and p_quote_hash <> q->>'quote_hash' then
    raise exception 'stale_quote' using
      detail = 'The balance or the rewards changed since this screen was worked out. Check the new numbers and confirm again.';
  end if;

  insert into orders(merchant_id, outlet_id, membership_id, amount_minor, points_redeemed, discount_minor,
                     reward_discount_minor, points_discount_minor, redeem_rate, currency, external_ref,
                     ordered_at, created_by)
    values (p_merchant, p_outlet, p_membership, p_gross_minor, (q->>'points_redeemed')::int,
            (q->>'discount_minor')::bigint, (q->>'reward_discount_minor')::bigint,
            (q->>'points_discount_minor')::bigint, (q->>'redeem_rate')::int, m.currency, ref,
            coalesce(p_ordered_at, now()), auth.uid())
    returning id into oid;
  update memberships set lifetime_spend_minor = lifetime_spend_minor + (q->>'net_minor')::bigint,
                         visit_count = visit_count + 1
   where id = p_membership;

  -- earn first, so points earned on this bill can pay for it
  for e in select v from jsonb_each(q->'earned') x(k, v) loop
    if (e.v->>'points')::int > 0 then
      insert into points_ledger(merchant_id, membership_id, delta, kind, order_id, rule_id, outlet_id, created_by)
        values (p_merchant, p_membership, (e.v->>'points')::int, 'earn_order', oid, (e.v->>'rule_id')::uuid,
                p_outlet, auth.uid());
    end if;
  end loop;

  if p_voucher is not null then
    -- points were taken when the voucher was claimed
    update redemptions set status = 'fulfilled', order_id = oid,
                           discount_minor = (q->>'reward_discount_minor')::bigint
     where id = p_voucher and status = 'available'
    returning id into rid;
    if rid is null then raise exception 'This voucher was already used.'; end if;
  elsif p_reward is not null then
    select * into rw from rewards where id = p_reward for update;
    if rw.stock is not null then
      if rw.stock = 0 then raise exception 'That reward is out of stock.'; end if;
      update rewards set stock = stock - 1 where id = rw.id;
    end if;
    insert into redemptions(merchant_id, membership_id, reward_id, order_id, points, discount_minor, status, outlet_id)
      values (p_merchant, p_membership, rw.id, oid, rw.points_cost, (q->>'reward_discount_minor')::bigint,
              'fulfilled', p_outlet)
      returning id into rid;
    insert into points_ledger(merchant_id, membership_id, delta, kind, redemption_id, order_id, outlet_id, created_by)
      values (p_merchant, p_membership, -rw.points_cost, 'redeem', rid, oid, p_outlet, auth.uid());
  end if;
  if rid is not null then update orders set reward_redemption_id = rid where id = oid; end if;

  if (q->>'points_redeemed')::int > 0 then
    insert into redemptions(merchant_id, membership_id, order_id, points, discount_minor, status, outlet_id)
      values (p_merchant, p_membership, oid, (q->>'points_redeemed')::int,
              (q->>'points_discount_minor')::bigint, 'fulfilled', p_outlet)
      returning id into pid;
    insert into points_ledger(merchant_id, membership_id, delta, kind, redemption_id, order_id, outlet_id, created_by)
      values (p_merchant, p_membership, -(q->>'points_redeemed')::int, 'redeem', pid, oid, p_outlet, auth.uid());
  end if;
  -- the ledger trigger has kept the balance; its check (>= 0) stops an overspend

  return jsonb_build_object('order_id', oid, 'external_ref', ref, 'duplicate', false,
    'net_minor', (q->>'net_minor')::bigint, 'gross_minor', p_gross_minor,
    'reward_name', q->>'reward_name', 'reward_discount_minor', (q->>'reward_discount_minor')::bigint,
    'points_redeemed', (q->>'points_redeemed')::int,
    'points_discount_minor', (q->>'points_discount_minor')::bigint,
    'earned_total', (q->>'earned_total')::int,
    'points_after', (select points_balance from memberships where id = p_membership),
    'unlocks', q->'unlocks');
end $$;

create or replace function redeem_reward(p_membership uuid, p_reward uuid, p_outlet uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare mb memberships; rw rewards; rid uuid; avail int;
begin
  select * into mb from memberships where id = p_membership for update;  -- serialise spends
  if not found then raise exception 'no such membership'; end if;
  if mb.customer_id is distinct from my_customer_id() and not can(mb.merchant_id, 'sell') then
    raise exception 'not allowed';
  end if;
  if (select status from merchants where id = mb.merchant_id) = 'suspended' then
    raise exception 'This shop is suspended, so rewards can''t be claimed.';
  end if;
  select * into rw from rewards where id = p_reward and merchant_id = mb.merchant_id and active for update;
  if not found then raise exception 'reward not available'; end if;
  if rw.stock is not null then
    if rw.stock = 0 then raise exception 'out of stock'; end if;
    update rewards set stock = stock - 1 where id = rw.id;
  end if;
  if (select balance_scope from merchants where id = mb.merchant_id) = 'outlet' then
    select points_balance into avail from outlet_balances
      where membership_id = mb.id and outlet_id = p_outlet for update;
  else
    avail := mb.points_balance;
  end if;
  if coalesce(avail, 0) < rw.points_cost then raise exception 'not enough points'; end if;
  insert into redemptions(merchant_id, membership_id, reward_id, points, outlet_id)
    values (mb.merchant_id, mb.id, rw.id, rw.points_cost, p_outlet) returning id into rid;
  insert into points_ledger(merchant_id, membership_id, delta, kind, redemption_id, outlet_id, created_by)
    values (mb.merchant_id, mb.id, -rw.points_cost, 'redeem', rid, p_outlet, auth.uid());
  return rid;
end $$;

create or replace function use_voucher(p_merchant uuid, p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare r redemptions;
begin
  if not can(p_merchant, 'sell') then raise exception 'You can''t use vouchers at this shop.'; end if;
  if (select status from merchants where id = p_merchant) = 'suspended' then
    raise exception 'This shop is suspended, so vouchers can''t be used.';
  end if;
  select * into r from redemptions
   where merchant_id = p_merchant and claim_code = upper(trim(p_code)) and reward_id is not null
   for update;
  if not found then raise exception 'No voucher with that code.'; end if;
  if r.status = 'fulfilled' then raise exception 'This voucher was already used.'; end if;
  if r.status <> 'available' then raise exception 'This voucher is %.', r.status; end if;
  update redemptions set status = 'fulfilled' where id = r.id;
  insert into notifications(merchant_id, membership_id, kind, title, body)
    select r.merchant_id, r.membership_id, 'reward_status', 'Voucher used',
           format('Your %s voucher was used. Enjoy!', w.name)
      from rewards w where w.id = r.reward_id;
  return r.id;
end $$;

create or replace function staff_outlet_for(m uuid, p_role text, p_outlet uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if p_role in ('owner','admin') then return null; end if;
  if staff_role(m) = 'outlet_manager' then return staff_outlet(m); end if;
  if p_outlet is not null and not exists (select 1 from outlets where id = p_outlet and merchant_id = m) then
    raise exception 'That outlet belongs to another shop.';
  end if;
  if p_outlet is null then
    -- an outlet role always has an outlet: the only open one, or the one chosen
    select id into p_outlet from outlets where merchant_id = m and active;
    if (select count(*) from outlets where merchant_id = m and active) <> 1 then
      raise exception 'Choose an outlet for this role.';
    end if;
  end if;
  return p_outlet;
end $$;

create or replace function set_staff_role(p_staff uuid, p_role text, p_outlet uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare s staff; o uuid;
begin
  select * into s from staff where id = p_staff for update;
  if not found or not can(s.merchant_id, 'staff') then raise exception 'You can''t change this person''s role.'; end if;
  if p_role not in ('owner','admin','outlet_manager','cashier','staff') then raise exception 'Choose a role.'; end if;
  o := staff_outlet_for(s.merchant_id, p_role, p_outlet);
  -- the caller must be allowed both the person's current role and the new one
  if not may_manage(s.merchant_id, s.role, s.outlet_id) or not may_manage(s.merchant_id, p_role, o) then
    raise exception 'You can''t change this person''s role.';
  end if;
  -- lock the shop's owner rows so two owners can't remove each other at once
  perform 1 from staff where merchant_id = s.merchant_id and role = 'owner' for update;
  if s.role = 'owner' and p_role <> 'owner'
     and (select count(*) from staff where merchant_id = s.merchant_id and role = 'owner') = 1 then
    raise exception 'A shop needs at least one owner. Make someone else owner first.';
  end if;
  update staff set role = p_role, outlet_id = o where id = s.id;
end $$;

create or replace function remove_staff(p_staff uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s staff;
begin
  select * into s from staff where id = p_staff for update;
  if not found or not can(s.merchant_id, 'staff') or not may_manage(s.merchant_id, s.role, s.outlet_id) then
    raise exception 'You can''t remove this person.';
  end if;
  -- lock the shop's owner rows so two owners can't remove each other at once
  perform 1 from staff where merchant_id = s.merchant_id and role = 'owner' for update;
  if s.role = 'owner' and (select count(*) from staff where merchant_id = s.merchant_id and role = 'owner') = 1 then
    raise exception 'A shop needs at least one owner.';
  end if;
  delete from staff where id = s.id;
end $$;

-- 4. outlet managers: details only
create or replace function outlets_manager_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated','anon') and not can(old.merchant_id, 'outlets') then
    if new.merchant_id is distinct from old.merchant_id or new.status is distinct from old.status
       or new.active is distinct from old.active or new.checkin_code is distinct from old.checkin_code
       or new.currency is distinct from old.currency then
      raise exception 'Only owners and admins can open, pause or close an outlet.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists outlets_manager_guard on outlets;
create trigger outlets_manager_guard before update on outlets
  for each row execute function outlets_manager_guard();

-- 5. staff writes only through functions
drop policy if exists staff_owner_write on staff;

-- 7. private shop columns: column-level select for clients, staff read the rest via my_merchant_private()
revoke select on merchants from anon, authenticated;
do $$ declare cols text; begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'merchants'
     and column_name not in ('legal_name', 'contact_email', 'contact_phone');
  execute format('grant select (%s) on merchants to anon, authenticated', cols);
end $$;

create or replace function merchant_private(p_merchant uuid)
returns table (legal_name text, contact_email text, contact_phone text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not can(p_merchant, 'settings') then raise exception 'Only owners and admins can see these details.'; end if;
  return query select m.legal_name::text, m.contact_email::text, m.contact_phone::text from merchants m where m.id = p_merchant;
end $$;
revoke all on function merchant_private(uuid) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then revoke all on function merchant_private(uuid) from anon; end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then grant execute on function merchant_private(uuid) to authenticated; end if;
end $$;
