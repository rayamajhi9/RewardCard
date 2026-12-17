-- Phase 5 task 1: privacy between shops on the shared customer record.
--
-- One person has one customers row and one membership per shop. Until now any
-- shop's staff could read the whole customers row, and a name typed by one
-- shop's staff became the person's name everywhere.
--
-- * memberships.shop_name: the name a shop's staff use for their member. Set
--   when staff enrol someone, editable by staff (set_member_name). Staff pages
--   show it first, then the customer's own name. Existing memberships get the
--   current customers.name, so every shop keeps seeing what it sees today.
-- * enrol_member: a name typed by staff goes to shop_name only; a new customers
--   row no longer takes it. The answer is the same for new and known people.
-- * Column grants: signed-in users can read only id, name, email, phone and
--   birthdate of customers rows (not when the row was made, which would show
--   that a person is known elsewhere) (RLS still limits which rows).
--   user_id, phone_raw and preferred_language are no longer readable through
--   the API; the customer's own pages read them through my_profile().
-- * consent_events: append-only log of marketing and leaderboard choices,
--   written by a trigger on memberships, whoever changes them.
-- * search_members returns and searches shop_name.
--
-- Rollback:
--   grant select on customers to anon, authenticated;
--   drop trigger if exists memberships_consent_log on memberships;
--   drop function if exists memberships_consent_log(), set_member_name(uuid, text), my_profile();
--   drop table if exists consent_events;
--   (customers.name of never-signed-in people was cleared; it is still in memberships.shop_name)
--   re-run enrol_member from 20261216180000_phones.sql and search_members from 20261216110000_member_search_kpis.sql;
--   alter table memberships drop column if exists shop_name;

alter table memberships add column if not exists shop_name text check (length(shop_name) <= 120);
update memberships mb set shop_name = c.name
  from customers c
 where c.id = mb.customer_id and mb.shop_name is null and nullif(trim(c.name), '') is not null;
-- a person who never signed in didn't choose their name: staff typed it, and it now
-- lives in that shop's shop_name, so other shops no longer see it
update customers set name = null where user_id is null and name is not null;

-- customers: column-level read access
revoke select on customers from anon, authenticated;
grant select (id, name, email, phone, birthdate) on customers to authenticated;

-- the signed-in customer's own profile
create or replace function my_profile() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('id', id, 'name', name, 'email', email, 'phone', phone,
                            'birthdate', birthdate, 'preferred_language', preferred_language)
    from customers where user_id = auth.uid();
$$;
revoke all on function my_profile() from public, anon;
grant execute on function my_profile() to authenticated;

