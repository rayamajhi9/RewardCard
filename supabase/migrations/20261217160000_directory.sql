-- Phase 5 task 5: shop directory. Shops opt in with "List my shop in the RewardCard
-- directory" (Settings); /shops lists active, listed shops with search by name and city.
--
-- * merchants.listed, off for every shop (existing ones too). Owners and admins change
--   it through the existing merchants_update policy.
-- * Each change is kept in consent_events (choice 'directory', no customer).
-- * shop_directory(q, city) returns only what the card page already shows publicly:
--   name, slug, logo, colour and the city of its first open outlet. Draft and suspended shops
--   never appear.
--
-- Rollback:
--   drop function if exists shop_directory(text, text, int, int);
--   drop trigger if exists merchants_listed_log on merchants; drop function if exists merchants_listed_log();
--   alter table merchants drop column if exists listed;

alter table merchants add column if not exists listed boolean not null default false;
-- merchants SELECT is column-granted (20261216160000): new columns need their own grant
grant select (listed) on merchants to anon, authenticated;

create or replace function merchants_listed_log() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.listed is distinct from old.listed then
    insert into consent_events (customer_id, merchant_id, choice, old_value, new_value, actor)
    values (null, new.id, 'directory', old.listed::text, new.listed::text, auth.uid());
  end if;
  return new;
end $$;
revoke all on function merchants_listed_log() from public, anon, authenticated;
drop trigger if exists merchants_listed_log on merchants;
create trigger merchants_listed_log after update of listed on merchants
  for each row execute function merchants_listed_log();

create or replace function shop_directory(p_query text default null, p_city text default null,
                                          p_limit int default 30, p_offset int default 0)
returns table (slug text, name text, logo_url text, brand_color text, city text, total_count bigint)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  -- typed text is matched literally: escape LIKE's wildcards
  q text := replace(replace(replace(lower(trim(left(coalesce(p_query, ''), 80))), '\', '\\'), '%', '\%'), '_', '\_');
  c text := replace(replace(replace(lower(trim(left(coalesce(p_city, ''), 80))), '\', '\\'), '%', '\%'), '_', '\_');
begin
  return query
  with shops as (
    select m.slug::text as slug, coalesce(nullif(m.card_name, ''), m.name)::text as name, m.logo_url, m.brand_color,
           (select nullif(trim(o.address->>'city'), '') from outlets o
             where o.merchant_id = m.id and o.active order by o.created_at, o.id limit 1) as city
      from merchants m
     where m.listed and m.status = 'active'
  )
  select s.slug, s.name, s.logo_url, s.brand_color, s.city, count(*) over ()
    from shops s
   where (q = '' or lower(s.name) like '%' || q || '%' escape '\')
     and (c = '' or lower(coalesce(s.city, '')) like '%' || c || '%' escape '\')
   order by lower(s.name), s.slug
   limit least(greatest(coalesce(p_limit, 30), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end $$;
revoke all on function shop_directory(text, text, int, int) from public;
grant execute on function shop_directory(text, text, int, int) to anon, authenticated;
