-- Phase 5 task 2: "My cards". Every card the signed-in customer holds, one row
-- per shop, each with its own balance: balances are never added up across shops.
--
-- my_cards(): for the caller only (my_customer_id()); nothing for staff or visitors.
--   rate       points per whole currency unit at this shop for this card (sale_rate)
--   vouchers   rewards claimed and ready to use
--   unread     unread inbox messages
--   next_reward the cheapest active reward the card can't afford yet
--   ready_rewards how many active rewards the card can afford now
--
-- Rollback: drop function if exists my_cards();

create or replace function my_cards() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'membership_id', mb.id, 'slug', m.slug, 'shop', coalesce(m.card_name, m.name), 'logo_url', m.logo_url,
    'brand_color', m.brand_color, 'currency', m.currency, 'status', m.status,
    'points_balance', mb.points_balance, 'rate', sale_rate(mb, 0), 'joined_at', mb.created_at,
    'vouchers', (select count(*) from redemptions r where r.membership_id = mb.id and r.status = 'available'
                   and r.reward_id is not null),
    'unread', (select count(*) from notifications n where n.membership_id = mb.id and n.read_at is null),
    'ready_rewards', (select count(*) from rewards w where w.merchant_id = m.id and w.active
                        and w.points_cost <= mb.points_balance),
    'next_reward', (select jsonb_build_object('name', w.name, 'points_cost', w.points_cost)
                      from rewards w where w.merchant_id = m.id and w.active and w.points_cost > mb.points_balance
                     order by w.points_cost limit 1))
    order by (select max(l.created_at) from points_ledger l where l.membership_id = mb.id) desc nulls last, mb.created_at desc), '[]')
    from memberships mb
    join merchants m on m.id = mb.merchant_id
   where mb.customer_id = my_customer_id();
$$;
revoke all on function my_cards() from public, anon;
grant execute on function my_cards() to authenticated;