-- staff enrol by email or phone; the name they type is this shop's name for the member
create or replace function enrol_member(p_merchant uuid, p_name text, p_contact text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare c uuid; mb uuid; ph text; is_email boolean := position('@' in coalesce(p_contact, '')) > 0;
        nm text := left(nullif(trim(coalesce(p_name, '')), ''), 120);
begin
  if not is_staff(p_merchant) then raise exception 'not staff of this merchant'; end if;
  if (select status from merchants where id = p_merchant) = 'suspended' then
    raise exception 'This shop is suspended, so new members can''t be added.';
  end if;
  if coalesce(trim(p_contact), '') = '' then raise exception 'email or phone required'; end if;
  if not is_email then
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
    insert into customers(email, phone)
      values (case when is_email then lower(trim(p_contact)) end, case when not is_email then ph end)
      returning id into c;
  end if;
  mb := ensure_membership(p_merchant, c);
  if nm is not null then
    update memberships set shop_name = coalesce(shop_name, nm) where id = mb;
  end if;
  return mb;
end $$;

-- staff change the name their shop uses for a member
create or replace function set_member_name(p_membership uuid, p_name text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m uuid;
begin
  select merchant_id into m from memberships where id = p_membership;
  if m is null or not is_staff(m) then raise exception 'not staff of this merchant' using errcode = '42501'; end if;
  if length(trim(coalesce(p_name, ''))) > 120 then raise exception 'The name is too long.'; end if;
  update memberships set shop_name = nullif(trim(coalesce(p_name, '')), '') where id = p_membership;
end $$;
revoke all on function set_member_name(uuid, text) from public, anon;
grant execute on function set_member_name(uuid, text) to authenticated;

-- search by this shop's name for the member as well as the customer's own
create or replace function search_members(p_merchant uuid, p_query text default null, p_sort text default 'recent',
                                          p_limit int default 50, p_offset int default 0, p_membership uuid default null)
returns table (id uuid, customer_id uuid, name text, email text, phone text, points_balance int,
               lifetime_spend_minor bigint, visit_count int, created_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare q text := nullif(lower(trim(coalesce(p_query, ''))), ''); digits text;
begin
  if not is_staff(p_merchant) then raise exception 'not staff of this merchant'; end if;
  digits := regexp_replace(coalesce(q, ''), '\D', '', 'g');
  return query
  select mb.id, c.id, coalesce(mb.shop_name, c.name), c.email::text, c.phone, mb.points_balance, mb.lifetime_spend_minor,
         mb.visit_count, mb.created_at, count(*) over ()
    from memberships mb
    join customers c on c.id = mb.customer_id
   where mb.merchant_id = p_merchant
     and (p_membership is null or mb.id = p_membership)
     and (q is null
          or lower(coalesce(mb.shop_name, '')) like '%' || q || '%'
          or lower(coalesce(c.name, '')) like '%' || q || '%'
          or lower(coalesce(c.email::text, '')) like '%' || q || '%'
          or (length(digits) >= 3 and regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') like '%' || digits || '%'))
   order by case p_sort when 'points' then mb.points_balance::bigint
                        when 'spend' then mb.lifetime_spend_minor
                        when 'visits' then mb.visit_count::bigint end desc nulls last,
            mb.created_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
end $$;

-- consent log
create table if not exists consent_events (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  -- set to null (not deleted) when the customer or shop is removed, so the log stays whole
  customer_id uuid references customers(id) on delete set null,
  merchant_id uuid references merchants(id) on delete set null,
  choice      text not null,      -- marketing | leaderboard | ...
  old_value   text,
  new_value   text,
  actor       uuid                -- auth.uid() of whoever made the change (the customer, or staff)
);
create index if not exists consent_events_customer on consent_events (customer_id, at desc);
alter table consent_events enable row level security;
revoke all on consent_events from anon, authenticated;

create or replace function consent_append_only() returns trigger language plpgsql as $$
begin
  -- the only change allowed: a removed customer or shop is set to null by its foreign key
  if tg_op = 'UPDATE'
     and (new.customer_id is null or new.customer_id = old.customer_id)
     and (new.merchant_id is null or new.merchant_id = old.merchant_id)
     and (new.id, new.at, new.choice, new.old_value, new.new_value, new.actor)
         is not distinct from (old.id, old.at, old.choice, old.old_value, old.new_value, old.actor) then
    return new;
  end if;
  raise exception 'The consent log can''t be changed.' using errcode = '42501';
end $$;
revoke all on function consent_append_only() from public, anon, authenticated;
drop trigger if exists consent_events_append_only on consent_events;
create trigger consent_events_append_only before update or delete on consent_events
  for each row execute function consent_append_only();

create or replace function memberships_consent_log() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    -- the starting values when a card is made: not a choice anyone made, so no actor
    insert into consent_events (customer_id, merchant_id, choice, old_value, new_value, actor) values
      (new.customer_id, new.merchant_id, 'marketing', null, new.marketing_opt_in::text, null),
      (new.customer_id, new.merchant_id, 'leaderboard', null, new.show_on_leaderboard::text, null);
    return new;
  end if;
  if new.marketing_opt_in is distinct from old.marketing_opt_in then
    insert into consent_events (customer_id, merchant_id, choice, old_value, new_value, actor)
    values (new.customer_id, new.merchant_id, 'marketing', old.marketing_opt_in::text, new.marketing_opt_in::text, auth.uid());
  end if;
  if new.show_on_leaderboard is distinct from old.show_on_leaderboard then
    insert into consent_events (customer_id, merchant_id, choice, old_value, new_value, actor)
    values (new.customer_id, new.merchant_id, 'leaderboard', old.show_on_leaderboard::text, new.show_on_leaderboard::text, auth.uid());
  end if;
  return new;
end $$;
revoke all on function memberships_consent_log() from public, anon, authenticated;
drop trigger if exists memberships_consent_log on memberships;
create trigger memberships_consent_log after insert or update of marketing_opt_in, show_on_leaderboard on memberships
  for each row execute function memberships_consent_log();
