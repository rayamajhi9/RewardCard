-- Joining a shop's program from its customer page now:
--  * refuses staff of that shop, so an owner or cashier opening their own
--    customer page doesn't become a member (and can't give themselves points);
--  * takes the customer's name, so new members aren't "Unnamed".
drop function if exists join_merchant(text);

create or replace function join_merchant(p_slug text, p_name text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare m uuid; c uuid;
begin
  select id into m from merchants where slug = p_slug;
  if m is null then raise exception 'unknown merchant'; end if;
  if is_staff(m) then
    raise exception 'You work at this shop, so you can''t join its rewards program with this account.';
  end if;
  c := claim_customer();
  if nullif(trim(p_name), '') is not null then
    -- keep a name staff already entered; only fill it in when missing
    update customers set name = trim(p_name) where id = c and (name is null or trim(name) = '');
  end if;
  return ensure_membership(m, c);
end $$;

revoke all on function join_merchant(text, text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on function join_merchant(text, text) from anon;
  end if;
end $$;
grant execute on function join_merchant(text, text) to authenticated;
