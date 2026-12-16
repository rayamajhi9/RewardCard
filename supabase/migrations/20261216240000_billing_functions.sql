-- Phase 4 task 3: self-serve billing for shop owners, and billing tools for
-- RewardCard owners. All writes to billing tables go through these functions.
--
-- Shop (owner only to change; owner and admin to view):
--   billing_overview(m)                    plan, usage, open invoice, invoices, payments
--   billing_choose_plan(m, plan, interval, promo)  free: cancel or end trial; paid: open invoice
--   billing_cancel(m) / billing_resume(m)
-- RewardCard (owner role to change, any admin to view; every change is audited):
--   admin_billing(m), admin_record_payment, admin_refund_payment, admin_set_plan,
--   admin_set_price, admin_save_promotion, admin_promotions(), admin_revenue()
--
-- Rules (phase-4-plan.md): renewals have no autopay; a payment recorded against
-- an invoice starts or extends the period. Paying for the current plan continues
-- from the current period end; any other plan starts now. Moving to a smaller paid
-- plan waits until the current paid period ends. Promo codes count when paid.
--
-- Rollback:
--   drop function if exists billing_overview(uuid), billing_choose_plan(uuid, text, text, text),
--     billing_cancel(uuid), billing_resume(uuid), admin_billing(uuid),
--     admin_record_payment(uuid, text, text, timestamptz, text),
--     admin_refund_payment(uuid, bigint, text, text), admin_set_plan(uuid, text, date, text),
--     admin_set_price(text, char, text, bigint, boolean, text),
--     admin_save_promotion(text, text, bigint, char, int, date, int, boolean, text),
--     admin_promotions(), admin_revenue(), billing_event(uuid, text, text, jsonb, jsonb, boolean),
--     billing_invoice_json(billing_invoices), billing_price_currency(uuid), billing_discount(uuid, text, text, char, bigint);

-- NP shops pay in NPR, everyone else in USD
create or replace function billing_price_currency(p_merchant uuid) returns char(3)
language sql stable security definer set search_path = public, pg_temp as $$
  select case when country = 'NP' then 'NPR' else 'USD' end::char(3) from merchants where id = p_merchant;
$$;
revoke all on function billing_price_currency(uuid) from public, anon, authenticated;

create or replace function billing_invoice_json(i billing_invoices) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select case when i.id is null then null else jsonb_build_object(
    'id', i.id, 'reference', 'RC-' || lpad(i.number::text, 6, '0'), 'plan', i.plan, 'interval', i.interval,
    'currency', i.currency, 'list_minor', i.list_minor, 'discount_minor', i.discount_minor,
    'amount_minor', i.amount_minor, 'promotion', i.promotion, 'status', i.status,
    'created_at', i.created_at, 'closed_at', i.closed_at) end;
$$;
revoke all on function billing_invoice_json(billing_invoices) from public, anon, authenticated;

-- writes the shop's billing history, and the platform audit log when RewardCard acted
create or replace function billing_event(p_merchant uuid, p_action text, p_reason text,
                                         p_before jsonb, p_after jsonb, p_platform boolean default false)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare em text := (select email from auth.users where id = auth.uid());
begin
  insert into subscription_events (merchant_id, actor, actor_email, action, reason, before, after)
  values (p_merchant, auth.uid(), em, p_action, p_reason, p_before, p_after);
  if p_platform then
    insert into platform_audit_log (actor, actor_email, action, merchant_id, reason, before, after)
    values (auth.uid(), em, p_action, p_merchant, p_reason, p_before, p_after);
  end if;
end $$;
revoke all on function billing_event(uuid, text, text, jsonb, jsonb, boolean) from public, anon, authenticated;

