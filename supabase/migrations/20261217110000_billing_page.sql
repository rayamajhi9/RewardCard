-- Billing page redesign: two owner-only helpers for the page.
--
-- billing_quote(m, promo)        prices for every paid plan and period with a promo code taken off,
--                                so the plan cards can show the discount before an invoice is made.
--                                Changes no plan or invoice; a code that can't be used comes back as a
--                                sentence in 'error' (the same checks and words as billing_choose_plan).
--                                Each check is logged (billing.promo_check) and a person may check at
--                                most 20 codes an hour, so codes can't be guessed in bulk.
-- billing_cancel_invoice(m)      voids the open invoice without touching the plan (choosing Free
--                                would also cancel a paid plan). Refused while an "I've paid" notice
--                                is waiting, so a payment someone told us about can still be recorded.
--
-- billing_invoices_keep_reported (trigger): an open invoice the owner has told us they paid
--                                (a waiting notice) can't be voided by the shop, by any path: cancelling
--                                it, choosing another plan, or moving to Free. A RewardCard admin still can.
--
-- Rollback (forward-only is fine too; nothing else depends on these):
--   drop trigger if exists billing_invoices_keep_reported on billing_invoices;
--   drop function if exists billing_quote(uuid, text), billing_cancel_invoice(uuid), billing_keep_reported_invoice();

create or replace function billing_quote(p_merchant uuid, p_promo text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare cur char(3); r record; disc bigint; out jsonb := '[]';
begin
  if not is_staff(p_merchant, array['owner']) then
    raise exception 'Only the shop''s owner can change the plan.' using errcode = '42501';
  end if;
  if nullif(trim(coalesce(p_promo, '')), '') is null then
    return jsonb_build_object('error', 'Enter a promo code.');
  end if;
  if length(trim(p_promo)) > 30 then
    return jsonb_build_object('error', 'That promo code isn''t valid.');
  end if;
  if (select count(*) from subscription_events where actor = auth.uid() and action = 'billing.promo_check'
        and at > now() - interval '1 hour') >= 20 then
    return jsonb_build_object('error', 'You''ve checked a lot of promo codes. Try again in an hour.');
  end if;
  perform billing_event(p_merchant, 'billing.promo_check', null, null, jsonb_build_object('code', upper(trim(p_promo))));
  cur := billing_price_currency(p_merchant);
  for r in select pp.plan, pp.interval, pp.amount_minor from plan_prices pp
            where pp.currency = cur and pp.active and pp.plan <> 'free' order by pp.plan, pp.interval loop
    -- billing_discount raises only staff-facing sentences (P0001); anything else still fails the call
    begin
      disc := billing_discount(p_merchant, p_promo, r.plan, cur, r.amount_minor);
    exception when raise_exception then
      return jsonb_build_object('error', sqlerrm);
    end;
    out := out || jsonb_build_object('plan', r.plan, 'interval', r.interval, 'list_minor', r.amount_minor,
                                     'discount_minor', disc, 'amount_minor', r.amount_minor - disc);
  end loop;
  return jsonb_build_object('code', upper(trim(p_promo)), 'currency', cur, 'quotes', out);
end $$;
revoke all on function billing_quote(uuid, text) from public, anon;
grant execute on function billing_quote(uuid, text) to authenticated;

create or replace function billing_cancel_invoice(p_merchant uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare inv billing_invoices;
begin
  if not is_staff(p_merchant, array['owner']) then
    raise exception 'Only the shop''s owner can change the plan.' using errcode = '42501';
  end if;
  select * into inv from billing_invoices where merchant_id = p_merchant and status = 'open' for update;
  if not found then raise exception 'There''s no invoice to cancel.'; end if;
  if exists (select 1 from billing_payment_notices where invoice_id = inv.id and dismissed_at is null) then
    raise exception 'You''ve told us you paid this invoice, so it can''t be cancelled. Contact RewardCard to change it.';
  end if;
  update billing_invoices set status = 'void', closed_at = now() where id = inv.id;
  perform billing_event(p_merchant, 'invoice.void', 'Owner cancelled the invoice', billing_invoice_json(inv),
                        jsonb_build_object('status', 'void'));
  return billing_overview(p_merchant);
end $$;
revoke all on function billing_cancel_invoice(uuid) from public, anon;
grant execute on function billing_cancel_invoice(uuid) to authenticated;

create or replace function billing_keep_reported_invoice() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.status = 'open' and new.status = 'void' and not is_platform_admin()
     and exists (select 1 from billing_payment_notices where invoice_id = old.id and dismissed_at is null) then
    raise exception 'You''ve told us you paid invoice RC-%, so it can''t be cancelled or replaced until RewardCard checks it. Contact RewardCard to change it.',
      lpad(old.number::text, 6, '0');
  end if;
  return new;
end $$;
revoke all on function billing_keep_reported_invoice() from public, anon, authenticated;
drop trigger if exists billing_invoices_keep_reported on billing_invoices;
create trigger billing_invoices_keep_reported before update of status on billing_invoices
  for each row execute function billing_keep_reported_invoice();
