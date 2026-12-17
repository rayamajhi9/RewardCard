-- Phase 5 task 7: a customer's own data rights.
--
-- * export_my_data(): everything RewardCard holds about the signed-in customer, as
--   one JSON document: account, every card, points history, bills, check-ins,
--   vouchers, inbox, consent log and phone links. Read-only; own data only.
-- * delete_my_account('DELETE'): removes the person and keeps the shops' records.
--   - name, email, phone, birthdate, language and any phone-link request are
--     cleared from customers, which is detached from the sign-in (user_id null)
--     and stamped deleted_at.
--   - every card is closed (memberships.closed_at): points are forfeited with one
--     'expire' ledger row per balance (per outlet in outlet-balance shops), unused
--     vouchers expire without refund, the shop's own name for them, marketing and
--     leaderboard choices are cleared, and the inbox is emptied.
--   - bills, the points ledger, check-ins, vouchers and the consent log stay, so
--     shops' accounts still add up, but nothing in them names the person. The
--     phone number in phone_links is blanked.
--   - sign-in: the auth user's email and phone are replaced, sessions and
--     identities removed, and the user banned. Signing in later with the same
--     email starts a new, empty account. (The auth user itself is kept: ledger
--     rows reference it and the ledger is append-only.)
--   - refused for shop staff and RewardCard admins: their sign-in runs a business.
-- * my_consent_log(): the caller's own choices, newest first, for My account.
-- * closed cards take no new bills, vouchers, check-ins or points (triggers).
--   void_sale still voids an old bill of a closed card (sales, visits, vouchers)
--   but posts no points: the forfeit already settled the balance.
-- * claim_customer refuses a deleted (banned) sign-in, so an access token that is
--   still valid for up to an hour can't start a new card.
-- * Left on purpose: staff-typed orders.note and points_ledger.note (the ledger is
--   append-only), the card code (it finds a closed card), and phone-enrolled cards
--   that were never linked to the account (the phone was never proved to be hers).
--
-- Rollback (deleted accounts stay deleted; this is forward-only for their data):
--   drop function if exists export_my_data(), delete_my_account(text), my_consent_log(int);
--   drop trigger if exists orders_closed_card on orders; drop trigger if exists redemptions_closed_card on redemptions;
--   drop trigger if exists checkins_closed_card on checkins; drop trigger if exists ledger_closed_card on points_ledger;
--   drop function if exists closed_card_guard(); drop function if exists ledger_closed_card();
--   re-run void_sale from 20261216120000, claim_customer from 20261215000000 and consent_append_only from 20261217120000;
--   re-run phone_links_append_only from 20261217170000;
--   (after deleted accounts exist the old customers_check can't come back;
--   keep customers.deleted_at and memberships.closed_at: they mark deleted people)

alter table customers add column if not exists deleted_at timestamptz;
alter table memberships add column if not exists closed_at timestamptz;
-- a customer needed an email or a phone; a deleted one has neither
alter table customers drop constraint if exists customers_check;
alter table customers drop constraint if exists customers_contact_or_deleted;
alter table customers add constraint customers_contact_or_deleted
  check (email is not null or phone is not null or deleted_at is not null);

-- a deleted person's phone is blanked in the link audit
alter table phone_links alter column phone drop not null;

create or replace function phone_links_append_only() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE'
     and new.phone is null
     and nullif(current_setting('rewardcard.erase', true), '') is not null
     and current_setting('rewardcard.erase', true) in (old.account_id::text, old.phone_customer_id::text)
     and (new.id, new.at, new.merchant_id, new.outlet_id, new.created_by, new.account_id, new.phone_customer_id, new.membership_id)
         is not distinct from (old.id, old.at, old.merchant_id, old.outlet_id, old.created_by, old.account_id, old.phone_customer_id, old.membership_id) then
    return new;
  end if;
  raise exception 'Phone links can''t be changed.' using errcode = '42501';
end $$;
revoke all on function phone_links_append_only() from public, anon, authenticated;

-- closed cards: no new bills, vouchers or check-ins
create or replace function closed_card_guard() returns trigger language plpgsql as $$
begin
  -- for share: waits for a deletion in progress, so nothing slips in after the forfeit
  if new.membership_id is not null
     and exists (select 1 from memberships where id = new.membership_id and closed_at is not null for share) then
    raise exception 'This card is closed: its owner deleted their RewardCard account.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function closed_card_guard() from public, anon, authenticated;
