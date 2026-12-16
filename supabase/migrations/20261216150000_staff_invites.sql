-- Phase 2, task 6: staff invitations and management.
--
-- An owner, admin or outlet manager invites someone by email with a role (and
-- an outlet for outlet roles). When that person signs in with that email,
-- accept_invites() makes them staff. Signing in proves they own the email, so
-- no link token is needed. Invites expire after 7 days.
--
-- Who may invite / change / remove whom:
--   owner           anyone, any role
--   admin           any role except owner; can't change or remove owners
--   outlet_manager  cashier or staff, at their own outlet only
-- A shop always keeps at least one owner.
--
-- Rollback:
--   drop function if exists invite_staff(uuid, text, text, uuid);
--   drop function if exists revoke_invite(uuid);
--   drop function if exists accept_invites();
--   drop function if exists list_staff(uuid);
--   drop function if exists set_staff_role(uuid, text, uuid);
--   drop function if exists remove_staff(uuid);
--   drop function if exists may_manage(uuid, text, uuid);
--   drop table if exists staff_invites;

create table if not exists staff_invites (
  id           uuid primary key default gen_random_uuid(),
  merchant_id  uuid not null references merchants(id) on delete cascade,
  email        citext not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role         text not null check (role in ('owner','admin','outlet_manager','cashier','staff')),
  outlet_id    uuid references outlets(id) on delete cascade,
  invited_by   uuid references auth.users(id) on delete set null,
  expires_at   timestamptz not null default now() + interval '7 days',
  accepted_at  timestamptz,
  revoked_at   timestamptz,
  created_at   timestamptz not null default now()
);
create unique index if not exists staff_invites_open_uq on staff_invites(merchant_id, email)
  where accepted_at is null and revoked_at is null;
create index if not exists staff_invites_email_idx on staff_invites(email) where accepted_at is null and revoked_at is null;
alter table staff_invites enable row level security;
create policy staff_invites_read on staff_invites for select using (can(merchant_id, 'staff'));
-- no write policies: the functions below are the only way in

-- may the caller give (or take away) role p_role at outlet p_outlet in shop m?
create or replace function may_manage(m uuid, p_role text, p_outlet uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case staff_role(m)
    when 'owner' then true
    when 'admin' then p_role <> 'owner'
    when 'outlet_manager' then p_role in ('cashier','staff') and p_outlet is not null and p_outlet = staff_outlet(m)
    else false end
$$;

-- outlet roles need an outlet when the shop has several; owner/admin never have one
create or replace function staff_outlet_for(m uuid, p_role text, p_outlet uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if p_role in ('owner','admin') then return null; end if;
  if staff_role(m) = 'outlet_manager' then return staff_outlet(m); end if;
  if p_outlet is not null and not exists (select 1 from outlets where id = p_outlet and merchant_id = m) then
    raise exception 'That outlet belongs to another shop.';
  end if;
  return p_outlet;   -- null = all outlets
end $$;

create or replace function invite_staff(p_merchant uuid, p_email text, p_role text, p_outlet uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare em citext := lower(trim(coalesce(p_email, ''))); o uuid; iid uuid;
begin
  if not can(p_merchant, 'staff') then raise exception 'You can''t invite staff at this shop.'; end if;
  if p_role not in ('owner','admin','outlet_manager','cashier','staff') then raise exception 'Choose a role.'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email address.'; end if;
  o := staff_outlet_for(p_merchant, p_role, p_outlet);
  if not may_manage(p_merchant, p_role, o) then
    raise exception 'You can''t give someone the % role.', replace(p_role, '_', ' ');
  end if;
  if exists (select 1 from staff s join auth.users u on u.id = s.user_id
              where s.merchant_id = p_merchant and lower(u.email) = em) then
    raise exception '% already works here.', em;
  end if;
  -- a new invite replaces an open one for the same email
  update staff_invites set revoked_at = now()
   where merchant_id = p_merchant and email = em and accepted_at is null and revoked_at is null;
  insert into staff_invites(merchant_id, email, role, outlet_id, invited_by)
    values (p_merchant, em, p_role, o, auth.uid()) returning id into iid;
  return iid;
end $$;

create or replace function revoke_invite(p_invite uuid) returns void
language plpgsql security definer set search_path = public as $$
declare i staff_invites;
begin
  select * into i from staff_invites where id = p_invite for update;
  if not found or not can(i.merchant_id, 'staff') or not may_manage(i.merchant_id, i.role, i.outlet_id) then
    raise exception 'You can''t cancel this invite.';
  end if;
  update staff_invites set revoked_at = now() where id = i.id and accepted_at is null;
end $$;

-- Called when someone signs in: every open, unexpired invite for their email
-- makes them staff. Returns how many shops they joined.
create or replace function accept_invites() returns int
language plpgsql security definer set search_path = public as $$
declare em citext; i staff_invites; n int := 0;
begin
  if auth.uid() is null then return 0; end if;
  -- only a confirmed email proves the person owns it
  select lower(email) into em from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if em is null then return 0; end if;
  for i in select * from staff_invites
            where email = em and accepted_at is null and revoked_at is null and expires_at > now()
            for update loop
    insert into staff(merchant_id, user_id, role, outlet_id)
      values (i.merchant_id, auth.uid(), i.role, i.outlet_id)
      on conflict (merchant_id, user_id) do nothing;
    update staff_invites set accepted_at = now() where id = i.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- the shop's staff with their emails (auth.users isn't readable from the app)
create or replace function list_staff(p_merchant uuid)
returns table (id uuid, user_id uuid, email text, role text, outlet_id uuid, created_at timestamptz, is_me boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not can(p_merchant, 'staff') then raise exception 'You can''t see this shop''s staff.'; end if;
  return query
  select s.id, s.user_id, u.email::text, s.role, s.outlet_id, s.created_at, s.user_id = auth.uid()
    from staff s join auth.users u on u.id = s.user_id
   where s.merchant_id = p_merchant
   order by array_position(array['owner','admin','outlet_manager','cashier','staff'], s.role), u.email;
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
  if s.role = 'owner' and (select count(*) from staff where merchant_id = s.merchant_id and role = 'owner') = 1 then
    raise exception 'A shop needs at least one owner.';
  end if;
  delete from staff where id = s.id;
end $$;

do $$ declare f text; begin
  foreach f in array array['may_manage(uuid,text,uuid)', 'staff_outlet_for(uuid,text,uuid)'] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on function %s from authenticated', f); end if;
  end loop;
  foreach f in array array['invite_staff(uuid,text,text,uuid)', 'revoke_invite(uuid)', 'accept_invites()',
    'list_staff(uuid)', 'set_staff_role(uuid,text,uuid)', 'remove_staff(uuid)'] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon', f); end if;
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
