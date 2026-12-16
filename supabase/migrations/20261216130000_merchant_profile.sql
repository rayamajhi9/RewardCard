-- Phase 2, task 4: merchant profile, status and card branding.
--
-- status: draft (set up, customers can't join yet), active, suspended
-- (platform action in Phase 4: no sales, joins or enrolments; data stays
-- readable). Shops that exist before this migration become active; new ones
-- start as draft and are activated by an owner or admin.
-- Staff with the 'settings' permission (owner, admin) edit the profile;
-- nobody signed in can change plan or status directly.
--
-- Rollback:
--   drop function if exists activate_merchant(uuid);
--   drop policy if exists merchants_update on merchants;
--   create policy merchants_owner_write on merchants for update using (is_staff(id, array['owner']));
--   alter table merchants drop column if exists status, drop column if exists country,
--     drop column if exists legal_name, drop column if exists contact_email,
--     drop column if exists contact_phone, drop column if exists brand_color,
--     drop column if exists logo_url, drop column if exists card_name;
--   then re-run commit_sale from 20261216120000_staff_roles.sql, join_merchant from
--   20261215140000_join_with_name.sql, enrol_member and check_in from 20261215000000_init.sql,
--   and merchants_guard from 20261216100000_policy_hardening.sql.

alter table merchants add column if not exists status text not null default 'active'
  check (status in ('draft','active','suspended'));
alter table merchants alter column status set default 'draft';
alter table merchants add column if not exists country char(2) not null default 'NP' check (country ~ '^[A-Z]{2}$');
alter table merchants add column if not exists legal_name text check (char_length(legal_name) <= 200);
alter table merchants add column if not exists contact_email citext check (char_length(contact_email) <= 200);
alter table merchants add column if not exists contact_phone text check (char_length(contact_phone) <= 40);
alter table merchants add column if not exists brand_color text check (brand_color ~ '^#[0-9a-f]{6}$');
alter table merchants add column if not exists logo_url text check (logo_url ~ '^https://' and char_length(logo_url) <= 500);
alter table merchants add column if not exists card_name text check (char_length(card_name) between 1 and 60);
alter table merchants add constraint merchants_name_len check (char_length(name) between 1 and 120) not valid;

-- owners and admins edit the profile (was owner only)
drop policy if exists merchants_owner_write on merchants;
create policy merchants_update on merchants for update
  using (can(id, 'settings')) with check (can(id, 'settings'));

-- signed-in users can't change the plan or the status directly
create or replace function merchants_guard() returns trigger
language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.plan is distinct from old.plan then
      raise exception 'The subscription plan can''t be changed here.' using errcode = '42501';
    end if;
    if new.status is distinct from old.status then
      raise exception 'The shop''s status can''t be changed here.' using errcode = '42501';
    end if;
    if new.id is distinct from old.id or new.currency is distinct from old.currency then
      raise exception 'The shop''s currency can''t be changed once set up.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

-- draft -> active, by an owner or admin
create or replace function activate_merchant(p_merchant uuid) returns void
language plpgsql security definer set search_path = public as $$
declare st text;
begin
  if not can(p_merchant, 'settings') then raise exception 'Only an owner or admin can open the shop.'; end if;
  select status into st from merchants where id = p_merchant for update;
  if st = 'suspended' then raise exception 'This shop is suspended. Contact RewardCard support.'; end if;
  update merchants set status = 'active' where id = p_merchant and status = 'draft';
end $$;

-- ------------------------------------------------------------ status checks in the write paths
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

create or replace function join_merchant(p_slug text, p_name text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare m uuid; c uuid;
begin
  select id into m from merchants where slug = p_slug;
  if m is null then raise exception 'unknown merchant'; end if;
  if (select status from merchants where id = m) <> 'active' then
    raise exception 'This shop isn''t taking new members yet.';
  end if;
  if is_staff(m) then
    raise exception 'You work at this shop, so you can''t join its rewards program with this account.';
  end if;
  c := claim_customer();
  if nullif(trim(p_name), '') is not null then
    -- keep a name staff already entered; only fill it in when missing
    update customers set name = trim(p_name) where id = c and (name is null or trim(name) = '');
  end if;
  return ensure_membership(m, c);
end $$;

create or replace function enrol_member(p_merchant uuid, p_name text, p_contact text)
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid; is_email boolean := position('@' in coalesce(p_contact, '')) > 0;
begin
  if not is_staff(p_merchant) then raise exception 'not staff of this merchant'; end if;
  if (select status from merchants where id = p_merchant) = 'suspended' then
    raise exception 'This shop is suspended, so new members can''t be added.';
  end if;
  if coalesce(trim(p_contact), '') = '' then raise exception 'email or phone required'; end if;
  if is_email then
    select id into c from customers where email = lower(trim(p_contact));
  else
    select id into c from customers where phone = trim(p_contact);
  end if;
  if c is null then
    insert into customers(name, email, phone)
      values (nullif(trim(p_name), ''),
              case when is_email then lower(trim(p_contact)) end,
              case when not is_email then trim(p_contact) end)
      returning id into c;
  end if;
  return ensure_membership(p_merchant, c);
end $$;

create or replace function check_in(p_checkin_code text)
returns table (membership_id uuid, points_earned int, already_today boolean)
language plpgsql security definer set search_path = public as $$
declare o outlets; m merchants; c uuid; mb uuid; ci uuid; r earning_rules; pts int := 0; d date;
begin
  select * into o from outlets where checkin_code = p_checkin_code and active;
  if not found then raise exception 'unknown or inactive check-in code'; end if;
  select * into m from merchants where id = o.merchant_id;
  if m.status <> 'active' then raise exception 'This shop isn''t open for check-ins.'; end if;
  c := claim_customer();
  mb := ensure_membership(m.id, c, o.id);
  d := (now() at time zone m.timezone)::date;
  insert into checkins(merchant_id, outlet_id, membership_id, local_date)
    values (m.id, o.id, mb, d) on conflict do nothing returning id into ci;
  if ci is null then
    return query select mb, 0, true; return;
  end if;
  update memberships set visit_count = visit_count + 1 where id = mb;
  select * into r from earning_rules where merchant_id = m.id and kind = 'checkin'
    and active_from <= now() and (active_to is null or active_to > now())
    order by active_from desc limit 1;
  if found then
    pts := (r.params->>'points')::int;
    if pts > 0 then
      insert into points_ledger(merchant_id, membership_id, delta, kind, checkin_id, rule_id, outlet_id, created_by)
        values (m.id, mb, pts, 'earn_checkin', ci, r.id, o.id, auth.uid());
    end if;
  end if;
  return query select mb, pts, false;
end $$;

do $$ begin
  revoke all on function activate_merchant(uuid) from public;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function activate_merchant(uuid) from anon;
  end if;
  grant execute on function activate_merchant(uuid) to authenticated;
end $$;