drop trigger if exists orders_closed_card on orders;
create trigger orders_closed_card before insert on orders for each row execute function closed_card_guard();
drop trigger if exists redemptions_closed_card on redemptions;
create trigger redemptions_closed_card before insert on redemptions for each row execute function closed_card_guard();
drop trigger if exists checkins_closed_card on checkins;
create trigger checkins_closed_card before insert on checkins for each row execute function closed_card_guard();

-- closed cards: no points in and none spent (void_sale posts no points for them)
create or replace function ledger_closed_card() returns trigger language plpgsql as $$
begin
  if new.delta > 0 or new.kind = 'redeem' then
    if exists (select 1 from memberships where id = new.membership_id and closed_at is not null for share) then
      raise exception 'This card is closed: its owner deleted their RewardCard account.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
revoke all on function ledger_closed_card() from public, anon, authenticated;
drop trigger if exists ledger_closed_card on points_ledger;
create trigger ledger_closed_card before insert on points_ledger for each row execute function ledger_closed_card();

-- everything about the caller, for "Download my data"
create or replace function export_my_data() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c customers; cards jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  select * into c from customers where user_id = auth.uid();
  if c.id is null then
    return jsonb_build_object('exported_at', now(), 'account', null, 'cards', '[]'::jsonb);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'shop', m.name, 'shop_link', m.slug, 'currency', m.currency,
      'joined_at', ms.created_at, 'card_code', ms.card_code,
      'name_at_shop', ms.shop_name,
      'points_balance', ms.points_balance, 'lifetime_spend_minor', ms.lifetime_spend_minor,
      'visits', ms.visit_count, 'marketing_opt_in', ms.marketing_opt_in,
      'show_on_leaderboard', ms.show_on_leaderboard,
      'points_history', (select coalesce(jsonb_agg(jsonb_build_object(
            'at', l.created_at, 'kind', l.kind, 'points', l.delta, 'note', l.note,
            'outlet', (select name from outlets where id = l.outlet_id), 'bill_id', l.order_id)
            order by l.created_at, l.id), '[]'::jsonb)
          from points_ledger l where l.membership_id = ms.id),
      'bills', (select coalesce(jsonb_agg(jsonb_build_object(
            'id', o.id, 'at', o.ordered_at, 'outlet', (select name from outlets where id = o.outlet_id),
            'amount_minor', o.amount_minor, 'discount_minor', o.discount_minor, 'net_minor', o.net_minor,
            'points_redeemed', o.points_redeemed, 'currency', o.currency, 'voided_at', o.voided_at)
            order by o.ordered_at, o.id), '[]'::jsonb)
          from orders o where o.membership_id = ms.id),
      'check_ins', (select coalesce(jsonb_agg(jsonb_build_object(
            'date', k.local_date, 'outlet', (select name from outlets where id = k.outlet_id))
            order by k.local_date, k.id), '[]'::jsonb)
          from checkins k where k.membership_id = ms.id),
      'vouchers', (select coalesce(jsonb_agg(jsonb_build_object(
            'at', r.created_at, 'reward', (select name from rewards where id = r.reward_id),
            'points', r.points, 'discount_minor', r.discount_minor, 'status', r.status,
            'code', r.claim_code, 'expires_at', r.expires_at)
            order by r.created_at, r.id), '[]'::jsonb)
          from redemptions r where r.membership_id = ms.id),
      'inbox', (select coalesce(jsonb_agg(jsonb_build_object(
            'at', n.created_at, 'kind', n.kind, 'title', n.title, 'body', n.body, 'read_at', n.read_at)
            order by n.created_at, n.id), '[]'::jsonb)
          from notifications n where n.membership_id = ms.id)
    ) order by ms.created_at, ms.id), '[]'::jsonb)
    into cards
    from memberships ms join merchants m on m.id = ms.merchant_id
   where ms.customer_id = c.id;

  return jsonb_build_object(
    'exported_at', now(),
    'account', jsonb_build_object('name', c.name, 'email', c.email, 'phone', c.phone,
                                  'birthdate', c.birthdate, 'language', c.preferred_language,
                                  'created_at', c.created_at,
                                  'phone_link_waiting', case when c.phone_link_expires > now() then c.phone_link_pending end),
    'cards', cards,
    'consent_log', (select coalesce(jsonb_agg(jsonb_build_object(
          'at', e.at, 'shop', (select name from merchants where id = e.merchant_id),
          'choice', e.choice, 'old_value', e.old_value, 'new_value', e.new_value,
          'by', case when e.actor = auth.uid() then 'you' when e.actor is null then 'starting setting' else 'shop staff' end)
          order by e.at, e.id), '[]'::jsonb)
        from consent_events e where e.customer_id = c.id),
    'phone_links', (select coalesce(jsonb_agg(jsonb_build_object(
          'at', p.at, 'shop', (select name from merchants where id = p.merchant_id), 'phone', p.phone)
          order by p.at, p.id), '[]'::jsonb)
        from phone_links p where p.account_id = c.id));
