-- Phase 3, task 3: phone numbers in international form (E.164).
--
-- normalise_phone(text, country): '+<digits>' for numbers already written
-- internationally (or with 00), '+977…' for a bare Nepali mobile (97/98 + 8
-- digits) when the shop is in Nepal; null for anything it can't be sure of.
-- The app normalises with full country rules (libphonenumber) before calling
-- enrol_member; this is the database's own check and fallback.
--
-- Existing data: only unambiguous Nepali mobiles are rewritten, the original
-- is kept in phone_raw, and a number is skipped when the rewrite would collide
-- with another customer. Everything else is listed by phone_review().
--
-- Rollback:
--   update customers set phone = phone_raw where phone_raw is not null;
--   alter table customers drop constraint if exists customers_phone_e164;
--   drop function if exists phone_review(uuid);
--   drop function if exists set_member_phone(uuid, uuid, text);
--   re-run enrol_member from 20261216130000_merchant_profile.sql;
--   drop function if exists normalise_phone(text, char);
--   alter table customers drop column if exists phone_raw;

alter table customers add column if not exists phone_raw text;

create or replace function normalise_phone(p_input text, p_country char(2) default 'NP') returns text
language plpgsql immutable set search_path = public as $$
declare d text := regexp_replace(coalesce(p_input, ''), '[\s().\-/]', '', 'g');
begin
  if d ~ '^00[1-9]' then d := '+' || substr(d, 3); end if;
  if d ~ '^\+[1-9][0-9]{6,14}$' then return d; end if;
  if coalesce(p_country, 'NP') = 'NP' then
    if d ~ '^(97|98)[0-9]{8}$' then return '+977' || d; end if;
    if d ~ '^977(97|98)[0-9]{8}$' then return '+' || d; end if;
  end if;
  return null;
end $$;

-- rewrite unambiguous Nepali mobiles, once; skip any that would collide
with cand as (
  select id, phone, normalise_phone(phone, 'NP') as norm
    from customers
   where phone is not null and phone !~ '^\+[1-9][0-9]{6,14}$'
     and regexp_replace(phone, '[\s().\-/]', '', 'g') ~ '^(977)?(97|98)[0-9]{8}$'
), uniq as (
  select c.* from cand c
   where (select count(*) from cand c2 where c2.norm = c.norm) = 1
     and not exists (select 1 from customers x where x.phone = c.norm)
)
update customers t set phone_raw = t.phone, phone = u.norm
  from uniq u where t.id = u.id;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'customers_phone_e164') then
    -- new and edited numbers must be E.164; old ones are listed by phone_review()
    alter table customers add constraint customers_phone_e164 check (phone ~ '^\+[1-9][0-9]{6,14}$') not valid;
  end if;
end $$;

create or replace function enrol_member(p_merchant uuid, p_name text, p_contact text)
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid; ph text; is_email boolean := position('@' in coalesce(p_contact, '')) > 0;
begin
  if not is_staff(p_merchant) then raise exception 'not staff of this merchant'; end if;
  if (select status from merchants where id = p_merchant) = 'suspended' then
    raise exception 'This shop is suspended, so new members can''t be added.';
  end if;
  if coalesce(trim(p_contact), '') = '' then raise exception 'email or phone required'; end if;
  if not is_email then
    -- phones are stored in international form (E.164); the app sends them so,
    -- and a bare Nepali mobile is still accepted
    ph := normalise_phone(p_contact, (select country from merchants where id = p_merchant));
    if ph is null then
      raise exception 'Enter the phone number with its country code, like +977 98XXXXXXXX.';
    end if;
  end if;
  if is_email then
    select id into c from customers where email = lower(trim(p_contact));
  else
    select id into c from customers where phone = ph;
  end if;
  if c is null then
    insert into customers(name, email, phone)
      values (nullif(trim(p_name), ''),
              case when is_email then lower(trim(p_contact)) end,
              case when not is_email then ph end)
      returning id into c;
  end if;
  return ensure_membership(p_merchant, c);
end $$;

-- members of this shop whose phone isn't in international form yet
create or replace function phone_review(p_merchant uuid)
returns table (membership_id uuid, customer_id uuid, name text, phone text, suggestion text, editable boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not can(p_merchant, 'data') then raise exception 'Only owners and admins can review phone numbers.'; end if;
  return query
  select mb.id, c.id, c.name, c.phone, normalise_phone(c.phone, m.country),
         c.user_id is null and (select count(*) from memberships x where x.customer_id = c.id) = 1
    from memberships mb
    join customers c on c.id = mb.customer_id
    join merchants m on m.id = mb.merchant_id
   where mb.merchant_id = p_merchant
     and c.phone is not null and c.phone !~ '^\+[1-9][0-9]{6,14}$'
   order by c.name;
end $$;

-- fix one of them: only for a customer who belongs to this shop alone and has
-- no sign-in, so no other shop's member record changes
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
    raise exception 'Another customer already has %.', ph;
  end if;
  update customers set phone_raw = coalesce(phone_raw, phone), phone = ph, updated_at = now() where id = p_customer;
  return ph;
end $$;

do $$ declare f text; begin
  foreach f in array array['phone_review(uuid)', 'set_member_phone(uuid,uuid,text)'] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('grant execute on function %s to authenticated', f); end if;
  end loop;
end $$;
