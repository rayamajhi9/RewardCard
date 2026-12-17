-- Phase 5 task 6: phone linking. A person enrolled at a till by phone has a card
-- that no RewardCard account can see. They add that number in My cards, get a
-- 6-digit code, and show it at the shop: staff type it and that shop's card moves
-- into the account.
--
-- * The code proves who holds the account, not who holds the phone (there is no
--   SMS yet). So a till moves only ITS OWN shop's card, after its staff see the
--   person in front of them; cards at other shops stay put until each shop links
--   them. Only active shops can link. A shop someone set up for themselves can't
--   pull in other shops' cards.
-- * request_phone_link(phone) always answers the same way, so it doesn't tell
--   anyone whether a number is known.
-- * 5 wrong codes or 30 minutes end the request.
-- * Refused if the account already has a card at this shop (support merges by
--   hand), if two accounts wait for the same number, or if the phone record also
--   has an email (that person signs in with the email instead).
-- * Balances, ledgers, orders and vouchers belong to the card (membership), so they
--   move with it untouched. Every link is kept in the append-only phone_links table
--   (who, where, which card, from which record). When the phone record has no cards
--   left it is removed and the number becomes the account's phone (if it has none).
--
-- Rollback (links already made stay made; phone_links keeps the record):
--   drop function if exists request_phone_link(text), cancel_phone_link(), till_phone_link_offer(uuid, uuid),
--     phone_link_target(uuid, uuid), till_link_phone(uuid, uuid, text);
--   re-run my_profile and consent_append_only from 20261217120000;
--   (keep the phone_links table: it records which cards moved)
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
    join merchants m on m.id = mb.merchant_id
   where mb.id = p_membership and mb.merchant_id = p_merchant and m.status = 'active'
     and c.user_id is null and c.phone is not null and c.email is null;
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

-- every link made, kept for good (who, where, which card, from which record)
create table if not exists phone_links (
  id                bigint generated always as identity primary key,
  at                timestamptz not null default now(),
  merchant_id       uuid not null,
  outlet_id         uuid,
  created_by        uuid not null,
  account_id        uuid not null,      -- customers.id the card moved to
  phone_customer_id uuid not null,      -- customers.id it moved from (removed once empty)
  membership_id     uuid not null,
  phone             text not null
);
alter table phone_links enable row level security;
revoke all on phone_links from anon, authenticated;
create or replace function phone_links_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'Phone links can''t be changed.' using errcode = '42501';
end $$;
revoke all on function phone_links_append_only() from public, anon, authenticated;
drop trigger if exists phone_links_append_only on phone_links;
create trigger phone_links_append_only before update or delete on phone_links
  for each row execute function phone_links_append_only();

-- staff type the code the customer shows them: 'linked', or 'wrong_code' (the try is
-- counted; after 5 the request ends and the customer asks for a new code)
create or replace function till_link_phone(p_merchant uuid, p_membership uuid, p_code text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare t record; a customers; p customers; left_over int; outlet uuid;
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
  perform 1 from memberships where id = p_membership for update;
  -- re-check under the locks: another till or the customer may have changed things
  if p.id is null or p.user_id is not null or p.email is not null
     or a.phone_link_pending is distinct from p.phone or not (a.phone_link_expires > now())
     or not exists (select 1 from memberships where id = p_membership and customer_id = p.id and merchant_id = p_merchant) then
    raise exception 'This link request changed while you were typing. Ask the customer to check the code in My cards and try again.';
  end if;
  if a.phone_link_code is distinct from regexp_replace(coalesce(p_code, ''), '\D', '', 'g') then
    update customers set phone_link_tries = phone_link_tries + 1,
           phone_link_expires = case when phone_link_tries + 1 >= 5 then now() else phone_link_expires end
     where id = a.id;
    -- the failed try must be kept, so report it without raising
    return 'wrong_code';
  end if;
  if exists (select 1 from memberships where customer_id = a.id and merchant_id = p_merchant) then
    raise exception 'This customer already has a card here on their account, so the two can''t be joined at the till. Ask them to contact RewardCard support.';
  end if;

  -- only this shop's card moves
  update memberships set customer_id = a.id where id = p_membership;
  outlet := (select outlet_id from staff where merchant_id = p_merchant and user_id = auth.uid());
  insert into phone_links (merchant_id, outlet_id, created_by, account_id, phone_customer_id, membership_id, phone)
  values (p_merchant, outlet, auth.uid(), a.id, p.id, p_membership, p.phone);
  -- this shop's consent history for the card follows it
  perform set_config('rewardcard.merge_from', p.id::text, true);
  perform set_config('rewardcard.merge_to', a.id::text, true);
  update consent_events set customer_id = a.id where customer_id = p.id and merchant_id = p_merchant;
  perform set_config('rewardcard.merge_from', '', true);
  perform set_config('rewardcard.merge_to', '', true);
  insert into consent_events (customer_id, merchant_id, choice, old_value, new_value, actor)
  values (a.id, p_merchant, 'phone_link', null, p.phone, auth.uid());

  select count(*) into left_over from memberships where customer_id = p.id;
  if left_over = 0 then
    -- nothing left on the phone record: remove it and give the account the number
    delete from customers where id = p.id;
    update customers
       set phone = coalesce(phone, p.phone), phone_raw = coalesce(phone_raw, p.phone_raw), birthdate = coalesce(birthdate, p.birthdate),
           phone_link_pending = null, phone_link_code = null, phone_link_expires = null, phone_link_tries = 0
     where id = a.id;
  end if;
  -- otherwise the request stays open, so the customer can link at their other shops
  return 'linked';
end $$;
revoke all on function till_link_phone(uuid, uuid, text) from public, anon;
grant execute on function till_link_phone(uuid, uuid, text) to authenticated;

-- the consent log may re-point rows only during a phone link (till_link_phone sets the pair for its transaction)
create or replace function consent_append_only() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE'
     and (new.customer_id is null or new.customer_id = old.customer_id
          or (old.customer_id::text = nullif(current_setting('rewardcard.merge_from', true), '')
              and new.customer_id::text = nullif(current_setting('rewardcard.merge_to', true), '')))
     and (new.merchant_id is null or new.merchant_id = old.merchant_id)
     and (new.id, new.at, new.choice, new.old_value, new.new_value, new.actor)
         is not distinct from (old.id, old.at, old.choice, old.old_value, old.new_value, old.actor) then
    return new;
  end if;
  raise exception 'The consent log can''t be changed.' using errcode = '42501';
end $$;
revoke all on function consent_append_only() from public, anon, authenticated;
