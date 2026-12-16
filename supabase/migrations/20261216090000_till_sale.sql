-- Fast till: one quote for a sale with an optional reward (or a voucher the
-- customer already claimed) plus a points discount, and one commit that earns
-- and redeems in a single transaction. Design: "Fast till redemption workflow".
--
-- Rules the functions below follow:
--  * a reward is applied before points; points then cover what is left
--  * one reward or voucher per bill
--  * points are spent in whole currency units (multiples of the redeem rate)
--  * points earned on this bill can pay for this bill (the same-order pool,
--    as quote_order already does); earn is judged on the net amount
--  * the quote carries a hash; commit refuses a quote whose inputs or
--    balance changed since staff saw it

-- ------------------------------------------------------------ settings
-- item rewards: value = the item's price in minor units, which caps the
-- discount; null = no money off (the item is rung up at zero in the POS)
alter table rewards add column if not exists min_bill_minor bigint check (min_bill_minor > 0);
-- optional cap on how much of a bill points may pay, in percent
alter table merchants add column if not exists max_redeem_pct int check (max_redeem_pct between 1 and 100);
-- a reward worth more than the bill: warn staff, or refuse it
alter table merchants add column if not exists reward_value_loss text not null default 'warn'
  check (reward_value_loss in ('warn','block'));
alter table redemptions add column if not exists expires_at timestamptz;
alter table orders add column if not exists reward_redemption_id uuid references redemptions(id) on delete set null;
alter table orders add column if not exists reward_discount_minor bigint not null default 0 check (reward_discount_minor >= 0);
alter table orders add column if not exists points_discount_minor bigint not null default 0 check (points_discount_minor >= 0);
alter table orders add column if not exists voided_at timestamptz;

-- a reward used straight at the till is not a voucher to show later
create or replace function redemption_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.reward_id is not null and new.status = 'available' then
    insert into notifications(merchant_id, membership_id, kind, title, body)
      select new.merchant_id, new.membership_id, 'reward_status', 'Voucher ready',
             format('You claimed %s. Show code %s at the counter.', w.name, new.claim_code)
        from rewards w where w.id = new.reward_id;
  end if;
  return new;
end $$;

-- ------------------------------------------------------------ helpers
-- points per 1 currency unit for this bill: best of the three bases,
-- judged before the bill is paid (same as quote_order)
create or replace function sale_rate(mb memberships, p_gross bigint)
returns int language plpgsql stable security definer set search_path = public as $$
declare rl earning_rules; ro earning_rules; rv earning_rules; rate int;
begin
  rl := best_bracket(mb.merchant_id, 'lifetime_bracket', mb.lifetime_spend_minor);
  ro := best_bracket(mb.merchant_id, 'order_bracket', p_gross);
  rv := best_bracket(mb.merchant_id, 'visit_bracket', mb.visit_count);
  select coalesce(min(x), 20) into rate from unnest(array[
    (rl.params->>'redeem_rate')::int, (ro.params->>'redeem_rate')::int, (rv.params->>'redeem_rate')::int]) x where x > 0;
  return rate;
end $$;

