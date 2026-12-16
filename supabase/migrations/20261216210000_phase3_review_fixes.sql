-- Phase 3 security review fixes.
--
-- 1. customers_phone_e164 was added NOT VALID, but Postgres still checks it on
--    every UPDATE of an old row. Customers with a not-yet-fixed phone could then
--    no longer sign in (claim_customer), join, or pick a language. Replace it with
--    a trigger that checks the phone only when it is set or changed.
-- 2. set_member_phone no longer says which number another customer holds.
--
-- Rollback (restores the 20261216180000 behaviour, including the lock-out bug):
--   drop trigger if exists customers_phone_check on customers;
--   drop function if exists customers_phone_check();
--   alter table customers add constraint customers_phone_e164 check (phone ~ '^\+[1-9][0-9]{6,14}$') not valid;
--   re-run set_member_phone from 20261216180000_phones.sql
-- Note: the rollback in 20261216180000's header must drop customers_phone_e164
-- (now: drop the trigger above) BEFORE restoring phone = phone_raw.

alter table customers drop constraint if exists customers_phone_e164;

create or replace function customers_phone_check() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.phone is not null and new.phone !~ '^\+[1-9][0-9]{6,14}$'
     and (tg_op = 'INSERT' or new.phone is distinct from old.phone) then
    raise exception 'Enter the phone number with its country code, like +977 98XXXXXXXX.' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function customers_phone_check() from public, anon, authenticated;

drop trigger if exists customers_phone_check on customers;
create trigger customers_phone_check before insert or update of phone on customers
  for each row execute function customers_phone_check();

create or replace function set_member_phone(p_merchant uuid, p_customer uuid, p_phone text)
returns text language plpgsql security definer set search_path = public as $$
declare ph text := normalise_phone(p_phone, (select country from merchants where id = p_merchant));
begin
  if not can(p_merchant, 'data') then raise exception 'Only owners and admins can change phone numbers.'; end if;
  if not exists (select 1 from memberships where merchant_id = p_merchant and customer_id = p_customer) then
    raise exception 'That customer isn''t a member here.';
  end if;
  if exists (select 1 from customers where id = p_customer and user_id is not null)
     or (select count(*) from memberships where customer_id = p_customer) > 1 then
    raise exception 'This customer belongs to more than one shop or signs in themselves, so their number can''t be changed here.';
  end if;
  if ph is null then raise exception 'Enter the phone number with its country code, like +977 98XXXXXXXX.'; end if;
  if exists (select 1 from customers where phone = ph and id <> p_customer) then
    raise exception 'That number can''t be used for this customer. Check it with them.';
  end if;
  update customers set phone_raw = coalesce(phone_raw, phone), phone = ph, updated_at = now() where id = p_customer;
  return ph;
end $$;