-- discount for a promo code, or an exception that explains why it can't be used
create or replace function billing_discount(p_merchant uuid, p_code text, p_plan text, p_currency char(3), p_list bigint)
returns bigint language plpgsql stable security definer set search_path = public, pg_temp as $$
declare p promotions; mine int; shops int;
begin
  if nullif(trim(coalesce(p_code, '')), '') is null then return 0; end if;
  select * into p from promotions where code = trim(p_code)::citext;
  if not found or not p.active or (p.valid_until is not null and now() > p.valid_until) then
    raise exception 'That promo code isn''t valid.';
  end if;
  select count(*) into mine from promotion_uses where code = p.code and merchant_id = p_merchant;
  if mine >= p.periods then raise exception 'You''ve already used that promo code.'; end if;
  if mine = 0 and p.max_uses is not null then
    select count(distinct merchant_id) into shops from promotion_uses where code = p.code;
    if shops >= p.max_uses then raise exception 'That promo code has been used up.'; end if;
  end if;
  if p.kind = 'amount' and p.currency <> p_currency then
    raise exception 'That promo code is for prices in %.', p.currency;
  end if;
  return case p.kind when 'percent' then round(p_list * p.value / 100.0)::bigint else least(p.value, p_list) end;
end $$;
revoke all on function billing_discount(uuid, text, text, char, bigint) from public, anon, authenticated;

-- ------------------------------------------------------------------ shop side

create or replace function billing_overview(p_merchant uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare s subscriptions; cur char(3);
begin
  if not (can(p_merchant, 'settings') or is_platform_admin()) then
    raise exception 'Only the shop''s owner or an admin can see billing.' using errcode = '42501';
  end if;
  select * into s from subscriptions where merchant_id = p_merchant;
  cur := billing_price_currency(p_merchant);
  return entitlements(p_merchant) || jsonb_build_object(
    'can_manage', is_staff(p_merchant, array['owner']),
    'interval', s.interval, 'price_currency', coalesce(s.price_currency, cur), 'price_minor', s.price_minor,
    'pay_currency', cur,
    'prices', coalesce((select jsonb_agg(jsonb_build_object('plan', pp.plan, 'interval', pp.interval,
                                                            'amount_minor', pp.amount_minor) order by pp.plan, pp.interval)
                          from plan_prices pp where pp.currency = cur and pp.active), '[]'),
    'open_invoice', (select billing_invoice_json(i) from billing_invoices i
                      where i.merchant_id = p_merchant and i.status = 'open'),
    'invoices', coalesce((select jsonb_agg(billing_invoice_json(i) order by i.created_at desc)
                            from (select * from billing_invoices where merchant_id = p_merchant
                                   order by created_at desc limit 24) i), '[]'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'amount_minor', p.amount_minor,
                              'currency', p.currency, 'method', p.method, 'reference', p.reference, 'paid_at', p.paid_at,
                              'covers_start', p.covers_start, 'covers_end', p.covers_end,
                              'invoice', (select 'RC-' || lpad(number::text, 6, '0') from billing_invoices where id = p.invoice_id))
                              order by p.paid_at desc)
                            from (select * from billing_payments where merchant_id = p_merchant
                                   order by paid_at desc limit 24) p), '[]'));
end $$;
revoke all on function billing_overview(uuid) from public, anon;
grant execute on function billing_overview(uuid) to authenticated;

