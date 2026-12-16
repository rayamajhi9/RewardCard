-- Phase 2, task 3: five staff roles, enforced in the database.
--
--   owner           everything; the only role that can add or remove owners
--   admin           everything else (existing "manager" rows become admin)
--   outlet_manager  sells, voids and cancels vouchers at their outlet
--   cashier         sells and uses vouchers at their outlet
--   staff           looks up and enrols customers only
--
-- staff.outlet_id ties a person to one outlet (null = all outlets). Owners and
-- admins are never limited to an outlet. All checks go through
-- can(merchant, permission, outlet), so the rules live in one place.
-- Sales now record their outlet: the one asked for, else the cashier's own,
-- else the shop's only active outlet (fixes audit item F10 for one-outlet shops).
--
-- Rollback (restores the three-role model; admins become managers again):
--   update staff set role = 'manager' where role = 'admin';
--   update staff set role = 'cashier' where role in ('outlet_manager', 'staff');
--   alter table staff drop constraint staff_role_check;
--   alter table staff add constraint staff_role_check check (role in ('owner','manager','cashier'));
--   then re-run the policy and function definitions from 20261215000000_init.sql,
--   20261215150000_engagement.sql, 20261216090000_till_sale.sql and 20261216100000_policy_hardening.sql.

-- ------------------------------------------------------------ roles
alter table staff drop constraint if exists staff_role_check;
update staff set role = 'admin' where role = 'manager';
alter table staff add constraint staff_role_check
  check (role in ('owner','admin','outlet_manager','cashier','staff'));
-- an outlet must belong to the same shop
create or replace function staff_outlet_check() returns trigger
language plpgsql as $$
begin
  if new.outlet_id is not null and not exists
       (select 1 from outlets where id = new.outlet_id and merchant_id = new.merchant_id) then
    raise exception 'That outlet belongs to another shop.';
  end if;
  return new;
end $$;
drop trigger if exists staff_outlet_check on staff;
create trigger staff_outlet_check before insert or update on staff
  for each row execute function staff_outlet_check();

-- any staff member of m (reads); explicit role lists still work
create or replace function is_staff(m uuid, roles text[] default array['owner','admin','outlet_manager','cashier','staff'])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff where merchant_id = m and user_id = auth.uid() and role = any(roles))
$$;

