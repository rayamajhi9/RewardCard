-- Phase 4 task 6: on Free, charts and exports cover the last 30 days.
--
-- history_since(m): the earliest moment the shop's plan lets staff browse or
--   export (start of the local day 30 days ago on Free), or null for full history.
-- merchant_kpis: on Free, the order totals and the daily chart cover the last 30 days.
-- The orders page and orders CSV export filter with history_since in the app.
-- The full Data backup is never limited.
-- Customers' own card history and the customers export (balances) are not limited.
--
-- Rollback:
--   drop function if exists history_since(uuid);
--   re-run merchant_kpis from 20261216120000_staff_roles.sql.

create or replace function history_since(p_merchant uuid) returns timestamptz
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare full_history boolean; tz text;
begin
  if not is_staff(p_merchant) then raise exception 'You don''t work at this shop.' using errcode = '42501'; end if;
  select p.full_history into full_history from billing_status(p_merchant) b join plans p on p.code = b.plan;
  if full_history then return null; end if;
  select timezone into tz from merchants where id = p_merchant;
  return (((now() at time zone tz)::date - 29)::timestamp at time zone tz);
end $$;
revoke all on function history_since(uuid) from public, anon;
grant execute on function history_since(uuid) to authenticated;

create or replace function merchant_kpis(p_merchant uuid, p_days int default 14)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare m merchants; since timestamptz; days int := least(greatest(coalesce(p_days, 14), 1), 92); today date; r jsonb;
begin
  if not can(p_merchant, 'reports') then raise exception 'You can''t see this shop''s reports.'; end if;
  select * into m from merchants where id = p_merchant;
  today := (now() at time zone m.timezone)::date;
  -- Free shows the last 30 days only
  since := history_since(p_merchant);
  if since is not null then days := least(days, 30); end if;
  select jsonb_build_object(
    'customers',          (select count(*) from memberships where merchant_id = p_merchant),
    'new_customers',      (select count(*) from memberships where merchant_id = p_merchant
                             and created_at >= now() - make_interval(days => days)),
    'points_outstanding', (select coalesce(sum(points_balance), 0) from memberships where merchant_id = p_merchant),
    'orders',             (select count(*) from orders where merchant_id = p_merchant and voided_at is null
                             and ordered_at >= coalesce(since, '-infinity'::timestamptz)),
    'voided',             (select count(*) from orders where merchant_id = p_merchant and voided_at is not null
                             and ordered_at >= coalesce(since, '-infinity'::timestamptz)),
    'net_minor',          (select coalesce(sum(net_minor), 0) from orders where merchant_id = p_merchant and voided_at is null
                             and ordered_at >= coalesce(since, '-infinity'::timestamptz)),
    'discount_minor',     (select coalesce(sum(discount_minor), 0) from orders where merchant_id = p_merchant and voided_at is null
                             and ordered_at >= coalesce(since, '-infinity'::timestamptz)),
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