create or replace function billing_choose_plan(p_merchant uuid, p_plan text, p_interval text default 'month',
                                               p_promo text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare s subscriptions; b record; cur char(3); price bigint; disc bigint; inv billing_invoices;
        before jsonb;
begin
  if not is_staff(p_merchant, array['owner']) then
    raise exception 'Only the shop''s owner can change the plan.' using errcode = '42501';
  end if;
  if p_plan is null or p_plan not in ('free', 'growth', 'plus') then raise exception 'Choose Free, Growth or Plus.'; end if;
  select * into s from subscriptions where merchant_id = p_merchant for update;
  if not found then raise exception 'That shop doesn''t exist.'; end if;
  select * into b from billing_status(p_merchant);
  before := jsonb_build_object('plan', s.plan, 'status', s.status, 'period_end', s.period_end,
                               'cancel_at_period_end', s.cancel_at_period_end);

  if p_plan = 'free' then
    update billing_invoices set status = 'void', closed_at = now() where merchant_id = p_merchant and status = 'open';
    if b.state in ('active', 'canceling') then
      -- paid time is kept until the period ends
      update subscriptions set cancel_at_period_end = true, updated_at = now() where merchant_id = p_merchant;
      perform billing_event(p_merchant, 'subscription.cancel', 'Moving to Free when the paid period ends',
                            before, jsonb_build_object('cancel_at_period_end', true));
    elsif b.plan <> 'free' or s.status <> 'free' then
      update subscriptions set plan = 'free', status = 'free', interval = null, price_currency = null, price_minor = null,
             period_start = now(), period_end = null, cancel_at_period_end = false, updated_at = now()
       where merchant_id = p_merchant;
      update merchants set plan = 'free' where id = p_merchant;
      perform billing_event(p_merchant, 'subscription.free', 'Owner chose Free', before,
                            jsonb_build_object('plan', 'free', 'status', 'free'));
    end if;
    return billing_overview(p_merchant);
  end if;

  if p_interval is null or p_interval not in ('month', 'year') then raise exception 'Choose monthly or yearly.'; end if;
  if b.state in ('active', 'canceling')
     and (select sort from plans where code = p_plan) < (select sort from plans where code = b.plan) then
    raise exception 'You can move to % when your % period ends on %.',
      (select name from plans where code = p_plan), (select name from plans where code = b.plan),
      to_char(b.period_end at time zone (select timezone from merchants where id = p_merchant) - interval '1 day', 'FMDD Mon YYYY');
  end if;
  cur := billing_price_currency(p_merchant);
  select amount_minor into price from plan_prices
   where plan = p_plan and currency = cur and interval = p_interval and active;
  if price is null then raise exception 'That plan isn''t on sale in % right now.', cur; end if;
  disc := billing_discount(p_merchant, p_promo, p_plan, cur, price);

  update billing_invoices set status = 'void', closed_at = now() where merchant_id = p_merchant and status = 'open';
  insert into billing_invoices (merchant_id, plan, interval, currency, list_minor, discount_minor, promotion, created_by)
  values (p_merchant, p_plan, p_interval, cur, price, disc, nullif(trim(coalesce(p_promo, '')), ''), auth.uid())
  returning * into inv;
  perform billing_event(p_merchant, 'invoice.open', null, null, billing_invoice_json(inv));
  return billing_overview(p_merchant);
end $$;
revoke all on function billing_choose_plan(uuid, text, text, text) from public, anon;
grant execute on function billing_choose_plan(uuid, text, text, text) to authenticated;

create or replace function billing_cancel(p_merchant uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  return billing_choose_plan(p_merchant, 'free');
end $$;
revoke all on function billing_cancel(uuid) from public, anon;
grant execute on function billing_cancel(uuid) to authenticated;

create or replace function billing_resume(p_merchant uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare b record;
begin
  if not is_staff(p_merchant, array['owner']) then
    raise exception 'Only the shop''s owner can change the plan.' using errcode = '42501';
  end if;
  perform 1 from subscriptions where merchant_id = p_merchant for update;
  select * into b from billing_status(p_merchant);
  if b.state <> 'canceling' then raise exception 'There''s no cancellation to undo.'; end if;
  update subscriptions set cancel_at_period_end = false, updated_at = now() where merchant_id = p_merchant;
  perform billing_event(p_merchant, 'subscription.resume', null,
                        jsonb_build_object('cancel_at_period_end', true), jsonb_build_object('cancel_at_period_end', false));
  return billing_overview(p_merchant);
end $$;
revoke all on function billing_resume(uuid) from public, anon;
grant execute on function billing_resume(uuid) to authenticated;

-- ------------------------------------------------------------------ RewardCard side

create or replace function admin_billing(p_merchant uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not is_platform_admin() then raise exception 'Only RewardCard admins can see this.' using errcode = '42501'; end if;
  return billing_overview(p_merchant) || jsonb_build_object(
    'events', coalesce((select jsonb_agg(e order by e.at desc) from (
                select at, actor_email, action, reason, before, after from subscription_events
                 where merchant_id = p_merchant order by at desc, id desc limit 30) e), '[]'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'amount_minor', p.amount_minor,
                              'currency', p.currency, 'method', p.method, 'reference', p.reference, 'paid_at', p.paid_at,
                              'note', p.note, 'recorded_by_email', p.recorded_by_email,
                              'refunded_minor', (select coalesce(-sum(r.amount_minor), 0) from billing_payments r where r.refund_of = p.id),
                              'invoice', (select 'RC-' || lpad(number::text, 6, '0') from billing_invoices where id = p.invoice_id))
                              order by p.paid_at desc)
                            from (select * from billing_payments where merchant_id = p_merchant
                                   order by paid_at desc limit 50) p), '[]'));
end $$;
revoke all on function admin_billing(uuid) from public, anon;
grant execute on function admin_billing(uuid) to authenticated;

-- records a payment for the shop's open invoice and starts or extends its period
create or replace function admin_record_payment(p_merchant uuid, p_method text, p_reference text,
                                                p_paid_at timestamptz default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare s subscriptions; b record; inv billing_invoices; tz text; starts timestamptz; ends timestamptz;
        ref text := nullif(trim(coalesce(p_reference, '')), ''); pay billing_payments; before jsonb; promo promotions;
begin
  if not is_platform_admin('owner') then
    raise exception 'Only RewardCard owners can record payments.' using errcode = '42501';
  end if;
  if p_method is null or p_method not in ('bank', 'esewa', 'khalti', 'cash', 'other') then
    raise exception 'Choose how they paid: bank, eSewa, Khalti, cash or other.';
  end if;
  if ref is null then raise exception 'Enter the payment reference (transaction ID or receipt number).'; end if;
  if p_paid_at is not null and p_paid_at > now() + interval '1 day' then raise exception 'The payment date can''t be in the future.'; end if;
  select * into s from subscriptions where merchant_id = p_merchant for update;
  if not found then raise exception 'That shop doesn''t exist.'; end if;
  select * into inv from billing_invoices where merchant_id = p_merchant and status = 'open' for update;
  if not found then raise exception 'This shop has no open invoice. Ask them to choose a plan first.'; end if;
  if exists (select 1 from billing_payments where method = p_method and reference = ref) then
    raise exception 'A % payment with reference % is already recorded.', p_method, ref;
  end if;
  -- the discount fixed on the invoice is honoured; only the number of shops is
  -- re-checked, under a row lock so two payments can't both take the last use
  if inv.promotion is not null then
    select * into promo from promotions where code = inv.promotion for update;
    if promo.max_uses is not null
       and not exists (select 1 from promotion_uses where code = promo.code and merchant_id = p_merchant)
       and (select count(distinct merchant_id) from promotion_uses where code = promo.code) >= promo.max_uses then
      raise exception 'Promo code % has been used up since this invoice was made. Ask the shop to choose the plan again.', promo.code;
    end if;
  end if;
  select * into b from billing_status(p_merchant);
  select timezone into tz from merchants where id = p_merchant;
  before := jsonb_build_object('plan', s.plan, 'status', s.status, 'interval', s.interval, 'period_end', s.period_end);

  if inv.plan = b.plan and b.state in ('active', 'canceling', 'past_due', 'trialing', 'comp') and s.period_end is not null then
    -- same plan: carry on from the current period end (grace days are paid for)
    starts := s.period_end;
    ends := ((s.period_end at time zone tz)
             + case inv.interval when 'year' then interval '1 year' else interval '1 month' end) at time zone tz;
  else
    starts := now();
    ends := billing_period_end(p_merchant, now(), inv.interval);
  end if;

  insert into billing_payments (merchant_id, invoice_id, kind, amount_minor, currency, method, reference, note,
                                covers_start, covers_end, paid_at, recorded_by, recorded_by_email)
  values (p_merchant, inv.id, 'payment', inv.amount_minor, inv.currency, p_method, ref,
          nullif(trim(coalesce(p_note, '')), ''), starts, ends, coalesce(p_paid_at, now()),
          auth.uid(), (select email from auth.users where id = auth.uid()))
  returning * into pay;
  update billing_invoices set status = 'paid', closed_at = now() where id = inv.id;
  if inv.promotion is not null then
    insert into promotion_uses (code, merchant_id, invoice_id) values (inv.promotion, p_merchant, inv.id);
  end if;
  update subscriptions set plan = inv.plan, status = 'active', interval = inv.interval,
         price_currency = inv.currency, price_minor = inv.amount_minor,
         period_start = starts, period_end = ends, cancel_at_period_end = false, updated_at = now()
   where merchant_id = p_merchant;
  update merchants set plan = inv.plan where id = p_merchant and plan <> inv.plan;
  perform billing_event(p_merchant, 'billing.payment',
                        format('%s %s via %s, ref %s', inv.currency,
                               round(inv.amount_minor::numeric / currency_unit(inv.currency),
                                     length(currency_unit(inv.currency)::text) - 1), p_method, ref), before,
                        jsonb_build_object('plan', inv.plan, 'status', 'active', 'interval', inv.interval,
                                           'period_start', starts, 'period_end', ends, 'payment', pay.id,
                                           'invoice', 'RC-' || lpad(inv.number::text, 6, '0')), true);
  return admin_billing(p_merchant);
end $$;
revoke all on function admin_record_payment(uuid, text, text, timestamptz, text) from public, anon;
grant execute on function admin_record_payment(uuid, text, text, timestamptz, text) to authenticated;

-- a refund is a new negative row; the plan is not changed (use admin_set_plan for that)
create or replace function admin_refund_payment(p_payment uuid, p_amount_minor bigint, p_reference text, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare p billing_payments; done bigint; ref text := nullif(trim(coalesce(p_reference, '')), '');
        why text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not is_platform_admin('owner') then
    raise exception 'Only RewardCard owners can record refunds.' using errcode = '42501';
  end if;
  if why is null then raise exception 'Give a reason for the refund.'; end if;
  if ref is null then raise exception 'Enter the refund reference.'; end if;
  select * into p from billing_payments where id = p_payment and kind = 'payment' for update;
  if not found then raise exception 'That payment doesn''t exist.'; end if;
  select coalesce(-sum(amount_minor), 0) into done from billing_payments where refund_of = p.id;
  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor > p.amount_minor - done then
    raise exception 'The refund must be more than 0 and at most what is left of the payment.';
  end if;
  if exists (select 1 from billing_payments where method = p.method and reference = ref) then
    raise exception 'A % entry with reference % is already recorded.', p.method, ref;
  end if;
  insert into billing_payments (merchant_id, invoice_id, kind, refund_of, amount_minor, currency, method, reference,
                                note, recorded_by, recorded_by_email)
  values (p.merchant_id, p.invoice_id, 'refund', p.id, -p_amount_minor, p.currency, p.method, ref, why,
          auth.uid(), (select email from auth.users where id = auth.uid()));
  perform billing_event(p.merchant_id, 'billing.refund', why, jsonb_build_object('payment', p.id),
                        jsonb_build_object('refund_minor', p_amount_minor, 'currency', p.currency, 'reference', ref), true);
  return admin_billing(p.merchant_id);
end $$;
revoke all on function admin_refund_payment(uuid, bigint, text, text) from public, anon;
grant execute on function admin_refund_payment(uuid, bigint, text, text) to authenticated;

-- a plan given free by RewardCard (until a date, or with no end), or a move to Free
create or replace function admin_set_plan(p_merchant uuid, p_plan text, p_until date, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare s subscriptions; why text := nullif(trim(coalesce(p_reason, '')), ''); ends timestamptz; tz text;
begin
  if not is_platform_admin('owner') then
    raise exception 'Only RewardCard owners can change a shop''s plan.' using errcode = '42501';
  end if;
  if p_plan is null or p_plan not in ('free', 'growth', 'plus') then raise exception 'Choose Free, Growth or Plus.'; end if;
  if why is null then raise exception 'Give a reason. It is kept in the audit log.'; end if;
  select * into s from subscriptions where merchant_id = p_merchant for update;
  if not found then raise exception 'That shop doesn''t exist.'; end if;
  select timezone into tz from merchants where id = p_merchant;
  if p_until is not null then
    if p_until < (now() at time zone tz)::date then raise exception 'The end date can''t be in the past.'; end if;
    ends := ((p_until + 1)::timestamp at time zone tz);
  end if;
  update billing_invoices set status = 'void', closed_at = now() where merchant_id = p_merchant and status = 'open';
  update subscriptions set plan = p_plan, status = case when p_plan = 'free' then 'free' else 'comp' end,
         interval = null, price_currency = null, price_minor = null, period_start = now(),
         period_end = case when p_plan = 'free' then null else ends end,
         cancel_at_period_end = false, updated_at = now()
   where merchant_id = p_merchant;
  update merchants set plan = p_plan where id = p_merchant and plan <> p_plan;
  perform billing_event(p_merchant, 'subscription.set_plan', why,
                        jsonb_build_object('plan', s.plan, 'status', s.status, 'period_end', s.period_end),
                        jsonb_build_object('plan', p_plan, 'status', case when p_plan = 'free' then 'free' else 'comp' end,
                                           'period_end', ends), true);
  return admin_billing(p_merchant);
end $$;
revoke all on function admin_set_plan(uuid, text, date, text) from public, anon;
grant execute on function admin_set_plan(uuid, text, date, text) to authenticated;

create or replace function admin_set_price(p_plan text, p_currency char(3), p_interval text, p_amount_minor bigint,
                                           p_active boolean, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare old plan_prices; why text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not is_platform_admin('owner') then
    raise exception 'Only RewardCard owners can change prices.' using errcode = '42501';
  end if;
  if p_plan not in ('growth', 'plus') then raise exception 'Only Growth and Plus have prices.'; end if;
  if p_interval not in ('month', 'year') then raise exception 'Choose monthly or yearly.'; end if;
  if not exists (select 1 from currencies where code = upper(p_currency)) then raise exception 'Choose a currency from the list.'; end if;
  if p_amount_minor is null or p_amount_minor <= 0 then raise exception 'The price must be more than 0.'; end if;
  if why is null then raise exception 'Give a reason. It is kept in the audit log.'; end if;
  select * into old from plan_prices where plan = p_plan and currency = upper(p_currency) and interval = p_interval for update;
  insert into plan_prices (plan, currency, interval, amount_minor, active, updated_at)
  values (p_plan, upper(p_currency), p_interval, p_amount_minor, coalesce(p_active, true), now())
  on conflict (plan, currency, interval) do update
    set amount_minor = excluded.amount_minor, active = excluded.active, updated_at = now();
  insert into platform_audit_log (actor, actor_email, action, reason, before, after)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'billing.price', why,
          case when old.plan is null then null else to_jsonb(old) end,
          jsonb_build_object('plan', p_plan, 'currency', upper(p_currency), 'interval', p_interval,
                             'amount_minor', p_amount_minor, 'active', coalesce(p_active, true)));
end $$;
revoke all on function admin_set_price(text, char, text, bigint, boolean, text) from public, anon;
grant execute on function admin_set_price(text, char, text, bigint, boolean, text) to authenticated;

create or replace function admin_save_promotion(p_code text, p_kind text, p_value bigint, p_currency char(3),
                                                p_periods int, p_valid_until date, p_max_uses int, p_active boolean,
                                                p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare old promotions; why text := nullif(trim(coalesce(p_reason, '')), ''); v_code citext := trim(coalesce(p_code, ''));
begin
  if not is_platform_admin('owner') then
    raise exception 'Only RewardCard owners can change promo codes.' using errcode = '42501';
  end if;
  if v_code !~ '^[A-Za-z0-9_-]{3,30}$' then raise exception 'A code is 3 to 30 letters, numbers, - or _.'; end if;
  if p_kind not in ('percent', 'amount') then raise exception 'Choose percent off or amount off.'; end if;
  if p_value is null or p_value <= 0 or (p_kind = 'percent' and p_value > 100) then
    raise exception 'Enter a discount between 1 and 100 percent, or an amount more than 0.';
  end if;
  if p_kind = 'amount' and not exists (select 1 from currencies where code = upper(p_currency)) then
    raise exception 'An amount off needs a currency.';
  end if;
  if why is null then raise exception 'Give a reason. It is kept in the audit log.'; end if;
  select * into old from promotions p where p.code = v_code for update;
  insert into promotions (code, kind, value, currency, periods, valid_until, max_uses, active, created_by)
  values (v_code, p_kind, p_value, case when p_kind = 'amount' then upper(p_currency) end, coalesce(p_periods, 1),
          -- the last day counts in full, in Nepal time (RewardCard's home time zone)
          case when p_valid_until is null then null else (p_valid_until + 1)::timestamp at time zone 'Asia/Kathmandu' end,
          p_max_uses, coalesce(p_active, true), auth.uid())
  on conflict on constraint promotions_pkey do update
    set kind = excluded.kind, value = excluded.value, currency = excluded.currency, periods = excluded.periods,
        valid_until = excluded.valid_until, max_uses = excluded.max_uses, active = excluded.active;
  insert into platform_audit_log (actor, actor_email, action, reason, before, after)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'billing.promotion', why,
          case when old.code is null then null else to_jsonb(old) end,
          (select to_jsonb(p) from promotions p where p.code = v_code));
end $$;
revoke all on function admin_save_promotion(text, text, bigint, char, int, date, int, boolean, text) from public, anon;
grant execute on function admin_save_promotion(text, text, bigint, char, int, date, int, boolean, text) to authenticated;

create or replace function admin_promotions()
returns table (code text, kind text, value bigint, currency char(3), periods int, valid_until timestamptz,
               max_uses int, active boolean, shops bigint, uses bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not is_platform_admin() then raise exception 'Only RewardCard admins can see this.' using errcode = '42501'; end if;
  return query
  select p.code::text, p.kind, p.value, p.currency, p.periods, p.valid_until, p.max_uses, p.active,
         (select count(distinct u.merchant_id) from promotion_uses u where u.code = p.code),
         (select count(*) from promotion_uses u where u.code = p.code), p.created_at
    from promotions p order by p.created_at desc;
end $$;
revoke all on function admin_promotions() from public, anon;
grant execute on function admin_promotions() to authenticated;

-- revenue per currency, never converted
create or replace function admin_revenue() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not is_platform_admin() then raise exception 'Only RewardCard admins can see this.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'mrr', coalesce((select jsonb_agg(jsonb_build_object('currency', c, 'mrr_minor', v, 'shops', n) order by c)
                       from (select s.price_currency c,
                                    sum(case s.interval when 'year' then round(s.price_minor / 12.0) else s.price_minor end)::bigint v,
                                    count(*) n
                               from subscriptions s
                              where s.status = 'active' and now() < s.period_end and not s.cancel_at_period_end
                              group by s.price_currency) x), '[]'),
    'received_30d', coalesce((select jsonb_agg(jsonb_build_object('currency', c, 'amount_minor', v) order by c)
                                from (select currency c, sum(amount_minor)::bigint v from billing_payments
                                       where paid_at > now() - interval '30 days' group by currency) x), '[]'),
    'counts', (select jsonb_object_agg(st, n) from (
                 select b.state st, count(*) n from merchants m cross join lateral billing_status(m.id) b group by b.state) x),
    'renewals_due', coalesce((select jsonb_agg(r order by r.period_end) from (
                       select m.id, m.name, s.plan, s.interval, s.price_currency, s.price_minor, s.period_end,
                              exists (select 1 from billing_invoices i where i.merchant_id = m.id and i.status = 'open') as invoice_open
                         from subscriptions s join merchants m on m.id = s.merchant_id
                        where s.status = 'active' and not s.cancel_at_period_end
                          and s.period_end between now() and now() + interval '14 days') r), '[]'),
    'past_due', coalesce((select jsonb_agg(r order by r.period_end) from (
                   select m.id, m.name, s.plan, s.price_currency, s.price_minor, s.period_end,
                          s.period_end + interval '7 days' as grace_until
                     from subscriptions s join merchants m on m.id = s.merchant_id
                    where s.status = 'active' and not s.cancel_at_period_end
                      and now() >= s.period_end and now() < s.period_end + interval '7 days') r), '[]'),
    'trials_ending', coalesce((select jsonb_agg(r order by r.period_end) from (
                        select m.id, m.name, s.period_end from subscriptions s join merchants m on m.id = s.merchant_id
                         where s.status = 'trialing' and s.period_end between now() and now() + interval '7 days') r), '[]'),
    'open_invoices', coalesce((select jsonb_agg(billing_invoice_json(i) || jsonb_build_object('merchant_id', m.id, 'merchant', m.name)
                                                order by i.created_at desc)
                                 from billing_invoices i join merchants m on m.id = i.merchant_id
                                where i.status = 'open'), '[]'));
end $$;
revoke all on function admin_revenue() from public, anon;
grant execute on function admin_revenue() to authenticated;