create or replace function staff_role(m uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from staff where merchant_id = m and user_id = auth.uid()
$$;

-- the outlet the caller is tied to at m; null = all outlets (or not staff)
create or replace function staff_outlet(m uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select case when role in ('owner','admin') then null else outlet_id end
    from staff where merchant_id = m and user_id = auth.uid()
$$;

-- The permission matrix. p_outlet: the outlet the action is at; a person
-- tied to an outlet may act only there (null p_outlet = not outlet-specific).
create or replace function can(m uuid, perm text, p_outlet uuid default null) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from staff s
     where s.merchant_id = m and s.user_id = auth.uid()
       and case perm
             when 'settings'        then s.role in ('owner','admin')
             when 'outlets'         then s.role in ('owner','admin')
             when 'programme'       then s.role in ('owner','admin')
             when 'data'            then s.role in ('owner','admin')
             when 'staff'           then s.role in ('owner','admin','outlet_manager')
             when 'sell'            then s.role in ('owner','admin','outlet_manager','cashier')
             when 'void'            then s.role in ('owner','admin','outlet_manager')
             when 'vouchers_cancel' then s.role in ('owner','admin','outlet_manager')
             when 'reports'         then s.role in ('owner','admin','outlet_manager','cashier')
             when 'members'         then true
             else false
           end
       and (s.role in ('owner','admin') or s.outlet_id is null or p_outlet is null or s.outlet_id = p_outlet))
$$;

-- ------------------------------------------------------------ policies
drop policy if exists outlets_insert on outlets;
drop policy if exists outlets_update on outlets;
drop policy if exists outlets_delete on outlets;
create policy outlets_insert on outlets for insert with check (can(merchant_id, 'outlets'));
create policy outlets_update on outlets for update using (can(merchant_id, 'outlets')) with check (can(merchant_id, 'outlets'));
create policy outlets_delete on outlets for delete using (can(merchant_id, 'outlets'));

drop policy if exists rules_insert on earning_rules;
drop policy if exists rules_update on earning_rules;
drop policy if exists rules_delete on earning_rules;
create policy rules_insert on earning_rules for insert with check (can(merchant_id, 'programme'));
create policy rules_update on earning_rules for update using (can(merchant_id, 'programme')) with check (can(merchant_id, 'programme'));
create policy rules_delete on earning_rules for delete using (can(merchant_id, 'programme'));

drop policy if exists tiers_write on tiers;
create policy tiers_write on tiers for all using (can(merchant_id, 'programme')) with check (can(merchant_id, 'programme'));
drop policy if exists rewards_write on rewards;
create policy rewards_write on rewards for all using (can(merchant_id, 'programme')) with check (can(merchant_id, 'programme'));
drop policy if exists campaigns_staff on campaigns;
create policy campaigns_staff on campaigns for all using (can(merchant_id, 'programme')) with check (can(merchant_id, 'programme'));
drop policy if exists offers_write on offers;
create policy offers_write on offers for all using (can(merchant_id, 'programme')) with check (can(merchant_id, 'programme'));

-- bills: owners and admins see all; outlet roles see their outlet's bills
-- (and bills with no outlet); the plain staff role sees none
drop policy if exists orders_read on orders;
create policy orders_read on orders for select using (can(merchant_id, 'reports', outlet_id)
  or membership_id in (select id from memberships where customer_id = my_customer_id()));

-- ------------------------------------------------------------ write paths (unchanged except the permission check)
create or replace function quote_order(p_membership uuid, p_gross_minor bigint, p_redeem_points int default 0)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare mb memberships; rl earning_rules; ro earning_rules; rv earning_rules; rp earning_rules;
        rate int := 20;  -- prototype default: 20 pts = 1 currency unit
        max_bill int; pool int; redeem int; disc bigint; net bigint; earned jsonb; total int; i int;
begin
  select * into mb from memberships where id = p_membership;
  if not found then raise exception 'no such membership'; end if;
  if not can(mb.merchant_id, 'sell') then raise exception 'You can''t record sales at this shop.'; end if;
  -- redeem rate: best of the three bases, judged before this order is paid
  rl := best_bracket(mb.merchant_id, 'lifetime_bracket', mb.lifetime_spend_minor);
  ro := best_bracket(mb.merchant_id, 'order_bracket', p_gross_minor);
  rv := best_bracket(mb.merchant_id, 'visit_bracket', mb.visit_count);
  select coalesce(min(x), 20) into rate from unnest(array[
    (rl.params->>'redeem_rate')::int, (ro.params->>'redeem_rate')::int, (rv.params->>'redeem_rate')::int]) x where x > 0;
  max_bill := floor(p_gross_minor * rate / 100.0);
  redeem := greatest(0, coalesce(p_redeem_points, 0));
  -- earn is judged on the net amount, so redeeming can drop a bracket: iterate twice like the prototype
  for i in 1..2 loop
    redeem := least(redeem, max_bill);
    disc := least(p_gross_minor, round(redeem * 100.0 / rate)::bigint);  -- rounds like the prototype
    net := p_gross_minor - disc;
    rl := best_bracket(mb.merchant_id, 'lifetime_bracket', mb.lifetime_spend_minor + net);
    ro := best_bracket(mb.merchant_id, 'order_bracket', net);
    rv := best_bracket(mb.merchant_id, 'visit_bracket', mb.visit_count + 1);
    earned := jsonb_strip_nulls(jsonb_build_object(
      'lifetime', case when rl.id is not null then jsonb_build_object('rule_id', rl.id, 'points', (rl.params->>'points')::int) end,
      'order',    case when ro.id is not null then jsonb_build_object('rule_id', ro.id, 'points', (ro.params->>'points')::int) end,
      'visits',   case when rv.id is not null then jsonb_build_object('rule_id', rv.id, 'points', (rv.params->>'points')::int) end));
    -- optional Samparka-style "N points per X spent" rules add on top
    for rp in select * from earning_rules where merchant_id = mb.merchant_id and kind = 'per_amount'
                and active_from <= now() and (active_to is null or active_to > now()) loop
      earned := earned || jsonb_build_object('per_amount_' || rp.id,
        jsonb_build_object('rule_id', rp.id, 'points', (net / (rp.params->>'per_minor')::bigint * (rp.params->>'points')::int)::int));
    end loop;
    select coalesce(sum((v->>'points')::int), 0) into total from jsonb_each(earned) e(k, v);
    pool := mb.points_balance + total;          -- same-order pool: points earned now can be spent now
    redeem := least(redeem, pool);
  end loop;
  return jsonb_build_object(
    'gross_minor', p_gross_minor, 'redeem_rate', rate, 'max_bill_points', max_bill,
    'prior_points', mb.points_balance, 'earned', earned, 'earned_total', total,
    'points_redeemed', redeem, 'discount_minor', disc, 'net_minor', net,
    'points_after', pool - redeem, 'lifetime_after_minor', mb.lifetime_spend_minor + net,
    'visits_after', mb.visit_count + 1);
end $$;

create or replace function record_order(p_merchant uuid, p_membership uuid, p_amount_minor bigint,
                                        p_external_ref text, p_outlet uuid default null,
                                        p_redeem_points int default 0, p_ordered_at timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare m merchants; oid uuid; q jsonb; e record; rid uuid;
begin
  if not can(p_merchant, 'sell', p_outlet) then raise exception 'You can''t record sales at this shop.'; end if;
  select * into m from merchants where id = p_merchant;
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

create or replace function quote_sale(p_membership uuid, p_gross_minor bigint, p_reward uuid default null,
                                      p_voucher uuid default null, p_redeem_points int default 0)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare mb memberships; m merchants; rw rewards; v redemptions; r rewards;
        rate int; cost int := 0; rdisc bigint := 0; lost bigint := 0;
        c jsonb; mx jsonb; oc jsonb; opts jsonb := '[]'; st text; odisc bigint; olost bigint;
        after int; vouchers jsonb; expired jsonb; unlocks jsonb;
begin
  select * into mb from memberships where id = p_membership;
  if not found then raise exception 'No such customer.'; end if;
  if not can(mb.merchant_id, 'sell') then raise exception 'You can''t record sales at this shop.'; end if;
  if p_gross_minor is null or p_gross_minor <= 0 then raise exception 'Enter the bill amount.'; end if;
  if p_reward is not null and p_voucher is not null then raise exception 'One reward per bill.'; end if;
  select * into m from merchants where id = mb.merchant_id;
  rate := sale_rate(mb, p_gross_minor);

  if p_voucher is not null then
    select * into v from redemptions where id = p_voucher and membership_id = mb.id and reward_id is not null;
    if not found then raise exception 'No such voucher for this customer.'; end if;
    if v.status = 'available' and v.expires_at is not null and v.expires_at <= now() then
      raise exception 'This voucher expired on %.', to_char(v.expires_at, 'DD Mon YYYY');
    end if;
    if v.status <> 'available' then raise exception 'This voucher is %.', v.status; end if;
    select * into rw from rewards where id = v.reward_id;
  elsif p_reward is not null then
    select * into rw from rewards where id = p_reward and merchant_id = mb.merchant_id and active;
    if not found then raise exception 'That reward is not available.'; end if;
    if rw.stock = 0 then raise exception 'That reward is out of stock.'; end if;
    if rw.min_bill_minor is not null and p_gross_minor < rw.min_bill_minor then
      raise exception 'That reward needs a bigger bill.';
    end if;
    cost := rw.points_cost;
  end if;
  if rw.id is not null then
    rdisc := reward_discount(rw, p_gross_minor);
    if rw.kind in ('item', 'amount_off') and rw.value is not null then
      lost := greatest(0, rw.value - p_gross_minor);
    end if;
    if lost > 0 and m.reward_value_loss = 'block' then
      raise exception 'The bill is smaller than this reward''s value.';
    end if;
  end if;

  c := sale_calc(mb, p_gross_minor, rdisc, cost, p_redeem_points, rate, m.max_redeem_pct);
  if (c->>'pool')::int < 0 then raise exception 'Not enough points for this reward.'; end if;
  mx := sale_calc(mb, p_gross_minor, rdisc, cost, 2147483647, rate, m.max_redeem_pct);
  after := (c->>'pool')::int - (c->>'points_redeemed')::int;

  -- every active reward, as it would stand on this bill with no points spent
  for r in select * from rewards where merchant_id = mb.merchant_id and active order by points_cost, name loop
    odisc := reward_discount(r, p_gross_minor);
    olost := case when r.kind in ('item', 'amount_off') and r.value is not null
                  then greatest(0, r.value - p_gross_minor) else 0 end;
    oc := sale_calc(mb, p_gross_minor, odisc, r.points_cost, 0, rate, m.max_redeem_pct);
    st := case when r.stock = 0 then 'out_of_stock'
               when r.min_bill_minor is not null and p_gross_minor < r.min_bill_minor then 'min_bill'
               when olost > 0 and m.reward_value_loss = 'block' then 'bill_too_small'
               when (oc->>'pool')::int < 0 then 'locked'
               else 'available' end;
    opts := opts || jsonb_build_array(jsonb_build_object(
      'id', r.id, 'name', r.name, 'kind', r.kind, 'value', r.value, 'points_cost', r.points_cost,
      'discount_minor', odisc, 'value_lost_minor', olost, 'min_bill_minor', r.min_bill_minor, 'status', st,
      'needs', greatest(0, -(oc->>'pool')::int),
      'unlocked_by_visit', st = 'available' and mb.points_balance < r.points_cost));
  end loop;

  -- claimed vouchers waiting to be used, and recently expired ones
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'code', x.claim_code, 'reward_id', w.id, 'name', w.name, 'kind', w.kind,
           'discount_minor', reward_discount(w, p_gross_minor), 'expires_at', x.expires_at)
           order by x.created_at), '[]')
    into vouchers
    from redemptions x join rewards w on w.id = x.reward_id
   where x.membership_id = mb.id and x.status = 'available'
     and (x.expires_at is null or x.expires_at > now());
  select coalesce(jsonb_agg(jsonb_build_object('code', y.claim_code, 'name', y.name, 'expires_at', y.expires_at,
           'points_returned', y.status = 'expired') order by y.expires_at desc), '[]')
    into expired
    from (select x.claim_code, w.name, x.expires_at, x.status
            from redemptions x join rewards w on w.id = x.reward_id
           where x.membership_id = mb.id and x.expires_at is not null and x.expires_at <= now()
             and x.status in ('available', 'expired')
           order by x.expires_at desc limit 5) y;
  -- rewards this visit brings within reach
  select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'points_cost', w.points_cost)
           order by w.points_cost), '[]')
    into unlocks
    from rewards w
   where w.merchant_id = mb.merchant_id and w.active
     and w.points_cost > mb.points_balance and w.points_cost <= after;

  return jsonb_build_object(
    'membership_id', mb.id, 'gross_minor', p_gross_minor, 'redeem_rate', rate,
    'prior_points', mb.points_balance,
    'reward_id', rw.id, 'voucher_id', v.id, 'reward_name', rw.name, 'reward_cost', cost,
    'reward_discount_minor', rdisc, 'value_lost_minor', lost,
    'points_redeemed', (c->>'points_redeemed')::int,
    'points_discount_minor', (c->>'points_discount_minor')::bigint,
    'discount_minor', rdisc + (c->>'points_discount_minor')::bigint,
    'net_minor', (c->>'net_minor')::bigint,
    'earned', c->'earned', 'earned_total', (c->>'earned_total')::int,
    'points_after', after,
    'max_points', (mx->>'points_redeemed')::int,
    'max_points_discount_minor', (mx->>'points_discount_minor')::bigint,
    'visits_after', mb.visit_count + 1,
    'rewards', opts, 'vouchers', vouchers, 'expired', expired, 'unlocks', unlocks,
    'quote_hash', md5(concat_ws('|', mb.id, mb.points_balance, mb.visit_count, mb.lifetime_spend_minor,
                       p_gross_minor, rw.id, v.id, cost, rdisc, c->>'points_redeemed', c->>'net_minor',
                       c->>'earned_total')));
