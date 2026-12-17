-- Phase 5 task 6: phone linking. A person enrolled at a till by phone has a card
-- that no RewardCard account can see. They add that number in My cards, get a
-- 6-digit code, and show it at one of those shops: staff type it and the phone's
-- cards move into the account.
--
-- * request_phone_link(phone) always answers the same way, so it doesn't tell
--   anyone whether a number is known.
-- * The till only sees "this member can link" when an account is waiting for this
--   exact number; the code proves the account holder is at the counter.
-- * 5 wrong codes or 30 minutes end the request.
-- * Refused if the account and the phone-only record both have a card at the same
--   shop (RewardCard support merges those by hand), or if two accounts wait for
--   the same number.
-- * Balances, ledgers, orders and vouchers belong to the card (membership), so they
--   move with it untouched. The phone-only record is then removed and its consent
--   history re-pointed to the account; the link itself is logged ('phone_link').
--
-- Rollback (links already made stay made):
--   drop function if exists request_phone_link(text), cancel_phone_link(), till_phone_link_offer(uuid, uuid), phone_link_target(uuid, uuid),
--     till_link_phone(uuid, uuid, text);
--   re-run my_profile from 20261217120000 and consent_append_only from 20261217120000;
--   alter table customers drop column if exists phone_link_pending, drop column if exists phone_link_code,
--     drop column if exists phone_link_expires, drop column if exists phone_link_tries;

alter table customers add column if not exists phone_link_pending text
  check (phone_link_pending ~ '^\+[1-9][0-9]{6,14}$');
alter table customers add column if not exists phone_link_code text;
alter table customers add column if not exists phone_link_expires timestamptz;
alter table customers add column if not exists phone_link_tries int not null default 0;
create index if not exists customers_phone_link_pending on customers (phone_link_pending) where phone_link_pending is not null;
-- staff read customers through column grants (20261217120000): these new columns
-- are not granted, so only the customer (through my_profile) and functions see them

create or replace function my_profile() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', id, 'name', name, 'email', email, 'phone', phone,
                            'birthdate', birthdate, 'preferred_language', preferred_language,
                            'phone_link', case when phone_link_pending is not null and phone_link_expires > now() then
                              jsonb_build_object('phone', phone_link_pending, 'code', phone_link_code, 'expires', phone_link_expires)
                            end)
    from customers where user_id = auth.uid();
$$;
revoke all on function my_profile() from public, anon;
grant execute on function my_profile() to authenticated;