-- points this bill earns when the customer pays p_net (same rules as quote_order)
create or replace function sale_earn(mb memberships, p_net bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare rl earning_rules; ro earning_rules; rv earning_rules; rp earning_rules; earned jsonb;
begin
  rl := best_bracket(mb.merchant_id, 'lifetime_bracket', mb.lifetime_spend_minor + p_net);
  ro := best_bracket(mb.merchant_id, 'order_bracket', p_net);
  rv := best_bracket(mb.merchant_id, 'visit_bracket', mb.visit_count + 1);
  earned := jsonb_strip_nulls(jsonb_build_object(
    'lifetime', case when rl.id is not null then jsonb_build_object('rule_id', rl.id, 'points', (rl.params->>'points')::int) end,
    'order',    case when ro.id is not null then jsonb_build_object('rule_id', ro.id, 'points', (ro.params->>'points')::int) end,
    'visits',   case when rv.id is not null then jsonb_build_object('rule_id', rv.id, 'points', (rv.params->>'points')::int) end));
  for rp in select * from earning_rules where merchant_id = mb.merchant_id and kind = 'per_amount'
              and active_from <= now() and (active_to is null or active_to > now()) loop
    earned := earned || jsonb_build_object('per_amount_' || rp.id,
      jsonb_build_object('rule_id', rp.id, 'points', (p_net / (rp.params->>'per_minor')::bigint * (rp.params->>'points')::int)::int));
  end loop;
  return earned;
end $$;

-- money a reward takes off a bill of p_gross
create or replace function reward_discount(rw rewards, p_gross bigint)
returns bigint language sql immutable as $$
  select case rw.kind
    when 'percent_off' then floor(p_gross * coalesce(rw.value, 0) / 100.0)::bigint
    else least(coalesce(rw.value, 0)::bigint, p_gross) end
$$;

-- what spending p_redeem points does once the reward is applied: rest is the
-- bill left after the reward's discount, p_cost the reward's points cost
create or replace function sale_points(mb memberships, p_rest bigint, p_redeem int, p_rate int, p_cost int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare disc bigint; net bigint; earned jsonb; total int;
begin
  disc := least(p_rest, p_redeem::bigint * 100 / p_rate);
  net := p_rest - disc;
  earned := sale_earn(mb, net);
  select coalesce(sum((v->>'points')::int), 0) into total from jsonb_each(earned) e(k, v);
  return jsonb_build_object('points_redeemed', p_redeem, 'points_discount_minor', disc, 'net_minor', net,
    'earned', earned, 'earned_total', total, 'pool', mb.points_balance + total - p_cost);
end $$;

-- the points half of a quote: the most points up to p_req that the bill and
-- the pool (balance + this bill's earn - reward cost) allow
create or replace function sale_calc(mb memberships, p_gross bigint, p_reward_disc bigint, p_cost int,
                                     p_req int, p_rate int, p_cap_pct int)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare rest bigint := greatest(0, p_gross - p_reward_disc); max_bill int; target int; redeem int;
        cur jsonb; nxt jsonb;
begin
  max_bill := floor(rest * p_rate / 100.0)::int;
  if p_cap_pct is not null then
    max_bill := least(max_bill, floor(p_gross * p_cap_pct / 100.0 * p_rate / 100.0)::int);
  end if;
  max_bill := (max_bill / p_rate) * p_rate;                -- whole currency units only
  target := (least(greatest(0, coalesce(p_req, 0)), max_bill) / p_rate) * p_rate;
  -- earn depends on the net and the net on the points spent: come down until
  -- the points fit the pool, then step back up while the next unit still fits
  redeem := target;
  for i in 1..4 loop
    cur := sale_points(mb, rest, redeem, p_rate, p_cost);
    exit when redeem <= greatest((cur->>'pool')::int, 0);
    redeem := (greatest((cur->>'pool')::int, 0) / p_rate) * p_rate;
  end loop;
  while redeem + p_rate <= target loop
    nxt := sale_points(mb, rest, redeem + p_rate, p_rate, p_cost);
    exit when redeem + p_rate > (nxt->>'pool')::int;
    redeem := redeem + p_rate;
    cur := nxt;
  end loop;
  return cur || jsonb_build_object('max_bill_points', max_bill);
end $$;

-- ------------------------------------------------------------ quote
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
  if not is_staff(mb.merchant_id) then raise exception 'not staff of this merchant'; end if;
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

-- a voucher code typed or scanned at the till: who it belongs to
create or replace function till_find_voucher(p_merchant uuid, p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare x redemptions;
begin
  if not is_staff(p_merchant) then raise exception 'not staff of this merchant'; end if;
  select * into x from redemptions
   where merchant_id = p_merchant and claim_code = upper(trim(p_code)) and reward_id is not null;
  if not found then return null; end if;
  return jsonb_build_object('membership_id', x.membership_id, 'voucher_id', x.id, 'status',
    case when x.status = 'available' and x.expires_at is not null and x.expires_at <= now()
         then 'expired' else x.status end);
end $$;

-- ------------------------------------------------------------ commit
create or replace function commit_sale(p_merchant uuid, p_membership uuid, p_gross_minor bigint,
                                       p_external_ref text default null, p_reward uuid default null,
                                       p_voucher uuid default null, p_redeem_points int default 0,
                                       p_quote_hash text default null, p_outlet uuid default null,
                                       p_ordered_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m merchants; q jsonb; ex orders; oid uuid; e record; rid uuid; pid uuid; rw rewards; ref text;
begin
  if not is_staff(p_merchant) then raise exception 'not staff of this merchant'; end if;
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

-- ------------------------------------------------------------ void
-- A manager takes a bill back: every points movement on it is reversed, a
-- voucher it used becomes usable again, and spend and visits go back down.
create or replace function void_sale(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
declare o orders; l points_ledger; r redemptions;
begin
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'No such bill.'; end if;
  if not is_staff(o.merchant_id, array['owner','manager']) then
    raise exception 'Only a manager or owner can void a bill.';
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

-- ------------------------------------------------------------ grants
do $$ declare f text; begin
  foreach f in array array['sale_rate(memberships,bigint)','sale_earn(memberships,bigint)',
    'sale_points(memberships,bigint,int,int,int)',
    'sale_calc(memberships,bigint,bigint,int,int,int,int)'] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon', f);
    end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('revoke all on function %s from authenticated', f);
    end if;
  end loop;
  foreach f in array array['quote_sale(uuid,bigint,uuid,uuid,int)','till_find_voucher(uuid,text)',
    'commit_sale(uuid,uuid,bigint,text,uuid,uuid,int,text,uuid,timestamptz)','void_sale(uuid)'] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon', f);
    end if;
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