end $$;

create or replace function till_find_voucher(p_merchant uuid, p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare x redemptions;
begin
  if not can(p_merchant, 'sell') then raise exception 'You can''t record sales at this shop.'; end if;
  select * into x from redemptions
   where merchant_id = p_merchant and claim_code = upper(trim(p_code)) and reward_id is not null;
  if not found then return null; end if;
  return jsonb_build_object('membership_id', x.membership_id, 'voucher_id', x.id, 'status',
    case when x.status = 'available' and x.expires_at is not null and x.expires_at <= now()
         then 'expired' else x.status end);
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

create or replace function void_sale(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
declare o orders; l points_ledger; r redemptions;
begin
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'No such bill.'; end if;
  if not can(o.merchant_id, 'void', o.outlet_id) then
    raise exception 'Only an owner, admin or outlet manager can void a bill.';
  end if;
  if o.voided_at is not null then raise exception 'This bill was already voided.'; end if;
  perform 1 from memberships where id = o.membership_id for update;
  -- give back what was spent before taking back what was earned
  for l in select * from points_ledger pl
            where pl.order_id = o.id and pl.kind in ('earn_order', 'redeem')
              and not exists (select 1 from points_ledger x where x.reverses_id = pl.id)
            order by pl.delta loop
    insert into points_ledger(merchant_id, membership_id, delta, kind, order_id, redemption_id, reverses_id,
                              outlet_id, note, created_by)
      values (l.merchant_id, l.membership_id, -l.delta, 'reversal', o.id, l.redemption_id, l.id,
              l.outlet_id, 'Bill voided', auth.uid());
  end loop;
  for r in select * from redemptions where order_id = o.id loop
    if r.reward_id is not null and not exists
         (select 1 from points_ledger where redemption_id = r.id and kind = 'redeem' and order_id = o.id) then
      -- a voucher claimed before the bill: usable again
      update redemptions set status = 'available', order_id = null, discount_minor = 0 where id = r.id;
    else
      update redemptions set status = 'cancelled' where id = r.id;
      update rewards set stock = stock + 1 where id = r.reward_id and stock is not null;
    end if;
  end loop;
  update memberships set lifetime_spend_minor = lifetime_spend_minor - o.net_minor,
                         visit_count = greatest(0, visit_count - 1)
   where id = o.membership_id;
  update orders set voided_at = now() where id = o.id;
end $$;

create or replace function use_voucher(p_merchant uuid, p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare r redemptions;
begin
  if not can(p_merchant, 'sell') then raise exception 'You can''t use vouchers at this shop.'; end if;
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

create or replace function cancel_voucher(p_redemption uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r redemptions; spent points_ledger;
begin
  select * into r from redemptions where id = p_redemption for update;
  if not found then raise exception 'No such voucher.'; end if;
  if not (can(r.merchant_id, 'vouchers_cancel')
          or r.membership_id in (select id from memberships where customer_id = my_customer_id())) then
    raise exception 'not allowed';
  end if;
  if r.status <> 'available' then raise exception 'Only unused vouchers can be cancelled.'; end if;
  update redemptions set status = 'cancelled' where id = r.id;
  select * into spent from points_ledger where redemption_id = r.id and kind = 'redeem';
  insert into points_ledger(merchant_id, membership_id, delta, kind, redemption_id, reverses_id, outlet_id, note, created_by)
    values (r.merchant_id, r.membership_id, -spent.delta, 'reversal', r.id, spent.id, spent.outlet_id,
            'Voucher cancelled', auth.uid());
  update rewards set stock = stock + 1 where id = r.reward_id and stock is not null;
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

create or replace function merchant_kpis(p_merchant uuid, p_days int default 14)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare m merchants; days int := least(greatest(coalesce(p_days, 14), 1), 92); today date; r jsonb;
begin
  if not can(p_merchant, 'reports') then raise exception 'You can''t see this shop''s reports.'; end if;
  select * into m from merchants where id = p_merchant;
  today := (now() at time zone m.timezone)::date;
  select jsonb_build_object(
    'customers',          (select count(*) from memberships where merchant_id = p_merchant),
    'new_customers',      (select count(*) from memberships where merchant_id = p_merchant
                             and created_at >= now() - make_interval(days => days)),
    'points_outstanding', (select coalesce(sum(points_balance), 0) from memberships where merchant_id = p_merchant),
    'orders',             (select count(*) from orders where merchant_id = p_merchant and voided_at is null),
    'voided',             (select count(*) from orders where merchant_id = p_merchant and voided_at is not null),
    'net_minor',          (select coalesce(sum(net_minor), 0) from orders where merchant_id = p_merchant and voided_at is null),
    'discount_minor',     (select coalesce(sum(discount_minor), 0) from orders where merchant_id = p_merchant and voided_at is null),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'net_minor', coalesce(s.net, 0)) order by d.day), '[]')
                from generate_series(today - (days - 1), today, interval '1 day') as d0(ts)
                cross join lateral (select d0.ts::date as day) d
                left join (select (o.ordered_at at time zone m.timezone)::date as day, sum(o.net_minor) as net
                             from orders o
                            where o.merchant_id = p_merchant and o.voided_at is null
                              and o.ordered_at >= (today - (days - 1))::timestamp at time zone m.timezone
                            group by 1) s on s.day = d.day))
    into r;
  return r;
end $$;

-- ------------------------------------------------------------ grants
do $$ declare f text; begin
  foreach f in array array['staff_role(uuid)', 'staff_outlet(uuid)', 'can(uuid,text,uuid)'] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon', f);
    end if;
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
