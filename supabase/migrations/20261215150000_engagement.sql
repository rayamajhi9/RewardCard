-- Vouchers, offers, inbox and leaderboard (milestone 2 engagement features).

-- ------------------------------------------------------------ vouchers
-- A claimed reward is a voucher: points are taken when it is claimed, the
-- customer shows the code at the counter, staff mark it used. Cancelling a
-- voucher gives the points back with a reversal entry.
create unique index if not exists redemptions_claim_code_uq on redemptions(merchant_id, claim_code);

create or replace function use_voucher(p_merchant uuid, p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare r redemptions;
begin
  if not is_staff(p_merchant) then raise exception 'not staff of this merchant'; end if;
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
  if not (is_staff(r.merchant_id)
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

-- tell the member when a voucher is claimed
create or replace function redemption_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.reward_id is not null then
    insert into notifications(merchant_id, membership_id, kind, title, body)
      select new.merchant_id, new.membership_id, 'reward_status', 'Voucher ready',
             format('You claimed %s. Show code %s at the counter.', w.name, new.claim_code)
        from rewards w where w.id = new.reward_id;
  end if;
  return new;
end $$;
drop trigger if exists redemption_notify on redemptions;
create trigger redemption_notify after insert on redemptions
  for each row execute function redemption_notify();

-- ------------------------------------------------------------ inbox
-- Inbox writers are triggers that run as the table owner: staff and
-- customers have no direct insert rights on notifications.
-- friendlier messages that name the shop; one "points added" message per
-- bill, even though a bill writes one ledger row per rule that matched
alter table notifications add column if not exists order_id uuid references orders(id) on delete set null;
alter table notifications add column if not exists points int;
create unique index if not exists notifications_order_uq on notifications(order_id) where kind = 'points_earned';

create or replace function ledger_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare shop text; total int;
begin
  select name into shop from merchants where id = new.merchant_id;
  if new.kind = 'earn_signup' then
    insert into notifications(merchant_id, membership_id, kind, title, body, ledger_id)
      values (new.merchant_id, new.membership_id, 'welcome', format('Welcome to %s rewards', shop),
              format('Thanks for joining. Here are %s points to start you off.', new.delta), new.id);
  elsif new.kind = 'earn_order' then
    select coalesce(sum(delta), 0) into total from points_ledger
     where order_id = new.order_id and kind = 'earn_order';
    insert into notifications(merchant_id, membership_id, kind, title, body, ledger_id, order_id, points)
      values (new.merchant_id, new.membership_id, 'points_earned', 'Points added',
              format('%s added %s points to your card.', shop, total), new.id, new.order_id, total)
      on conflict (order_id) where kind = 'points_earned' do update
        set points = excluded.points, body = excluded.body;
  elsif new.kind = 'earn_checkin' then
    insert into notifications(merchant_id, membership_id, kind, title, body, ledger_id, points)
      values (new.merchant_id, new.membership_id, 'points_earned', 'Points added',
              format('%s added %s points for your visit.', shop, new.delta), new.id, new.delta);
  end if;
  return new;
end $$;

-- a new member with no welcome bonus still gets a welcome message
create or replace function membership_welcome() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notifications(merchant_id, membership_id, kind, title, body)
    select new.merchant_id, new.id, 'welcome', format('Welcome to %s rewards', m.name),
           'You''ll earn points every time you pay. Check Rewards to see what they get you.'
      from merchants m where m.id = new.merchant_id;
  return new;
end $$;
drop trigger if exists membership_welcome on memberships;
create trigger membership_welcome after insert on memberships
  for each row execute function membership_welcome();

-- publishing an offer puts it in every member's inbox
create or replace function offer_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notifications(merchant_id, membership_id, kind, title, body)
    select new.merchant_id, mb.id, 'offer', new.title, coalesce(new.body, '')
      from memberships mb where mb.merchant_id = new.merchant_id;
  return new;
end $$;
drop trigger if exists offer_notify on offers;
create trigger offer_notify after insert on offers
  for each row execute function offer_notify();

create or replace function mark_inbox_read(p_membership uuid) returns void
language sql security definer set search_path = public as $$
  update notifications set read_at = now()
   where membership_id = p_membership and read_at is null
     and p_membership in (select id from memberships where customer_id = my_customer_id());
$$;

-- member's own settings: email opt-in and leaderboard visibility
create or replace function set_member_prefs(p_membership uuid, p_name text, p_marketing boolean, p_leaderboard boolean)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid := my_customer_id();
begin
  if c is null or not exists (select 1 from memberships where id = p_membership and customer_id = c) then
    raise exception 'not allowed';
  end if;
  update memberships set marketing_opt_in = p_marketing, show_on_leaderboard = p_leaderboard where id = p_membership;
  if nullif(trim(p_name), '') is not null then
    update customers set name = trim(p_name) where id = c;
  end if;
end $$;

-- ------------------------------------------------------------ leaderboard
-- The view exposed every shop's rows; replace it with a function that only
-- members and staff of a shop can call, returning first name + initial.
drop view if exists leaderboard_monthly;

create or replace function display_name(full_name text) returns text
language sql immutable as $$
  select coalesce(nullif(trim(split_part(trim(full_name), ' ', 1) || ' ' ||
         coalesce(left(nullif(split_part(trim(full_name), ' ', 2), ''), 1) || '.', '')), ''), 'Member')
$$;

create or replace function leaderboard(p_slug text, p_month date default null)
returns table (rank bigint, display_name text, points_earned bigint, is_me boolean)
language plpgsql stable security definer set search_path = public as $$
declare m merchants; mine uuid; start_ts timestamptz; end_ts timestamptz; mon date;
begin
  select * into m from merchants where slug = p_slug;
  if not found then raise exception 'unknown merchant'; end if;
  select id into mine from memberships where merchant_id = m.id and customer_id = my_customer_id();
  if mine is null and not is_staff(m.id) then raise exception 'not allowed'; end if;
  mon := coalesce(p_month, date_trunc('month', now() at time zone m.timezone)::date);
  start_ts := mon::timestamp at time zone m.timezone;
  end_ts := (mon + interval '1 month')::timestamp at time zone m.timezone;
  return query
  with earned as (
    select l.membership_id, sum(l.delta)::bigint as pts
      from points_ledger l
     where l.merchant_id = m.id and l.kind in ('earn_order','earn_checkin') and l.delta > 0
       and coalesce((select o.ordered_at from orders o where o.id = l.order_id), l.created_at) >= start_ts
       and coalesce((select o.ordered_at from orders o where o.id = l.order_id), l.created_at) < end_ts
     group by l.membership_id
  ), ranked as (
    select e.membership_id, e.pts, mb.show_on_leaderboard as shown, c.name,
           rank() over (order by e.pts desc) as rk
      from earned e join memberships mb on mb.id = e.membership_id join customers c on c.id = mb.customer_id
  )
  select r.rk, public.display_name(r.name), r.pts, r.membership_id = mine
    from ranked r
   where (r.shown and r.rk <= 10) or r.membership_id = mine
   order by r.rk;
end $$;

-- ------------------------------------------------------------ grants
do $$ declare f text; begin
  foreach f in array array['use_voucher(uuid,text)','cancel_voucher(uuid)','mark_inbox_read(uuid)',
    'set_member_prefs(uuid,text,boolean,boolean)','leaderboard(text,date)'] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon', f);
    end if;
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