-- the customer asks to link a phone number (already in +E.164 from the app)
create or replace function request_phone_link(p_phone text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c uuid; ph text := trim(coalesce(p_phone, '')); code text;
begin
  if ph !~ '^\+[1-9][0-9]{6,14}$' then raise exception 'Enter a valid phone number.'; end if;
  c := claim_customer();
  if (select phone from customers where id = c) = ph then
    raise exception 'This number is already on your account.';
  end if;
  -- asking again for the same number while the code is still good shows the same code
  if exists (select 1 from customers where id = c and phone_link_pending = ph and phone_link_expires > now()) then
    return (select jsonb_build_object('phone', phone_link_pending, 'code', phone_link_code, 'expires', phone_link_expires)
              from customers where id = c);
  end if;
  code := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
  update customers
     set phone_link_pending = ph, phone_link_code = code, phone_link_expires = now() + interval '30 minutes', phone_link_tries = 0
   where id = c;
  return jsonb_build_object('phone', ph, 'code', code, 'expires', now() + interval '30 minutes');
end $$;
revoke all on function request_phone_link(text) from public, anon;
grant execute on function request_phone_link(text) to authenticated;

create or replace function cancel_phone_link() returns void
language sql security definer set search_path = public, pg_temp as $$
  update customers set phone_link_pending = null, phone_link_code = null, phone_link_expires = null, phone_link_tries = 0
   where user_id = auth.uid();
$$;
revoke all on function cancel_phone_link() from public, anon;
grant execute on function cancel_phone_link() to authenticated;

-- the phone-only record behind a member of this shop, if an account is waiting to link it
create or replace function phone_link_target(p_merchant uuid, p_membership uuid, out phone_cust uuid, out account uuid, out waiting int)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare ph text;
begin
  select c.id, c.phone into phone_cust, ph from memberships mb join customers c on c.id = mb.customer_id
   where mb.id = p_membership and mb.merchant_id = p_merchant and c.user_id is null and c.phone is not null;
  if phone_cust is null then waiting := 0; return; end if;
  select count(*), min(id::text)::uuid into waiting, account from customers
   where phone_link_pending = ph and phone_link_expires > now() and user_id is not null;
end $$;
revoke all on function phone_link_target(uuid, uuid) from public, anon, authenticated;

create or replace function till_phone_link_offer(p_merchant uuid, p_membership uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not is_staff(p_merchant) then raise exception 'not staff of this merchant' using errcode = '42501'; end if;
  return (select waiting > 0 from phone_link_target(p_merchant, p_membership));
end $$;
revoke all on function till_phone_link_offer(uuid, uuid) from public, anon;
grant execute on function till_phone_link_offer(uuid, uuid) to authenticated;

-- staff type the code the customer shows them: 'linked', or 'wrong_code' (the try is
-- counted; after 5 the request ends and the customer asks for a new code)
create or replace function till_link_phone(p_merchant uuid, p_membership uuid, p_code text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare t record; a customers; p customers;
begin
  if not is_staff(p_merchant) then raise exception 'not staff of this merchant' using errcode = '42501'; end if;
  select * into t from phone_link_target(p_merchant, p_membership);
  if t.phone_cust is null or t.waiting = 0 then
    raise exception 'No one is waiting to link this card. Ask the customer to add this phone number in My cards first.';
  end if;
  if t.waiting > 1 then
    raise exception 'More than one account is waiting for this number. Ask the customer to contact RewardCard support.';
  end if;
  select * into a from customers where id = t.account for update;
  select * into p from customers where id = t.phone_cust for update;
  if a.phone_link_code is distinct from regexp_replace(coalesce(p_code, ''), '\D', '', 'g') then
    update customers set phone_link_tries = phone_link_tries + 1,
           phone_link_expires = case when phone_link_tries + 1 >= 5 then now() else phone_link_expires end
     where id = a.id;
    -- the failed try must be kept, so report it without raising
    return 'wrong_code';
  end if;
  if exists (select 1 from memberships x join memberships y on y.merchant_id = x.merchant_id
              where x.customer_id = a.id and y.customer_id = p.id) then
    raise exception 'This customer already has a card here on their account, so the two can''t be joined at the till. Ask them to contact RewardCard support.';
  end if;
  update memberships set customer_id = a.id where customer_id = p.id;
  update consent_events set customer_id = a.id where customer_id = p.id;
  delete from customers where id = p.id;
  update customers
     set phone = p.phone, phone_raw = coalesce(phone_raw, p.phone_raw), birthdate = coalesce(birthdate, p.birthdate),
         phone_link_pending = null, phone_link_code = null, phone_link_expires = null, phone_link_tries = 0
   where id = a.id;
  insert into consent_events (customer_id, merchant_id, choice, old_value, new_value, actor)
  values (a.id, p_merchant, 'phone_link', null, p.phone, auth.uid());
  return 'linked';
end $$;
revoke all on function till_link_phone(uuid, uuid, text) from public, anon;
grant execute on function till_link_phone(uuid, uuid, text) to authenticated;

-- the consent log may re-point a merged record's rows (only server code can write it)
create or replace function consent_append_only() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE'
     and (new.customer_id is null or new.customer_id = old.customer_id
          or (current_user not in ('authenticated', 'anon') and old.customer_id is not null))
     and (new.merchant_id is null or new.merchant_id = old.merchant_id)
     and (new.id, new.at, new.choice, new.old_value, new.new_value, new.actor)
         is not distinct from (old.id, old.at, old.choice, old.old_value, old.new_value, old.actor) then
    return new;
  end if;
  raise exception 'The consent log can''t be changed.' using errcode = '42501';
end $$;
revoke all on function consent_append_only() from public, anon, authenticated;
