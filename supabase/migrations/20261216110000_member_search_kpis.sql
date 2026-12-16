-- Phase 2, task 2: lists and totals that work past 1,000 rows (audit F3).
-- The API returns at most 1,000 rows per request, so the till's customer
-- picker, the Customers page and the Overview totals stopped counting after
-- 1,000 members or bills. Search, paging and totals now happen in SQL.
--
-- Rollback:
--   drop function if exists search_members(uuid, text, text, int, int, uuid);
--   drop function if exists merchant_kpis(uuid, int);
--   drop index if exists memberships_merchant_created_idx;

create index if not exists memberships_merchant_created_idx on memberships(merchant_id, created_at desc);

-- Staff search their shop's members by name, email or phone (digits match
-- however the number was typed). p_membership fetches one member by id.
-- total_count is the number of matches before paging.
create or replace function search_members(p_merchant uuid, p_query text default null, p_sort text default 'recent',
                                          p_limit int default 50, p_offset int default 0, p_membership uuid default null)
returns table (id uuid, customer_id uuid, name text, email text, phone text, points_balance int,
               lifetime_spend_minor bigint, visit_count int, created_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = public as $$
declare q text := nullif(lower(trim(coalesce(p_query, ''))), ''); digits text;
begin
  if not is_staff(p_merchant) then raise exception 'not staff of this merchant'; end if;
  digits := regexp_replace(coalesce(q, ''), '\D', '', 'g');
  return query
  select mb.id, c.id, c.name, c.email::text, c.phone, mb.points_balance, mb.lifetime_spend_minor, mb.visit_count,
         mb.created_at, count(*) over ()
    from memberships mb
    join customers c on c.id = mb.customer_id
   where mb.merchant_id = p_merchant
     and (p_membership is null or mb.id = p_membership)
     and (q is null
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

-- Overview totals; voided bills don't count. Days are the shop's local days.
create or replace function merchant_kpis(p_merchant uuid, p_days int default 14)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare m merchants; days int := least(greatest(coalesce(p_days, 14), 1), 92); today date; r jsonb;
begin
  if not is_staff(p_merchant) then raise exception 'not staff of this merchant'; end if;
  select * into m from merchants where id = p_merchant;
  today := (now() at time zone m.timezone)::date;
  select jsonb_build_object(
    'customers',          (select count(*) from memberships where merchant_id = p_merchant),
    'new_customers',      (select count(*) from memberships where merchant_id = p_merchant
                             and created_at >= now() - make_interval(days => days)),
    'points_outstanding', (select coalesce(sum(points_balance), 0) from memberships where merchant_id = p_merchant),
    'orders',             (select count(*) from orders where merchant_id = p_merchant and voided_at is null),
    'voided',             (select count(*) from orders where merchant_id = p_merchant and voided_at is not null),
    'net_minor',          (select coalesce(sum(net_minor), 0) from orders where merchant_id = p_merchant and voided_at is null),
    'discount_minor',     (select coalesce(sum(discount_minor), 0) from orders where merchant_id = p_merchant and voided_at is null),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'net_minor', coalesce(s.net, 0)) order by d.day), '[]')
                from generate_series(today - (days - 1), today, interval '1 day') as d0(ts)
                cross join lateral (select d0.ts::date as day) d
                left join (select (o.ordered_at at time zone m.timezone)::date as day, sum(o.net_minor) as net
                             from orders o
                            where o.merchant_id = p_merchant and o.voided_at is null
                              and o.ordered_at >= (today - (days - 1))::timestamp at time zone m.timezone
                            group by 1) s on s.day = d.day))
    into r;
  return r;
end $$;

do $$ declare f text; begin
  foreach f in array array['search_members(uuid,text,text,int,int,uuid)', 'merchant_kpis(uuid,int)'] loop
    execute format('revoke all on function %s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke all on function %s from anon', f);
    end if;
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
