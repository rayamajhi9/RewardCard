-- Phase 2, task 5: outlet details and status.
--
-- Each outlet gets an address, contact details, an optional time zone (null =
-- the shop's), a currency that must match the shop's (per-outlet currencies
-- wait for Phase 3), and a status: active, paused or closed. The old
-- outlets.active flag stays in step with status so existing code keeps working.
-- An outlet manager may edit their own outlet's details.
--
-- Rollback:
--   drop trigger if exists outlets_sync on outlets; drop function if exists outlets_sync();
--   drop policy if exists outlets_update_own on outlets;
--   alter table outlets drop column if exists address, drop column if exists phone,
--     drop column if exists email, drop column if exists timezone,
--     drop column if exists currency, drop column if exists status;
--   then re-run check_in from 20261216130000_merchant_profile.sql.

alter table outlets add column if not exists address jsonb not null default '{}'::jsonb;
alter table outlets add column if not exists phone text check (char_length(phone) <= 40);
alter table outlets add column if not exists email citext check (char_length(email) <= 200);
alter table outlets add column if not exists timezone text;
alter table outlets add column if not exists currency char(3);
alter table outlets add column if not exists status text not null default 'active'
  check (status in ('active','paused','closed'));
update outlets set status = case when active then 'active' else 'paused' end;
update outlets o set currency = m.currency from merchants m where m.id = o.merchant_id and o.currency is null;
alter table outlets add constraint outlets_name_len check (char_length(name) between 1 and 80) not valid;

-- keep active in step with status; currency defaults to and must equal the
-- shop's; the time zone must be a real one
create or replace function outlets_sync() returns trigger
language plpgsql as $$
declare cur char(3);
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status and new.active is distinct from old.active then
    new.status := case when new.active then 'active' else 'paused' end;   -- old code paths that set active
  end if;
  new.active := new.status = 'active';
  select currency into cur from merchants where id = new.merchant_id;
  new.currency := coalesce(new.currency, cur);
  if new.currency <> cur then
    raise exception 'An outlet uses the shop''s currency (%).', cur;
  end if;
  if new.timezone is not null and not exists (select 1 from pg_timezone_names where name = new.timezone) then
    raise exception 'Unknown time zone %.', new.timezone;
  end if;
  return new;
end $$;
drop trigger if exists outlets_sync on outlets;
create trigger outlets_sync before insert or update on outlets
  for each row execute function outlets_sync();

-- outlet managers edit their own outlet (owners and admins edit all via outlets_update)
create policy outlets_update_own on outlets for update
  using (staff_role(merchant_id) = 'outlet_manager' and staff_outlet(merchant_id) = id)
  with check (staff_role(merchant_id) = 'outlet_manager' and staff_outlet(merchant_id) = id);

-- ------------------------------------------------------------ check-ins use the outlet's day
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
  -- the outlet's own local day when it has a time zone, else the shop's
  d := (now() at time zone coalesce(o.timezone, m.timezone))::date;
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