end $$;
revoke all on function export_my_data() from public, anon;
grant execute on function export_my_data() to authenticated;

-- "Delete my account": the caller must type DELETE
create or replace function delete_my_account(p_confirm text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); c uuid; ms record; ob record;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if p_confirm is distinct from 'DELETE' then
    raise exception 'Type DELETE in capital letters to delete your account.';
  end if;
  if exists (select 1 from staff where user_id = uid) then
    raise exception 'You work at a shop on RewardCard. Ask its owner to remove you, or hand the shop over, before deleting your account.';
  end if;
  if exists (select 1 from platform_admins where user_id = uid) then
    raise exception 'RewardCard admins can''t delete their account here.';
  end if;

  select id into c from customers where user_id = uid for update;

  if c is not null then
    -- lock the cards so no bill lands between the forfeit and the close
    for ms in select m.id, m.merchant_id, m.points_balance, mer.balance_scope
                from memberships m join merchants mer on mer.id = m.merchant_id
               where m.customer_id = c and m.closed_at is null
               order by m.id for update of m loop
      -- unused vouchers lapse; their points are already spent
      update redemptions set status = 'expired' where membership_id = ms.id and status in ('available', 'pending');
      if ms.balance_scope = 'outlet' then
        for ob in select outlet_id, points_balance from outlet_balances
                   where membership_id = ms.id and points_balance > 0 order by outlet_id loop
          insert into points_ledger(merchant_id, membership_id, delta, kind, outlet_id, note, created_by)
          values (ms.merchant_id, ms.id, -ob.points_balance, 'expire', ob.outlet_id,
                  'Forfeited: the customer deleted their account', uid);
        end loop;
      elsif ms.points_balance > 0 then
        insert into points_ledger(merchant_id, membership_id, delta, kind, note, created_by)
        values (ms.merchant_id, ms.id, -ms.points_balance, 'expire',
                'Forfeited: the customer deleted their account', uid);
      end if;
      update memberships set closed_at = now(), shop_name = null,
                             marketing_opt_in = false, show_on_leaderboard = false
       where id = ms.id;
      delete from notifications where membership_id = ms.id;
    end loop;

    perform set_config('rewardcard.erase', c::text, true);
    update phone_links set phone = null where (account_id = c or phone_customer_id = c) and phone is not null;
    -- a phone link logged the number as the new value
    update consent_events set old_value = null, new_value = null
     where customer_id = c and choice = 'phone_link' and (old_value is not null or new_value is not null);
    perform set_config('rewardcard.erase', '', true);

    update customers set user_id = null, name = null, email = null, phone = null, phone_raw = null,
                         birthdate = null, preferred_language = null,
                         phone_link_pending = null, phone_link_code = null, phone_link_expires = null,
                         phone_link_tries = 0, deleted_at = now()
     where id = c;
  end if;

  -- sign-in: remove the email and phone, end every session, and block the old user
  -- (a finite ban: GoTrue can't read 'infinity' and its user list would break)
  delete from auth.sessions where user_id = uid;
  delete from auth.one_time_tokens where user_id = uid;
  delete from auth.identities where user_id = uid;
  update auth.users set email = uid::text || '@deleted.invalid', phone = null,
                        email_change = '', phone_change = '',
                        raw_user_meta_data = '{}'::jsonb, banned_until = now() + interval '100 years'
   where id = uid;
  -- other sign-in leftovers, where this auth version has them; never fail the deletion over them
  begin
    if to_regclass('auth.mfa_factors') is not null then execute 'delete from auth.mfa_factors where user_id = $1' using uid; end if;
    if to_regclass('auth.webauthn_credentials') is not null then execute 'delete from auth.webauthn_credentials where user_id = $1' using uid; end if;
    if to_regclass('auth.oauth_consents') is not null then execute 'delete from auth.oauth_consents where user_id = $1' using uid; end if;
    if to_regclass('auth.flow_state') is not null then execute 'delete from auth.flow_state where user_id = $1' using uid; end if;
  exception when insufficient_privilege or undefined_column then null;
  end;
end $$;
revoke all on function delete_my_account(text) from public, anon;
grant execute on function delete_my_account(text) to authenticated;

-- the caller's choices over time, newest first, for My account
create or replace function my_consent_log(p_limit int default 50) returns table (
  at timestamptz, shop text, choice text, old_value text, new_value text, who text)
language sql stable security definer set search_path = public, pg_temp as $$
  select e.at, m.name::text, e.choice, e.old_value, e.new_value, case when e.actor = auth.uid() then 'you' when e.actor is null then 'start' else 'shop' end
    from consent_events e left join merchants m on m.id = e.merchant_id
   where e.customer_id = (select id from customers where user_id = auth.uid())
   order by e.at desc, e.id desc
   limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;
revoke all on function my_consent_log(int) from public, anon;
grant execute on function my_consent_log(int) to authenticated;

-- the consent log stays append-only; a deleted person's phone number is the one
-- thing blanked, inside delete_my_account only
create or replace function consent_append_only() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE'
     and (new.customer_id is null or new.customer_id = old.customer_id
          or (old.customer_id::text = nullif(current_setting('rewardcard.merge_from', true), '')
              and new.customer_id::text = nullif(current_setting('rewardcard.merge_to', true), '')))
     and (new.merchant_id is null or new.merchant_id = old.merchant_id)
     and (new.id, new.at, new.choice, new.actor) is not distinct from (old.id, old.at, old.choice, old.actor)
     and ((new.old_value, new.new_value) is not distinct from (old.old_value, old.new_value)
          or (old.choice = 'phone_link' and new.old_value is null and new.new_value is null
              and old.customer_id::text = nullif(current_setting('rewardcard.erase', true), ''))) then
    return new;
  end if;
  raise exception 'The consent log can''t be changed.' using errcode = '42501';
end $$;
revoke all on function consent_append_only() from public, anon, authenticated;

-- a deleted sign-in can't make a new customer record with a token it still holds
create or replace function claim_customer() returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid; em text; banned timestamptz;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  c := my_customer_id();
  if c is not null then return c; end if;
  select email, banned_until into em, banned from auth.users where id = auth.uid();
  if banned > now() then raise exception 'This account was deleted.' using errcode = '42501'; end if;
  update customers set user_id = auth.uid() where email = em and user_id is null returning id into c;
  if c is null then
    insert into customers(user_id, email) values (auth.uid(), em) returning id into c;
  end if;
  return c;
end $$;

-- voiding an old bill of a closed card: the bill, visits and vouchers are undone
-- as usual, but no points move (the card's balance was forfeited at deletion)
create or replace function void_sale(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o orders; l points_ledger; r redemptions; closed boolean;
begin
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'No such bill.'; end if;
  if not can(o.merchant_id, 'void', o.outlet_id) then
    raise exception 'Only an owner, admin or outlet manager can void a bill.';
  end if;
  if o.voided_at is not null then raise exception 'This bill was already voided.'; end if;
  select closed_at is not null into closed from memberships where id = o.membership_id for update;
  -- give back what was spent before taking back what was earned
  if not coalesce(closed, false) then
    for l in select * from points_ledger pl
              where pl.order_id = o.id and pl.kind in ('earn_order', 'redeem')
                and not exists (select 1 from points_ledger x where x.reverses_id = pl.id)
              order by pl.delta loop
      insert into points_ledger(merchant_id, membership_id, delta, kind, order_id, redemption_id, reverses_id,
                                outlet_id, note, created_by)
        values (l.merchant_id, l.membership_id, -l.delta, 'reversal', o.id, l.redemption_id, l.id,
                l.outlet_id, 'Bill voided', auth.uid());
    end loop;
  end if;
  for r in select * from redemptions where order_id = o.id loop
    if r.reward_id is not null and not coalesce(closed, false) and not exists
         (select 1 from points_ledger where redemption_id = r.id and kind = 'redeem' and order_id = o.id) then
      -- a voucher claimed before the bill: usable again
      update redemptions set status = 'available', order_id = null, discount_minor = 0 where id = r.id;
    else
      update redemptions set status = 'cancelled' where id = r.id;
      update rewards set stock = stock + 1 where id = r.reward_id and stock is not null;
    end if;
  end loop;
  update memberships set lifetime_spend_minor = lifetime_spend_minor - o.net_minor,
                         visit_count = greatest(0, visit_count - 1)
   where id = o.membership_id;
  update orders set voided_at = now() where id = o.id;
end $$;
