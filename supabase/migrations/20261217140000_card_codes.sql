-- Phase 5 task 3: card codes. Each card (membership) has its own 8-character
-- code, shown as text and a QR code on the customer's card, that staff type or
-- scan at the till to open the member.
--
-- * Per card, not per person, so two shops can't match a customer by code.
-- * 32 symbols: A-Z without I and O, and 2-9 (no 0, 1, I or O to misread).
-- * Looked up only inside the staff member's own shop (search_members), where
--   staff can already list every member, so guessing a code shows nothing new.
-- * The customer can ask for a new code (new_card_code); the old one stops working.
-- * Existing cards get a code here (the only change to existing rows; no balances).
--
-- Rollback:
--   drop trigger if exists memberships_card_code on memberships;
--   drop function if exists memberships_card_code(), card_code_new(), new_card_code(uuid);
--   re-run search_members from 20261217120000_customer_privacy.sql;
--   alter table memberships drop column if exists card_code, drop column if exists card_code_at;

create or replace function card_code_new() returns text
language plpgsql volatile set search_path = public, pg_temp as $$
declare abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea := extensions.gen_random_bytes(8); res text := '';
begin
  for i in 0..7 loop
    res := res || substr(abc, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return res;
end $$;
revoke all on function card_code_new() from public, anon, authenticated;

alter table memberships add column if not exists card_code text;
alter table memberships add column if not exists card_code_at timestamptz;

-- backfill, retrying the rare clash
do $$ declare r record; c text; begin
  for r in select id from memberships where card_code is null loop
    loop
      c := card_code_new();
      exit when not exists (select 1 from memberships where card_code = c);
    end loop;
    update memberships set card_code = c, card_code_at = now() where id = r.id;
  end loop;
end $$;
create unique index if not exists memberships_card_code_uq on memberships (card_code);
alter table memberships alter column card_code set not null;

create or replace function memberships_card_code() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.card_code is null then
    loop
      new.card_code := card_code_new();
      exit when not exists (select 1 from memberships where card_code = new.card_code);
    end loop;
    new.card_code_at := now();
  end if;
  return new;
end $$;
revoke all on function memberships_card_code() from public, anon, authenticated;
drop trigger if exists memberships_card_code on memberships;
create trigger memberships_card_code before insert on memberships
  for each row execute function memberships_card_code();

-- the customer replaces their own code (a lost phone, a shared screenshot)
create or replace function new_card_code(p_membership uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare c text; last_at timestamptz; found_it boolean;
begin
  -- lock the card so two taps at once can't both pass the once-a-minute check
  select true, card_code_at into found_it, last_at from memberships
   where id = p_membership and customer_id = my_customer_id() for update;
  if found_it is null then
    raise exception 'This isn''t your card.' using errcode = '42501';
  end if;
  if last_at > now() - interval '1 minute' then
    raise exception 'You just got a new code. Wait a minute before asking again.';
  end if;
  loop
    c := card_code_new();
    exit when not exists (select 1 from memberships where card_code = c);
  end loop;
  update memberships set card_code = c, card_code_at = now() where id = p_membership;
  return c;
end $$;
revoke all on function new_card_code(uuid) from public, anon;
grant execute on function new_card_code(uuid) to authenticated;

-- the till's member search also finds a card by its code (typed with or without
-- the space or dash, in any case)
create or replace function search_members(p_merchant uuid, p_query text default null, p_sort text default 'recent',
                                          p_limit int default 50, p_offset int default 0, p_membership uuid default null)
returns table (id uuid, customer_id uuid, name text, email text, phone text, points_balance int,
               lifetime_spend_minor bigint, visit_count int, created_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare q text := nullif(lower(trim(coalesce(p_query, ''))), ''); digits text;
        code text := upper(regexp_replace(coalesce(p_query, ''), '[\s-]', '', 'g'));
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
          or (length(code) = 8 and mb.card_code = code)
          or lower(coalesce(mb.shop_name, '')) like '%' || q || '%'
          or lower(coalesce(c.name, '')) like '%' || q || '%'
          or lower(coalesce(c.email::text, '')) like '%' || q || '%'
          or (length(digits) >= 3 and regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') like '%' || digits || '%'))
   order by (length(code) = 8 and mb.card_code = code) desc,
            case p_sort when 'points' then mb.points_balance::bigint
                        when 'spend' then mb.lifetime_spend_minor
                        when 'visits' then mb.visit_count::bigint end desc nulls last,
            mb.created_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
end $$;
