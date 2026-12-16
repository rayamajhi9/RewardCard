-- Phase 4 task 5: the payment line in the audit log shows the amount in whole
-- units ("NPR 4000.00"), not minor units. Same function otherwise
-- (20261216240000_billing_functions.sql).
--
-- Rollback: re-run admin_record_payment from 20261216240000_billing_functions.sql.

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
