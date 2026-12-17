-- Phase 5 task 4: outlet check-in QR. Each outlet prints a poster whose QR opens
-- /c/<code>; a signed-in customer taps "Check in" and gets the shop's check-in
-- points (if it has a check-in rule) once per local day, joining the shop if needed.
--
-- * Outlet codes were base64 (with + / =), which can't sit in a URL path. No page
--   used them yet, so every outlet gets a new 10-character code (A-Z and 2-9
--   without I, O, 0, 1). Nothing else about existing rows changes.
-- * checkin_place(code) tells a visitor which shop and outlet a poster belongs to,
--   only for open outlets of active shops.
-- * check_in counts one visit and pays check-in points at most once per shop per
--   local day (before: once per outlet), since the printed code works from anywhere.
-- * Owners can no longer type their own checkin_code (a short or lower-case code
--   would be guessable or never match); codes change only through new_checkin_code.
-- * ensure_membership (an internal helper) is no longer callable from the API:
--   Supabase's default grant let any signed-in user add a card for someone else.
-- * check_in now refuses the shop's own staff (they could otherwise collect
--   check-in points at their own shop), takes the code in any case, and is no
--   longer callable by visitors.
-- * new_checkin_code(outlet): owners and admins replace a poster's code (if a photo
--   of it is shared online); the old poster stops working.
--
-- Rollback:
--   drop trigger if exists outlets_checkin_code_guard on outlets; drop function if exists outlets_checkin_code_guard();
--   grant execute on function ensure_membership(uuid, uuid, uuid) to authenticated;  (not recommended)
--   drop function if exists checkin_place(text), new_checkin_code(uuid), checkin_code_new();
--   alter table outlets alter column checkin_code set default encode(gen_random_bytes(9), 'base64');
--   re-run check_in from 20261216140000_outlets.sql;
--   (the new outlet codes stay; old base64 codes were never printed by the app)

create or replace function checkin_code_new() returns text
language plpgsql volatile set search_path = public, pg_temp as $$
declare abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea := extensions.gen_random_bytes(10); res text := '';
begin
  for i in 0..9 loop
    res := res || substr(abc, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return res;
end $$;
revoke all on function checkin_code_new() from public, anon;
-- the column default runs as the caller: owners and admins add outlets from the app
grant execute on function checkin_code_new() to authenticated;

do $$ declare r record; c text; begin
  for r in select id from outlets where checkin_code !~ '^[A-HJ-NP-Z2-9]{10}$' loop
    loop
      c := checkin_code_new();
      exit when not exists (select 1 from outlets where checkin_code = c);
    end loop;
    update outlets set checkin_code = c where id = r.id;
  end loop;
end $$;
alter table outlets alter column checkin_code set default checkin_code_new();

-- which shop a poster belongs to, for the page a visitor sees before signing in
create or replace function checkin_place(p_code text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('shop', coalesce(nullif(m.card_name, ''), m.name), 'slug', m.slug, 'outlet', o.name,
                            'logo_url', m.logo_url, 'brand_color', m.brand_color)
    from outlets o join merchants m on m.id = o.merchant_id
   where o.checkin_code = upper(trim(p_code)) and o.active and m.status = 'active'
$$;
revoke all on function checkin_place(text) from public;
grant execute on function checkin_place(text) to anon, authenticated;

create or replace function check_in(p_checkin_code text)
returns table (membership_id uuid, points_earned int, already_today boolean)
language plpgsql security definer set search_path = public, pg_temp as $$
declare o outlets; m merchants; c uuid; mb uuid; ci uuid; r earning_rules; pts int := 0; d date;
begin
  select * into o from outlets where checkin_code = upper(trim(p_checkin_code)) and active;
  if not found then raise exception 'This check-in code isn''t in use. Ask the staff for the shop''s current QR code.'; end if;
  select * into m from merchants where id = o.merchant_id;
  if m.status <> 'active' then raise exception 'This shop isn''t open for check-ins.'; end if;
  if is_staff(m.id) then
    raise exception 'You work at this shop, so you can''t check in here with this account.';
  end if;
  c := claim_customer();
  mb := ensure_membership(m.id, c, o.id);
  -- the outlet's own local day when it has a time zone, else the shop's
  d := (now() at time zone coalesce(o.timezone, m.timezone))::date;
  insert into checkins(merchant_id, outlet_id, membership_id, local_date)
    values (m.id, o.id, mb, d) on conflict do nothing returning id into ci;
  if ci is null then
    return query select mb, 0, true; return;
  end if;
  -- the poster is printed, so a photo of it works from anywhere: one visit and one
  -- set of check-in points per shop per day, however many outlets' posters are used
  if exists (select 1 from checkins k where k.membership_id = mb and k.local_date = d and k.id <> ci) then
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
revoke all on function check_in(text) from public, anon;
grant execute on function check_in(text) to authenticated;

create or replace function new_checkin_code(p_outlet uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare m uuid; c text;
begin
  select merchant_id into m from outlets where id = p_outlet for update;
  if m is null or not can(m, 'outlets') then
    raise exception 'Only owners and admins can replace an outlet''s check-in code.' using errcode = '42501';
  end if;
  loop
    c := checkin_code_new();
    exit when not exists (select 1 from outlets where checkin_code = c);
  end loop;
  update outlets set checkin_code = c where id = p_outlet;
  return c;
end $$;
revoke all on function new_checkin_code(uuid) from public, anon;
grant execute on function new_checkin_code(uuid) to authenticated;

-- codes come from checkin_code_new(); a client can't set or change one by hand
create or replace function outlets_checkin_code_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user in ('authenticated', 'anon')
     and (tg_op = 'INSERT' or new.checkin_code is distinct from old.checkin_code)
     and new.checkin_code !~ '^[A-HJ-NP-Z2-9]{10}$' then
    raise exception 'Check-in codes are made by RewardCard. Use "Replace code" on the outlet''s poster page.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function outlets_checkin_code_guard() from public, anon, authenticated;
drop trigger if exists outlets_checkin_code_guard on outlets;
create trigger outlets_checkin_code_guard before insert or update on outlets
  for each row execute function outlets_checkin_code_guard();

-- an internal helper: only the SECURITY DEFINER functions that call it may run it
revoke execute on function ensure_membership(uuid, uuid, uuid) from public, anon, authenticated;
