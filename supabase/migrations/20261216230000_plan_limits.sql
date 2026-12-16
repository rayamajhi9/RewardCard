-- Phase 4 task 2: plan limits, enforced in the database for every path
-- (app, direct API calls, imports, invites).
--
-- Hard limits on adding outlets, staff (staff rows plus open invites) and members.
-- Bills a month are a soft limit: sales are never blocked, so nothing here.
-- Nothing existing is removed when a shop is over a limit; it just can't add more.
-- A per-shop advisory lock stops two simultaneous adds from both slipping in.
--
-- Rollback:
--   drop trigger if exists outlets_plan_limit on outlets;
--   drop trigger if exists staff_plan_limit on staff;
--   drop trigger if exists staff_invites_plan_limit on staff_invites;
--   drop trigger if exists memberships_plan_limit on memberships;
--   drop function if exists plan_limit_check();

create or replace function plan_limit_check() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare b record; p plans; lim int; used bigint; what text;
begin
  -- an existing member or staff member (insert ... on conflict do nothing) is never new
  if tg_table_name = 'memberships' then
    if exists (select 1 from memberships where merchant_id = new.merchant_id and customer_id = new.customer_id) then
      return new;
    end if;
  elsif tg_table_name = 'staff' then
    if exists (select 1 from staff where merchant_id = new.merchant_id and user_id = new.user_id) then
      return new;
    end if;
  end if;
  select * into b from billing_status(new.merchant_id);
  select * into p from plans where code = b.plan;
  lim := case tg_table_name when 'outlets' then p.max_outlets when 'memberships' then p.max_members else p.max_staff end;
  if lim is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('plan_limit:' || new.merchant_id::text, 0));
  case tg_table_name
    when 'outlets' then
      what := 'outlet';
      select count(*) into used from outlets where merchant_id = new.merchant_id;
    when 'staff' then
      -- an invite was checked when it was sent, so accepting it is always allowed
      -- (also after a downgrade: accept_invites must never fail sign-in)
      if exists (select 1 from staff_invites i join auth.users u on lower(u.email) = i.email
                  where i.merchant_id = new.merchant_id and u.id = new.user_id
                    and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()) then
        return new;
      end if;
      what := 'staff member';
      -- seats held by open invites count too
      select (select count(*) from staff where merchant_id = new.merchant_id)
           + (select count(*) from staff_invites where merchant_id = new.merchant_id
                and accepted_at is null and revoked_at is null and expires_at > now())
        into used;
    when 'staff_invites' then
      what := 'staff member';
      select (select count(*) from staff where merchant_id = new.merchant_id)
           + (select count(*) from staff_invites where merchant_id = new.merchant_id
                and accepted_at is null and revoked_at is null and expires_at > now())
        into used;
    when 'memberships' then
      what := 'member';
      select count(*) into used from memberships where merchant_id = new.merchant_id;
  end case;
  if used >= lim then
    if tg_table_name = 'memberships' and not is_staff(new.merchant_id) then
      raise exception 'This shop can''t take new members right now. Please ask the staff.' using errcode = 'P0001';
    end if;
    raise exception 'Your % plan allows % %. Upgrade on the Billing page to add more.',
      p.name, to_char(lim, 'FM999,999,999'), what || case when lim = 1 then '' else 's' end
      using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function plan_limit_check() from public, anon, authenticated;

drop trigger if exists outlets_plan_limit on outlets;
create trigger outlets_plan_limit before insert on outlets
  for each row execute function plan_limit_check();
drop trigger if exists staff_plan_limit on staff;
create trigger staff_plan_limit before insert on staff
  for each row execute function plan_limit_check();
drop trigger if exists staff_invites_plan_limit on staff_invites;
create trigger staff_invites_plan_limit before insert on staff_invites
  for each row execute function plan_limit_check();
drop trigger if exists memberships_plan_limit on memberships;
create trigger memberships_plan_limit before insert on memberships
  for each row execute function plan_limit_check();
